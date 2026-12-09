import { shallowRef } from 'vue'
import { deleteCookie } from './consent'

/**
 * Optional Google Analytics 4 and Google Ads conversion (Statistiques › Réglages; off by
 * default). Never the source of truth: the first-party statistics are.
 *
 * "Basic" consent mode: `gtag.js` is not requested at all before consent. GA4 loads once the
 * full audience measurement is accepted, Google Ads only with the advertising consent; the
 * Consent Mode v2 states follow the banner. A withdrawal sets the states to denied, disables
 * GA4 for the rest of the page (`ga-disable-…`) and deletes Google's cookies.
 */
export interface GoogleTags {
  ga4: string | null
  ads: string | null
}

export interface GoogleChoices { analytics: boolean, marketing: boolean }

/** The public settings (`/v1/analytics/config`), once loaded. */
export const googleTags = shallowRef<GoogleTags | null>(null)

type Gtag = (...args: unknown[]) => void
interface GoogleWindow { dataLayer?: unknown[], gtag?: Gtag, [k: `ga-disable-${string}`]: boolean | undefined }

let loaded = false
const configured = new Set<string>()

/** `AW-123/label` → `AW-123`. */
export const adsAccount = (conversion: string) => conversion.split('/')[0]!

/** Consent Mode v2 states from the visitor's choices. */
export function consentStates(c: GoogleChoices) {
  const ads = c.marketing ? 'granted' : 'denied'
  return {
    analytics_storage: c.analytics ? 'granted' : 'denied',
    ad_storage: ads,
    ad_user_data: ads,
    ad_personalization: ads,
  }
}

/** Which tags the choices allow. */
export function allowedTags(tags: GoogleTags | null, c: GoogleChoices | null): { ga4: boolean, ads: boolean } {
  return { ga4: !!tags?.ga4 && !!c?.analytics, ads: !!tags?.ads && !!c?.marketing }
}

function gtag(...args: unknown[]) {
  const w = window as unknown as GoogleWindow
  w.dataLayer ??= []
  // gtag.js reads `arguments` objects, not arrays.
  // eslint-disable-next-line prefer-rest-params
  w.gtag ??= function () { w.dataLayer!.push(arguments) }
  w.gtag(...args)
}

/** Applies the visitor's choices: loads the tags they allow, updates or withdraws the rest. */
export function applyGoogleConsent(tags: GoogleTags | null, c: GoogleChoices | null) {
  if (import.meta.server || !tags || (!tags.ga4 && !tags.ads)) return
  const allowed = allowedTags(tags, c)
  const w = window as unknown as GoogleWindow
  if (!loaded) {
    if (!allowed.ga4 && !allowed.ads) return
    gtag('consent', 'default', consentStates(c!))
    gtag('js', new Date())
    const script = document.createElement('script')
    script.async = true
    script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(allowed.ga4 ? tags.ga4! : adsAccount(tags.ads!))}`
    document.head.appendChild(script)
    loaded = true
  }
  else {
    gtag('consent', 'update', consentStates(c ?? { analytics: false, marketing: false }))
  }
  if (tags.ga4) {
    w[`ga-disable-${tags.ga4}`] = !allowed.ga4
    if (allowed.ga4 && !configured.has(tags.ga4)) {
      // Our own page views are forwarded (one helper, two sinks).
      gtag('config', tags.ga4, { send_page_view: false })
      configured.add(tags.ga4)
    }
  }
  if (allowed.ads && tags.ads && !configured.has(adsAccount(tags.ads))) {
    gtag('config', adsAccount(tags.ads))
    configured.add(adsAccount(tags.ads))
  }
  if (!allowed.ga4) forgetGoogleCookies(/^_ga/)
  if (!allowed.ads) forgetGoogleCookies(/^_gcl_/)
}

function forgetGoogleCookies(prefix: RegExp) {
  try {
    for (const c of document.cookie.split('; ')) {
      const name = c.split('=')[0]!
      if (!prefix.test(name)) continue
      deleteCookie(name)
      // Google sets them on the registrable domain too.
      const host = location.hostname.split('.').slice(-2).join('.')
      document.cookie = `${name}=; Max-Age=0; Path=/; Domain=.${host}`
    }
  }
  catch { /* cookies blocked */ }
}

/** Forwards one of our events to GA4 (value in euros, as GA4 expects). */
export function forwardToGa4(name: string, props: Record<string, unknown>, c: GoogleChoices | null): boolean {
  if (!loaded || !allowedTags(googleTags.value, c).ga4) return false
  const { value_minor: minor, ...rest } = props
  gtag('event', name, typeof minor === 'number' ? { ...rest, value: minor / 100 } : rest)
  return true
}

/** The visitor's choices for Google (Global Privacy Control / Do Not Track = refused). */
export function googleChoices(stored: GoogleChoices | null, optOut: boolean): GoogleChoices | null {
  if (optOut) return { analytics: false, marketing: false }
  return stored ? { analytics: stored.analytics, marketing: stored.marketing } : null
}

/** The Google Ads conversion of a paid booking or order (advertising consent only). */
export function sendAdsConversion(valueMinor: number, currency: string, c: GoogleChoices | null) {
  const tags = googleTags.value
  if (!loaded || !tags?.ads || !allowedTags(tags, c).ads) return
  // No transaction id: the booking reference never goes to Google.
  gtag('event', 'conversion', { send_to: tags.ads, value: valueMinor / 100, currency })
}

/** Tests only. */
export function resetGoogleTags() {
  loaded = false
  configured.clear()
  googleTags.value = null
}
