import type { Media } from '~/utils/types'
import { ACCEPTED_IMAGE_TYPES, ACCEPTED_VIDEO_TYPES, MAX_IMAGE_BYTES, MAX_VIDEO_BYTES, isQuicktime } from '~/composables/useMediaUpload'

/**
 * The admin's upload queue (one for the whole back office, so it survives navigation): each file
 * goes to the API with its progress (XHR), can be cancelled, is retried three times on a network
 * error (1 s, 3 s, 9 s), then followed every 1.5 s while the media worker processes it. A file
 * already in the library stops at `duplicate`: "Utiliser l'existant" (default) or "Téléverser
 * quand même". `batch` lets a picker select its own uploads once they are ready.
 */
export type QueueState = 'waiting' | 'uploading' | 'processing' | 'ready' | 'failed' | 'duplicate' | 'cancelled'

export interface QueueItem {
  key: string
  name: string
  size: number
  type: string
  progress: number
  state: QueueState
  media: Media | null
  /** The file already in the library (409 `duplicate`). */
  existing: Media | null
  error: string
  folderId: string | null
  batch: string | null
  attempts: number
}

export const ACCEPTED_DOCUMENT_TYPES = ['application/pdf']
export const MAX_DOCUMENT_BYTES = 25 * 1024 * 1024
const PARALLEL = 3
const POLL_MS = 1500

export function acceptFor(kinds: readonly string[]): string[] {
  return [
    ...(kinds.includes('image') ? [...ACCEPTED_IMAGE_TYPES, 'image/svg+xml'] : []),
    ...(kinds.includes('video') ? ACCEPTED_VIDEO_TYPES : []),
    ...(kinds.includes('document') ? ACCEPTED_DOCUMENT_TYPES : []),
  ]
}

// Files and requests are not state (not serialisable): kept beside it, by key.
const files = new Map<string, File>()
const requests = new Map<string, XMLHttpRequest>()
let polling: ReturnType<typeof setInterval> | null = null

export function useUploadQueue() {
  const items = useState<QueueItem[]>('mz-upload-queue', () => [])
  const open = useState<boolean>('mz-upload-queue-open', () => true)
  const { t } = useI18n()
  const api = useAdminApi()
  const base = String(useRuntimeConfig().public.apiBase).replace(/\/$/, '')

  const find = (key: string) => items.value.find(i => i.key === key)
  const patch = (key: string, changes: Partial<QueueItem>) => {
    const item = find(key)
    if (item) Object.assign(item, changes)
  }

  function check(file: File, kinds: readonly string[]): string {
    if (isQuicktime(file)) return t('forms.uploadMov')
    const heic = kinds.includes('image') && !file.type && /\.(heic|heif)$/i.test(file.name)
    if (!acceptFor(kinds).includes(file.type) && !heic) return t('admin.media.queue.unsupported')
    const max = ACCEPTED_VIDEO_TYPES.includes(file.type) ? MAX_VIDEO_BYTES : file.type === 'application/pdf' ? MAX_DOCUMENT_BYTES : MAX_IMAGE_BYTES
    if (file.size > max) return t('forms.uploadTooLargeMax', { max: Math.round(max / 1048576) })
    return ''
  }

  /** Queues `list`; returns the keys. */
  function add(list: FileList | File[], options: { folderId?: string | null, kinds?: readonly string[], batch?: string } = {}): string[] {
    const kinds = options.kinds ?? ['image', 'video', 'document']
    const keys: string[] = []
    for (const file of Array.from(list)) {
      const key = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
      const error = check(file, kinds)
      files.set(key, file)
      items.value.push({
        key, name: file.name, size: file.size, type: file.type, progress: 0,
        state: error ? 'failed' : 'waiting', media: null, existing: null, error,
        folderId: options.folderId ?? null, batch: options.batch ?? null, attempts: 0,
      })
      keys.push(key)
    }
    open.value = true
    pump()
    return keys
  }

  function pump() {
    const running = items.value.filter(i => i.state === 'uploading').length
    for (const item of items.value.filter(i => i.state === 'waiting').slice(0, Math.max(0, PARALLEL - running))) {
      send(item.key, false)
    }
  }

  function send(key: string, allowDuplicate: boolean) {
    const item = find(key)
    const file = files.get(key)
    if (!item || !file) return
    patch(key, { state: 'uploading', progress: 0, error: '', attempts: item.attempts + 1 })
    const body = new FormData()
    body.append('visibility', 'public')
    if (item.folderId) body.append('folder_id', item.folderId)
    if (allowDuplicate) body.append('allow_duplicate', 'true')
    body.append('file', file, file.name)
    const xhr = new XMLHttpRequest()
    requests.set(key, xhr)
    xhr.open('POST', `${base}/v1/admin/media`)
    xhr.withCredentials = true
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) patch(key, { progress: Math.round((e.loaded / e.total) * 100) })
    }
    xhr.onload = () => {
      requests.delete(key)
      let json: { error?: { code?: string, message?: string, details?: { media?: Media } } } & Partial<Media> = {}
      try {
        json = JSON.parse(xhr.responseText)
      }
      catch { /* not JSON */ }
      if (xhr.status === 202 || xhr.status === 201) {
        patch(key, { state: 'processing', progress: 100, media: json as Media })
        startPolling()
      }
      else if (xhr.status === 409 && json.error?.code === 'duplicate') {
        patch(key, { state: 'duplicate', existing: json.error.details?.media ?? null })
      }
      else {
        patch(key, { state: 'failed', error: json.error?.message || t('forms.uploadFailed') })
      }
      pump()
    }
    xhr.onerror = () => {
      requests.delete(key)
      const current = find(key)
      if (current && current.attempts < 3) {
        patch(key, { state: 'waiting' })
        setTimeout(pump, 1000 * 3 ** (current.attempts - 1))
      }
      else {
        patch(key, { state: 'failed', error: t('admin.media.queue.network') })
        pump()
      }
    }
    xhr.onabort = () => {
      requests.delete(key)
      patch(key, { state: 'cancelled' })
      pump()
    }
    xhr.send(body)
  }

  function startPolling() {
    if (polling || !import.meta.client) return
    polling = setInterval(async () => {
      const waiting = items.value.filter(i => i.state === 'processing' && i.media)
      if (!waiting.length) {
        if (polling) clearInterval(polling)
        polling = null
        return
      }
      try {
        const latest = await api.media.statuses(waiting.map(i => i.media!.id))
        for (const m of latest) {
          const item = waiting.find(i => i.media!.id === m.id)
          if (!item) continue
          if (m.status === 'ready') patch(item.key, { state: 'ready', media: m })
          else if (m.status === 'failed') patch(item.key, { state: 'failed', media: m, error: m.processing_error || t('forms.uploadFailed') })
        }
      }
      catch { /* next tick */ }
    }, POLL_MS)
  }

  function cancel(key: string) {
    const xhr = requests.get(key)
    if (xhr) xhr.abort()
    else patch(key, { state: 'cancelled' })
  }

  /** "Réessayer": a failed upload is sent again, a failed processing is run again. */
  async function retry(key: string) {
    const item = find(key)
    if (!item) return
    if (item.media && item.media.status === 'failed') {
      try {
        const m = await api.media.retry(item.media.id)
        patch(key, { state: 'processing', media: m, error: '' })
        startPolling()
      }
      catch (e) {
        patch(key, { error: (e as { data?: { error?: { message?: string } } }).data?.error?.message || t('forms.uploadFailed') })
      }
      return
    }
    patch(key, { attempts: 0 })
    send(key, false)
  }

  /** "Utiliser l'existant". */
  function useExisting(key: string) {
    const item = find(key)
    if (item?.existing) patch(key, { state: item.existing.status === 'ready' ? 'ready' : 'processing', media: item.existing })
    startPolling()
  }

  /** "Téléverser quand même". */
  function uploadAnyway(key: string) {
    patch(key, { attempts: 0 })
    send(key, true)
  }

  function clearFinished() {
    items.value = items.value.filter(i => !['ready', 'cancelled'].includes(i.state))
    for (const k of [...files.keys()]) if (!find(k)) files.delete(k)
  }

  const active = computed(() => items.value.filter(i => ['waiting', 'uploading', 'processing', 'duplicate'].includes(i.state)).length)

  return { items, open, add, cancel, retry, useExisting, uploadAnyway, clearFinished, active }
}
