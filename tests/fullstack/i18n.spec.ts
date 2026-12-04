import type { Browser, Page } from '@playwright/test'
import { API, ORIGIN, expect, test } from './fixtures'
import { base, day, fillCheckout, mailMatching, ready } from './helpers'
import { STAFF_STATE } from './staff'

/**
 * Spanish and German (back/docs/i18n/README.md), on the seed's language demo
 * (`seed_dev languages`): es public, de prepared (one activity published in German), the
 * "Week-end dans le désert" package incomplete in Spanish, the village visit complete but not
 * published in Spanish. One serial project: it withdraws and relaunches Spanish.
 */
test.describe.configure({ mode: 'serial' })

const MONTHS_ES = /\b\d{1,2} de (enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre) de \d{4}/

async function openSwitcher(page: Page) {
  await page.locator('header').getByRole('button', { name: /—/ }).first().click()
}
async function switcherItems(page: Page) {
  await openSwitcher(page)
  const items = await page.locator('[data-testid^="locale-"]').evaluateAll(els => els.map(e => ({
    code: e.getAttribute('data-testid')!.slice(7), href: e.getAttribute('href'), fallback: e.getAttribute('data-fallback') === 'true',
  })))
  await page.keyboard.press('Escape')
  return items
}
/** A visitor without staff session, cookies or preview link. */
async function visitor(browser: Browser, viewport?: { width: number, height: number }) {
  const context = await browser.newContext({ baseURL: ORIGIN, viewport })
  await context.addInitScript(() => {
    localStorage.setItem('mz-consent', JSON.stringify({ analytics: false }))
    localStorage.setItem('mz-consent-at', new Date().toISOString())
  })
  return context
}

test('the switcher lists public languages and leads to the same content or to its listing', async ({ page }) => {
  await page.goto('/es/actividades/paseo-dromedario-atardecer')
  await ready(page)
  await expect(page.locator('html')).toHaveAttribute('lang', 'es')
  const items = await switcherItems(page)
  expect(items.map(i => i.code)).toEqual(['fr', 'en', 'ar', 'es'])

  // es → en: the same activity.
  await openSwitcher(page)
  await page.getByTestId('locale-en').click()
  await expect(page).toHaveURL(/\/en\/activities\/[^/?]+$/)
  await expect(page.locator('html')).toHaveAttribute('lang', 'en')

  // A page not published in Spanish: its listing, marked.
  await page.goto('/activities/visite-village-mssici')
  await ready(page)
  const es = (await switcherItems(page)).find(i => i.code === 'es')!
  expect(es).toMatchObject({ href: '/es/actividades', fallback: true })
  await openSwitcher(page)
  await page.getByTestId('locale-es').click()
  await expect(page).toHaveURL(/\/es\/actividades$/)
})

/** Puts the package back as the seed made it (incomplete, not published in Spanish). */
async function restorePackage(browser: Browser) {
  const staff = await browser.newContext({ baseURL: ORIGIN, storageState: STAFF_STATE })
  const call = async (method: string, path: string, data?: unknown) => {
    const res = await staff.request.fetch(`${API}/v1/admin${path}`, { method, data, headers: { Origin: ORIGIN } })
    return { ok: res.ok(), body: res.ok() ? await res.json().catch(() => null) : await res.text() }
  }
  const list = await call('GET', '/catalog/packages')
  const pkg = (list.body?.data as { id: string, name: string }[] | undefined)?.find(p => p.name === 'Week-end dans le désert')
  if (pkg) {
    await call('POST', `/i18n/product/${pkg.id}/locales/es/unpublish`)
    const p = (await call('GET', `/catalog/packages/${pkg.id}`)).body
    if (p?.translations?.es?.short_description) {
      p.translations.es.short_description = ''
      await call('PATCH', `/catalog/packages/${pkg.id}`, {
        updated_at: p.updated_at, booking_mode: p.booking_mode, translations: p.translations, details: p.details,
        cover_media_id: p.cover_media_id, gallery_media_ids: p.gallery_media_ids, category_ids: p.category_ids,
      })
    }
  }
  await staff.close()
}

test('a missing Spanish field is filled from Traductions, then published and in the sitemap', async ({ browser }) => {
  await restorePackage(browser)
  const staff = await browser.newContext({ baseURL: ORIGIN, storageState: STAFF_STATE })
  const page = await staff.newPage()
  await page.goto('/admin/translations?locale=es&type=package&live=true')
  await ready(page)
  const row = page.getByTestId('translations-list').getByRole('row').filter({ hasText: 'Week-end dans le désert' })
  await expect(row).toContainText('Description courte')
  await row.getByRole('link', { name: 'Week-end dans le désert' }).click()
  await expect(page).toHaveURL(/locale=es&focus=translations\.es\.short_description/)
  await ready(page)
  const short = page.getByTestId('short-es')
  await expect(short).toBeFocused()
  await short.fill('[e2e] Un fin de semana en el desierto, con dos noches en jaima.')
  await page.getByTestId('save-top').click()
  await expect(page.getByTestId('locale-publication-es')).toContainText('Complet, non publié')
  await page.getByTestId('publish-es').click()
  await expect(page.getByTestId('locale-publication-es')).toContainText('Publié')

  const guest = await (await visitor(browser)).newPage()
  const res = await guest.goto('/es/paquetes/fin-de-semana-desierto')
  expect(res?.status()).toBe(200)
  await expect(guest.locator('html')).toHaveAttribute('lang', 'es')
  await expect(guest.getByRole('heading', { level: 1 })).toContainText('Fin de semana en el desierto')
  // Its Spanish URL is in the Spanish sitemap, with the French alternate.
  await expect.poll(async () => {
    const xml = await (await guest.request.get(`${ORIGIN}/sitemaps/es/packages.xml`)).text()
    return /\/es\/paquetes\/fin-de-semana-desierto<\/loc>[\s\S]*?hreflang="fr"/.test(xml)
  }, { timeout: 30_000 }).toBe(true)
  await staff.close()
  await restorePackage(browser)
})

test('a German preview link shows the prepared language, never indexed, also at 320 px', async ({ browser }) => {
  const staff = await browser.newContext({ baseURL: ORIGIN, storageState: STAFF_STATE })
  const created = await staff.request.post(`${API}/v1/admin/locales/de/preview-links`, { data: { label: '[e2e] review', days: 1 }, headers: { Origin: ORIGIN } })
  expect(created.ok(), await created.text()).toBeTruthy()
  const { token } = await created.json() as { token: string }
  await staff.close()

  // Without the link: not found.
  const stranger = await (await visitor(browser)).newPage()
  expect((await stranger.goto('/de/aktivitaeten/besuch-bauernhof'))?.status()).toBe(404)

  const reviewer = await visitor(browser, { width: 320, height: 720 })
  const page = await reviewer.newPage()
  await page.goto(`/de/aktivitaeten/besuch-bauernhof?mz_preview=${token}`)
  await expect(page).toHaveURL(/\/de\/aktivitaeten\/besuch-bauernhof$/)
  await ready(page)
  await expect(page.getByTestId('locale-preview-banner')).toBeVisible()
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Besuch auf dem Bauernhof')
  const again = await page.request.get(`${ORIGIN}/de/aktivitaeten/besuch-bauernhof`)
  expect(again.headers()['x-robots-tag']).toContain('noindex')
  expect(again.headers()['cache-control']).toContain('no-store')
  // German at 320 px: no horizontal scrolling, no clipped button label.
  const layout = await page.evaluate(() => ({
    overflow: document.documentElement.scrollWidth - window.innerWidth,
    clipped: [...document.querySelectorAll('button, a')].filter((e) => {
      const el = e as HTMLElement
      return el.offsetWidth > 0 && getComputedStyle(el).visibility !== 'hidden' && !el.closest('.sr-only')
        && el.scrollWidth > el.clientWidth + 1 && (el.textContent ?? '').trim().length > 0
    }).map(e => (e.textContent ?? '').trim().slice(0, 40)),
  }))
  expect(layout.overflow).toBeLessThanOrEqual(0)
  expect(layout.clipped.filter(t => !/Zum Inhalt/.test(t))).toEqual([])
  await reviewer.close()
})

test('German cannot launch before its checklist passes; Spanish can be withdrawn and launched again', async ({ browser }) => {
  const staff = await browser.newContext({ baseURL: ORIGIN, storageState: STAFF_STATE })
  const page = await staff.newPage()
  await page.goto('/admin/settings/languages')
  await ready(page)
  await page.getByTestId('launch-de').click()
  await expect(page.getByTestId('launch-checklist')).toBeVisible()
  await expect(page.getByTestId('check-home')).toBeVisible()
  await expect(page.getByTestId('launch-confirm')).toBeDisabled()
  await page.keyboard.press('Escape')

  // Spanish must be launchable again before it is withdrawn (never left offline by a failure).
  const check = await staff.request.get(`${API}/v1/admin/locales/es/launch-checklist`, { headers: { Origin: ORIGIN } })
  const { data } = await check.json() as { data: { ready: boolean, checks: { key: string, blocking: boolean, ok: boolean, items: unknown[] }[] } }
  expect(data.ready, JSON.stringify(data.checks.filter(c => c.blocking && !c.ok))).toBe(true)
  await page.getByTestId('withdraw-es').click()
  await page.getByTestId('withdraw-confirm').click()
  await expect(page.getByTestId('locale-row-es')).toContainText('Retirée')
  const guest = await (await visitor(browser)).newPage()
  await expect.poll(async () => (await guest.request.get(`${ORIGIN}/es/actividades`, { maxRedirects: 0 })).status(), { timeout: 30_000 }).toBe(302)

  await page.getByTestId('launch-es').click()
  await expect(page.getByTestId('launch-confirm')).toBeEnabled()
  await page.getByTestId('launch-confirm').click()
  await expect(page.getByTestId('locale-row-es')).toContainText('En ligne')
  await expect.poll(async () => (await guest.request.get(`${ORIGIN}/es/actividades`, { maxRedirects: 0 })).status(), { timeout: 30_000 }).toBe(200)
  await staff.close()
})

test('a booking made in Spanish is confirmed in Spanish, by email too', async ({ page }) => {
  const email = `ana-${Date.now()}@example.com`
  const [arrival, departure] = [day(base + 40), day(base + 42)]
  await page.goto(`/es/alojamientos?checkin=${arrival}&checkout=${departure}&adults=2`)
  await ready(page)
  const result = page.getByTestId('result-jaima-nomada')
  await result.getByTestId('see-rates').click()
  await result.getByTestId('rate-reserve').first().click()
  await expect(page).toHaveURL(/\/es\/trip/)
  await ready(page)
  await page.getByTestId('trip-continue').click()
  await fillCheckout(page, email)
  await page.getByTestId('option-on_site').check()
  await page.getByTestId('checkout-submit').click()
  await expect(page.getByTestId('booking-page')).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute('lang', 'es')
  // The email: the Spanish template (migration 0040) with Spanish dates, never French.
  const mail = await mailMatching(email, /[\s\S]*El equipo de[\s\S]*/)
  expect(mail[0]).toMatch(MONTHS_ES)
})
