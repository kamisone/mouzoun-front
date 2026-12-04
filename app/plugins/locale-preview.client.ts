/**
 * Browsing through a language preview link: the browser's own calls to the public API carry the
 * token (`X-Locale-Preview`, from the `mz-locale-preview` cookie set by the server), so pages
 * loaded after the first one stay in the previewed language.
 *
 * The wrapper sits on `window.fetch`: the API clients are `$fetch.create({ onRequest })`
 * instances, whose own `onRequest` replaces any inherited one, while ofetch looks up
 * `globalThis.fetch` on every call. Admin calls never carry it.
 */
export default defineNuxtPlugin(() => {
  const token = useCookie<string | null>('mz-locale-preview').value
  if (!token) return
  const api = String(useRuntimeConfig().public.apiBase).replace(/\/$/, '')
  const original = window.fetch.bind(window)
  window.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    if (!url.startsWith(api) || url.startsWith(`${api}/v1/admin`)) return original(input, init)
    const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined))
    headers.set('x-locale-preview', token)
    return original(input, { ...init, headers })
  }) as typeof window.fetch
})
