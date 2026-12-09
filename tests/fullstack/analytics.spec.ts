import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { type APIRequestContext, type Browser, type BrowserContext, type Page, type Request, devices } from '@playwright/test'
import { withConsent } from '../consent'
import { tr } from '../i18n'
import { API, ORIGIN, expect, test } from './fixtures'
import { day, fillCheckout, ready } from './helpers'

/**
 * Statistiques against the real stack (project `analytics`):
 *
 * - a visitor who refused cookies is measured anonymously only (Level A: no session id, no
 *   analytics cookie) and nothing is requested from another measurement or advertising host;
 * - a visitor who accepted books from a product page and pays: once the queued events are written and today's
 *   figures rebuilt (`mouzoun-cli analytics refresh --conversions-now`, stack.sh cli: the API
 *   does this every minute / five minutes), the booking funnel shows one more session at step 1
 *   and one more payment at step 4, and the Statistiques page shows the same figures;
 * - dates the camp refuses (beyond the booking horizon) appear as the drop-off reason between
 *   "Vue" and "Dates" and as an unavailable day on the demand heatmap;
 * - with a GA4 measurement id, gtag.js is requested only after the visitor accepts (the
 *   setting and Google are stubbed in the browser: nothing leaves the machine, no global state).
 *
 * Automated browsers are bots for the collector (`navigator.webdriver`): the project launches
 * Chromium without that flag, as a visitor's browser.
 */

const STACK = fileURLToPath(new URL('./scripts/stack.sh', import.meta.url))
const TRACKERS = /google-analytics|googletagmanager|doubleclick|facebook|hotjar|clarity\.ms|matomo|plausible|segment/
type Json = Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any

function refresh() {
  return execFileSync('sh', [STACK, 'cli', 'mouzoun-cli', 'analytics', 'refresh', '--conversions-now'], { encoding: 'utf8', timeout: 60_000 })
}

async function report(request: APIRequestContext, path: string, query: Record<string, string>): Promise<Json> {
  const res = await request.get(`${API}/v1/admin/analytics/${path}?${new URLSearchParams(query)}`, { headers: { Origin: ORIGIN } })
  expect(res.ok(), `${path}: ${res.status()} ${await res.text()}`).toBeTruthy()
  return res.json()
}

/**
 * A visitor's own browser (no staff session), with the given cookie choice. A desktop Chrome
 * user agent: Playwright's default one says "HeadlessChrome", which the collector counts as a bot.
 */
const DESKTOP = { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 900 }, locale: 'fr-FR' }
async function visitor(browser: Browser, baseURL: string, consent: 'granted' | 'denied' | null) {
  return browser.newContext({ ...DESKTOP, baseURL, storageState: consent ? withConsent(undefined, consent, baseURL) : undefined })
}

/**
 * The measurement batches the page sent. Beacons carry no readable body in the browser's
 * request log, so `navigator.sendBeacon` is replaced by the `fetch` fallback the client uses
 * when a beacon is refused: same endpoint, same body.
 */
async function collected(ctx: BrowserContext) {
  await ctx.addInitScript(() => {
    Object.defineProperty(navigator, 'sendBeacon', { value: () => false })
  })
  const batches: Json[] = []
  ctx.on('request', (r: Request) => {
    if (!r.url().includes('/v1/collect') || r.method() !== 'POST') return
    const body = r.postData()
    if (body) batches.push(JSON.parse(body))
  })
  return batches
}

function foreign(page: Page) {
  const hosts: string[] = []
  page.on('request', (r: Request) => {
    const host = new URL(r.url()).host
    if (TRACKERS.test(host)) hosts.push(host)
  })
  return hosts
}

/**
 * Waits until the page itself sent an event (its 5-second flush). Not by leaving the page: the
 * request sent while a page unloads goes out without Playwright's user agent override
 * ("HeadlessChrome"), which the collector rightly counts as a bot.
 */
async function sent(batches: Json[], match: (e: Json) => boolean) {
  await expect.poll(() => batches.some(b => (b.events as Json[]).some(match)), { timeout: 15_000 }).toBe(true)
}

const today = () => day(0)

test.describe.configure({ mode: 'serial' })

test('without consent: anonymous measurement only, no cookie, no third party', async ({ browser, baseURL }) => {
  const ctx = await visitor(browser, baseURL!, 'denied')
  const batches = await collected(ctx)
  const page = await ctx.newPage()
  const hosts = foreign(page)
  await page.goto('/')
  await ready(page)
  await page.goto('/stays')
  await ready(page)
  await sent(batches, e => e.name === 'page_view' && e.path === '/stays')
  for (const b of batches) {
    expect(b.level).toBe('A')
    expect(b.sid).toBeUndefined()
  }
  expect(hosts).toEqual([])
  const names = (await ctx.cookies()).map(c => c.name)
  expect(names.filter(n => /^mz_vid$|^_ga|^_gcl/.test(n))).toEqual([])
  await ctx.close()
})

test('with consent: a paid booking reaches step 4 of the funnel and the Statistiques page', async ({ browser, baseURL, request, page }) => {
  const q = { funnel: 'booking', from: today(), to: today() }
  refresh()
  const before = await report(request, 'funnel', q)

  const ctx = await visitor(browser, baseURL!, 'granted')
  const batches = await collected(ctx)
  const guest = await ctx.newPage()
  const offset = 70 + Math.floor(Math.random() * 150)
  // Through the product page: Vue (view_item), Dates (available), Paiement, Payé.
  await guest.goto(`/stays/tente-nomade?checkin=${day(offset)}&checkout=${day(offset + 2)}&adults=2`)
  await ready(guest)
  await expect(guest.getByTestId('widget-reserve')).toBeEnabled()
  await guest.getByTestId('widget-reserve').click()
  await expect(guest).toHaveURL(/\/trip/)
  await ready(guest)
  await guest.getByTestId('trip-continue').click()
  await expect(guest).toHaveURL(/\/checkout/)
  await fillCheckout(guest, `analytics-${Date.now()}@example.com`)
  await guest.getByTestId('option-deposit').check()
  await guest.getByTestId('checkout-submit').click()
  await expect(guest).toHaveURL(/\/booking\/MZ-\d{2}-\d+\/pay/)
  await guest.getByTestId('pay-button').click()
  await expect(guest.getByTestId('booking-page')).toBeVisible()
  await expect(guest.getByTestId('paid-amount')).not.toHaveText(/^0/, { timeout: 30_000 })
  await sent(batches, e => e.name === 'page_view' && /^\/booking\/MZ-[^/]+$/.test(e.path))
  expect(batches.every(b => b.level === 'B' && b.sid)).toBe(true)
  // The visitor identifier exists only with consent.
  expect((await ctx.cookies()).some(c => c.name === 'mz_vid')).toBe(true)
  await ctx.close()

  await expect.poll(async () => {
    refresh()
    const after = await report(request, 'funnel', q)
    return [after.steps[0].count - before.steps[0].count, after.steps[3].count - before.steps[3].count]
  }, { timeout: 30_000, intervals: [1_000] }).toEqual([expect.any(Number), 1])
  const after = await report(request, 'funnel', q)
  expect(after.steps[0].count).toBeGreaterThan(before.steps[0].count)
  expect(after.split.paid).toBeGreaterThan(before.split.paid)

  await page.goto(`/admin/analytics/booking?from=${today()}&to=${today()}`)
  await ready(page)
  const counts = page.getByTestId('funnel-chart').getByTestId('funnel-count')
  await expect(counts).toHaveCount(4)
  await expect(counts.nth(3)).toHaveText(new Intl.NumberFormat('fr-FR').format(after.steps[3].count))
})

test('refused dates: the reason in the drop-off panel and the day on the heatmap', async ({ browser, baseURL, request, page }) => {
  const config = await (await request.get(`${API}/v1/booking/config`, { headers: { Origin: ORIGIN } })).json().catch(() => ({}))
  const horizon = Number(config?.max_days_ahead ?? 365)
  const arrival = day(horizon + 20)
  const ctx = await visitor(browser, baseURL!, 'granted')
  const batches = await collected(ctx)
  const guest = await ctx.newPage()
  await guest.goto(`/stays/tente-nomade?checkin=${arrival}&checkout=${day(horizon + 22)}&adults=2`)
  await ready(guest)
  await expect(guest.getByTestId('widget-issue')).toBeVisible()
  await sent(batches, e => e.name === 'availability_result' && e.props?.reason === 'too_far_ahead')
  await ctx.close()

  const q = { funnel: 'booking', from: today(), to: today(), step: '1' }
  await expect.poll(async () => {
    refresh()
    const d = await report(request, 'dropoff', q)
    return d.reasons.map((r: Json) => r.reason)
  }, { timeout: 30_000, intervals: [1_000] }).toContain('too_far_ahead')

  await page.goto(`/admin/analytics/booking?from=${today()}&to=${today()}`)
  await ready(page)
  await page.getByTestId('funnel-gap-1').click()
  await expect(page.getByTestId('dropoff-reasons')).toContainText('Dates trop lointaines')

  const month = `${arrival.slice(0, 7)}-01`
  await page.goto(`/admin/analytics/demand?from=${today()}&to=${today()}&arrival_from=${month}&arrival_to=${day(horizon + 40)}`)
  await ready(page)
  const cell = page.getByTestId('demand-heatmap').locator('[data-unavailable="true"]')
  await expect(cell.first()).toBeVisible()
  expect(await cell.evaluateAll(els => els.map(e => e.getAttribute('aria-label')))).toContainEqual(expect.stringMatching(/[1-9]\d* sans disponibilité/))
})

test('with GA4 set: gtag.js only after the visitor accepts', async ({ browser, baseURL }) => {
  const ctx: BrowserContext = await visitor(browser, baseURL!, null)
  const google: string[] = []
  // The setting and Google, in this browser only.
  await ctx.route('**/v1/analytics/config', async (route) => {
    const res = await route.fetch()
    await route.fulfill({ response: res, json: { ...(await res.json()), ga4_measurement_id: 'G-E2ETEST01' } })
  })
  await ctx.route(/googletagmanager\.com|google-analytics\.com/, (route) => {
    google.push(route.request().url())
    return route.fulfill({ contentType: 'text/javascript', body: '' })
  })
  const page = await ctx.newPage()
  await page.goto('/')
  await ready(page)
  const banner = page.getByRole('region', { name: tr('fr', 'consent.title') })
  await expect(banner).toBeVisible()
  // The preferences name Google next to the full measurement.
  await banner.getByTestId('cookie-customize').click()
  await expect(banner.getByTestId('cookie-google')).toBeVisible()
  await page.goto('/stays')
  await ready(page)
  expect(google).toEqual([])
  await banner.getByRole('button', { name: tr('fr', 'consent.accept') }).click()
  await expect.poll(() => google.some(u => u.includes('gtag/js?id=G-E2ETEST01'))).toBe(true)
  await ctx.close()
})
