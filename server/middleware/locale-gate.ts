/**
 * Languages on the public site, before any page renders:
 * - `/`: the visitor's language among the **public** ones: the switcher's cookie (`mz-locale`)
 *   wins, then the best `Accept-Language` match, else the default (served here). Another language
 *   answers 302 to its home, with `Vary: Accept-Language, Cookie`. Localized URLs are never
 *   redirected (`/fr/...`, `/en/...` keep their language whatever the browser says).
 * - a preview link (`?mz_preview=<token>`, Admin › Langues) is checked, kept in a cookie and the
 *   address cleaned; with a valid token, its language renders although not public, with
 *   `X-Robots-Tag: noindex, nofollow` and `Cache-Control: private, no-store` (never cached here:
 *   the render marks itself no-store, plugins/locale-preview.server.ts), and the API calls carry
 *   the token (server/plugins/locale-preview.ts);
 * - `/<code>/...` of a language taken off the site (withdrawn): 302 to the default home;
 * - `/<code>/...` of a language that is built but not public (being prepared): 404.
 *
 * A page's `_payload.json` (fetched by the browser after the first render) follows the rules of
 * its page: rendered with the same preview, refused the same way.
 */
export default defineEventHandler(async (event) => {
  if (event.method !== 'GET' && event.method !== 'HEAD') return
  const url = getRequestURL(event)
  const payload = url.pathname.endsWith('/_payload.json')
  const path = payload ? url.pathname.slice(0, -'/_payload.json'.length) || '/' : url.pathname
  if (!payload && isSkipped(path)) return
  const { locales, withdrawn, loaded } = await publicLocales(event)
  if (!loaded) return
  const defaultCode = locales.find(l => l.is_default)?.code ?? 'fr'
  const first = path.split('/')[1] ?? ''
  const built = (useRuntimeConfig(event).public.uiLocales as string[] | undefined) ?? []
  const isPublic = (code: string) => locales.some(l => l.code === code)

  // A preview link: remember the token and drop it from the address.
  const fromQuery = payload ? null : url.searchParams.get(PREVIEW_PARAM)
  if (fromQuery) {
    const locale = await previewLocale(event, fromQuery)
    url.searchParams.delete(PREVIEW_PARAM)
    const clean = `${url.pathname}${url.search}`
    if (locale) {
      setCookie(event, PREVIEW_COOKIE, fromQuery, { path: '/', sameSite: 'lax', httpOnly: false, secure: url.protocol === 'https:', maxAge: 60 * 60 * 24 * 14 })
      setResponseHeaders(event, { 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex, nofollow' })
      return sendRedirect(event, built.includes(first) ? clean : `/${locale}`, 302)
    }
    deleteCookie(event, PREVIEW_COOKIE, { path: '/' })
    return sendRedirect(event, clean, 302)
  }

  if (path === '/' && !payload) {
    appendResponseHeader(event, 'Vary', 'Accept-Language, Cookie')
    const cookie = getCookie(event, 'mz-locale')
    const chosen = cookie && isPublic(cookie)
      ? cookie
      : negotiateLocale(getRequestHeader(event, 'accept-language'), locales) ?? defaultCode
    if (chosen !== defaultCode) {
      setResponseHeader(event, 'Cache-Control', 'private, no-cache')
      return sendRedirect(event, `/${chosen}${url.search}`, 302)
    }
    return
  }

  if (!built.includes(first) || isPublic(first)) return
  const token = getCookie(event, PREVIEW_COOKIE)
  if (token && await previewLocale(event, token) === first) {
    event.context.localePreview = { token, locale: first }
    setResponseHeaders(event, { 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex, nofollow' })
    return
  }
  if (withdrawn.includes(first)) {
    setResponseHeader(event, 'Cache-Control', 'private, no-cache')
    return sendRedirect(event, '/', 302)
  }
  throw createError({ statusCode: 404, statusMessage: 'Not found' })
})
