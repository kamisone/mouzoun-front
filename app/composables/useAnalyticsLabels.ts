import type { Funnel } from '~/utils/analytics-admin-api'

/**
 * Labels of the Statistiques codes: funnel steps, drop-off reasons (analytics codes, then the
 * booking's own availability and error texts, then the raw code), channels, kinds, devices.
 */
export function useAnalyticsLabels() {
  const { t, te } = useI18n()
  const steps = (funnel: Funnel) => [1, 2, 3, 4].map(n => t(`admin.analytics.steps.${funnel}.s${n}`))
  function reason(code: string): string {
    const [base, detail] = code.split(':') as [string, string | undefined]
    if (base === 'payment_failed') return t('admin.analytics.reasons.payment_failed', { code: detail ?? '—' })
    if (te(`admin.analytics.reasons.${base}`)) return t(`admin.analytics.reasons.${base}`)
    if (te(`booking.errors.${base}`)) return t(`booking.errors.${base}`)
    return code
  }
  const reasonHelp = (code: string) => {
    const base = code.split(':')[0]!
    return te(`admin.analytics.reasonHelp.${base}`) ? t(`admin.analytics.reasonHelp.${base}`) : null
  }
  const channel = (c: string) => (te(`admin.analytics.channels.${c}`) ? t(`admin.analytics.channels.${c}`) : c || t('admin.analytics.unknown'))
  const kind = (k: string) => (te(`admin.analytics.kinds.${k}`) ? t(`admin.analytics.kinds.${k}`) : k || t('admin.analytics.unknown'))
  const device = (d: string) => (te(`admin.analytics.devices.${d}`) ? t(`admin.analytics.devices.${d}`) : d || t('admin.analytics.unknown'))
  const weekday = (n: string | number) => t(`admin.analytics.weekdays.d${n}`)
  /** A dimension value in a table, by the dimension. */
  function dimension(groupBy: string, key: string, label?: string): string {
    if (groupBy === 'channel') return channel(key)
    if (groupBy === 'item_kind') return kind(key)
    if (groupBy === 'device') return device(key)
    if (groupBy === 'locale') return key ? key.toUpperCase() : t('admin.analytics.unknown')
    return label || key || t('admin.analytics.unknown')
  }
  /** "1 min 30 s" from seconds. */
  function duration(seconds: number | null | undefined): string {
    if (seconds == null) return '—'
    const s = Math.round(seconds)
    if (s < 60) return t('admin.analytics.seconds', { n: s })
    const h = Math.floor(s / 3600)
    const m = Math.floor((s % 3600) / 60)
    return h ? t('admin.analytics.hoursMinutes', { h, m }) : t('admin.analytics.minutesSeconds', { m, s: s % 60 })
  }
  return { steps, reason, reasonHelp, channel, kind, device, weekday, dimension, duration }
}
