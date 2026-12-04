/** A language the public site serves (API `GET /v1/locales`, via `/api/_mz/locales`). */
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

export interface PublicLocalesState {
  locales: PublicLocale[]
  /** `code → fallback_code` of every active language. */
  fallbacks: Record<string, string | null>
}

/**
 * The public languages, in display order (loaded once by plugins/public-locales.ts and passed
 * from the server render to the browser). Empty when the API could not be reached: callers then
 * keep i18n's own list.
 */
export function usePublicLocales() {
  const state = useState<PublicLocalesState>('public-locales', () => ({ locales: [], fallbacks: {} }))
  const locales = computed(() => state.value.locales)
  const byCode = (code: string) => state.value.locales.find(l => l.code === code)
  return { state, locales, byCode }
}

/** `es → en → fr`: the languages a UI string missing in `code` is taken from. */
export function fallbackChain(code: string, fallbacks: Record<string, string | null>, defaultCode: string): string[] {
  const chain: string[] = []
  let next = fallbacks[code] ?? null
  while (next && next !== code && !chain.includes(next)) {
    chain.push(next)
    next = fallbacks[next] ?? null
  }
  if (code !== defaultCode && !chain.includes(defaultCode)) chain.push(defaultCode)
  return chain
}
