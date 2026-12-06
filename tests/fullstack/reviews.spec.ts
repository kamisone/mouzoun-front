import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import type { APIRequestContext, Browser, BrowserContext, Page } from '@playwright/test'
import { withConsent } from '../consent'
import { tr } from '../i18n'
import { API, ORIGIN, expect, test } from './fixtures'
import { base, day, fillCheckout, ready } from './helpers'
import { png } from './media-files'

/**
 * Guest reviews end to end, against the real API, the media worker and Mailpit:
 * - a finished stay → the request job → the email → the 4th star → the form in French with a
 *   product review and a photo → the thank-you screen with the Google link → moderation in the
 *   admin (photo, publish, feature, reply) → the review, the reply and the new count on the stay
 *   page and the home testimonials, with JSON-LD matching what is shown;
 * - the form in Arabic (right to left);
 * - a review rejected before publication: the rejection email, its photo never public;
 * - a published review edited by its author goes back to moderation and leaves the site;
 * - a 1–2 star review alerts the staff at once;
 * - a visitor reports a review, staff dismiss the report;
 * - an unsubscribed guest gets no reminder.
 *
 * The request job runs every 15 minutes in the API; here `mouzoun-cli reviews run-requests --at`
 * runs it once, as if at a time after the stay (stack.sh cli). Requests are turned on for the
 * spec (go-live confirmations, Google link) and everything is put back afterwards.
 */

const MAILPIT = process.env.MAILPIT_URL ?? 'http://127.0.0.1:8025'
const STACK = fileURLToPath(new URL('./scripts/stack.sh', import.meta.url))
const STAFF = process.env.E2E_STAFF_EMAIL!
const PLACE_ID = 'ChIJe2eReviewsMouzounTestPlace'
/** Subjects of the French request and reminder emails (seeded templates). */
const REQUEST_FR = 'passé votre séjour'
const REMINDER_FR = 'Un mot sur votre séjour'
type Json = Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any

function cli(...args: string[]) {
  return execFileSync('sh', [STACK, 'cli', ...args], { encoding: 'utf8', timeout: 60_000 })
}

/** Runs the review request job as if at noon (camp time ≈ UTC+1), `days` after `departure`. */
function runRequestJob(departure: string, days: number) {
  const at = new Date(`${departure}T11:00:00Z`)
  at.setUTCDate(at.getUTCDate() + days)
  cli('mouzoun-cli', 'reviews', 'run-requests', '--at', at.toISOString())
}

async function admin(request: APIRequestContext, method: 'GET' | 'PUT' | 'PATCH' | 'POST', path: string, data?: unknown): Promise<Json> {
  const res = await request.fetch(`${API}/v1/admin${path}`, { method, data, headers: { Origin: ORIGIN } })
  expect(res.ok(), `${method} ${path}: ${res.status()} ${await res.text()}`).toBeTruthy()
  return res.status() === 204 ? {} : res.json()
}

interface Mail { ID: string, Subject: string }
async function mails(to: string, subject?: string): Promise<Mail[]> {
  const query = `to:"${to}"${subject ? ` subject:"${subject}"` : ''}`
  const res = await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(query)}`)
  return ((await res.json()) as { messages: Mail[] }).messages
}

/** HTML of the newest email to `to` whose subject contains `subject` (waits for delivery). */
async function mailHtml(to: string, subject: string): Promise<string> {
  let html = ''
  await expect.poll(async () => {
    const [m] = await mails(to, subject)
    if (!m) return false
    html = ((await (await fetch(`${MAILPIT}/api/v1/message/${m.ID}`)).json()) as { HTML: string }).HTML
    return true
  }, { message: `an email "${subject}" to ${to}`, timeout: 30_000 }).toBe(true)
  return html
}

/** The `href`s of an email (entities decoded: minijinja writes `/` as `&#x2f;`). */
function links(html: string): string[] {
  return [...html.matchAll(/href="([^"]+)"/g)].map(m => m[1]!.replace(/&#x2f;/g, '/').replace(/&amp;/g, '&'))
}

/** A guest's own browser: no staff session, cookie choice made. */
async function guest(browser: Browser, baseURL: string, locale = 'fr-FR'): Promise<BrowserContext> {
  return browser.newContext({ baseURL, locale, storageState: withConsent(undefined, 'granted', baseURL) })
}

let stays = 0
/**
 * A night in the Khaïma nomade booked on the site, then completed (as after the check-out), then
 * the request job: returns the guest's email and the departure date.
 */
async function finishedStay(context: BrowserContext, p = ''): Promise<{ email: string, departure: string }> {
  const email = `review-${Date.now().toString(36)}-${stays}@example.com`
  const offset = 40 + 2 * stays++
  const [arrival, departure] = [day(base + offset), day(base + offset + 1)]
  const page = await context.newPage()
  await page.goto(`${p}/stays?checkin=${arrival}&checkout=${departure}&adults=2`)
  await ready(page)
  // The result is named by the localised slug (seed: fr tente-nomade, ar khaymat-ruhhal).
  const result = page.getByTestId(p === '/ar' ? 'result-khaymat-ruhhal' : 'result-tente-nomade')
  await result.getByTestId('see-rates').click()
  await result.getByTestId('rate-reserve').first().click()
  await expect(page).toHaveURL(/\/trip/)
  await ready(page)
  await page.getByTestId('trip-continue').click()
  await fillCheckout(page, email)
  await page.getByTestId('option-on_site').check()
  await page.getByTestId('checkout-submit').click()
  await expect(page.getByTestId('booking-page')).toBeVisible()
  const reference = (await page.getByTestId('booking-reference').textContent())!.trim()
  await page.close()
  cli('seed_dev', 'complete', reference)
  runRequestJob(departure, 2)
  return { email, departure }
}

/** The review link of the request email with `n` stars pre-selected. */
async function starLink(email: string, subject: string, n: number): Promise<string> {
  const href = links(await mailHtml(email, subject)).find(h => h.includes(`rating=${n}`))
  expect(href, `a ${n}-star link`).toBeTruthy()
  return href!
}

async function fillReview(page: Page, body: string, opts: { photo?: boolean, product?: string } = {}) {
  await expect(page.getByTestId('review-form')).toBeVisible()
  await ready(page)
  await page.getByTestId('review-body').fill(body)
  if (opts.product) {
    const card = page.getByTestId('product-card-0')
    await card.getByRole('button').first().click()
    await card.getByTestId('star-5').first().click()
    await card.locator('textarea').fill(opts.product)
  }
  if (opts.photo) {
    await page.getByTestId('review-photo-input').setInputFiles({ name: 'dune.png', mimeType: 'image/png', buffer: png(800, 600, Date.now() % 1000) })
    // Processed by the media worker (re-encoded, metadata removed).
    await expect(page.getByTestId('review-photo')).toHaveCount(1)
    await expect(page.getByTestId('review-photo').getByText(tr('fr', 'reviews.form.photoProcessing'))).toBeHidden({ timeout: 30_000 })
  }
  const name = page.locator('input[name="display_name"], [name="display_name"] input').first()
  if (!(await name.inputValue().catch(() => ''))) await name.fill('Exemple T.')
  await page.getByTestId('review-consent').click()
  await page.getByTestId('review-submit').click()
  await expect(page.getByTestId('review-thanks')).toBeVisible()
}

/** The reviews whose text contains `marker`, in the admin (every status). */
async function reviewsWith(request: APIRequestContext, marker: string): Promise<Json[]> {
  const { items } = await admin(request, 'GET', `/reviews?tab=all&q=${encodeURIComponent(marker)}`)
  return items
}

/** JSON-LD nodes of a page (each script may hold a node, a list or a @graph). */
async function jsonLd(page: Page): Promise<Json[]> {
  const scripts = await page.locator('script[type="application/ld+json"]').allTextContents()
  return scripts.flatMap((s) => {
    const v = JSON.parse(s) as Json | Json[]
    const list = Array.isArray(v) ? v : [v]
    return list.flatMap(n => (n['@graph'] as Json[] | undefined) ?? [n])
  })
}

/** `@type` is a name or a list of names (`["Product", "Accommodation"]`). */
const isType = (n: Json, type: string) => ([] as unknown[]).concat(n['@type']).includes(type)

const REVIEW_SETTINGS = ['reviews.request.enabled', 'reviews.google.place_id', 'reviews.google.show_link'] as const
let saved: Record<string, unknown> = {}
let launch: Json[] = []

test.describe.configure({ mode: 'serial' })

test.beforeAll(async ({ browser, baseURL }) => {
  // Staff session of the project (storageState), outside a test's own `request`.
  const context = await browser.newContext({ baseURL, storageState: 'playwright/.auth/staff-state.json' })
  const { values } = await admin(context.request, 'GET', '/settings/reviews')
  saved = Object.fromEntries(REVIEW_SETTINGS.map(k => [k, values[k]]))
  const list = await admin(context.request, 'GET', '/booking/go-live')
  launch = list.checks.filter((c: Json) => c.key === 'review_templates' || c.key === 'review_policy')
  for (const item of ['templates', 'policy']) {
    await admin(context.request, 'PUT', '/booking/go-live/review-checks', { item, checked: true })
  }
  await admin(context.request, 'PUT', '/settings/reviews', { 'reviews.request.enabled': true, 'reviews.google.place_id': PLACE_ID, 'reviews.google.show_link': true })
  await context.close()
})

test.afterAll(async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL, storageState: 'playwright/.auth/staff-state.json' })
  await admin(context.request, 'PUT', '/settings/reviews', saved)
  // Confirmations that were not there before the spec are withdrawn again (this also turns
  // requests off when they were off).
  for (const [item, key] of [['templates', 'review_templates'], ['policy', 'review_policy']] as const) {
    const before = launch.find(c => c.key === key)
    if (before?.details.some((d: Json) => d.missing === 'unchecked')) {
      await admin(context.request, 'PUT', '/booking/go-live/review-checks', { item, checked: false })
    }
  }
  if (saved['reviews.request.enabled'] === true) await admin(context.request, 'PUT', '/settings/reviews', { 'reviews.request.enabled': true })
  await context.close()
})

test('the go-live checklist ends with the review items, requests last', async ({ page }) => {
  await page.goto('/admin/go-live')
  await ready(page)
  const section = page.getByTestId('go-live-reviews')
  await expect(section).toBeVisible()
  const ids = await section.locator('li[data-testid^="check-"]').evaluateAll(els => els.map(e => e.getAttribute('data-testid')))
  expect(ids).toEqual(['check-review_templates', 'check-review_policy', 'check-review_requests'])
  // Confirmed in beforeAll: each confirmation can be withdrawn; requests are on.
  await expect(section.getByTestId('confirm-review_templates')).toHaveText(tr('fr', 'admin.goLive.reviews.unconfirm'))
  await expect(section.getByTestId('check-review_requests')).toContainText(tr('fr', 'admin.goLive.ok'))
})

test('a guest reviews their stay from the email and the camp publishes and answers it', async ({ browser, baseURL, page, request }) => {
  test.setTimeout(240_000)
  const visitor = await guest(browser, baseURL!)
  // Before: the stay page's count and the camp's.
  const before = await visitor.newPage()
  await before.goto('/stays/tente-nomade')
  await ready(before)
  const productNode = (nodes: Json[]) => nodes.find(n => isType(n, 'Product') && n.aggregateRating)
  const tentBefore = productNode(await jsonLd(before))?.aggregateRating.reviewCount ?? 0
  await before.goto('/')
  await ready(before)
  const campBefore = (await jsonLd(before)).find(n => isType(n, 'Campground'))?.aggregateRating?.reviewCount ?? 0
  await before.close()

  const { email } = await finishedStay(visitor)
  const link = await starLink(email, REQUEST_FR, 4)
  const marker = `Marqueur ${Date.now().toString(36)}`
  const form = await visitor.newPage()
  await form.goto(link)
  // The 4th star of the email is pre-selected.
  await expect(form.getByTestId('star-4').first()).toHaveAttribute('aria-checked', 'true')
  await fillReview(form, `${marker} : nuit calme sous la tente, dîner excellent et accueil chaleureux.`, {
    photo: true, product: `${marker} produit : la khaïma était chaude et confortable.`,
  })
  // The same Google card for every rating (no gating).
  const google = form.getByTestId('review-google')
  await expect(google).toBeVisible()
  await expect(google.getByRole('link').first()).toHaveAttribute('href', new RegExp(PLACE_ID))

  // Moderation in the admin: the camp review (photo, publish, feature) and the product review
  // (publish, reply).
  const found = await reviewsWith(request, marker)
  const camp = found.find(r => r.subject === 'camp')!
  const product = found.find(r => r.subject === 'product')!
  expect(camp && product, JSON.stringify(found)).toBeTruthy()
  await page.goto(`/admin/reviews?review=${camp.id}`)
  await ready(page)
  const detail = page.getByTestId('review-detail')
  await detail.getByRole('button', { name: tr('fr', 'admin.reviews.photos.approve') }).click()
  await expect(detail.getByText(tr('fr', 'admin.reviews.photos.status.approved'))).toBeVisible()
  await detail.getByTestId('review-publish').click()
  await detail.getByRole('button', { name: tr('fr', 'admin.reviews.actions.feature') }).click()
  await expect(detail.getByRole('button', { name: tr('fr', 'admin.reviews.actions.unfeature') })).toBeVisible()

  await page.goto(`/admin/reviews?review=${product.id}`)
  await ready(page)
  await detail.getByTestId('review-publish').click()
  const reply = `Merci ${marker}, à bientôt au camp !`
  await detail.getByTestId('review-reply').fill(reply)
  await detail.getByRole('button', { name: tr('fr', 'admin.reviews.reply.publish') }).click()
  await expect(detail.getByRole('button', { name: tr('fr', 'admin.reviews.reply.update') })).toBeVisible()
  // The photo is public now (approved photo of an approved review).
  await expect.poll(async () => (await admin(request, 'GET', `/reviews/${camp.id}`)).photos[0].visibility).toBe('public')

  // The stay page: the product review, the reply, one more review in the stars and the markup.
  const stay = await visitor.newPage()
  await expect.poll(async () => {
    await stay.goto('/stays/tente-nomade')
    return productNode(await jsonLd(stay))?.aggregateRating.reviewCount
  }, { timeout: 30_000 }).toBe(tentBefore + 1)
  await ready(stay)
  const section = stay.getByTestId('product-reviews')
  await expect(section.getByTestId('review-card').filter({ hasText: marker })).toBeVisible()
  await expect(section.getByTestId('review-reply').filter({ hasText: reply })).toBeVisible()
  const rating = productNode(await jsonLd(stay))!.aggregateRating
  expect(rating).toMatchObject({ '@type': 'AggregateRating', bestRating: 5, worstRating: 1 })
  expect(rating.ratingValue).toBeGreaterThanOrEqual(1)
  await expect(section.getByTestId('review-summary')).toContainText(String(rating.reviewCount))
  const markup = JSON.stringify(await jsonLd(stay))
  expect(markup).not.toMatch(/google\.com\/maps.*Review|tripadvisor|booking\.com/i)

  // The home page: the featured review in the testimonials, the camp count in the Campground node.
  const home = await visitor.newPage()
  await expect.poll(async () => {
    await home.goto('/')
    return (await jsonLd(home)).find(n => isType(n, 'Campground'))?.aggregateRating?.reviewCount
  }, { timeout: 30_000 }).toBe(campBefore + 1)
  await expect(home.getByText(marker).first()).toBeVisible()
  const campgrounds = (await jsonLd(home)).filter(n => n.aggregateRating)
  expect(campgrounds, 'one AggregateRating source on the home page').toHaveLength(1)
  await visitor.close()
})

test('the review form works in Arabic, right to left', async ({ browser, baseURL }) => {
  test.setTimeout(180_000)
  const visitor = await guest(browser, baseURL!, 'ar')
  const { email } = await finishedStay(visitor, '/ar')
  const link = await starLink(email, 'كيف كانت إقامتك', 5)
  expect(decodeURIComponent(link)).toContain('/ar/تقييم/')
  const form = await visitor.newPage()
  await form.goto(link)
  await expect(form.locator('html')).toHaveAttribute('dir', 'rtl')
  await expect(form.locator('html')).toHaveAttribute('lang', /^ar/)
  await expect(form.getByTestId('star-5').first()).toHaveAttribute('aria-checked', 'true')
  await fillReview(form, 'إقامة رائعة في الخيمة، استقبال لطيف وعشاء لذيذ تحت النجوم.')
  await expect(form.getByTestId('review-thanks')).toContainText(tr('ar', 'reviews.form.thanks.title'))
  await visitor.close()
})

test('a review rejected before publication: the author is told why, its photo never goes public', async ({ browser, baseURL, page, request }) => {
  test.setTimeout(180_000)
  const visitor = await guest(browser, baseURL!)
  const { email } = await finishedStay(visitor)
  const marker = `Refus ${Date.now().toString(36)}`
  const form = await visitor.newPage()
  await form.goto(await starLink(email, REQUEST_FR, 3))
  await fillReview(form, `${marker} : appelez Youssef au 06 12 34 56 78 pour avoir moins cher.`, { photo: true })
  const [camp] = (await reviewsWith(request, marker)).filter(r => r.subject === 'camp')
  const photo = (await admin(request, 'GET', `/reviews/${camp!.id}`)).photos[0]
  expect(photo.visibility).toBe('private')

  await page.goto(`/admin/reviews?review=${camp!.id}`)
  await ready(page)
  await page.getByTestId('review-detail').getByTestId('review-reject').click()
  const dialog = page.getByTestId('reject-dialog')
  await expect(dialog).toContainText(/jamais un avis parce qu'il est négatif/)
  await dialog.getByTestId('reject-reason').click()
  await page.getByRole('option', { name: tr('fr', 'admin.reviews.reasons.personal_data') }).click()
  // The confirm button is in the dialog's footer, outside the body that carries the test id.
  await page.getByTestId('reject-confirm').click()
  await expect(dialog).toBeHidden()

  // The email gives the reason in the author's language.
  const html = await mailHtml(email, 'Votre avis n\'a pas pu être publié')
  expect(html).toContain('données personnelles')
  // The photo stays private and goes to the trash; the public list never shows the review.
  await expect.poll(async () => {
    const p = (await admin(request, 'GET', `/reviews/${camp!.id}`)).photos[0]
    return [p.visibility, p.status]
  }).toEqual(['private', 'rejected'])
  const res = await visitor.request.get(`${API}/v1/public/reviews?q=${encodeURIComponent(marker)}`)
  expect(JSON.stringify(await res.json())).not.toContain(marker)
  await visitor.close()
})

test('an author who edits a published review sends it back to moderation', async ({ browser, baseURL, request }) => {
  test.setTimeout(180_000)
  const visitor = await guest(browser, baseURL!)
  const { email } = await finishedStay(visitor)
  const marker = `Modif ${Date.now().toString(36)}`
  const form = await visitor.newPage()
  const link = await starLink(email, REQUEST_FR, 5)
  await form.goto(link)
  await fillReview(form, `${marker} : très belle nuit, merci pour l'accueil.`)
  const [camp] = (await reviewsWith(request, marker)).filter(r => r.subject === 'camp')
  await admin(request, 'PATCH', `/reviews/${camp!.id}`, { status: 'approved' })
  const published = async () => JSON.stringify(await (await visitor.request.get(`${API}/v1/public/reviews?sort=recent`)).json()).includes(marker)
  await expect.poll(published).toBe(true)

  // Within the edit window, the author changes their text from the same link.
  await form.goto(link)
  await ready(form)
  await form.getByTestId('review-edit').click()
  await form.getByTestId('review-body').fill(`${marker} : très belle nuit, mais la douche était froide le matin.`)
  await form.getByTestId('review-submit').click()
  await expect(form.getByTestId('review-thanks')).toBeVisible()

  // Back in the queue, off the site until a moderator publishes it again.
  expect((await admin(request, 'GET', `/reviews/${camp!.id}`)).review.status).toBe('pending')
  await expect.poll(published).toBe(false)
  await visitor.close()
})

test('a 1 or 2 star review alerts the staff at once', async ({ browser, baseURL }) => {
  test.setTimeout(180_000)
  const visitor = await guest(browser, baseURL!)
  const { email } = await finishedStay(visitor)
  const marker = `Alerte ${Date.now().toString(36)}`
  const form = await visitor.newPage()
  await form.goto(await starLink(email, REQUEST_FR, 2))
  await fillReview(form, `${marker} : la tente n'était pas prête à notre arrivée et personne ne répondait.`)
  // Not the hourly digest: the alert is sent on submission.
  await expect.poll(async () => {
    for (const m of await mails(STAFF, 'avis à modérer')) {
      const text = ((await (await fetch(`${MAILPIT}/api/v1/message/${m.ID}`)).json()) as { Text: string }).Text
      if (text.includes(marker)) return text.includes('2/5')
    }
    return false
  }, { timeout: 30_000 }).toBe(true)
  await visitor.close()
})

test('a visitor reports a review and staff dismiss the report', async ({ browser, baseURL, page, request }) => {
  test.setTimeout(120_000)
  const visitor = await guest(browser, baseURL!)
  const list = await visitor.newPage()
  await list.goto('/avis')
  await ready(list)
  const card = list.getByTestId('review-card').first()
  await card.getByTestId('review-report').click()
  const dialog = list.getByRole('dialog', { name: tr('fr', 'reviews.report.title') })
  await dialog.getByRole('radio', { name: tr('fr', 'reviews.report.reasons.fake') }).check({ force: true })
  const details = `Signalement ${Date.now().toString(36)}`
  await dialog.locator('textarea').fill(details)
  await dialog.getByRole('button', { name: tr('fr', 'reviews.report.send') }).click()
  await expect(list.getByText(tr('fr', 'reviews.report.sent'), { exact: true })).toBeVisible()

  const { items } = await admin(request, 'GET', '/review-reports?status=open')
  const report = items.find((r: Json) => r.details === details)
  expect(report, 'the report reaches the admin').toBeTruthy()
  await page.goto('/admin/reviews?tab=reported')
  await ready(page)
  const row = page.getByTestId('review-reports').locator('li, tr').filter({ hasText: details }).first()
  await row.getByRole('button', { name: tr('fr', 'admin.reviews.reports.dismiss') }).click()
  await expect(page.getByText(tr('fr', 'admin.reviews.reports.dismissed'), { exact: true })).toBeVisible()
  const after = await admin(request, 'GET', '/review-reports?status=all')
  expect(after.items.find((r: Json) => r.id === report.id).status).toBe('dismissed')
  await visitor.close()
})

test('an unsubscribed guest gets no reminder', async ({ browser, baseURL, request }) => {
  test.setTimeout(180_000)
  const visitor = await guest(browser, baseURL!)
  const { email, departure } = await finishedStay(visitor)
  const unsubscribe = links(await mailHtml(email, REQUEST_FR)).find(h => /unsubscribe|desinscription|d%C3%A9sinscription/.test(h))
  expect(unsubscribe, 'an unsubscribe link').toBeTruthy()
  const page = await visitor.newPage()
  await page.goto(unsubscribe!)
  await ready(page)
  await page.getByTestId('unsubscribe-confirm').click()
  await expect(page.getByTestId('unsubscribe-done')).toBeVisible()

  // Reminder time (5 days after the request) comes and goes: nothing is sent.
  runRequestJob(departure, 9)
  await page.waitForTimeout(5_000)
  expect(await mails(email, REMINDER_FR)).toHaveLength(0)
  // The request is closed as suppressed (the job saw the reminder due and skipped it).
  const { items } = await admin(request, 'GET', `/review-requests?q=${encodeURIComponent(email)}`)
  expect(items.map((r: Json) => r.status)).toEqual(['suppressed'])
  await visitor.close()
})
