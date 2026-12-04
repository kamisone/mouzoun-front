import { describe, expect, it } from 'vitest'
import { negotiateLocale } from '../../server/utils/public-locales'

const pub = [
  { code: 'fr', hreflang: 'fr' },
  { code: 'en', hreflang: 'en' },
  { code: 'ar', hreflang: 'ar' },
  { code: 'es', hreflang: 'es' },
]

describe('negotiateLocale (root `/`, public languages only)', () => {
  it('takes the best public match by q, then the primary subtag', () => {
    expect(negotiateLocale('es-MX,es;q=0.9,en;q=0.8', pub)).toBe('es')
    expect(negotiateLocale('en-US,en;q=0.9', pub)).toBe('en')
    expect(negotiateLocale('fr-CA;q=0.5, ar;q=0.9', pub)).toBe('ar')
  })

  it('skips languages that are not public (de being prepared)', () => {
    expect(negotiateLocale('de-DE,de;q=0.9,en;q=0.5', pub)).toBe('en')
    expect(negotiateLocale('de-AT', pub)).toBeNull()
  })

  it('ignores empty, wildcard and q=0 entries', () => {
    expect(negotiateLocale('', pub)).toBeNull()
    expect(negotiateLocale(undefined, pub)).toBeNull()
    expect(negotiateLocale('*, es;q=0', pub)).toBeNull()
  })
})
