import type { AnalyticsQuery } from '~/utils/analytics-admin-api'

/** Today in the camp's time zone (Africa/Casablanca), `YYYY-MM-DD`. */
export function campToday(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Casablanca', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now)
}

const KEYS: (keyof AnalyticsQuery)[] = ['from', 'to', 'compare', 'item_kind', 'item_id', 'category', 'channel', 'source', 'medium', 'campaign', 'device', 'country', 'locale', 'level', 'group_by', 'mode', 'step', 'sort', 'dir', 'arrival_from', 'arrival_to', 'interval']

/**
 * The Statistiques filters, kept in the URL query (a report can be bookmarked or shared with a
 * colleague): `query` is the current value, `update` merges a change.
 */
export function useAnalyticsQuery() {
  const route = useRoute()
  const router = useRouter()
  const query = computed<AnalyticsQuery>(() => {
    const out: Record<string, string | number> = {}
    for (const k of KEYS) {
      const v = route.query[k]
      if (typeof v === 'string' && v !== '') out[k] = k === 'step' ? Number(v) : v
    }
    return out as AnalyticsQuery
  })
  function update(patch: Partial<AnalyticsQuery>) {
    const next: Record<string, string | undefined> = { ...(route.query as Record<string, string>) }
    for (const [k, v] of Object.entries(patch)) next[k] = v === undefined || v === null || v === '' ? undefined : String(v)
    return router.replace({ query: next })
  }
  function reset() {
    return router.replace({ query: {} })
  }
  return { query, update, reset }
}
