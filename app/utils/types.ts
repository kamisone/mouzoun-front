/** Profile returned by `/v1/auth/login` and `/v1/auth/me`. */
export interface User {
  id: string
  email: string
  full_name: string
  /** Only staff accounts may use the back office. */
  is_staff: boolean
  /** Role codes, e.g. `super_admin`, `manager`, `reception`. */
  roles: string[]
  /** Permission codes, e.g. `bookings.write`. */
  permissions: string[]
  created_at: string
}

/** The session token itself is an HttpOnly cookie: it never appears in a response body. */
export interface SessionResponse {
  user: User
  /** Session lifetime in seconds. */
  expires_in: number
}

export interface Paginated<T> {
  data: T[]
  page: number
  per_page: number
  total: number
}

export type MediaKind = 'image' | 'video' | 'document' | 'audio' | 'other'
export type MediaVisibility = 'public' | 'private'

/** Where a file is in its processing: the media worker makes it `ready` (or `failed`). */
export type MediaStatus = 'uploading' | 'processing' | 'ready' | 'failed'

export interface Media {
  id: string
  kind: MediaKind
  visibility: MediaVisibility
  status: MediaStatus
  /** Why the file was refused (French, from the worker). */
  processing_error: string | null
  mime_type: string
  size_bytes: number
  original_filename: string
  /** Public URL, or a short-lived signed URL for private media. Empty until `ready`. */
  url: string
  /** Square thumbnail (admin grid and pickers). */
  thumb_url: string | null
  width: number | null
  height: number | null
  created_at: string
}
