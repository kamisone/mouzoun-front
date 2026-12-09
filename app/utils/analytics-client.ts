import type { AnalyticsEventName, AnalyticsEvents } from '~/utils/analytics-events'
import type { StoredConsent } from '~/utils/consent'

/**
 * First-party audience measurement, browser side (docs/analytics/README.md). Events are queued in
 * memory and sent in batches to the API (`/v1/collect`): every 5 s, when the page is hidden and
 * on `pagehide`, with `sendBeacon` (else `fetch` keepalive, one retry). Never blocks a page.
 *
 * Level per event, from the cookie choice: B (full measurement accepted, no GPC/DNT) with the
 * random `mz_vid` cookie (13 months, never extended) and `mz_sid` (session storage); A
 * (anonymous, nothing on the device) otherwise; nothing when the anonymous measurement was
 * switched off, on `mz_noanalytics`, in the back office, or when measurement is disabled.
 * The server checks the level again.
 */
export interface AnalyticsConfig {
  enabled: boolean
  exempt_mode: boolean
  session_timeout_minutes: number
  /** Optional Google tags (loaded only after consent: utils/google-tags.ts). */
  ga4_measurement_id?: string | null
  google_ads_conversion?: string | null
}

export interface TrackerEnv {
  now: () => number
  consent: () => StoredConsent | null
  optOut: () => boolean
  cookie: (name: string) => string | null
  setCookie: (name: string, value: string, maxAgeSeconds: number) => void
  session: { get: () => string | null, set: (v: string) => void }
  page: () => { path: string, route?: string, admin: boolean }
  referrer: () => string
  locale: () => string
  webdriver: () => boolean
  beacon: (body: string) => boolean
  post: (body: string) => Promise<boolean>
  uuid: () => string
}

type Level = 'A' | 'B'
/** `null`: queued before the settings were known, its level is decided when it is sent. */
interface Queued { level: Level | null, event: Record<string, unknown> }

const ENVELOPE = ['funnel', 'item_id', 'item_kind', 'item_category', 'value_minor', 'currency'] as const
export const MAX_EVENTS = 20
export const MAX_BYTES = 15_000
/** 13 months: the visitor id is set once and never extended. */
export const VISITOR_MAX_AGE = 396 * 24 * 3600

/** The camp's calendar day: a session never crosses Casablanca midnight. */
export function campDay(t: number): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Casablanca' }).format(t)
}

export class Tracker {
  config: AnalyticsConfig | null = null
  queue: Queued[] = []
  started = false
  private landed = false
  private retry: string[] = []

  constructor(private env: TrackerEnv) {}

  /** The level for the next event, or null when nothing may be measured. */
  level(): Level | null {
    const c = this.config
    if (!c?.enabled || this.env.page().admin || this.env.cookie('mz_noanalytics') === '1') return null
    const consent = this.env.consent()
    if (consent && !consent.anonymous) return null
    if (consent?.analytics && !this.env.optOut()) return 'B'
    return c.exempt_mode ? 'A' : null
  }

  track<N extends AnalyticsEventName>(name: N, props: AnalyticsEvents[N]) {
    // Before the settings are known, events wait (the level is decided when they are sent).
    const level = this.config ? this.level() : null
    if (this.config && !level) return
    const page = this.env.page()
    const event: Record<string, unknown> = { name, t: this.env.now(), path: page.path, route_name: page.route }
    const rest: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(props as Record<string, unknown>)) {
      if (v === undefined || v === null) continue
      if ((ENVELOPE as readonly string[]).includes(k)) event[k] = v
      else rest[k] = v
    }
    event.props = rest
    if (name === 'page_view' && !this.landed) {
      this.landed = true
      const ref = this.env.referrer()
      if (ref) event.referrer = ref
    }
    this.queue.push({ level, event })
    if (this.started && this.queue.length >= MAX_EVENTS) this.flush()
  }

  /** Session id, renewed after the idle timeout, at Casablanca midnight and on a new campaign. */
  private sid(now: number): string {
    const campaign = new URLSearchParams(this.env.page().path.split('?')[1] ?? '').get('utm_campaign') ?? ''
    const timeout = (this.config?.session_timeout_minutes ?? 30) * 60_000
    let s: { id: string, last: number, day: string, campaign: string } | null = null
    try {
      s = JSON.parse(this.env.session.get() ?? 'null')
    }
    catch { /* new session */ }
    const fresh = !s || now - s.last > timeout || s.day !== campDay(now) || (campaign !== '' && campaign !== s.campaign)
    const next = { id: fresh ? this.env.uuid() : s!.id, last: now, day: campDay(now), campaign: campaign || s?.campaign || '' }
    this.env.session.set(JSON.stringify(next))
    return next.id
  }

  /** Sends what is queued; `null` level since queueing (consent withdrawn): dropped. */
  flush() {
    if (!this.started || !this.config) return
    for (const body of this.retry.splice(0)) void this.env.post(body)
    const allowed = this.level()
    // Events queued at Level B stay B only while the full measurement is still allowed; those
    // queued before the settings arrived (the landing page view) take today's level.
    const queued = this.queue.splice(0).map(q => ({ ...q, level: allowed === null ? null : (q.level ?? allowed) === 'B' && allowed === 'B' ? 'B' as const : 'A' as const }))
    for (const level of ['A', 'B'] as const) {
      const events = queued.filter(q => q.level === level).map(q => q.event)
      for (let i = 0; i < events.length; i += MAX_EVENTS) this.send(level, events.slice(i, i + MAX_EVENTS))
    }
  }

  private send(level: Level, events: Record<string, unknown>[]) {
    const now = this.env.now()
    const batch: Record<string, unknown> = { level, locale: this.env.locale(), sent_at: now, webdriver: this.env.webdriver(), events }
    if (level === 'B') {
      if (!this.env.cookie('mz_vid')) this.env.setCookie('mz_vid', this.env.uuid(), VISITOR_MAX_AGE)
      batch.sid = this.sid(now)
    }
    const body = JSON.stringify(batch)
    if (body.length > MAX_BYTES && events.length > 1) {
      const half = Math.ceil(events.length / 2)
      this.send(level, events.slice(0, half))
      this.send(level, events.slice(half))
      return
    }
    if (body.length > MAX_BYTES) return
    if (!this.env.beacon(body)) {
      void this.env.post(body).then((ok) => {
        if (!ok) this.retry.push(body) // one retry, with the next flush; then dropped
      })
    }
  }

  /**
   * The visitor's context for a checkout request (the server records the conversion). What is
   * queued is sent first: the conversion reads the session's source and bot flag from it.
   */
  checkout(): { level: Level, sid?: string, locale: string } | undefined {
    const level = this.config ? this.level() : null
    if (!level) return undefined
    this.flush()
    if (level === 'B') {
      if (!this.env.cookie('mz_vid')) this.env.setCookie('mz_vid', this.env.uuid(), VISITOR_MAX_AGE)
      return { level, sid: this.sid(this.env.now()), locale: this.env.locale() }
    }
    return { level, locale: this.env.locale() }
  }
}

/** The stay facts shared by the booking funnel events (no dates of birth, no names). */
export function bookingContext(
  c: { arrival?: string | null, departure?: string | null, adults: number, children?: number, ratePlan?: string | null },
  now = Date.now(),
): import('~/utils/analytics-events').BookingContext {
  // Without `children`, only the party size is known (a quote counts guests by category).
  const out: import('~/utils/analytics-events').BookingContext = c.children === undefined
    ? { party_size: c.adults }
    : { party_size: c.adults + c.children, party_adults: c.adults, party_children: c.children }
  if (c.ratePlan) out.rate_plan_code = c.ratePlan
  const day = (s: string) => Date.parse(`${s}T00:00:00Z`)
  if (c.arrival && !Number.isNaN(day(c.arrival))) {
    const arrival = day(c.arrival)
    out.arrival_date = c.arrival
    out.arrival_weekday = ((new Date(arrival).getUTCDay() + 6) % 7) + 1
    out.lead_time_days = Math.max(0, Math.round((arrival - day(campDay(now))) / 86_400_000))
    if (c.departure && !Number.isNaN(day(c.departure))) out.nights = Math.max(0, Math.round((day(c.departure) - arrival) / 86_400_000))
  }
  return out
}

/** The trip's main item (first stay, activity or package) and its facts, from a quote. */
export function tripContext(quote: { items: { kind: string, product_id: string, arrival: string | null, departure: string | null, guests: { count: number }[], parent_index: number | null }[], rate_plan: { code: string } | null } | null | undefined) {
  const main = quote?.items.find(i => i.kind !== 'extra' && i.parent_index === null)
  if (!main) return {}
  return {
    item_id: main.product_id,
    item_kind: main.kind as 'accommodation' | 'activity' | 'package',
    ...bookingContext({
      arrival: main.arrival,
      departure: main.kind === 'accommodation' ? main.departure : null,
      adults: main.guests.reduce((n, g) => n + g.count, 0),
      ratePlan: quote?.rate_plan?.code,
    }),
  }
}

/** Which contact click a link is (WhatsApp, phone, email, directions), if any. */
export function contactLink(href: string): 'whatsapp_click' | 'phone_click' | 'email_click' | 'map_directions_click' | null {
  const h = href.trim().toLowerCase()
  if (h.startsWith('tel:')) return 'phone_click'
  if (h.startsWith('mailto:')) return 'email_click'
  if (h.startsWith('whatsapp:') || /^https?:\/\/(wa\.me|api\.whatsapp\.com|chat\.whatsapp\.com)\//.test(h)) return 'whatsapp_click'
  if (/^https?:\/\/(www\.)?google\.[a-z.]+\/maps\/dir|^https?:\/\/maps\.(google\.[a-z.]+|apple\.com)\/.*(daddr|dir)|^https?:\/\/(www\.)?waze\.com\//.test(h)) return 'map_directions_click'
  return null
}
