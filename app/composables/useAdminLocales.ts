import type { AdminLocale } from '~/utils/i18n-admin-api'

/**
 * The languages of the back office's translation tabs: the **active** ones (`locales.is_active`),
 * default first then in their order, from the API (one request per session, refreshed by the
 * Langues screen). Until the list arrives, and in tests, the interface's own languages stand in.
 */
export function useAdminLocales() {
  const state = useState<AdminLocale[] | null>('admin-locales', () => null)
  const { locales: uiLocales } = useI18n()
  const loading = useState<Promise<void> | null>('admin-locales-loading', () => null)

  async function refresh() {
    const api = useAdminApi()
    state.value = (await api.i18n.locales.list()).data
  }
  if (import.meta.client && state.value === null && !loading.value) {
    loading.value = refresh().catch(() => {}).finally(() => { loading.value = null })
  }

  const all = computed<AdminLocale[]>(() => state.value ?? uiLocales.value.map((l, i) => ({
    code: l.code,
    name: l.name ?? l.code,
    native_name: l.name ?? l.code,
    is_rtl: l.dir === 'rtl',
    is_default: l.code === 'fr',
    is_active: true,
    is_public: true,
    strict: false,
    fallback_code: null,
    hreflang: l.code,
    intl_locale: l.language ?? l.code,
    sort_order: i,
    launched_at: null,
    launched_by: null,
    withdrawn: false,
  })))
  /** Editable languages, default first. */
  const active = computed(() => [...all.value.filter(l => l.is_active)].sort((a, b) => Number(b.is_default) - Number(a.is_default) || a.sort_order - b.sort_order))
  const codes = computed(() => active.value.map(l => l.code))
  const defaultCode = computed(() => active.value.find(l => l.is_default)?.code ?? 'fr')
  const byCode = (code: string) => all.value.find(l => l.code === code)
  const dir = (code: string): 'rtl' | 'ltr' => (byCode(code)?.is_rtl ? 'rtl' : 'ltr')
  const isStrict = (code: string) => byCode(code)?.strict ?? false
  /** Waits for the list (editors build their forms from it). */
  async function ensure() {
    if (state.value) return
    if (loading.value) await loading.value
    if (!state.value) await refresh().catch(() => {})
  }
  return { all, active, codes, defaultCode, byCode, dir, isStrict, refresh, ensure }
}
