import { describe, expect, it } from 'vitest'
import { CONSENT_TTL_MS, consentCookieValue, consentState, parseConsentCookie } from '../../app/utils/consent'

describe('cookie consent', () => {
  const now = Date.parse('2026-11-17T12:00:00Z')
  const at = (msAgo: number) => new Date(now - msAgo).toISOString()

  it('keeps a choice for 6 months, then asks again', () => {
    expect(consentState('granted', at(1000), now)).toBe('granted')
    expect(consentState('denied', at(CONSENT_TTL_MS - 1000), now)).toBe('denied')
    expect(consentState('granted', at(CONSENT_TTL_MS + 1000), now)).toBeNull()
  })

  it('treats anything else as not asked', () => {
    expect(consentState(null, null, now)).toBeNull()
    expect(consentState('granted', null, now)).toBeNull()
    expect(consentState('yes', at(1000), now)).toBeNull()
    expect(consentState('granted', 'garbage', now)).toBeNull()
  })
})

describe('the mz_consent cookie (read by the API)', () => {
  const now = Date.parse('2026-12-08T12:00:00Z')
  const id = '5b3e9c1a-2f4d-4e8b-9a6c-1d2e3f4a5b6c'

  it('round-trips the three choices in the API format', () => {
    const c = { id, analytics: true, marketing: false, anonymous: true, at: now - 3_600_000 }
    const v = consentCookieValue(c)
    expect(v).toBe(`1.${id}.101.${Math.floor((now - 3_600_000) / 1000)}`)
    expect(parseConsentCookie(v, now)).toEqual(c)
  })

  it('expires after 6 months and refuses garbage', () => {
    expect(parseConsentCookie(`1.${id}.101.${Math.floor((now - CONSENT_TTL_MS - 1000) / 1000)}`, now)).toBeNull()
    expect(parseConsentCookie(`2.${id}.101.1`, now)).toBeNull()
    expect(parseConsentCookie('1.x.101.1', now)).toBeNull()
    expect(parseConsentCookie(`1.${id}.12.1`, now)).toBeNull()
    expect(parseConsentCookie(null, now)).toBeNull()
  })
})
