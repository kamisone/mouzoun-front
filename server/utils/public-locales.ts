import type { H3Event } from 'h3'

/** A language the public site serves (`GET /v1/locales`). */
export interface PublicLocale {
  code: string
  native_name: string
  hreflang: string
  intl_locale: string
  is_rtl: boolean
  is_default: boolean
  sort_order: number
  fallback_code: string | null
}

export interface LocaleState {
  /** Public languages, in display order. Empty until the API answered once. */
  locales: PublicLocale[]
  /** `code → fallback_code` of every active language (UI strings missing at runtime). */
  fallbacks: Record<string, string | null>
  /** Launched then taken off the site: their URLs answer 302 to the default language. */
  withdrawn: string[]
  loaded: boolean
}

/**
 * The public languages, from the API, kept in this process and re-read at most every 15 seconds,
 * so launching or withdrawing a language needs no deploy. When the API cannot be reached, the
 * last copy keeps serving; before any copy, nothing is gated (`loaded: false`).
 */
const CHECK_EVERY_MS = 15_000
const state: LocaleState & { checkedAt: number, loading: Promise<void> | null, warned: boolean } = {
  locales: [],
  fallbacks: {},
  withdrawn: [],
  loaded: false,
  checkedAt: 0,
  loading: null,
  warned: false,
}

async function refresh(event?: H3Event) {
  state.checkedAt = Date.now()
  const base = String(useRuntimeConfig(event).apiInternalBase).replace(/\/$/, '')
  try {
    const res = await $fetch<{ data: PublicLocale[], fallbacks?: Record<string, string | null>, withdrawn?: string[] }>(`${base}/v1/locales`, { timeout: 2000 })
    state.withdrawn = res.withdrawn ?? []
    state.locales = [...res.data].sort((a, b) => a.sort_order - b.sort_order)
    state.fallbacks = res.fallbacks ?? Object.fromEntries(res.data.map(l => [l.code, l.fallback_code]))
    state.loaded = true
    state.warned = false
  }
  catch (error) {
    if (!state.warned) {
      console.warn('[i18n] public languages unavailable, serving the last copy:', (error as Error).message)
      state.warned = true
    }
  }
}

export async function publicLocales(event?: H3Event): Promise<LocaleState> {
  if (Date.now() - state.checkedAt >= CHECK_EVERY_MS && !state.loading) {
    state.loading = refresh(event).finally(() => { state.loading = null })
  }
  if (!state.loaded && state.loading) await state.loading
  return { locales: state.locales, fallbacks: state.fallbacks, withdrawn: state.withdrawn, loaded: state.loaded }
}

/** Tests: forget the cached list. */
export function resetPublicLocales() {
  Object.assign(state, { locales: [], fallbacks: {}, withdrawn: [], loaded: false, checkedAt: 0, loading: null, warned: false })
  previews.clear()
}

/**
 * Best public language for an `Accept-Language` header: highest `q` first, exact code or
 * hreflang, then the primary subtag (`de-AT` → `de`). `null`: no match.
 */
export function negotiateLocale(header: string | undefined | null, locales: Pick<PublicLocale, 'code' | 'hreflang'>[]): string | null {
  if (!header) return null
  const wanted = header
    .split(',')
    .map((part, i) => {
      const [tag = '', ...params] = part.trim().split(';')
      const q = params.map(p => p.trim()).find(p => p.startsWith('q='))
      return { tag: tag.trim().toLowerCase(), q: q ? Number(q.slice(2)) : 1, i }
    })
    .filter(w => w.tag && w.tag !== '*' && Number.isFinite(w.q) && w.q > 0)
    .sort((a, b) => b.q - a.q || a.i - b.i)
  for (const w of wanted) {
    const exact = locales.find(l => l.code === w.tag || l.hreflang.toLowerCase() === w.tag)
    if (exact) return exact.code
    const primary = w.tag.split('-')[0]
    const loose = locales.find(l => l.code === primary || l.hreflang.toLowerCase().split('-')[0] === primary)
    if (loose) return loose.code
  }
  return null
}

// ---- Preview links -------------------------------------------------------------------------------

/** Cookie holding a language preview token (read by the browser plugin: not HttpOnly). */
export const PREVIEW_COOKIE = 'mz-locale-preview'
/** Query parameter of a preview link (`/de?mz_preview=…`). */
export const PREVIEW_PARAM = 'mz_preview'

const previews = new Map<string, { locale: string | null, until: number }>()
const PREVIEW_CHECK_MS = 30_000

/**
 * The language a preview token opens (`GET /v1/locales/preview/{token}`), `null` when invalid,
 * expired or revoked. Answers are kept 30 seconds in this process.
 */
export async function previewLocale(event: H3Event, token: string): Promise<string | null> {
  if (!/^[0-9a-f]{16,128}$/i.test(token)) return null
  const hit = previews.get(token)
  if (hit && hit.until > Date.now()) return hit.locale
  const base = String(useRuntimeConfig(event).apiInternalBase).replace(/\/$/, '')
  const locale = await $fetch<{ locale: string }>(`${base}/v1/locales/preview/${token}`, { timeout: 2000 })
    .then(r => r.locale)
    .catch(() => null)
  if (previews.size > 500) previews.clear()
  previews.set(token, { locale, until: Date.now() + PREVIEW_CHECK_MS })
  return locale
}
