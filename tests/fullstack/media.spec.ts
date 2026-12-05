import type { APIRequestContext, Page } from '@playwright/test'
import { API, ORIGIN, expect, test } from './fixtures'
import { noSeriousA11yIssues, ready } from './helpers'
import { brokenPng, pdf, png } from './media-files'

/**
 * The Médiathèque end to end, against the real API and media worker: open it from the menu,
 * create a folder, drop three photos and upload a PDF, follow them to "Prêt", describe a photo
 * in two languages and set its focal point; give a stay its cover and gallery through the shared
 * picker (one existing photo, one uploaded from the picker); try to delete the cover: refused
 * with its uses, then "Remplacer partout" and the public stay page shows the new photo; trash,
 * restore and purge; a failed file replacement keeps the current file; the "Alt manquant" and
 * "Inutilisé" filters; axe on the library and the picker, a phone-width pass, and Arabic (RTL).
 */
test.describe.configure({ mode: 'serial' })

const stamp = Date.now().toString(36)
const seed = Number.parseInt(stamp.slice(-4), 36)
const NAMES = { a: `dune-${stamp}.png`, b: `puits-${stamp}.png`, c: `palmier-${stamp}.png`, doc: `tarifs-${stamp}.pdf`, up: `khaima-${stamp}.png` }
const FOLDER = `E2E ${stamp}`

async function staffApi(request: APIRequestContext, method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE', path: string, data?: unknown) {
  const res = await request.fetch(`${API}/v1/admin${path}`, { method, data, headers: { Origin: ORIGIN } })
  expect(res.ok(), `${method} ${path}: ${res.status()} ${await res.text()}`).toBeTruthy()
  return res.status() === 204 ? null : res.json()
}
/** The library's id of a file, by name (the API search). */
async function mediaId(request: APIRequestContext, name: string, trash = false): Promise<string> {
  const page = await staffApi(request, 'GET', `/media/browse?q=${encodeURIComponent(name)}${trash ? '&trash=true' : ''}`)
  const item = page.data.find((m: { original_filename: string }) => m.original_filename === name)
  expect(item, `${name} in the library`).toBeTruthy()
  return item.id
}
/** Drops files on the page, like the Finder does. */
async function dropFiles(page: Page, files: { name: string, mime: string, buffer: Buffer }[]) {
  await page.evaluate(async (list) => {
    const dt = new DataTransfer()
    for (const f of list) dt.items.add(new File([Uint8Array.from(atob(f.b64), c => c.charCodeAt(0))], f.name, { type: f.mime }))
    const fire = (type: string) => document.body.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: dt }))
    fire('dragenter')
    fire('dragover')
    fire('drop')
  }, files.map(f => ({ name: f.name, mime: f.mime, b64: f.buffer.toString('base64') })))
}
const tile = (page: Page, name: string) => page.getByTestId(`media-tile-${name}`)
async function openLibrary(page: Page, query = '') {
  await page.goto(`/admin/media${query}`)
  await ready(page)
  await expect(page.getByTestId('media-toolbar')).toBeVisible()
}

/**
 * The admin sidebar (Nuxt UI navigation accordions) has a known `aria-allowed-attr` issue of its
 * own, outside the Médiathèque: left out here, reported separately.
 */
const SIDEBAR = ['[data-testid="admin-sidebar"]']
let stayId = ''
let staySlug = ''

test('the library opens from the menu; files dropped and uploaded are processed, described and framed', async ({ page, request }) => {
  await page.goto('/admin')
  await ready(page)
  const nav = page.getByRole('link', { name: 'Médiathèque' })
  await expect(nav).toBeVisible()
  await expect(nav).not.toContainText('Bientôt')
  await nav.click()
  await expect(page).toHaveURL(/\/admin\/media/)
  await ready(page)

  // A folder; the uploads go where the library is open.
  await page.getByTestId('folder-new').click()
  await page.getByTestId('folder-name').fill(FOLDER)
  await page.getByTestId('folder-name').press('Enter')
  await page.getByTestId(`folder-item-${FOLDER}`).click()
  await expect(page).toHaveURL(/place=/)

  await dropFiles(page, [
    { name: NAMES.a, mime: 'image/png', buffer: png(1600, 1000, seed) },
    { name: NAMES.b, mime: 'image/png', buffer: png(1600, 1000, seed + 1) },
    { name: NAMES.c, mime: 'image/png', buffer: png(900, 900, seed + 2) },
  ])
  await page.getByTestId('media-upload-input').setInputFiles({ name: NAMES.doc, mimeType: 'application/pdf', buffer: pdf(stamp) })
  for (const name of [NAMES.a, NAMES.b, NAMES.c, NAMES.doc]) {
    await expect(page.getByTestId(`queue-${name}`)).toHaveAttribute('data-state', 'ready', { timeout: 60_000 })
    await expect(tile(page, name)).toBeVisible()
  }

  // Describe the dune in French and English, and move its focal point.
  await tile(page, NAMES.a).dblclick()
  const detail = page.getByTestId('media-detail')
  await expect(detail).toBeVisible()
  await detail.getByTestId('alt-fr').fill('Une dune au coucher du soleil')
  await detail.getByTestId('detail-locales').getByRole('tab', { name: /EN/ }).click()
  await detail.getByTestId('alt-en').fill('A dune at sunset')
  const frame = detail.getByTestId('focal-frame')
  const box = (await frame.boundingBox())!
  const preview = detail.getByTestId('focal-preview').first().locator('img')
  const before = await preview.getAttribute('style')
  await frame.click({ position: { x: box.width * 0.1, y: box.height * 0.5 } })
  await expect.poll(() => preview.getAttribute('style')).not.toBe(before)
  await frame.press('ArrowRight')
  await detail.getByTestId('detail-save').click()
  await expect(page.getByText('Fichier enregistré').first()).toBeVisible()
  const saved = await staffApi(request, 'GET', `/media/${await mediaId(request, NAMES.a)}/detail`)
  expect(saved.translations.fr.alt_text).toBe('Une dune au coucher du soleil')
  expect(saved.translations.en.alt_text).toBe('A dune at sunset')
  expect(saved.focal[0]).toBeCloseTo(0.11, 1)
  // The puits gets its French alt too (it will replace the dune).
  const puits = await mediaId(request, NAMES.b)
  await staffApi(request, 'PUT', `/media/${puits}/texts`, { translations: { fr: { alt_text: 'Le puits du camp' } } })
})

test('a stay gets its cover and gallery through the shared picker', async ({ page, request }) => {
  const stays = await staffApi(request, 'GET', '/catalog/stays')
  // A published stay not live in a strict language (es/de): those would also need the new
  // photos' alt text in that language, and the editor would offer to take it offline there.
  let stay: { id: string } | undefined
  for (const s of stays.data.filter((x: { status: string }) => x.status === 'published')) {
    const status = await staffApi(request, 'GET', `/i18n/product/${s.id}/status`)
    if (!status.data.some((l: { strict: boolean, published: boolean }) => l.strict && l.published)) {
      stay = s
      break
    }
  }
  expect(stay, 'a published stay, live in no strict language, in the seed').toBeTruthy()
  stayId = stay!.id
  const detail = await staffApi(request, 'GET', `/catalog/stays/${stayId}`)
  staySlug = detail.translations.fr.slug

  await page.goto(`/admin/catalog/stays/${stayId}?tab=media`)
  await ready(page)
  // Cover: an existing photo of the library.
  const cover = page.getByTestId('media-field').filter({ hasText: 'Image de couverture' })
  await cover.getByRole('button', { name: /Choisir dans la médiathèque|Remplacer/ }).first().click()
  const picker = page.getByRole('dialog', { name: 'Image de couverture' })
  await picker.getByTestId('media-search').fill(NAMES.a)
  await picker.getByRole('option', { name: new RegExp(NAMES.a) }).click()
  await picker.getByTestId('picker-confirm').click()
  await expect(picker).toBeHidden()
  await expect(cover.getByTestId('media-field-alt')).toContainText('Texte alternatif')

  // Gallery: the dune again, and a photo uploaded from the picker (asked for its alt text).
  const gallery = page.getByTestId('media-field').filter({ hasText: 'Galerie photos' })
  await gallery.getByTestId('media-field-choose').click()
  const many = page.getByRole('dialog', { name: 'Galerie photos' })
  await many.getByTestId('media-search').fill(NAMES.a)
  await many.getByRole('option', { name: new RegExp(NAMES.a) }).click()
  await many.getByRole('tab', { name: 'Téléverser' }).click()
  await many.getByTestId('picker-file').setInputFiles({ name: NAMES.up, mimeType: 'image/png', buffer: png(1600, 1067, seed + 3) })
  const trayAlt = many.getByTestId(`tray-alt-${NAMES.up}`)
  await expect(trayAlt).toBeVisible({ timeout: 60_000 })
  await expect(many.getByTestId('picker-confirm')).toBeDisabled()
  await trayAlt.fill('Une khaïma sous les étoiles')
  await many.getByTestId('picker-confirm').click()
  await expect(many).toBeHidden()
  await expect(gallery.getByTestId('media-list-item-1')).toBeVisible()
  await page.getByTestId('catalog-save').click()
  await expect(page.getByText('Enregistré', { exact: true }).first()).toBeVisible()

  const saved = await staffApi(request, 'GET', `/catalog/stays/${stayId}`)
  const dune = await mediaId(request, NAMES.a)
  expect(saved.cover_media_id).toBe(dune)
  // Added after the stay's own photos, in the order picked.
  expect(saved.gallery_media_ids.slice(-2)).toEqual([dune, await mediaId(request, NAMES.up)])
})

test('a used photo cannot be deleted; "Remplacer partout" swaps it and the stay page shows the new one', async ({ page, request }) => {
  const dune = await mediaId(request, NAMES.a)
  const puits = await mediaId(request, NAMES.b)
  await openLibrary(page, `?q=${encodeURIComponent(NAMES.a)}`)
  await tile(page, NAMES.a).click()
  await tile(page, NAMES.a).press('Delete')
  const dialog = page.getByTestId('media-delete-dialog').or(page.getByRole('dialog', { name: /Supprimer/ }))
  const uses = page.getByTestId('media-usages')
  await expect(uses).toBeVisible()
  await expect(uses).toContainText('Hébergement')
  await expect(uses).toContainText('Image de couverture')
  await expect(uses).toContainText('Galerie')
  await expect(uses.getByRole('link', { name: 'Ouvrir' }).first()).toHaveAttribute('href', `/admin/catalog/stays/${stayId}`)
  await expect(page.getByTestId('media-delete-confirm')).toHaveCount(0)

  await page.getByTestId('replace-everywhere').click()
  const picker = page.getByRole('dialog', { name: 'Choisir le fichier de remplacement' })
  await picker.getByTestId('media-search').fill(NAMES.b)
  await picker.getByRole('option', { name: new RegExp(NAMES.b) }).click()
  await picker.getByTestId('picker-confirm').click()
  await expect(page.getByText(/Remplacé partout/).first()).toBeVisible()
  await expect(dialog).toBeHidden()

  const saved = await staffApi(request, 'GET', `/catalog/stays/${stayId}`)
  expect(saved.cover_media_id).toBe(puits)
  // In the gallery, at the dune's place.
  expect(saved.gallery_media_ids.slice(-2)[0]).toBe(puits)
  expect(saved.gallery_media_ids).not.toContain(dune)
  const trashed = await staffApi(request, 'GET', `/media/browse?trash=true&q=${encodeURIComponent(NAMES.a)}`)
  expect(trashed.data.map((m: { id: string }) => m.id)).toContain(dune)

  // The public page shows the puits (its first gallery photo), never the dune.
  await expect.poll(async () => {
    const html = await (await request.get(`${ORIGIN}/stays/${staySlug}`)).text()
    return html.includes(puits) && !html.includes(dune)
  }, { timeout: 30_000 }).toBe(true)
})

test('trash: restore, then delete for good', async ({ page, request }) => {
  const dune = await mediaId(request, NAMES.a, true)
  await openLibrary(page, '?place=trash')
  await expect(tile(page, NAMES.a)).toBeVisible()
  await expect(tile(page, NAMES.a)).toContainText('Supprimé dans')
  await tile(page, NAMES.a).click()
  await page.getByTestId('bulk-restore').click()
  await expect(tile(page, NAMES.a)).toBeHidden()
  await openLibrary(page, `?q=${encodeURIComponent(NAMES.a)}`)
  await expect(tile(page, NAMES.a)).toBeVisible()

  // Unused now: to the trash after a confirmation, then purged.
  await tile(page, NAMES.a).click()
  await page.getByTestId('bulk-delete').click()
  await page.getByTestId('media-delete-confirm').click()
  await expect(tile(page, NAMES.a)).toBeHidden()
  await openLibrary(page, '?place=trash')
  await tile(page, NAMES.a).click()
  await page.getByTestId('bulk-purge').click()
  const confirm = page.getByRole('dialog', { name: /Supprimer définitivement/ })
  await expect(confirm).toContainText(NAMES.a)
  await confirm.getByRole('button', { name: 'Supprimer définitivement' }).click()
  await expect(tile(page, NAMES.a)).toBeHidden()
  const res = await request.fetch(`${API}/v1/admin/media/${dune}/detail`, { headers: { Origin: ORIGIN } })
  expect(res.status()).toBe(404)
})

test('a failed file replacement keeps the current file online', async ({ page, request }) => {
  const puits = await mediaId(request, NAMES.b)
  const before = await staffApi(request, 'GET', `/media/${puits}/detail`)
  await openLibrary(page, `?media=${puits}`)
  const detail = page.getByTestId('media-detail')
  await expect(detail).toBeVisible()
  await detail.locator('input[type="file"]').setInputFiles({ name: `illisible-${stamp}.png`, mimeType: 'image/png', buffer: brokenPng(seed) })
  await expect(page.getByText(/Nouveau fichier/).first()).toBeVisible()
  // The worker refuses it: the panel says so, the name and the URL do not change.
  await expect(detail.getByText(/Le remplacement a échoué/)).toBeVisible({ timeout: 60_000 })
  await expect(detail.getByRole('heading', { level: 2 })).toHaveText(NAMES.b)
  const after = await staffApi(request, 'GET', `/media/${puits}/detail`)
  expect(after.item.url).toBe(before.item.url)
  expect(after.technical.version).toBe(before.technical.version)
  expect(after.replacing).toBe(false)
})

test('the "Alt manquant" and "Inutilisé" filters', async ({ page }) => {
  await openLibrary(page, `?q=${stamp}&missing_alt=fr`)
  await expect(tile(page, NAMES.c)).toBeVisible()
  await expect(tile(page, NAMES.b)).toBeHidden()
  await openLibrary(page, `?q=${stamp}&place=unused`)
  await expect(tile(page, NAMES.c)).toBeVisible()
  await expect(tile(page, NAMES.doc)).toBeVisible()
  await expect(tile(page, NAMES.b)).toBeHidden()
})

test('accessible: the library and the picker (axe), at phone width too', async ({ page }) => {
  await openLibrary(page)
  await noSeriousA11yIssues(page, SIDEBAR)
  await page.goto('/admin/settings/site-images')
  await ready(page)
  await page.getByTestId('media-field-choose').first().click()
  await expect(page.getByTestId('media-picker').or(page.getByRole('dialog')).first()).toBeVisible()
  await expect(page.getByRole('dialog').first()).toHaveAttribute('aria-modal', 'true')
  await noSeriousA11yIssues(page, SIDEBAR)
  await page.keyboard.press('Escape')

  await page.setViewportSize({ width: 390, height: 844 })
  await openLibrary(page, `?q=${stamp}`)
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  expect(overflow).toBeLessThanOrEqual(0)
  // On a phone: tap to select, then "Détails" in the selection bar (no double-click).
  await tile(page, NAMES.b).click()
  await page.getByTestId('bulk-open').click()
  const panel = page.getByTestId('media-detail')
  await expect(panel).toBeVisible()
  expect((await panel.boundingBox())!.width).toBeGreaterThan(330)
  await noSeriousA11yIssues(page, SIDEBAR)
})

test('in Arabic, the library, the picker and the alt text tab are right to left', async ({ page, context, request }) => {
  await context.addCookies([{ name: 'mz-admin-locale', value: 'ar', url: ORIGIN }])
  const puits = await mediaId(request, NAMES.b)
  await openLibrary(page, `?q=${stamp}`)
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('مكتبة الوسائط')
  await noSeriousA11yIssues(page, SIDEBAR)
  await openLibrary(page, `?media=${puits}`)
  const detail = page.getByTestId('media-detail')
  await detail.getByTestId('detail-locales').getByRole('tab', { name: /AR/ }).click()
  await expect(detail.getByTestId('alt-ar').locator('xpath=ancestor::*[@dir][1]')).toHaveAttribute('dir', 'rtl')
  await page.goto('/admin/settings/site-images')
  await ready(page)
  await page.getByTestId('media-field-choose').first().click()
  await expect(page.getByRole('dialog').first()).toBeVisible()
  await expect(page.getByRole('dialog').first()).toContainText('المكتبة')
  await noSeriousA11yIssues(page, SIDEBAR)
})
