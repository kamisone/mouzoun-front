import { setResponseHeaders } from 'h3'

/**
 * A page rendered through a language preview link (server/middleware/locale-gate.ts): never
 * cached (Nitro stores no `private, no-store` response, so the preview cannot reach the public
 * cache), never indexed, and the banner knows which language it previews.
 */
export default defineNuxtPlugin(() => {
  const event = useRequestEvent()
  const preview = event?.context.localePreview as { locale: string } | undefined
  if (!event || !preview) return
  setResponseHeaders(event, { 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex, nofollow' })
  useState<string | null>('locale-preview').value = preview.locale
})
