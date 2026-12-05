/**
 * The Médiathèque's API (`/v1/admin/media/...`): browsing with every filter (keyset pages), the
 * detail of a file and its editing, bulk actions, folders, tags, uses, the trash, "Remplacer
 * partout", "Remplacer le fichier", downloads, and the settings that hold a file.
 */
export type MediaItemKind = 'image' | 'video' | 'document'
export type MediaItemStatus = 'uploading' | 'processing' | 'ready' | 'failed'
export type License = 'owned' | 'licensed' | 'stock' | 'user_submitted' | 'unknown'

export interface MediaItem {
  id: string
  kind: MediaItemKind
  mime_type: string
  status: MediaItemStatus
  processing_error: string | null
  original_filename: string
  visibility: 'public' | 'private'
  url: string
  thumb_url: string | null
  width: number | null
  height: number | null
  size_bytes: number
  duration_seconds: number | null
  page_count: number | null
  folder_id: string | null
  is_decorative: boolean
  blurhash: string | null
  dominant_color: string | null
  focal: [number, number]
  license: License
  license_expires_at: string | null
  created_at: string
  deleted_at: string | null
  uploaded_by: string | null
  alt_locales: string[]
  usage_count: number
}

export interface MediaPage {
  data: MediaItem[]
  next_cursor: string | null
  total: number
}

export interface BrowseQuery {
  q?: string
  kind?: string
  folder?: string
  tag?: string
  trash?: boolean
  unused?: boolean
  used_in?: string
  orientation?: 'landscape' | 'portrait' | 'square'
  missing_alt?: string
  licence?: 'expired' | 'expiring'
  too_small?: boolean
  heavy?: boolean
  uploaded_by?: string
  from?: string
  to?: string
  sort?: 'recent' | 'name' | 'size' | 'used'
  cursor?: string
  limit?: number
  exclude?: string
}

export interface MediaTexts {
  alt_text: string | null
  title: string | null
  caption: string | null
}

export interface MediaUsage {
  entity_type: string
  entity_id: string
  field: string
  locale: string | null
  type_label: string
  name: string
  field_label: string
  status: string | null
  admin_url: string | null
  system: boolean
}

export interface MediaTag {
  id: string
  code: string
  name: string
  media_count?: number
}

export interface MediaDetail {
  item: MediaItem
  folder_id: string | null
  is_decorative: boolean
  credit: string | null
  license: License
  license_expires_at: string | null
  source_url: string | null
  focal: [number, number]
  translations: Record<string, MediaTexts>
  tags: MediaTag[]
  usages: MediaUsage[]
  technical: {
    taken_at: string | null
    camera: string | null
    checksum: string | null
    original_bytes: number
    variant_bytes: number
    variant_count: number
    has_alpha: boolean | null
    is_animated: boolean | null
    processed_at: string | null
    version: number
    replaced_at: string | null
    replaced_by: string | null
  }
  replacing: boolean
  pending_filename: string | null
  crops: { og: string | null, square: string | null, large: string | null }
  updated_at: string
}

export interface MediaUpdate {
  updated_at: string
  folder_id?: string | null
  is_decorative?: boolean
  credit?: string | null
  license?: License
  license_expires_at?: string | null
  source_url?: string | null
  focal?: [number, number] | null
  translations?: Record<string, Partial<MediaTexts>>
  tag_ids?: string[]
}

export interface MediaFolder {
  id: string
  parent_id: string | null
  name: string
  sort_order: number
  depth: number
  count: number
}

export type BulkAction =
  | { action: 'move', folder_id: string | null }
  | { action: 'tag_add', tag_ids: string[] }
  | { action: 'tag_remove', tag_ids: string[] }
  | { action: 'licence', license: License, credit?: string, license_expires_at?: string | null }

/** Query string without the empty values (the API reads absent and empty differently). */
export function cleanQuery(q: BrowseQuery): Record<string, string | number | boolean> {
  return Object.fromEntries(Object.entries(q).filter(([, v]) => v !== undefined && v !== '' && v !== false)) as Record<string, string | number | boolean>
}

export const FOLDER_DEPTH_MAX = 4

export function mediaAdminApi(http: ReturnType<typeof $fetch.create>) {
  return {
    browse: (q: BrowseQuery) => http<MediaPage>('/media/browse', { query: cleanQuery(q) }),
    items: (ids: string[]) => (ids.length ? http<MediaItem[]>('/media/items', { query: { ids: ids.join(',') } }) : Promise.resolve([])),
    detail: (id: string) => http<MediaDetail>(`/media/${id}/detail`),
    update: (id: string, body: MediaUpdate) => http<MediaDetail>(`/media/${id}`, { method: 'PATCH', body }),
    bulk: (ids: string[], action: BulkAction) => http<{ changed: number }>('/media/bulk', { method: 'POST', body: { ids, ...action } }),
    usages: (id: string) => http<MediaUsage[]>(`/media/${id}/usages`),
    trash: (id: string) => http<null>(`/media/${id}`, { method: 'DELETE' }),
    trashMany: (ids: string[]) => http<{ trashed: string[], skipped: { id: string, original_filename: string, usage_count: number }[] }>('/media/bulk/trash', { method: 'POST', body: { ids } }),
    restore: (id: string) => http<unknown>(`/media/${id}/restore`, { method: 'POST' }),
    purge: (id: string) => http<null>(`/media/${id}/purge`, { method: 'DELETE' }),
    retry: (id: string) => http<unknown>(`/media/${id}/retry`, { method: 'POST' }),
    replaceEverywhere: (id: string, replacementId: string) =>
      http<{ replaced: MediaUsage[], trashed: boolean }>(`/media/${id}/replace-everywhere`, { method: 'POST', body: { replacement_id: replacementId } }),
    replaceFile: (id: string, file: File) => {
      const body = new FormData()
      body.append('file', file, file.name)
      return http<unknown>(`/media/${id}/file`, { method: 'POST', body })
    },
    download: (id: string) => http<{ url: string, filename: string }>(`/media/${id}/download`),
    folders: () => http<{ data: MediaFolder[], counts: { all: number, unfiled: number, trash: number }, trash_retention_days: number }>('/media/folders'),
    createFolder: (name: string, parentId: string | null) => http<{ id: string }>('/media/folders', { method: 'POST', body: { name, parent_id: parentId } }),
    updateFolder: (id: string, body: { name?: string, parent_id?: string | null, sort_order?: number }) =>
      http<null>(`/media/folders/${id}`, { method: 'PATCH', body }),
    deleteFolder: (id: string) => http<null>(`/media/folders/${id}`, { method: 'DELETE' }),
    moveFolderContents: (id: string, targetId: string | null) =>
      http<{ files: number, folders: number }>(`/media/folders/${id}/move-contents`, { method: 'POST', body: { target_id: targetId } }),
    tags: (q?: string) => http<{ data: MediaTag[] }>('/media/tags', { query: q ? { q } : {} }),
    createTag: (name: string) => http<MediaTag>('/media/tags', { method: 'POST', body: { name } }),
    settings: () => http<{ values: Record<string, string | null> }>('/settings/media'),
    saveSettings: (values: Record<string, string | null>) => http<{ values: Record<string, string | null> }>('/settings/media', { method: 'PUT', body: values }),
  }
}

export type MediaAdminApi = ReturnType<typeof mediaAdminApi>

/** "2,4 Mo", "820 Ko". */
export function formatBytes(bytes: number, locale = 'fr'): string {
  const units = locale === 'fr' ? ['o', 'Ko', 'Mo', 'Go'] : ['B', 'KB', 'MB', 'GB']
  let value = bytes
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit++
  }
  return `${new Intl.NumberFormat(locale, { maximumFractionDigits: unit > 1 ? 1 : 0 }).format(value)} ${units[unit]}`
}

/** "1:24". */
export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

/** Folders in tree order (parents first, then their children) with their depth. */
export function folderTree(folders: MediaFolder[]): MediaFolder[] {
  const children = new Map<string | null, MediaFolder[]>()
  for (const f of folders) {
    const list = children.get(f.parent_id) ?? []
    list.push(f)
    children.set(f.parent_id, list)
  }
  const out: MediaFolder[] = []
  const walk = (parent: string | null) => {
    for (const f of (children.get(parent) ?? []).sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name))) {
      out.push(f)
      walk(f.id)
    }
  }
  walk(null)
  return out
}

/** Ids of `id` and every folder below it (a folder cannot be moved into one of them). */
export function descendants(folders: MediaFolder[], id: string): Set<string> {
  const out = new Set([id])
  let grew = true
  while (grew) {
    grew = false
    for (const f of folders) {
      if (f.parent_id && out.has(f.parent_id) && !out.has(f.id)) {
        out.add(f.id)
        grew = true
      }
    }
  }
  return out
}

/** The crop rectangle of a `rw:rh` frame around the focal point, as CSS percentages of the image
 * (the same rule as the media worker's `crop_rect`). */
export function cropBox(width: number, height: number, rw: number, rh: number, fx: number, fy: number) {
  let cw = width
  let ch = (width * rh) / rw
  if (ch > height) {
    ch = height
    cw = (height * rw) / rh
  }
  const place = (size: number, crop: number, focal: number) => Math.min(Math.max(Math.round(focal * size - crop / 2), 0), size - crop)
  const x = place(width, cw, fx)
  const y = place(height, ch, fy)
  return { x: x / width, y: y / height, w: cw / width, h: ch / height }
}
