/**
 * Admin › Statistiques endpoints (`/v1/admin/analytics/...`), declared through
 * `useAdminApi().analytics`. Shapes follow back/src/services/analytics/report.rs.
 */

/** A protected count: `"<5"` for a cell under 5 sessions (country and campaign breakdowns). */
export type Masked = number | '<5'

export type Funnel = 'booking' | 'shop'
export type FunnelMode = 'closed' | 'open'

/** Every report parameter (all optional; the API fills the last 30 days). */
export interface AnalyticsQuery {
  from?: string
  to?: string
  compare?: 'previous_period' | 'previous_year'
  funnel?: Funnel
  item_kind?: string
  item_id?: string
  category?: string
  channel?: string
  source?: string
  medium?: string
  campaign?: string
  device?: string
  country?: string
  locale?: string
  level?: 'all' | 'B'
  group_by?: string
  mode?: FunnelMode
  step?: number
  sort?: string
  dir?: 'asc' | 'desc'
  arrival_from?: string
  arrival_to?: string
  interval?: 'day' | 'week'
}

export interface Kpis {
  sessions: number
  visitors: number
  page_views: number
  bounce_rate: number | null
  avg_duration_seconds: number
  level_b_share: number | null
  booking_conversion: number | null
  bookings_paid: number
  booking_requests: number
  booking_revenue_minor: number
  booking_avg_minor: number | null
  shop_conversion: number | null
  orders: number
  shop_revenue_minor: number
  shop_avg_minor: number | null
}

export interface Coverage { database: number, measured: number, share: number | null }

export interface SeriesPoint { date: string, sessions: number, step1: number, step2: number, step3: number, step4: number }

export interface Overview {
  from: string
  to: string
  kpis: Kpis
  previous: Kpis | null
  coverage: { bookings: Coverage, orders: Coverage }
  interval: 'day' | 'week'
  series: SeriesPoint[]
  top_channels: { key: string, sessions: number }[]
  top_landing: { key: string, sessions: number }[]
  top_products: { item_id: string, name: string, kind: string, bookings: number, revenue_minor: number }[]
  notes: { bot_sessions_excluded: number, internal_sessions_excluded: number, last_rollup: string | null }
}

export interface FunnelStep {
  step: number
  count: number
  rate_step: number | null
  rate_overall: number | null
  dropoff: number | null
  dropoff_rate: number | null
}

export interface FunnelGroup {
  key: string
  label: string
  steps: Masked[]
  rate_overall: number | null
  rates: (number | null)[]
  paid: Masked
  requests: Masked
  value_minor: Masked
  low: boolean
}

export interface FunnelReport {
  from: string
  to: string
  funnel: Funnel
  mode: FunnelMode
  steps: FunnelStep[]
  previous: FunnelStep[] | null
  split: { paid: number, requests: number }
  value_minor: number
  cart_abandonment: number | null
  group_by: string
  groups: FunnelGroup[]
  medians: { seconds_1_2: number | null, seconds_2_3: number | null, seconds_3_4: number | null, date_searches: number | null }
}

export interface DropoffReport {
  from: string
  to: string
  funnel: Funnel
  step: number
  reached: number
  dropped: number
  reasons: { reason: string, count: number, share: number | null }[]
}

export interface Distribution { key: string, searches: number, bookings: number }

export interface DemandReport {
  arrival_from: string
  arrival_to: string
  calendar: { date: string, searches: number, unavailable: number, bookings: number }[]
  table: {
    arrival_date: string
    nights: number
    party_size: number
    searches: number
    available: number
    unavailable: number
    reasons: Record<string, number>
    bookings: number
  }[]
  lead_time: Distribution[]
  nights: Distribution[]
  party_size: Distribution[]
  weekday: Distribution[]
}

export interface ProductRow {
  item_id: string
  name: string
  kind: string
  deleted: boolean
  views: number
  step2: number
  checkouts: number
  paid: number
  requests: number
  conversion: number | null
  revenue_minor: number
  avg_nights: number | null
  avg_party: number | null
  price_from_minor: number | null
}

export interface ProductsReport { from: string, to: string, funnel: Funnel, sort: string, rows: ProductRow[] }

export interface TrafficRow {
  key: string
  sessions: Masked
  visitors: Masked
  page_views: Masked
  bounce_rate: number | null
  avg_duration_seconds: number | null
  booking_conversion: number | null
  bookings: Masked
  booking_revenue_minor: Masked
  orders: Masked
  order_revenue_minor: Masked
}

export interface TrafficReport { from: string, to: string, group_by: string, rows: TrafficRow[] }

export interface Live {
  visitors: number
  pages: [string, number][]
  steps: Record<Funnel, [number, number, number, number]>
  window_minutes: number
}

export interface HomeTiles {
  from: string
  to: string
  bookings_paid: number
  booking_conversion: number | null
  booking_conversion_previous: number | null
  top_dropoff: { step: number, reason: string, count: number } | null
}

export interface ChannelRule { match: string, path?: string, channel: string }

export interface AnalyticsSettingsValues {
  'analytics.enabled'?: boolean
  'analytics.exempt_mode'?: boolean
  'analytics.raw_retention_months'?: number
  'analytics.aggregate_retention_months'?: number
  'analytics.session_timeout_minutes'?: number
  'analytics.exclude_admins'?: boolean
  'analytics.ga4_measurement_id'?: string
  'analytics.google_ads_conversion'?: string
  'analytics.channel_rules'?: ChannelRule[]
}

export interface AnalyticsSettings {
  values: AnalyticsSettingsValues
  maxima: { raw_retention_months: number, aggregate_retention_months: number }
  checks: {
    banner_has_analytics: boolean
    cookie_policy_lists_cookies: boolean
    salt_rotated_at: string | null
    salt_fresh: boolean
    last_rollup: string | null
    stream_lag: number | null
    today: Record<string, number>
    country_database: boolean
  }
}

export const CHANNELS = ['direct', 'organic_search', 'paid_search', 'social', 'paid_social', 'email', 'referral', 'ota', 'maps', 'qr', 'other'] as const

/** Query values the API accepts (empty ones dropped). */
export function analyticsParams(q: AnalyticsQuery): Record<string, string | number> {
  const out: Record<string, string | number> = {}
  for (const [k, v] of Object.entries(q)) {
    if (v !== undefined && v !== null && v !== '' && !(k === 'level' && v === 'all')) out[k] = v as string | number
  }
  return out
}

export function analyticsAdminApi(http: ReturnType<typeof $fetch.create>) {
  const get = <T>(path: string, q: AnalyticsQuery = {}) => http<T>(`/analytics/${path}`, { query: analyticsParams(q) })
  return {
    overview: (q: AnalyticsQuery) => get<Overview>('overview', q),
    funnel: (q: AnalyticsQuery) => get<FunnelReport>('funnel', q),
    dropoff: (q: AnalyticsQuery) => get<DropoffReport>('dropoff', q),
    demand: (q: AnalyticsQuery) => get<DemandReport>('demand', q),
    products: (q: AnalyticsQuery) => get<ProductsReport>('products', q),
    traffic: (q: AnalyticsQuery) => get<TrafficReport>('traffic', q),
    realtime: () => get<Live>('realtime'),
    home: () => get<HomeTiles>('home'),
    settings: () => http<AnalyticsSettings>('/analytics/settings'),
    saveSettings: (values: AnalyticsSettingsValues) => http<AnalyticsSettings>('/analytics/settings', { method: 'PUT', body: values as Record<string, unknown> }),
  }
}
