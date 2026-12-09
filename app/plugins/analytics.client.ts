/**
 * Audience measurement: a `page_view` for the first page (server-rendered) and every route
 * change, then batches sent once the page is hydrated (composables/useAnalytics.ts).
 */
export default defineNuxtPlugin((nuxt) => {
  const router = useRouter()
  const { track } = useAnalytics()
  let previous: string | undefined
  const view = (name: unknown) => {
    track('page_view', { prev_route_name: previous })
    previous = typeof name === 'string' ? name : undefined
  }
  nuxt.hook('app:mounted', () => {
    view(router.currentRoute.value.name)
    router.afterEach((to, from) => {
      if (to.fullPath !== from.fullPath && to.path !== from.path) view(to.name)
    })
  })
  // Contact links anywhere on the site (sections, footer, product pages): one listener.
  addEventListener('click', (e) => {
    const a = (e.target as Element | null)?.closest?.('a[href]')
    if (!a) return
    const event = contactLink(a.getAttribute('href') ?? '')
    if (!event) return
    const placement = a.closest('[data-analytics-placement]')?.getAttribute('data-analytics-placement')
      ?? (a.closest('footer') ? 'footer' : a.closest('header') ? 'header' : a.closest('section[id], [data-section]')?.getAttribute('data-section') ?? 'page')
    track(event, { placement })
  }, { capture: true, passive: true })
  onNuxtReady(() => startAnalytics())
})
