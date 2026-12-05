import type { Media, MediaVisibility } from '~/utils/types'

export const ACCEPTED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/avif', 'image/heic', 'image/heif', 'image/gif']
export const ACCEPTED_VIDEO_TYPES = ['video/mp4', 'video/webm']
/** File extensions browsers may announce with an empty type (iPhone photos on some systems). */
const HEIC_NAME = /\.(heic|heif)$/i
/** The API's defaults (settings `media.max_image_mb`, `media.max_video_mb`); the API decides. */
export const MAX_IMAGE_BYTES = 40 * 1024 * 1024
export const MAX_VIDEO_BYTES = 200 * 1024 * 1024
/** How often and how long an upload's processing is followed. */
const POLL_MS = 1500
const POLL_LIMIT_MS = 10 * 60 * 1000

export type UploadKind = 'image' | 'video' | 'document'

export function acceptedTypes(kinds: readonly string[]): string[] {
  return [...(kinds.includes('image') ? ACCEPTED_IMAGE_TYPES : []), ...(kinds.includes('video') ? ACCEPTED_VIDEO_TYPES : [])]
}

/** A QuickTime video (what iPhones record): refused, with a request for an MP4 export. */
export function isQuicktime(file: File): boolean {
  return file.type === 'video/quicktime' || /\.mov$/i.test(file.name)
}

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))

/**
 * Sends the file to the API (multipart). The API checks it (real type from the bytes, size,
 * duplicates) and queues it; the media worker cleans it and generates its variants. The promise
 * resolves once the file is `ready` (polled every 1.5 s), so a field never holds a file that is
 * still processing. A file already in the library is reused (409 `duplicate`). `kinds` limits
 * what is accepted (images by default).
 */
export function useMediaUpload(kinds: () => readonly string[] = () => ['image']) {
  const { media } = useAdminApi()
  const { t } = useI18n()
  const uploading = ref(false)
  const error = ref('')
  /** Set when an existing file was reused instead of a new upload. */
  const notice = ref('')
  const mb = (bytes: number) => Math.round(bytes / (1024 * 1024))

  async function waitUntilProcessed(item: Media): Promise<Media | null> {
    const started = Date.now()
    let current = item
    while (current.status === 'processing' || current.status === 'uploading') {
      if (Date.now() - started > POLL_LIMIT_MS) {
        error.value = t('forms.uploadProcessingTimeout')
        return null
      }
      await sleep(POLL_MS)
      const [latest] = await media.statuses([current.id])
      if (!latest) return null
      current = latest
    }
    if (current.status === 'failed') {
      error.value = current.processing_error || t('forms.uploadFailed')
      return null
    }
    return current
  }

  async function upload(file: File, visibility: MediaVisibility = 'public'): Promise<Media | null> {
    error.value = ''
    notice.value = ''
    const allowed = acceptedTypes(kinds())
    if (isQuicktime(file)) {
      error.value = t('forms.uploadMov')
      return null
    }
    const heicByName = kinds().includes('image') && !file.type && HEIC_NAME.test(file.name)
    if (!allowed.includes(file.type) && !heicByName) {
      error.value = t('forms.uploadTypeOf', { formats: formatList(kinds(), t) })
      return null
    }
    const video = ACCEPTED_VIDEO_TYPES.includes(file.type)
    const max = video ? MAX_VIDEO_BYTES : MAX_IMAGE_BYTES
    if (file.size > max) {
      error.value = t('forms.uploadTooLargeMax', { max: mb(max) })
      return null
    }
    uploading.value = true
    try {
      const created = await media.upload(file, visibility)
      return await waitUntilProcessed(created)
    }
    catch (e: unknown) {
      const err = e as { statusCode?: number, data?: { error?: { code?: string, message?: string, details?: unknown } } }
      const code = err.data?.error?.code
      const details = err.data?.error?.details
      if (code === 'duplicate') {
        const existing = (details as { media?: Media } | undefined)?.media
        if (existing) {
          notice.value = t('forms.uploadDuplicate')
          return await waitUntilProcessed(existing)
        }
      }
      if (code === 'video_mov') error.value = t('forms.uploadMov')
      else if (code === 'unsupported_type' || code === 'content_mismatch') error.value = t('forms.uploadTypeOf', { formats: formatList(kinds(), t) })
      else if (err.statusCode === 413) {
        const limit = (details as { max_bytes?: number } | undefined)?.max_bytes
        error.value = limit ? t('forms.uploadTooLargeMax', { max: mb(limit) }) : t('forms.uploadTooLarge')
      }
      else error.value = err.data?.error?.message || (typeof details === 'string' ? details : t('forms.uploadFailed'))
      return null
    }
    finally {
      uploading.value = false
    }
  }

  return { upload, uploading, error, notice }
}

/** "JPEG, PNG, WebP, AVIF, HEIC ou GIF · 40 Mo max" (per kind, translated). */
export function formatList(kinds: readonly string[], t: (key: string, params?: Record<string, unknown>) => string): string {
  return [
    kinds.includes('image') ? t('forms.media.imageFormats', { max: Math.round(MAX_IMAGE_BYTES / 1048576) }) : null,
    kinds.includes('video') ? t('forms.media.videoFormats', { max: Math.round(MAX_VIDEO_BYTES / 1048576) }) : null,
  ].filter(Boolean).join(' · ')
}
