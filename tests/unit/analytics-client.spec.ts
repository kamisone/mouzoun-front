import { describe, expect, it } from 'vitest'
import { MAX_EVENTS, Tracker, type TrackerEnv, VISITOR_MAX_AGE, bookingContext, contactLink, tripContext } from '../../app/utils/analytics-client'
import type { StoredConsent } from '../../app/utils/consent'

const NOW = Date.parse('2026-12-08T10:00:00Z')

function setup(over: Partial<TrackerEnv> = {}, consent: StoredConsent | null = null) {
  const sent: { via: 'beacon' | 'post', body: Record<string, unknown> }[] = []
  const cookies = new Map<string, { value: string, maxAge: number }>()
  let session: string | null = null
  let n = 0
  const state = { consent, now: NOW, path: '/fr/stays/tente', admin: false, beaconOk: true, postOk: true, optOut: false }
  const env: TrackerEnv = {
    now: () => state.now,
    consent: () => state.consent,
    optOut: () => state.optOut,
    cookie: name => cookies.get(name)?.value ?? null,
    setCookie: (name, value, maxAge) => cookies.set(name, { value, maxAge }),
    session: { get: () => session, set: (v) => { session = v } },
    page: () => ({ path: state.path, route: 'stays-slug___fr', admin: state.admin }),
    referrer: () => 'https://www.google.com/',
    locale: () => 'fr',
    webdriver: () => false,
    beacon: (body) => {
      if (state.beaconOk) sent.push({ via: 'beacon', body: JSON.parse(body) })
      return state.beaconOk
    },
    post: async (body) => {
      if (state.postOk) sent.push({ via: 'post', body: JSON.parse(body) })
      return state.postOk
    },
    uuid: () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`,
    ...over,
  }
  const tracker = new Tracker(env)
  const start = (config = { enabled: true, exempt_mode: true, session_timeout_minutes: 30 }) => {
    tracker.config = config
    tracker.started = true
  }
  return { tracker, sent, cookies, state, start, session: () => session }
}

const full: StoredConsent = { analytics: true, marketing: false, anonymous: true, id: 'c', at: NOW }
const refused: StoredConsent = { analytics: false, marketing: false, anonymous: true, id: 'c', at: NOW }

describe('analytics tracker', () => {
  it('queues events before hydration and sends them in one batch', () => {
    const { tracker, sent, start } = setup()
    tracker.track('page_view', {})
    tracker.track('view_item', { funnel: 'booking', item_id: 'p1', item_kind: 'accommodation', price_eur_minor: 4500 })
    tracker.flush()
    expect(sent).toHaveLength(0) // not started yet
    start()
    tracker.flush()
    expect(sent).toHaveLength(1)
    const b = sent[0]!.body as { level: string, sid?: string, webdriver: boolean, events: Record<string, unknown>[] }
    expect(b.level).toBe('A')
    expect(b.sid).toBeUndefined()
    expect(b.webdriver).toBe(false)
    expect(b.events.map(e => e.name)).toEqual(['page_view', 'view_item'])
    // The referrer goes with the first page view only; product fields are envelope columns.
    expect(b.events[0]!.referrer).toBe('https://www.google.com/')
    expect(b.events[1]).toMatchObject({ funnel: 'booking', item_id: 'p1', item_kind: 'accommodation', props: { price_eur_minor: 4500 } })
  })

  it('events queued before the settings arrive take the visitor\'s level (the landing page of a consenting visitor is Level B)', () => {
    const { tracker, sent, start } = setup({}, full)
    tracker.track('page_view', {})
    start()
    tracker.flush()
    expect(sent).toHaveLength(1)
    const b = sent[0]!.body as { level: string, sid?: string, events: Record<string, unknown>[] }
    expect(b.level).toBe('B')
    expect(b.sid).toEqual(expect.any(String))
    expect(b.events[0]!.referrer).toBe('https://www.google.com/')
    // Measurement switched off in the settings: what waited is dropped.
    const off = setup({}, full)
    off.tracker.track('page_view', {})
    off.start({ enabled: false, exempt_mode: true, session_timeout_minutes: 30 })
    off.tracker.flush()
    expect(off.sent).toHaveLength(0)
  })

  it('level A sets nothing on the device', () => {
    const { tracker, cookies, start, session } = setup({}, refused)
    start()
    tracker.track('page_view', {})
    tracker.flush()
    expect(cookies.size).toBe(0)
    expect(session()).toBeNull()
  })

  it('level B adds the visitor cookie once (13 months) and a session id', () => {
    const { tracker, sent, cookies, start } = setup({}, full)
    start()
    tracker.track('page_view', {})
    tracker.flush()
    tracker.track('page_view', {})
    tracker.flush()
    expect(cookies.get('mz_vid')).toEqual({ value: expect.any(String), maxAge: VISITOR_MAX_AGE })
    const [a, b] = sent.map(s => s.body as { level: string, sid: string })
    expect(a!.level).toBe('B')
    expect(a!.sid).toBe(b!.sid)
  })

  it('renews the session after 30 idle minutes, at Casablanca midnight and on a new campaign', () => {
    const { tracker, sent, state, start } = setup({}, full)
    start()
    const sid = () => {
      tracker.track('page_view', {})
      tracker.flush()
      return (sent.at(-1)!.body as { sid: string }).sid
    }
    const first = sid()
    state.now += 29 * 60_000
    expect(sid()).toBe(first)
    state.now += 31 * 60_000
    const second = sid()
    expect(second).not.toBe(first)
    state.path = '/fr?utm_campaign=hiver'
    const third = sid()
    expect(third).not.toBe(second)
    state.now = Date.parse('2026-12-08T23:59:00Z') // 23:59 UTC = 00:59 in Casablanca (UTC+1)
    expect(sid()).not.toBe(third)
  })

  it('a withdrawn consent downgrades queued events; switching measurement off drops them', () => {
    const { tracker, sent, state, start } = setup({}, full)
    start()
    tracker.track('page_view', {})
    state.consent = refused
    tracker.flush()
    expect((sent[0]!.body as { level: string, sid?: string }).level).toBe('A')
    expect((sent[0]!.body as { sid?: string }).sid).toBeUndefined()
    tracker.track('page_view', {})
    state.consent = { ...refused, anonymous: false }
    tracker.flush()
    expect(sent).toHaveLength(1)
  })

  it('is a no-op when disabled, opted out, in the back office, or without the exemption', () => {
    for (const make of [
      (s: ReturnType<typeof setup>) => s.start({ enabled: false, exempt_mode: true, session_timeout_minutes: 30 }),
      (s: ReturnType<typeof setup>) => { s.cookies.set('mz_noanalytics', { value: '1', maxAge: 1 }); s.start() },
      (s: ReturnType<typeof setup>) => { s.state.admin = true; s.start() },
      (s: ReturnType<typeof setup>) => s.start({ enabled: true, exempt_mode: false, session_timeout_minutes: 30 }),
    ]) {
      const s = setup()
      make(s)
      s.tracker.track('page_view', {})
      s.tracker.flush()
      expect(s.sent).toHaveLength(0)
    }
  })

  it('GPC/DNT keeps a consenting visitor at level A', () => {
    const s = setup({}, full)
    s.state.optOut = true
    s.start()
    s.tracker.track('page_view', {})
    s.tracker.flush()
    expect((s.sent[0]!.body as { level: string }).level).toBe('A')
    expect(s.cookies.size).toBe(0)
  })

  it('splits batches at 20 events and falls back to fetch, retrying once', async () => {
    const s = setup()
    s.start()
    s.state.beaconOk = false
    s.state.postOk = false
    for (let i = 0; i < MAX_EVENTS + 5; i++) s.tracker.track('page_view', {})
    s.tracker.flush()
    await Promise.resolve()
    expect(s.sent).toHaveLength(0)
    s.state.postOk = true
    s.tracker.flush() // the retry
    await Promise.resolve()
    expect(s.sent.map(x => (x.body as { events: unknown[] }).events.length)).toEqual([MAX_EVENTS, 5])
    expect(s.sent.every(x => x.via === 'post')).toBe(true)
    s.tracker.flush()
    await Promise.resolve()
    expect(s.sent).toHaveLength(2) // no second retry
  })

  it('the checkout context follows the level', () => {
    expect(setup().tracker.checkout()).toBeUndefined() // settings not loaded yet
    const a = setup({}, refused)
    a.start()
    expect(a.tracker.checkout()).toEqual({ level: 'A', locale: 'fr' })
    const b = setup({}, full)
    b.start()
    b.tracker.track('begin_checkout', { funnel: 'booking' })
    const context = b.tracker.checkout()
    expect(context).toMatchObject({ level: 'B', sid: expect.any(String) })
    // What was queued left first, in the same session.
    expect(b.sent).toHaveLength(1)
    expect((b.sent[0]!.body as { sid: string }).sid).toBe(context!.sid)
  })
})

describe('analytics helpers', () => {
  it('derives the stay facts', () => {
    expect(bookingContext({ arrival: '2026-12-18', departure: '2026-12-21', adults: 2, children: 1, ratePlan: 'flex' }, NOW)).toEqual({
      party_size: 3, party_adults: 2, party_children: 1, rate_plan_code: 'flex',
      arrival_date: '2026-12-18', arrival_weekday: 5, lead_time_days: 10, nights: 3,
    })
    expect(tripContext({ rate_plan: null, items: [
      { kind: 'extra', product_id: 'x', arrival: null, departure: null, guests: [], parent_index: 1 },
      { kind: 'accommodation', product_id: 't', arrival: '2026-12-18', departure: '2026-12-20', guests: [{ count: 2 }], parent_index: null },
    ] })).toMatchObject({ item_id: 't', item_kind: 'accommodation', party_size: 2, nights: 2 })
  })

  it('recognises contact links', () => {
    expect(contactLink('https://wa.me/212600000000')).toBe('whatsapp_click')
    expect(contactLink('tel:+212600000000')).toBe('phone_click')
    expect(contactLink('mailto:hello@example.com')).toBe('email_click')
    expect(contactLink('https://www.google.com/maps/dir/?api=1&destination=31.1,-4.0')).toBe('map_directions_click')
    expect(contactLink('/fr/stays')).toBeNull()
  })
})
