import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it } from 'vitest'
import SectionMap from '~/components/sections/Map.vue'
import { mapStyle } from '~/theme/map-style'
import type { RenderedSection } from '~/utils/page-types'

/**
 * The "Nous trouver" section: the map style only uses this site's files (no third party, so no
 * consent and no tap), labels show one name in the page's language, and the places list drives
 * the pins (numbered, pressed state) next to the address, GPS position and directions.
 */
const section: RenderedSection = {
  id: 's-map',
  type: 'map',
  anchor_id: null,
  visible_on: 'all',
  analytics_label: null,
  appearance: {},
  settings: { zoom: 9, show_directions: true, show_distance_table: true },
  content: { title: 'Nous trouver', text: 'Au cœur du Tafilalet.' },
  items: [],
  data: {
    camp: { lat: 31.238933, lng: -4.701349, address: 'Douar M’ssici, Maroc' },
    places: [
      { id: 'a', name: 'Rissani', description: 'Souk', lat: 31.2833, lng: -4.2667, distance_km: 45 },
      { id: 'b', name: 'Alnif', description: null, lat: 31.1167, lng: -5.1667, distance_km: 47 },
      { id: 'c', name: 'Sans position', description: null, lat: null, lng: null, distance_km: 12 },
    ],
  },
}

describe('map style', () => {
  it('requests tiles and glyphs from this site only, without sprites', () => {
    const style = mapStyle({ origin: 'https://mouzoun.example', dark: false, lang: 'fr' })
    const urls = [style.glyphs, ...Object.values(style.sources).flatMap(s => ('tiles' in s ? s.tiles ?? [] : []))]
    expect(urls.length).toBeGreaterThan(1)
    for (const url of urls) expect(url!.startsWith('https://mouzoun.example/map/')).toBe(true)
    expect(style.sprite).toBeUndefined()
    expect(style.layers.some(l => ['pois', 'roads_shields', 'roads_oneway'].includes(l.id))).toBe(false)
  })

  it('labels places with one name, in the page language first', () => {
    const fr = mapStyle({ origin: 'https://x', dark: false, lang: 'fr' }).layers.find(l => l.id === 'places_locality')!
    expect((fr.layout as Record<string, unknown>)['text-field']).toEqual(['coalesce', ['get', 'name:fr'], ['get', 'name:en'], ['get', 'name']])
    const dark = mapStyle({ origin: 'https://x', dark: true, lang: 'ar' })
    const bg = dark.layers.find(l => l.id === 'background')!
    expect((bg.paint as Record<string, unknown>)['background-color']).toBe('#12100D')
  })
})

describe('Map section', () => {
  it('shows the address, the GPS position, numbered places and directions, without an iframe', async () => {
    const w = await mountSuspended(SectionMap, { props: { section, index: 0 } })
    expect(w.text()).toContain('Douar M’ssici, Maroc')
    expect(w.text()).toContain('31,2389° N, 4,7013° O')
    const rows = w.findAll('[data-testid="map-place"]')
    // The place without coordinates is listed but has no pin, so no button.
    expect(rows).toHaveLength(2)
    expect(rows[0]!.text()).toContain('1')
    expect(rows[0]!.text()).toContain('Rissani')
    expect(w.text()).toContain('Sans position')
    expect(w.get('[data-testid="map-directions"]').attributes('href')).toContain('destination=31.238933,-4.701349')
    expect(w.find('iframe').exists()).toBe(false)
    expect(w.get('[data-testid="location-map"]').exists()).toBe(true)
  })

  it('selects one place at a time from the list', async () => {
    const w = await mountSuspended(SectionMap, { props: { section, index: 0 } })
    const [first, second] = w.findAll('[data-testid="map-place"]')
    await first!.trigger('click')
    expect(first!.attributes('aria-pressed')).toBe('true')
    await second!.trigger('click')
    expect(first!.attributes('aria-pressed')).toBe('false')
    expect(second!.attributes('aria-pressed')).toBe('true')
    await second!.trigger('click')
    expect(second!.attributes('aria-pressed')).toBe('false')
  })
})
