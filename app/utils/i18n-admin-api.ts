

/** A language as the admin sees it (`GET /v1/admin/locales`). */
export interface AdminLocale {
  code: string
  name: string
  native_name: string
  is_rtl: boolean
  is_default: boolean
  /** Editable in the admin (translation tabs). */
  is_active: boolean
  /** Served on the public site. */
  is_public: boolean
  /** Content shows only once complete and published in that language. */
  strict: boolean
  fallback_code: string | null
  hreflang: string
  intl_locale: string
  sort_order: number
  launched_at: string | null
  launched_by: string | null
  /** Taken off the site after a launch (its URLs redirect). */
  withdrawn: boolean
}

export interface MissingField { path: string, label: string }

/** One language of an entity (`GET /v1/admin/i18n/{entity}/{id}/status`). */
export interface LocaleStatus {
  locale: string
  strict: boolean
  is_default: boolean
  published: boolean
  published_at: string | null
  /** The default language changed after this translation was published ("fr modifié"). */
  source_changed: boolean
  complete: boolean
  missing: MissingField[]
  warnings: MissingField[]
  identical: MissingField[]
}

export type I18nEntity = 'product' | 'page' | 'category'

export interface LaunchCheck { key: string, blocking: boolean, ok: boolean, items: Record<string, unknown>[] }
export interface PreviewLink { id: string, locale: string, label: string | null, expires_at: string, revoked_at: string | null, created_at: string, last_used_at: string | null, created_by: string | null, active: boolean }

export type TranslationState = 'missing' | 'incomplete' | 'complete_unpublished' | 'source_changed' | 'identical' | 'ok'
export const TRANSLATION_GROUPS = ['accommodation', 'activity', 'package', 'extra', 'page', 'product_category', 'shop_product', 'shop_category'] as const
export type TranslationGroup = typeof TRANSLATION_GROUPS[number]

export interface TranslationCell { published: number, complete: number, total: number, drafts: number, source_changed: number, seo_warnings: number }
export interface TranslationSummary {
  locales: { code: string, native_name: string, strict: boolean, is_public: boolean }[]
  groups: { group: TranslationGroup, locales: Record<string, TranslationCell> }[]
}
export interface TranslationRow {
  group: TranslationGroup
  entity: I18nEntity
  id: string
  name: string
  live: boolean
  locale: string
  strict: boolean
  published: boolean
  complete: boolean
  state: TranslationState
  missing: MissingField[]
  identical: MissingField[]
  warnings: number
  source_changed: boolean
  updated_at: string
}
export interface TranslationQuery {
  locale?: string
  type?: string
  state?: string
  live?: boolean
  q?: string
  sort?: string
  page?: number
  per_page?: number
}

export interface EmailTemplateRow { code: string, is_active: boolean, staff: boolean, subject: string | null, locales: Record<string, boolean> }
export interface EmailTranslation { subject: string, body_html: string, body_text: string, updated_at: string | null, complete: boolean, sent_in: string | null }
export interface EmailTemplateDetail { code: string, is_active: boolean, staff: boolean, variables: string[], default_locale: string, translations: Record<string, EmailTranslation> }

/** Languages, launch, preview links and the Traductions screen (`/v1/admin/locales`, `/translations`, `/i18n`). */
export function i18nAdminApi(http: ReturnType<typeof $fetch.create>) {
  return {
    locales: {
      list: () => http<{ data: AdminLocale[] }>('/locales'),
      patch: (code: string, body: Partial<Pick<AdminLocale, 'is_active' | 'fallback_code' | 'sort_order' | 'intl_locale' | 'hreflang'>> & { publish_mode?: 'fallback' | 'strict' }) =>
        http<{ data: AdminLocale[] }>(`/locales/${code}`, { method: 'PATCH', body }),
      checklist: (code: string) => http<{ data: { ready: boolean, checks: LaunchCheck[] } }>(`/locales/${code}/launch-checklist`),
      launch: (code: string) => http<{ data: AdminLocale[] }>(`/locales/${code}/launch`, { method: 'POST' }),
      withdraw: (code: string) => http<{ data: AdminLocale[] }>(`/locales/${code}/withdraw`, { method: 'POST' }),
      previewLinks: (code: string) => http<{ data: PreviewLink[] }>(`/locales/${code}/preview-links`),
      createPreviewLink: (code: string, body: { label?: string, days?: number }) =>
        http<{ id: string, token: string, expires_at: string, locale: string }>(`/locales/${code}/preview-links`, { method: 'POST', body }),
      revokePreviewLink: (code: string, id: string) => http(`/locales/${code}/preview-links/${id}`, { method: 'DELETE' }),
    },
    status: (entity: I18nEntity, id: string) => http<{ data: LocaleStatus[] }>(`/i18n/${entity}/${id}/status`),
    publish: (entity: I18nEntity, id: string, code: string) => http<{ data: LocaleStatus[] }>(`/i18n/${entity}/${id}/locales/${code}/publish`, { method: 'POST' }),
    unpublish: (entity: I18nEntity, id: string, code: string) => http<{ data: LocaleStatus[] }>(`/i18n/${entity}/${id}/locales/${code}/unpublish`, { method: 'POST' }),
    markReviewed: (entity: I18nEntity, id: string, code: string) => http<{ data: LocaleStatus[] }>(`/i18n/${entity}/${id}/locales/${code}/mark-reviewed`, { method: 'POST' }),
    emails: {
      list: () => http<{ data: EmailTemplateRow[], locales: string[], default_locale: string }>('/emails'),
      get: (code: string) => http<EmailTemplateDetail>(`/emails/${code}`),
      save: (code: string, locale: string, body: { subject: string, body_html: string, body_text: string }) =>
        http<EmailTemplateDetail>(`/emails/${code}/translations/${locale}`, { method: 'PUT', body }),
      preview: (code: string, locale: string) => http<{ subject: string, html: string, text: string, locale_used: string | null }>(`/emails/${code}/translations/${locale}/preview`),
      test: (code: string, locale: string, to?: string) => http<{ sent_to: string }>(`/emails/${code}/translations/${locale}/test`, { method: 'POST', body: { to } }),
    },
    translations: {
      summary: () => http<{ data: TranslationSummary }>('/translations/summary'),
      missing: (query: TranslationQuery) => http<{ data: TranslationRow[], total: number, page: number, per_page: number }>('/translations/missing', { query }),
      publishComplete: (body: { locale: string, type: string, ids?: string[] }) =>
        http<{ published: { id: string, name: string }[], failed: { id: string, name: string, error: string }[] }>('/translations/publish-complete', { method: 'POST', body }),
    },
  }
}

/** The admin page of an entity, opened on a language tab with a field focused. */
export function editorLink(row: Pick<TranslationRow, 'group' | 'id'>, locale?: string, focus?: string): string {
  const base: Record<TranslationGroup, string> = {
    accommodation: `/admin/catalog/stays/${row.id}`,
    activity: `/admin/catalog/activities/${row.id}`,
    package: `/admin/catalog/packages/${row.id}`,
    extra: `/admin/catalog/extras/${row.id}`,
    page: `/admin/pages/${row.id}/builder`,
    product_category: `/admin/catalog/categories/${row.id}`,
    shop_product: `/admin/shop/products/${row.id}`,
    shop_category: `/admin/shop/categories/${row.id}`,
  }
  const q = new URLSearchParams()
  if (locale) q.set('locale', locale)
  if (focus) q.set('focus', focus)
  const s = q.toString()
  return `${base[row.group]}${s ? `?${s}` : ''}`
}
