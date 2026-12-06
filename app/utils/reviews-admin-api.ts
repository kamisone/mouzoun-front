/** Admin › Avis clients endpoints (`/v1/admin/reviews...`), declared through `useAdminApi().reviews`. */

export type ReviewStatus = 'pending' | 'approved' | 'rejected' | 'spam' | 'archived'
export type ReviewTab = 'pending' | 'approved' | 'rejected' | 'reported' | 'all'
export const REJECTION_REASONS = ['insult', 'personal_data', 'off_topic', 'spam', 'conflict_of_interest', 'not_genuine', 'duplicate', 'other'] as const
export type RejectionReason = typeof REJECTION_REASONS[number]

export interface AdminReviewRow {
  id: string
  status: ReviewStatus
  rating: number
  subject: 'camp' | 'product'
  product_id: string | null
  product_kind: string | null
  product_name: string | null
  excerpt: string
  display_name: string
  country: string | null
  locale: string
  verified: boolean
  source: 'website' | 'manual'
  created_at: string
  experience_date: string | null
  is_featured: boolean
  has_reply: boolean
  photo_count: number
  open_reports: number
}

export interface ReviewCounts { pending: number, approved: number, rejected: number, spam: number, all: number, reported: number }

export interface AdminReviewQuery {
  tab?: ReviewTab
  rating?: string
  subject?: string
  lang?: string
  photos?: boolean
  reply?: string
  from?: string
  to?: string
  source?: string
  q?: string
  page?: number
}

export interface AdminReviewPhoto {
  id: string
  status: 'pending' | 'approved' | 'rejected'
  url: string | null
  thumb_url: string | null
  processing: string | null
  deleted: boolean
  visibility: 'public' | 'private'
  reusable: boolean
  alt: string | null
  default_alt: string
}

export interface AdminReviewDetail {
  review: {
    id: string
    status: ReviewStatus
    subject: 'camp' | 'product'
    product_id: string | null
    product_kind: string | null
    product_name: string | null
    rating: number
    sub_ratings: Record<string, number>
    title: string | null
    body: string | null
    display_name: string
    author_name: string
    country: string | null
    traveller_type: string | null
    locale: string
    verified: boolean
    source: 'website' | 'manual'
    experience_date: string | null
    created_at: string
    updated_at: string
    published_at: string | null
    moderated_at: string | null
    moderated_by: string | null
    rejection_reason: RejectionReason | null
    rejection_note: string | null
    moderation_note: string | null
    is_featured: boolean
    reply: { body: string, locale: string, replied_at: string, updated_at: string | null, notified_at: string | null } | null
    published_notified_at: string | null
    incentive_disclosure: string | null
    consent_publish_at: string
    edit_until: string | null
    order: { id: string, number: string | null } | null
    customer_id: string | null
    has_ip_hash: boolean
  }
  photos: AdminReviewPhoto[]
  booking: null | { hidden: true } | { id: string, reference: string, arrival: string | null, departure: string | null, status: string, products: string[] }
  request: null | { id: string, status: string, email: string, locale: string, scheduled_for: string, sent_at: string | null, reminded_at: string | null, opened_at: string | null, completed_at: string | null, expires_at: string, cancel_reason: string | null }
  related: { id: string, status: ReviewStatus, rating: number, created_at: string, display_name: string, subject: string, same_request: boolean, same_customer: boolean, same_ip: boolean, same_email: boolean }[]
  history: { action: string, at: string, user: string | null, changes: Record<string, unknown> }[]
  reports: { id: string, reason: string, details: string, email: string | null, status: string, created_at: string, handled_at: string | null, note: string | null, handled_by: string | null }[]
  reply_templates: ReplyTemplate[]
  rejection_notes: Record<RejectionReason, string>
  reply_email_enabled: boolean
  can_delete: boolean
}

export interface ReplyTemplate { label: string, locale: string, body: string }

export interface ReviewPatch {
  status?: 'approved' | 'rejected' | 'spam'
  rejection_reason?: RejectionReason
  rejection_note?: string | null
  is_featured?: boolean
  moderation_note?: string
}

export interface ModerationOutcome { id: string, status: ReviewStatus, is_featured: boolean, emailed: boolean }

export interface AdminReport {
  id: string
  review_id: string
  reason: 'fake' | 'offensive' | 'personal_data' | 'other'
  details: string
  email: string | null
  status: 'open' | 'dismissed' | 'actioned'
  created_at: string
  handled_at: string | null
  note: string | null
  handled_by: string | null
  review: { rating: number, display_name: string, status: ReviewStatus, excerpt: string }
}

export interface AdminReviewRequest {
  id: string
  status: string
  email: string
  locale: string
  booking_id: string | null
  reference: string | null
  order_id: string | null
  order_number: string | null
  customer: string | null
  scheduled_for: string
  sent_at: string | null
  reminded_at: string | null
  opened_at: string | null
  completed_at: string | null
  expires_at: string
  cancel_reason: string | null
  created_at: string
  suppressed: boolean
  can_resend: boolean
}

export interface ReviewStats {
  last_12_months: { count: number, average: number | null }
  pending: number
  open_reports: number
  response_rate: number | null
  funnel_90_days: { sent: number, opened: number, completed: number }
  latest_low: { id: string, rating: number, display_name: string, status: ReviewStatus, created_at: string, excerpt: string }[]
}

export interface ManualReviewInput {
  product_id: string | null
  display_name: string
  country: string | null
  locale: string
  rating: number | null
  title: string | null
  body: string
  traveller_type: string | null
  experience_date: string | null
  booking_reference: string | null
  consent: boolean
}

export interface ReviewSettingsResponse {
  values: Record<string, unknown>
  write_review_url: string | null
  google_stale: boolean
  stale_days: number
}

export function reviewsAdminApi(http: ReturnType<typeof $fetch.create>) {
  return {
    list: (query: AdminReviewQuery) => http<{ items: AdminReviewRow[], total: number, counts: ReviewCounts }>('/reviews', { query }),
    counts: () => http<ReviewCounts>('/reviews/counts'),
    stats: () => http<ReviewStats>('/reviews/stats'),
    get: (id: string) => http<AdminReviewDetail>(`/reviews/${id}`),
    patch: (id: string, body: ReviewPatch) => http<{ outcome: ModerationOutcome | null }>(`/reviews/${id}`, { method: 'PATCH', body }),
    bulk: (body: { ids: string[], action: 'publish' | 'reject' | 'feature', rejection_reason?: RejectionReason, rejection_note?: string | null }) =>
      http<{ done: ModerationOutcome[], skipped: { id: string, error: string }[] }>('/reviews/bulk', { method: 'POST', body }),
    reply: (id: string, body: { body: string, locale?: string | null }) => http<{ emailed: boolean }>(`/reviews/${id}/reply`, { method: 'PUT', body }),
    deleteReply: (id: string) => http(`/reviews/${id}/reply`, { method: 'DELETE' }),
    photo: (id: string, mediaId: string, body: { status?: 'approved' | 'rejected', alt?: string, reusable?: boolean, guest_agreed?: boolean }) =>
      http<{ changed: boolean }>(`/reviews/${id}/media/${mediaId}`, { method: 'PATCH', body }),
    create: (body: ManualReviewInput) => http<{ id: string }>('/reviews', { method: 'POST', body }),
    remove: (id: string) => http(`/reviews/${id}`, { method: 'DELETE' }),
    reports: (query: { status?: string, page?: number }) => http<{ items: AdminReport[], total: number }>('/review-reports', { query }),
    handleReport: (id: string, body: { status: 'dismissed' | 'actioned', note?: string | null, rejection_reason?: RejectionReason }) =>
      http(`/review-reports/${id}`, { method: 'PATCH', body }),
    requests: (query: { status?: string, q?: string, page?: number }) => http<{ items: AdminReviewRequest[], total: number }>('/review-requests', { query }),
    resend: (id: string) => http(`/review-requests/${id}/resend`, { method: 'POST' }),
    requestForBooking: (bookingId: string, email?: string | null) =>
      http<{ request_id: string }>(`/bookings/${bookingId}/review-request`, { method: 'POST', body: { email: email || null } }),
    suppressions: (query: { q?: string, page?: number }) => http<{ items: { email: string, reason: string, created_at: string }[], total: number }>('/review-suppressions', { query }),
    removeSuppression: (email: string) => http(`/review-suppressions/${encodeURIComponent(email)}`, { method: 'DELETE', body: { person_asked: true } }),
    alerts: () => http<{ enabled: boolean }>('/reviews/alerts'),
    setAlerts: (enabled: boolean) => http<{ enabled: boolean }>('/reviews/alerts', { method: 'PUT', body: { enabled } }),
    settings: () => http<ReviewSettingsResponse>('/settings/reviews'),
    saveSettings: (body: Record<string, unknown>) => http<ReviewSettingsResponse>('/settings/reviews', { method: 'PUT', body }),
  }
}
