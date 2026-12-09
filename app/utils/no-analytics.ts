import { readCookie, writeCookie } from './consent'

/**
 * "Ne pas me compter sur ce navigateur" (Statistiques › Réglages): the strictly necessary cookie
 * `mz_noanalytics=1` (13 months), read by the API's collector, which then stores nothing from
 * this browser. No IP exclusion list exists (no IP is stored).
 */
export const NO_ANALYTICS_COOKIE = 'mz_noanalytics'
const THIRTEEN_MONTHS = 395 * 24 * 3600

export function isExcluded(): boolean {
  return readCookie(NO_ANALYTICS_COOKIE) === '1'
}

export function setExcluded(on: boolean) {
  writeCookie(NO_ANALYTICS_COOKIE, on ? '1' : '', on ? THIRTEEN_MONTHS : 0)
}
