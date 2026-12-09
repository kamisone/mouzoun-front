import { type Flavor, layers, namedFlavor } from '@protomaps/basemaps'
import type { ExpressionSpecification, LayerSpecification, StyleSpecification } from 'maplibre-gl'
import manifest from '../../public/map/manifest.json'

/**
 * The self-hosted map's style (Nous trouver section): the Protomaps basemap layers in the
 * site's colours — ivory land, sand desert, sage oases, quiet roads, ink labels — light and
 * dark. Every URL is on this site (tiles, glyphs: scripts/map-assets.mjs), never a third party.
 */

const LIGHT: Partial<Flavor> = {
  background: '#EDE6DA',
  earth: '#F3EDE3',
  sand: '#ECE1CD',
  beach: '#ECE1CD',
  park_a: '#E2E3D0',
  park_b: '#D5DABF',
  wood_a: '#E2E3D0',
  wood_b: '#D5DABF',
  scrub_a: '#E6E3D2',
  scrub_b: '#DCDCC3',
  pedestrian: '#EEE7DB',
  hospital: '#EDE3DA',
  school: '#EDE6DA',
  industrial: '#E9E3D9',
  aerodrome: '#E7E1D6',
  runway: '#DDD4C5',
  zoo: '#E2E3D0',
  military: '#E9E3D9',
  water: '#C9D3D6',
  buildings: '#E2D9CA',
  other: '#F8F4EE',
  minor_service: '#F8F4EE',
  minor_a: '#F8F4EE',
  minor_b: '#FFFDF9',
  link: '#FFFDF9',
  major: '#FFFDF9',
  highway: '#FBF1E1',
  minor_service_casing: '#E2D9CA',
  minor_casing: '#E2D9CA',
  link_casing: '#DDD2C0',
  major_casing_early: '#DDD2C0',
  major_casing_late: '#DDD2C0',
  highway_casing_early: '#D9C6A6',
  highway_casing_late: '#D9C6A6',
  railway: '#B8AD9C',
  boundaries: '#B5A894',
  roads_label_minor: '#8A8073',
  roads_label_minor_halo: '#FFFDF9',
  roads_label_major: '#7A7064',
  roads_label_major_halo: '#FFFDF9',
  ocean_label: '#6F8590',
  subplace_label: '#857B6E',
  subplace_label_halo: '#F3EDE3',
  city_label: '#3A342C',
  city_label_halo: '#F3EDE3',
  state_label: '#A39886',
  state_label_halo: '#F3EDE3',
  country_label: '#8A8073',
  address_label: '#8A8073',
  address_label_halo: '#FFFDF9',
  landcover: {
    barren: '#EEE3CF',
    farmland: '#E2E3CC',
    forest: '#D9DEC6',
    glacier: '#F8F4EE',
    grassland: '#E6E5D0',
    scrub: '#E9E4D0',
    urban_area: '#EAE3D7',
  },
}

const DARK: Partial<Flavor> = {
  background: '#12100D',
  earth: '#1B1814',
  sand: '#211D18',
  beach: '#211D18',
  park_a: '#1E211A',
  park_b: '#232A1F',
  wood_a: '#1E211A',
  wood_b: '#232A1F',
  scrub_a: '#1E1F19',
  scrub_b: '#22251D',
  pedestrian: '#1F1B17',
  hospital: '#1F1B17',
  school: '#1F1B17',
  industrial: '#1F1B17',
  aerodrome: '#1F1B17',
  runway: '#2C2721',
  zoo: '#1E211A',
  military: '#1F1B17',
  water: '#1D2429',
  buildings: '#2C2721',
  other: '#2A251F',
  minor_service: '#2A251F',
  minor_a: '#2A251F',
  minor_b: '#2F2A23',
  link: '#3A342C',
  major: '#3A342C',
  highway: '#4A4035',
  minor_service_casing: '#1B1814',
  minor_casing: '#1B1814',
  link_casing: '#1B1814',
  major_casing_early: '#1B1814',
  major_casing_late: '#1B1814',
  highway_casing_early: '#1B1814',
  highway_casing_late: '#1B1814',
  railway: '#4A433B',
  boundaries: '#4A433B',
  roads_label_minor: '#978C7A',
  roads_label_minor_halo: '#12100D',
  roads_label_major: '#A39886',
  roads_label_major_halo: '#12100D',
  ocean_label: '#7F8E96',
  subplace_label: '#978C7A',
  subplace_label_halo: '#12100D',
  city_label: '#E7E0D4',
  city_label_halo: '#12100D',
  state_label: '#73695D',
  state_label_halo: '#12100D',
  country_label: '#978C7A',
  address_label: '#978C7A',
  address_label_halo: '#12100D',
  landcover: {
    barren: '#221E18',
    farmland: '#1F231B',
    forest: '#1E241C',
    glacier: '#2A251F',
    grassland: '#20231B',
    scrub: '#21231C',
    urban_area: '#25211C',
  },
}

/** The camp's line to a place and the place labels' halos (read by MzLocationMap). */
export const MAP_ACCENT = { light: '#9A4A32', dark: '#D9957A' }

/** Layers that need an icon sprite (none is hosted): points of interest, road shields, arrows. */
const WITHOUT = new Set(['pois', 'roads_shields', 'roads_oneway'])

/** Languages the Protomaps names know; others fall back to the English or local name. */
const LANGS = new Set(['fr', 'en', 'es', 'de', 'ar'])
/** Labels of places, water and roads (not house numbers or road shields). */
const NAMED = new Set(['places_country', 'places_region', 'places_locality', 'places_subplace', 'water_label_ocean', 'water_label_lakes', 'water_waterway_label', 'earth_label_islands', 'roads_labels_major', 'roads_labels_minor'])

export const MAP_BOUNDS = manifest.bounds as [number, number, number, number]
export const MAP_MAXZOOM = manifest.maxzoom

export function mapStyle(options: { origin: string, dark: boolean, lang: string }): StyleSpecification {
  const base = namedFlavor(options.dark ? 'dark' : 'light')
  const own = options.dark ? DARK : LIGHT
  const flavor: Flavor = { ...base, ...own, landcover: { ...base.landcover!, ...own.landcover! } }
  const v = encodeURIComponent(manifest.build)
  const lang = LANGS.has(options.lang) ? options.lang : 'en'
  return {
    version: 8,
    glyphs: `${options.origin}/map/fonts/{fontstack}/{range}.pbf`,
    sources: {
      protomaps: {
        type: 'vector',
        tiles: [`${options.origin}/map/tiles/{z}/{x}/{y}.pbf?v=${v}`],
        minzoom: manifest.minzoom,
        maxzoom: manifest.maxzoom,
        bounds: MAP_BOUNDS,
        attribution: '<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap</a> · <a href="https://protomaps.com" target="_blank" rel="noopener">Protomaps</a>',
      },
    },
    layers: layers('protomaps', flavor, { lang }).filter(l => !WITHOUT.has(l.id)).map(l => oneName(l, lang)),
  }
}

/**
 * One name per label, in the page's language when the map knows it: the basemap writes every
 * script it has (Latin, Tifinagh, Arabic) on two or three lines, too busy at this scale.
 */
function oneName(layer: LayerSpecification, lang: string): LayerSpecification {
  if (layer.type !== 'symbol' || !layer.layout?.['text-field'] || !NAMED.has(layer.id)) return layer
  const field = lang === 'en' ? ['coalesce', ['get', 'name:en'], ['get', 'name']] : ['coalesce', ['get', `name:${lang}`], ['get', 'name:en'], ['get', 'name']]
  return { ...layer, layout: { ...layer.layout, 'text-field': field as ExpressionSpecification } }
}
