import type { AnalyticsEventName, AnalyticsEvents } from '~/utils/analytics-events'
import type { AnalyticsConfig } from '~/utils/analytics-client'
import { applyGoogleConsent, forwardToGa4, googleChoices, googleTags, sendAdsConversion } from '~/utils/google-tags'

let tracker: Tracker | null = null

/** The one tracker of the page (client only). */
export function analyticsTracker(): Tracker | null {
  if (import.meta.server) return null
  if (tracker) return tracker
  const config = useRuntimeConfig().public
  const url = `${config.apiBase}/v1/collect`
  const router = useRouter()
  const nuxt = useNuxtApp()
  tracker = new Tracker({
    now: () => Date.now(),
    consent: () => readChoices(),
    optOut: optOutSignal,
    cookie: readCookie,
    setCookie: writeCookie,
    session: {
      get: () => {
        try {
          return sessionStorage.getItem(SESSION_KEY)
        }
        catch {
          return null
        }
      },
      set: (v) => {
        try {
          sessionStorage.setItem(SESSION_KEY, v)
        }
        catch { /* storage blocked: a new session each page */ }
      },
    },
    page: () => {
      const r = router.currentRoute.value
      return { path: r.fullPath, route: typeof r.name === 'string' ? r.name : undefined, admin: r.path.startsWith('/admin') }
    },
    referrer: () => document.referrer,
    locale: () => (nuxt.$i18n as { locale: { value: string } }).locale.value,
    webdriver: () => navigator.webdriver === true,
    beacon: (body) => {
      try {
        return navigator.sendBeacon?.(url, new Blob([body], { type: 'text/plain' })) ?? false
      }
      catch {
        return false
      }
    },
    post: body => fetch(url, { method: 'POST', body, keepalive: true, credentials: 'include', headers: { 'content-type': 'text/plain' } })
      .then(r => r.ok)
      .catch(() => false),
    uuid: () => crypto.randomUUID(),
  })
  return tracker
}

/** Loads the settings and starts sending (plugins/analytics.client.ts, after hydration). */
export async function startAnalytics() {
  const t = analyticsTracker()
  if (!t || t.started) return
  try {
    t.config = await $fetch<AnalyticsConfig>('/v1/analytics/config', { baseURL: useRuntimeConfig().public.apiBase })
  }
  catch {
    t.config = { enabled: false, exempt_mode: false, session_timeout_minutes: 30 }
  }
  t.started = true
  googleTags.value = { ga4: t.config.ga4_measurement_id ?? null, ads: t.config.google_ads_conversion ?? null }
  applyGoogleConsent(googleTags.value, googleChoices(readChoices(), optOutSignal()))
  t.flush()
  setInterval(() => t.flush(), 5000)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') t.flush()
  })
  addEventListener('pagehide', () => t.flush())
}

/**
 * Analytics events (one helper, typed from back/analytics/events.json). First party: the API's
 * collector. With the full measurement accepted, the same events also go to Google Analytics 4
 * when the owner set it up (utils/google-tags.ts), otherwise to `window.dataLayer`.
 */
export function useAnalytics() {
  function track<N extends AnalyticsEventName>(name: N, props: AnalyticsEvents[N]) {
    if (import.meta.server) return
    // Conversions are recorded by the API itself (a browser copy would be refused anyway).
    if (!SERVER_ONLY_EVENTS.includes(name)) analyticsTracker()?.track(name, props)
    const choices = googleChoices(readChoices(), optOutSignal())
    if (choices?.analytics && !forwardToGa4(name, props as Record<string, unknown>, choices)) {
      const w = window as unknown as { dataLayer?: unknown[] }
      w.dataLayer ??= []
      w.dataLayer.push({ event: name, ...props })
    }
  }
  /**
   * `purchase` for Google (GA4 / Ads conversion, with consent) or the dataLayer, once per
   * booking or order: the first-party conversion is recorded by the API when the payment is
   * confirmed. The reference only names the local marker; it is never sent.
   */
  function purchaseOnce(reference: string, valueCents: number, currency = 'EUR', funnel: 'booking' | 'shop' = 'booking') {
    if (import.meta.server) return
    const key = `mz-purchase-${reference}`
    try {
      if (localStorage.getItem(key)) return
      localStorage.setItem(key, '1')
    }
    catch { /* without storage the event may repeat on reload: acceptable */ }
    track('purchase', { funnel, value_minor: valueCents, currency })
    sendAdsConversion(valueCents, currency, googleChoices(readChoices(), optOutSignal()))
  }
  /** The measurement context sent with a checkout (the API records the conversion). */
  function checkoutContext() {
    return import.meta.server ? undefined : analyticsTracker()?.checkout()
  }
  return { track, purchaseOnce, checkoutContext }
}
