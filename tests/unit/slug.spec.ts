import { describe, expect, it } from 'vitest'
import { slugify } from '../../app/utils/slug'

/** Same cases as `slugs_transliterate_spanish_and_german` in the API. */
describe('slugify per language', () => {
  it('Spanish: ñ → n, accents removed', () => {
    expect(slugify('Paseo en camello al atardecer', 'es')).toBe('paseo-en-camello-al-atardecer')
    expect(slugify('Niños pequeños: ¿Qué hacer?', 'es')).toBe('ninos-pequenos-que-hacer')
    expect(slugify('Acción única', 'es')).toBe('accion-unica')
  })

  it('German: umlauts and ß spelled out', () => {
    expect(slugify('Übernachtung in der Wüste', 'de')).toBe('uebernachtung-in-der-wueste')
    expect(slugify('Große Straße · Café', 'de')).toBe('grosse-strasse-cafe')
    expect(slugify('GROẞE Öl-Mühle', 'de')).toBe('grosse-oel-muehle')
  })

  it('French and Arabic keep their rule', () => {
    expect(slugify('Nüit')).toBe('nuit')
    expect(slugify('Huile d\'olive & olives', 'fr')).toBe('huile-d-olive-olives')
    expect(slugify('تمور مجهول', 'ar')).toBe('تمور-مجهول')
  })
})
