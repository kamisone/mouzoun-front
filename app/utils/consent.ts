/**
 * Cookie consent (CNIL guidelines): the choice is kept 6 months, then asked again; refusing is
 * as easy as accepting; the choice can be changed at any time (footer link). Only the full
 * audience measurement needs consent; the cart and session cookies are strictly necessary, and
 * the anonymous measurement (no identifier on the device) is exempt but can be switched off.
 *
 * The choice is kept twice: in local storage (`mz-consent`, `mz-consent-at`, read by the page)
 * and in the strictly necessary cookie `mz_consent`, read by the API so that the measurement
 * level is checked on the server too (services/analytics/consent.rs, same format).
 */
export type ConsentChoice = 'granted' | 'denied'

export const CONSENT_KEY = 'mz-consent'
export const CONSENT_AT_KEY = 'mz-consent-at'
export const CONSENT_COOKIE = 'mz_consent'
/** The analytics cookies, deleted when the full measurement is refused or withdrawn. */
export const VISITOR_COOKIE = 'mz_vid'
export const SESSION_KEY = 'mz_sid'
/** Bumped when the cookie policy changes what is asked: the banner asks again. */
export const CONSENT_VERSION = '2026-12'
/** 6 months, in milliseconds. */
export const CONSENT_TTL_MS = 182 * 24 * 3600 * 1000

/** What the visitor allows. `anonymous`: the exempt measurement, on unless switched off. */
export interface ConsentChoices {
  analytics: boolean
  marketing: boolean
  anonymous: boolean
}

export interface StoredConsent extends ConsentChoices {
  id: string
  at: number
}

/** The stored choice while still valid, otherwise null (never asked, unreadable or expired). */
export function consentState(choice: string | null, at: string | null, now = Date.now()): ConsentChoice | null {
  if (choice !== 'granted' && choice !== 'denied') return null
  const time = at ? Date.parse(at) : Number.NaN
  if (Number.isNaN(time) || now - time > CONSENT_TTL_MS || time > now + 60_000) return null
  return choice
}

/** Reads the choice from local storage (null on the server or when storage is blocked). */
export function readConsent(now = Date.now()): ConsentChoice | null {
  try {
    return consentState(localStorage.getItem(CONSENT_KEY), localStorage.getItem(CONSENT_AT_KEY), now)
  }
  catch {
    return null
  }
}

export function writeConsent(choice: ConsentChoice, now = new Date()) {
  try {
    localStorage.setItem(CONSENT_KEY, choice)
    localStorage.setItem(CONSENT_AT_KEY, now.toISOString())
  }
  catch {
    // Storage blocked: the banner shows again next time, nothing is measured.
  }
}

// ---- The `mz_consent` cookie --------------------------------------------------------------------

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** `1.<consent id>.<analytics><marketing><anonymous>.<unix seconds>` */
export function consentCookieValue(c: StoredConsent): string {
  const flag = (b: boolean) => (b ? '1' : '0')
  return `1.${c.id}.${flag(c.analytics)}${flag(c.marketing)}${flag(c.anonymous)}.${Math.floor(c.at / 1000)}`
}

export function parseConsentCookie(value: string | null | undefined, now = Date.now()): StoredConsent | null {
  const parts = (value ?? '').split('.')
  if (parts.length !== 4 || parts[0] !== '1' || !UUID.test(parts[1]!) || !/^[01]{3}$/.test(parts[2]!) || !/^\d+$/.test(parts[3]!)) return null
  const at = Number(parts[3]) * 1000
  if (now - at > CONSENT_TTL_MS || at > now + 60_000) return null
  const f = parts[2]!
  return { id: parts[1]!, analytics: f[0] === '1', marketing: f[1] === '1', anonymous: f[2] === '1', at }
}

export function readCookie(name: string): string | null {
  try {
    const hit = document.cookie.split('; ').find(c => c.startsWith(`${name}=`))
    return hit ? decodeURIComponent(hit.slice(name.length + 1)) : null
  }
  catch {
    return null
  }
}

function secure() {
  return location.protocol === 'https:' ? '; Secure' : ''
}

export function writeCookie(name: string, value: string, maxAgeSeconds: number) {
  try {
    document.cookie = `${name}=${encodeURIComponent(value)}; Max-Age=${maxAgeSeconds}; Path=/; SameSite=Lax${secure()}`
  }
  catch { /* cookies blocked: the server then measures anonymously at most */ }
}

export function deleteCookie(name: string) {
  writeCookie(name, '', 0)
}

/** The full choice: the cookie, else the older local-storage choice (anonymous measurement on). */
export function readChoices(now = Date.now()): StoredConsent | null {
  const fromCookie = parseConsentCookie(readCookie(CONSENT_COOKIE), now)
  if (fromCookie) return fromCookie
  const legacy = readConsent(now)
  if (!legacy) return null
  let at = now
  try {
    at = Date.parse(localStorage.getItem(CONSENT_AT_KEY) ?? '') || now
  }
  catch { /* keep now */ }
  return { id: newId(), analytics: legacy === 'granted', marketing: false, anonymous: true, at }
}

export function newId(): string {
  return globalThis.crypto?.randomUUID?.() ?? '00000000-0000-4000-8000-000000000000'.replace(/0/g, () => Math.floor(Math.random() * 16).toString(16))
}

/** Stores the choice in both places; refusing the full measurement deletes its identifiers. */
export function writeChoices(c: StoredConsent) {
  writeConsent(c.analytics ? 'granted' : 'denied', new Date(c.at))
  writeCookie(CONSENT_COOKIE, consentCookieValue(c), Math.floor(CONSENT_TTL_MS / 1000))
  if (!c.analytics) forgetAnalyticsIds()
}

export function forgetAnalyticsIds() {
  deleteCookie(VISITOR_COOKIE)
  try {
    sessionStorage.removeItem(SESSION_KEY)
  }
  catch { /* storage blocked */ }
}

/** Global Privacy Control or Do Not Track: a refusal of the full measurement and of marketing. */
export function optOutSignal(): boolean {
  try {
    const nav = navigator as Navigator & { globalPrivacyControl?: boolean }
    return nav.globalPrivacyControl === true || nav.doNotTrack === '1'
  }
  catch {
    return false
  }
}
