/**
 * Language preview links: while a request renders a language through a preview link
 * (`event.context.localePreview`, set by server/middleware/locale-gate.ts), every call to the
 * API carries its token (`X-Locale-Preview`), so the API serves that language.
 *
 * The wrapper sits on `globalThis.fetch`, where both `$fetch` and `useFetch` (`event.$fetch`,
 * bound to Nitro's own `$fetch`) end for calls to another host. The request is found through
 * Nitro's async context (`useEvent()`), never a process-wide variable, so two visitors never
 * share a preview.
 */
export default defineNitroPlugin(() => {
  const base = String(useRuntimeConfig().apiInternalBase).replace(/\/$/, '')
  const original = globalThis.fetch
  globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
    let preview: { token: string } | undefined
    try {
      preview = useEvent()?.context?.localePreview as { token: string } | undefined
    }
    catch {
      preview = undefined
    }
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    if (!preview || !url.startsWith(base)) return original(input, init)
    const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined))
    headers.set('x-locale-preview', preview.token)
    return original(input, { ...init, headers })
  }) as typeof globalThis.fetch
})
