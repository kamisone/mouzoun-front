import { shopAdminApi } from '~/utils/shop-admin-api'
import { catalogAdminApi } from '~/utils/catalog-admin-api'
import { seoAdminApi } from '~/utils/seo-admin-api'
import { i18nAdminApi } from '~/utils/i18n-admin-api'
import { mediaAdminApi } from '~/utils/media-admin-api'
import { reviewsAdminApi } from '~/utils/reviews-admin-api'
import { analyticsAdminApi } from '~/utils/analytics-admin-api'
import type { LegalEntityForm, LegalEntityResponse } from '~/utils/legal-entity'
import type { Media, MediaKind, MediaVisibility, Paginated, User } from '~/utils/types'
import type { PaymentOption, RegisterGuest, TripItem, TripQuote } from '~/utils/booking-types'
import type { AdminGallery, BlockDraft, BuilderTree, FieldError, LookupOption, PageSummary, PageText, PublishCheck, RevisionSummary, SectionType, SharedSummary } from '~/utils/page-types'
import type { AccountsReport, AdminBookingRow, GoLiveChecklist, MfaStatus, AdminBookingView, AdminTask, CrmCustomer, CrmCustomerRow, ScannedTicket, TodayDashboard } from '~/utils/admin-types'

/**
 * Typed client of the back-office API (`/v1/admin/...`): every admin endpoint is declared here,
 * nowhere else. Authentication is the HttpOnly session cookie (sent with `credentials: 'include'`);
 * an expired session sends the user back to the login page.
 */
export function useAdminApi() {
  const user = useState<User | null>('auth-user', () => null)

  const http = $fetch.create({
    baseURL: `${useRuntimeConfig().public.apiBase}/v1/admin`,
    credentials: 'include',
    async onResponseError({ response }) {
      if (response.status === 401) {
        user.value = null
        await navigateTo('/admin/login')
      }
    },
  })

  return {
    /** Farm shop back office (`/v1/admin/shop/...`). */
    shop: shopAdminApi(http),
    /** Stays, activities, packages and extras (`/v1/admin/catalog/...`). */
    catalog: catalogAdminApi(http),
    /** Redirects, 404 log, sitemap and URL tester (`/v1/admin/seo/...`). */
    seo: seoAdminApi(http),
    /** Languages (Langues), translation status, per-language publication, Traductions. */
    i18n: i18nAdminApi(http),
    /** The Médiathèque: browsing, detail, folders, tags, uses, trash, replacements. */
    library: mediaAdminApi(http),
    /** Avis clients: moderation, replies, photos, reports, requests, suppressions, settings. */
    reviews: reviewsAdminApi(http),
    /** Statistiques: reports, live counters, CSV exports, settings (`/v1/admin/analytics/...`). */
    analytics: analyticsAdminApi(http),
    /** Machine translation of admin content: the source locale's fields → every other locale. */
    translations: {
      generate: (body: { fields: Record<string, string>, html?: string[], source_locale?: string, targets?: string[] }) =>
        http<import('~/utils/translate-generate').TranslationOutcome>('/translations/generate', { method: 'POST', body }),
    },
    /** Absolute URL of a printable / CSV admin endpoint (opened in a new tab with the session cookie). */
    url: (path: string) => `${useRuntimeConfig().public.apiBase}/v1/admin${path}`,
    dashboard: () => http<TodayDashboard>('/dashboard/today'),
    quote: (body: { items: TripItem[], rate_plan_id?: string | null, promo_code?: string | null, locale?: string }) =>
      http<{ quote: TripQuote }>('/quote', { method: 'POST', body }),
    customers: (q: string) => http<{ id: string, first_name: string, last_name: string | null, email: string | null, phone: string | null, country_code: string | null, bookings: number }[]>('/customers', { query: { q } }),
    /** The signed-in staff member's own two-factor sign-in (TOTP). */
    mfa: {
      status: () => http<MfaStatus>('/account/2fa'),
      setup: () => http<{ secret: string, otpauth_uri: string }>('/account/2fa/setup', { method: 'POST' }),
      enable: (code: string) => http<MfaStatus>('/account/2fa/enable', { method: 'POST', body: { code } }),
      disable: (code: string) => http<MfaStatus>('/account/2fa/disable', { method: 'POST', body: { code } }),
    },
    goLive: {
      checklist: () => http<GoLiveChecklist>('/booking/go-live'),
      setEnabled: (enabled: boolean) => http<GoLiveChecklist>('/booking/enabled', { method: 'PUT', body: { enabled } }),
      /** The owner confirms the review email templates or the reviews policy page were checked. */
      reviewCheck: (item: 'templates' | 'policy', checked: boolean) =>
        http<GoLiveChecklist>('/booking/go-live/review-checks', { method: 'PUT', body: { item, checked } }),
    },
    crm: {
      list: (query: { q?: string, account?: string, page?: number }) =>
        http<{ customers: CrmCustomerRow[], total: number, page: number, per_page: number }>('/crm/customers', { query }),
      get: (id: string) => http<CrmCustomer>(`/crm/customers/${id}`),
      signInLink: (id: string) => http(`/crm/customers/${id}/sign-in-link`, { method: 'POST' }),
      suspend: (id: string) => http(`/crm/customers/${id}/suspend`, { method: 'POST' }),
      reactivate: (id: string) => http(`/crm/customers/${id}/reactivate`, { method: 'POST' }),
      signOutAll: (id: string) => http<{ revoked: number }>(`/crm/customers/${id}/sign-out-all`, { method: 'POST' }),
      merge: (id: string, into: string) => http<{ into: string, bookings: string[] }>(`/crm/customers/${id}/merge`, { method: 'POST', body: { into } }),
      viewAs: (id: string) => http<{ read_only: true, account: Record<string, unknown>, trips: { reference: string, status: string, arrival_date: string | null, departure_date: string | null }[] }>(`/crm/customers/${id}/view-as`),
      export: (id: string) => http<Record<string, unknown>>(`/crm/customers/${id}/export`),
      deletion: (id: string) => http<{ scheduled_for: string }>(`/crm/customers/${id}/deletion`, { method: 'POST' }),
      attachBooking: (bookingId: string, customerId: string) => http(`/crm/bookings/${bookingId}/attach`, { method: 'POST', body: { customer_id: customerId } }),
      report: () => http<AccountsReport>('/crm/reports/accounts'),
    },
    scanTicket: (token: string) => http<ScannedTicket>('/tickets/scan', { method: 'POST', body: { token } }),
    tasks: {
      list: (status = 'open') => http<AdminTask[]>('/tasks', { query: { status } }),
      update: (id: string, status: 'open' | 'done' | 'dismissed') => http(`/tasks/${id}`, { method: 'PATCH', body: { status } }),
    },
    bookings: {
      list: (query: Record<string, string | number | boolean | undefined>) => http<Paginated<AdminBookingRow>>('/bookings', { query }),
      exportUrl: (query: Record<string, string | number | boolean | undefined>) => {
        const params = new URLSearchParams(Object.entries(query).filter(([, v]) => v !== undefined && v !== '').map(([k, v]) => [k, String(v)]))
        return `${useRuntimeConfig().public.apiBase}/v1/admin/bookings/export.csv?${params}`
      },
      get: (id: string) => http<AdminBookingView>(`/bookings/${id}`),
      create: (body: {
        items: TripItem[]
        rate_plan_id?: string | null
        promo_code?: string | null
        customer_id?: string | null
        customer?: { first_name: string, last_name?: string, email?: string, phone?: string, country_code?: string } | null
        source: string
        payment_option: PaymentOption
        locale?: string
        special_requests?: string | null
        skip_guest_emails?: boolean
        price_override?: { total: string, reason: string } | null
        payment?: { provider: string, amount: string, note?: string } | null
        internal_note?: string | null
      }) => http<{ id: string, reference: string, status: string, total_minor: number }>('/bookings', { method: 'POST', body }),
      update: (id: string, body: { estimated_arrival_time?: string | null, special_requests?: string | null, internal_notes?: string | null }) =>
        http<AdminBookingView>(`/bookings/${id}`, { method: 'PATCH', body }),
      accept: (id: string) => http<{ status: string }>(`/bookings/${id}/accept`, { method: 'POST' }),
      decline: (id: string, reason?: string) => http(`/bookings/${id}/decline`, { method: 'POST', body: { reason } }),
      setStatus: (id: string, status: 'checked_in' | 'completed' | 'no_show' | 'confirmed', note?: string) =>
        http(`/bookings/${id}/status`, { method: 'POST', body: { status, note } }),
      cancel: (id: string, body: { reason?: string, refund: 'policy' | 'custom' | 'none', amount?: string }) =>
        http<{ refund_minor: number }>(`/bookings/${id}/cancel`, { method: 'POST', body }),
      cancelItems: (id: string, body: { item_ids: string[], refund: 'policy' | 'custom' | 'none', amount?: string }) =>
        http<{ refund_minor: number }>(`/bookings/${id}/items/cancel`, { method: 'POST', body }),
      note: (id: string, body: string) => http(`/bookings/${id}/notes`, { method: 'POST', body: { body } }),
      recordPayment: (id: string, body: { provider: string, purpose: string, amount: string, note?: string }) =>
        http(`/bookings/${id}/payments`, { method: 'POST', body }),
      refund: (id: string, body: { payment_id: string, amount: string, reason?: string }) => http(`/bookings/${id}/refunds`, { method: 'POST', body }),
      resend: (id: string, email: 'confirmation' | 'payment_link' | 'balance' | 'precheckin' | 'received') =>
        http(`/bookings/${id}/resend`, { method: 'POST', body: { email } }),
      guests: (id: string) => http<{ guests: RegisterGuest[], revealed: boolean }>(`/bookings/${id}/guests`),
    },
    /** Admin › Settings › Legal entity: the seller identity and the mediator (`settings.write`). */
    legalEntity: {
      get: () => http<LegalEntityResponse>('/settings/legal-entity'),
      save: (body: LegalEntityForm) => http<LegalEntityResponse>('/settings/legal-entity', { method: 'PUT', body }),
    },
    pages: {
      list: () => http<{ pages: PageSummary[] }>('/pages'),
      create: (body: { page_type: string, translations: Record<string, PageText> }) => http<{ id: string }>('/pages', { method: 'POST', body }),
      builder: (id: string) => http<BuilderTree>(`/pages/${id}/builder`),
      /** Fixes the type chosen at creation (page, landing, post, legal); the live page follows. */
      changeType: (id: string, pageType: string) => http<{ id: string, page_type: string }>(`/pages/${id}/type`, { method: 'PUT', body: { page_type: pageType } }),
      /** Whole draft; `version` is the draft_version the client edited (409 when stale). */
      save: (id: string, version: number, body: { blocks: BlockDraft[], translations?: Record<string, PageText> }) =>
        http<BuilderTree>(`/pages/${id}/builder`, { method: 'PUT', body, headers: { 'If-Match': `"${version}"` } }),
      addBlock: (id: string, version: number, body: { type?: string, shared_block_id?: string, position?: number }) =>
        http<BuilderTree>(`/pages/${id}/blocks`, { method: 'POST', body, headers: { 'If-Match': `"${version}"` } }),
      duplicateBlock: (blockId: string, version: number) => http<BuilderTree>(`/blocks/${blockId}/duplicate`, { method: 'POST', headers: { 'If-Match': `"${version}"` } }),
      patchBlock: (blockId: string, version: number, body: Partial<Pick<BlockDraft, 'is_visible' | 'active_period' | 'visible_on' | 'hidden_locales'>>) =>
        http<BuilderTree>(`/blocks/${blockId}`, { method: 'PATCH', body, headers: { 'If-Match': `"${version}"` } }),
      deleteBlock: (blockId: string, version: number) => http<BuilderTree>(`/blocks/${blockId}`, { method: 'DELETE', headers: { 'If-Match': `"${version}"` } }),
      publishCheck: (id: string) => http<PublishCheck>(`/pages/${id}/publish-check`),
      /** Tokens a legal page may use (the builder's "Insert company field" picker). */
      legalTokens: () => http<{ tokens: string[] }>('/pages/legal-tokens'),
      /** `locales`: the strict languages (es, de) the new revision is live in (each complete). */
      publish: (id: string, body: { publish_at?: string | null, note?: string | null, locales?: string[] }) => http<{ revision: RevisionSummary }>(`/pages/${id}/publish`, { method: 'POST', body }),
      revisions: (id: string) => http<{ revisions: RevisionSummary[] }>(`/pages/${id}/revisions`),
      restore: (revisionId: string) => http<{ tree: BuilderTree, errors: FieldError[] }>(`/revisions/${revisionId}/restore`, { method: 'POST' }),
      cancel: (revisionId: string) => http<{ revision: RevisionSummary }>(`/revisions/${revisionId}/cancel`, { method: 'POST' }),
      previewToken: (id: string) => http<{ token: string, expires_in: number }>(`/pages/${id}/preview-token`, { method: 'POST' }),
    },
    sectionTypes: () => http<{ types: SectionType[], appearance_schema: SectionType['settings_schema'], can_use_html: boolean, can_publish: boolean }>('/section-types'),
    shared: {
      list: () => http<{ sections: SharedSummary[] }>('/shared-sections'),
      get: (id: string) => http<BlockDraft>(`/shared-sections/${id}`),
      create: (block: BlockDraft) => http<BlockDraft>('/shared-sections', { method: 'POST', body: block }),
      update: (id: string, block: BlockDraft) => http<BlockDraft>(`/shared-sections/${id}`, { method: 'PUT', body: block }),
      remove: (id: string) => http<null>(`/shared-sections/${id}`, { method: 'DELETE' }),
      usages: (id: string) => http<{ usages: { page_id: string, page_title: string | null, block_id: string }[] }>(`/shared-sections/${id}/usages`),
    },
    /** `kinds` (products) and `scope` (categories) come from the schema's `x-kinds` / `x-scope`. */
    lookup: (kind: string, query: { q?: string, ids?: string[], kinds?: string[], scope?: string }) =>
      http<{ options: LookupOption[] }>(`/lookup/${kind}`, { query: { q: query.q || undefined, ids: query.ids?.length ? query.ids.join(',') : undefined, kinds: query.kinds?.length ? query.kinds.join(',') : undefined, scope: query.scope || undefined } }),
    /** Galleries (photo lists) used by the albums of gallery sections. */
    galleries: {
      get: (id: string) => http<AdminGallery>(`/galleries/${id}`),
      create: (body: { name: string, media_ids: string[] }) => http<AdminGallery>('/galleries', { method: 'POST', body }),
      update: (id: string, body: { name?: string, media_ids: string[] }) => http<AdminGallery>(`/galleries/${id}`, { method: 'PUT', body }),
    },
    usages: (refType: string, id: string) => http<{ usages: { page_id: string | null, page_title: string | null, block_id: string, block_type: string, shared: boolean, live: boolean }[] }>(`/usages/${refType}/${id}`),
    media: {
      list: (query: { kind?: MediaKind; page?: number; per_page?: number } = {}) =>
        http<Paginated<Media>>('/media', { query }),
      get: (id: string) => http<Media>(`/media/${id}`),
      remove: (id: string) => http<null>(`/media/${id}`, { method: 'DELETE' }),
      /** Alt text, title and caption per language (an empty string clears a field). */
      texts: (id: string, translations: Record<string, { alt_text?: string, title?: string, caption?: string }>) =>
        http<{ id: string, translations: Record<string, { alt_text: string | null, title: string | null, caption: string | null }> }>(`/media/${id}/texts`, { method: 'PUT', body: { translations } }),
      /**
       * Multipart: the API checks the file and queues it for the media worker (202, `processing`).
       * 409 `duplicate` (with the existing file) unless `allowDuplicate`.
       */
      upload: (file: File, visibility: MediaVisibility, options: { folderId?: string, allowDuplicate?: boolean } = {}) => {
        const body = new FormData()
        body.append('visibility', visibility)
        if (options.folderId) body.append('folder_id', options.folderId)
        if (options.allowDuplicate) body.append('allow_duplicate', 'true')
        body.append('file', file, file.name)
        return http<Media>('/media', { method: 'POST', body })
      },
      /** Statuses of uploads being processed (polled until `ready` or `failed`). */
      statuses: (ids: string[]) => http<Media[]>('/media/status', { query: { ids: ids.join(',') } }),
      /** A failed upload processed again. */
      retry: (id: string) => http<Media>(`/media/${id}/retry`, { method: 'POST' }),
    },
  }
}
