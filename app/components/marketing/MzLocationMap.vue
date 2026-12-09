<script setup lang="ts">
import type { GeoJSONSource, GeoJSONSourceSpecification, LngLatBoundsLike, Map as MapLibreMap, Marker } from 'maplibre-gl'
import { MAP_ACCENT, MAP_BOUNDS, MAP_MAXZOOM, mapStyle } from '~/theme/map-style'

export interface MapPlace { id: string, name: string, lat: number, lng: number }

/**
 * The camp on a map drawn in the page (MapLibre) from tiles and fonts this site serves
 * (public/map, scripts/map-assets.mjs): nothing is requested from a third party, so it shows
 * without consent and without a tap. It loads when it comes near the screen. The camp has a pin,
 * each place a numbered one; the selected place (v-model) is framed with the camp and joined to
 * it by a line. Scrolling the page never zooms the map (Ctrl/⌘ + scroll, two fingers on touch).
 * The places list next to it is the accessible equivalent, so the pins are not in the tab order.
 */
const props = withDefaults(defineProps<{
  camp: { lat: number, lng: number }
  places?: MapPlace[]
  /** Zoom when there is no place to frame, and the closest the first view goes. */
  zoom?: number
  title?: string
}>(), { places: () => [], zoom: 9, title: undefined })
const selected = defineModel<string | null>('selected', { default: null })

const { t, locale } = useI18n()
const colorMode = useColorMode()
const reducedMotion = usePreferredReducedMotion()
const dir = useTextDirection({ selector: 'html' })
const root = ref<HTMLElement>()
const canvas = ref<HTMLElement>()
const state = ref<'idle' | 'loading' | 'ready' | 'error'>('idle')
const fullscreen = ref(false)
const dark = computed(() => colorMode.value === 'dark')
const mapsUrl = computed(() => `https://www.google.com/maps?q=${props.camp.lat},${props.camp.lng}`)

let map: MapLibreMap | undefined
let campMarker: Marker | undefined
const markers = new Map<string, { marker: Marker, el: HTMLElement }>()

const duration = () => (reducedMotion.value === 'reduce' ? 0 : 900)
/** Room around what is framed; more on the side of the buttons (the end side). */
const padding = () => {
  const w = canvas.value?.clientWidth ?? 600
  const p = Math.round(Math.min(96, Math.max(40, w / 9)))
  const end = p + 48
  return dir.value === 'rtl' ? { top: p, bottom: p + 16, left: end, right: p } : { top: p, bottom: p + 16, left: p, right: end }
}

function allBounds(): LngLatBoundsLike {
  const pts = [props.camp, ...props.places]
  const lngs = pts.map(p => p.lng)
  const lats = pts.map(p => p.lat)
  return [[Math.min(...lngs), Math.min(...lats)], [Math.max(...lngs), Math.max(...lats)]]
}

/** The camp and every place, or the camp alone at the section's zoom. */
function overview(animate = true) {
  if (!map) return
  if (props.places.length) map.fitBounds(allBounds(), { padding: padding(), maxZoom: Math.max(props.zoom, 11), duration: animate ? duration() : 0 })
  else map.easeTo({ center: [props.camp.lng, props.camp.lat], zoom: props.zoom, duration: animate ? duration() : 0 })
}

function routeData(): Exclude<GeoJSONSourceSpecification['data'], string> {
  const place = props.places.find(p => p.id === selected.value)
  return {
    type: 'FeatureCollection',
    features: place ? [{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: [[props.camp.lng, props.camp.lat], [place.lng, place.lat]] } }] : [],
  }
}

/** The line from the camp to the selected place (added again after a style change). */
function addRoute() {
  if (!map || map.getSource('route')) return
  map.addSource('route', { type: 'geojson', data: routeData() })
  map.addLayer({
    id: 'route',
    type: 'line',
    source: 'route',
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': dark.value ? MAP_ACCENT.dark : MAP_ACCENT.light, 'line-width': 2.5, 'line-dasharray': [1.5, 2] },
  })
}

function showSelection(animate = true) {
  if (!map) return
  ;(map.getSource('route') as GeoJSONSource | undefined)?.setData(routeData())
  for (const [id, { el }] of markers) el.dataset.selected = String(id === selected.value)
  const place = props.places.find(p => p.id === selected.value)
  if (!place) return overview(animate)
  map.fitBounds([[Math.min(place.lng, props.camp.lng), Math.min(place.lat, props.camp.lat)], [Math.max(place.lng, props.camp.lng), Math.max(place.lat, props.camp.lat)]], {
    padding: padding(),
    maxZoom: 12,
    duration: animate ? duration() : 0,
  })
}

const PIN = 'relative flex size-11 items-center justify-center rounded-full bg-primary text-inverted ring-4 ring-default/80'
const TENT = '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 21 14 3"/><path d="M20.5 21 10 3"/><path d="M15.5 21 12 15l-3.5 6"/><path d="M2 21h20"/></svg>'

function campElement() {
  const el = document.createElement('div')
  el.className = 'mz-map-camp flex flex-col items-center gap-2'
  el.setAttribute('aria-hidden', 'true')
  el.innerHTML = `<span class="${PIN}"><span class="absolute inset-0 animate-ping rounded-full bg-primary/30"></span><span class="relative">${TENT}</span></span>`
  const label = document.createElement('span')
  label.className = 'rounded-full bg-elevated px-3 py-1 text-caption font-medium text-highlighted shadow-overlay whitespace-nowrap'
  label.textContent = t('common.siteName')
  el.append(label)
  return el
}

function placeElement(place: MapPlace, n: number) {
  const el = document.createElement('div')
  el.className = 'mz-map-place group flex cursor-pointer flex-col items-center gap-1'
  el.dataset.selected = String(place.id === selected.value)
  el.setAttribute('aria-hidden', 'true')
  const dot = document.createElement('span')
  dot.className = 'flex size-7 items-center justify-center rounded-full bg-inverted text-caption font-medium text-inverted ring-2 ring-default tabular-nums transition-transform duration-300 group-hover:scale-110 group-data-[selected=true]:scale-125 group-data-[selected=true]:bg-primary'
  dot.textContent = new Intl.NumberFormat(locale.value).format(n)
  const label = document.createElement('span')
  label.className = 'rounded-full bg-elevated px-2 py-1 text-caption text-highlighted shadow-overlay whitespace-nowrap opacity-0 transition-opacity duration-300 group-hover:opacity-100 group-data-[selected=true]:opacity-100'
  label.textContent = place.name
  el.append(dot, label)
  el.addEventListener('click', (e) => {
    e.stopPropagation()
    selected.value = selected.value === place.id ? null : place.id
  })
  return el
}

function drawMarkers(maplibre: typeof import('maplibre-gl')) {
  if (!map) return
  campMarker?.remove()
  for (const { marker } of markers.values()) marker.remove()
  markers.clear()
  // The pin's point is the dot's centre: the camp label hangs below it.
  campMarker = new maplibre.Marker({ element: campElement(), anchor: 'top', offset: [0, -22] }).setLngLat([props.camp.lng, props.camp.lat]).addTo(map)
  props.places.forEach((place, i) => {
    const el = placeElement(place, i + 1)
    markers.set(place.id, { el, marker: new maplibre.Marker({ element: el, anchor: 'top', offset: [0, -14] }).setLngLat([place.lng, place.lat]).addTo(map!) })
  })
}

let maplibreModule: typeof import('maplibre-gl') | undefined

async function start() {
  if (state.value !== 'idle' || !canvas.value) return
  state.value = 'loading'
  try {
    const maplibre = await import('maplibre-gl')
    await import('maplibre-gl/dist/maplibre-gl.css')
    maplibreModule = maplibre
    const origin = window.location.origin
    if (maplibre.getRTLTextPluginStatus() === 'unavailable') maplibre.setRTLTextPlugin(`${origin}/map/mapbox-gl-rtl-text.js`, true).catch(() => {})
    map = new maplibre.Map({
      container: canvas.value,
      style: mapStyle({ origin, dark: dark.value, lang: locale.value }),
      center: [props.camp.lng, props.camp.lat],
      zoom: props.zoom,
      maxBounds: [[MAP_BOUNDS[0], MAP_BOUNDS[1]], [MAP_BOUNDS[2], MAP_BOUNDS[3]]],
      maxZoom: Math.max(MAP_MAXZOOM + 4, 15),
      attributionControl: false,
      cooperativeGestures: true,
      dragRotate: false,
      pitchWithRotate: false,
      touchPitch: false,
      fadeDuration: 150,
      locale: {
        'Map.Title': props.title ?? t('map.title'),
        'CooperativeGesturesHandler.WindowsHelpText': t('map.gestures.windows'),
        'CooperativeGesturesHandler.MacHelpText': t('map.gestures.mac'),
        'CooperativeGesturesHandler.MobileHelpText': t('map.gestures.mobile'),
        'AttributionControl.ToggleAttribution': t('map.attribution'),
      },
    })
    map.touchZoomRotate.disableRotation()
    map.keyboard.disableRotation()
    map.addControl(new maplibre.AttributionControl({ compact: true }), dir.value === 'rtl' ? 'bottom-left' : 'bottom-right')
    map.on('style.load', () => {
      addRoute()
      showSelection(false)
    })
    map.once('load', () => {
      state.value = 'ready'
    })
    // A missing tile or glyph range is not fatal: the rest of the map still draws.
    map.on('error', (e) => {
      if (import.meta.dev) console.warn('[map]', e.error?.message)
    })
    drawMarkers(maplibre)
  }
  catch (e) {
    console.warn('[map] not available', e)
    state.value = 'error'
  }
}

const { stop } = useIntersectionObserver(root, ([entry]) => {
  if (entry?.isIntersecting) {
    stop()
    start()
  }
}, { rootMargin: '400px 0px' })

watch(selected, () => showSelection())
watch(dark, () => map?.setStyle(mapStyle({ origin: window.location.origin, dark: dark.value, lang: locale.value })))
watch(() => props.places.map(p => `${p.id}:${p.name}`).join(), () => {
  if (maplibreModule) drawMarkers(maplibreModule)
  showSelection(false)
})

function zoomBy(delta: number) {
  map?.easeTo({ zoom: map.getZoom() + delta, duration: duration() / 3 })
}

function recentre() {
  if (selected.value) selected.value = null
  else overview()
}

async function toggleFullscreen() {
  if (!root.value) return
  if (document.fullscreenElement) await document.exitFullscreen()
  else await root.value.requestFullscreen?.()
}
useEventListener(document, 'fullscreenchange', () => {
  fullscreen.value = document.fullscreenElement === root.value
  nextTick(() => map?.resize())
})

onBeforeUnmount(() => {
  map?.remove()
  map = undefined
})
</script>

<template>
  <div
    ref="root"
    class="relative isolate overflow-hidden rounded-sm bg-muted"
    :class="fullscreen ? 'size-full rounded-none' : 'aspect-4/5 sm:aspect-4/3 lg:aspect-auto lg:h-full'"
    data-testid="location-map"
    :data-state="state"
  >
    <div ref="canvas" class="size-full" />

    <div v-if="state !== 'ready'" class="absolute inset-0 flex flex-col items-center justify-center gap-4 p-6 text-center" :aria-busy="state === 'loading'">
      <template v-if="state === 'error'">
        <UIcon name="i-lucide-map" class="size-8 text-muted" aria-hidden="true" />
        <p class="max-w-xs text-small text-muted">{{ t('map.unavailable') }}</p>
        <UButton :to="mapsUrl" target="_blank" external :label="t('common.openInMaps')" color="neutral" variant="outline" size="sm" />
      </template>
      <template v-else>
        <USkeleton class="absolute inset-0 rounded-none" />
        <UIcon name="i-lucide-map-pinned" class="relative size-8 text-dimmed" aria-hidden="true" />
        <span class="sr-only">{{ t('map.loading') }}</span>
      </template>
    </div>

    <div v-if="state === 'ready'" class="absolute end-3 top-3 flex flex-col gap-2">
      <div class="flex flex-col overflow-hidden rounded-sm border border-default bg-elevated shadow-overlay">
        <UButton icon="i-lucide-plus" color="neutral" variant="ghost" square :aria-label="t('map.zoomIn')" class="rounded-none" @click="zoomBy(1)" />
        <span class="border-t border-default" aria-hidden="true" />
        <UButton icon="i-lucide-minus" color="neutral" variant="ghost" square :aria-label="t('map.zoomOut')" class="rounded-none" @click="zoomBy(-1)" />
      </div>
      <UButton icon="i-lucide-locate-fixed" color="neutral" variant="ghost" square :aria-label="t('map.recentre')" class="border border-default bg-elevated shadow-overlay" data-testid="map-recentre" @click="recentre" />
      <UButton
        :icon="fullscreen ? 'i-lucide-minimize-2' : 'i-lucide-maximize-2'"
        color="neutral"
        variant="ghost"
        square
        :aria-label="fullscreen ? t('map.exitFullscreen') : t('map.fullscreen')"
        class="border border-default bg-elevated shadow-overlay"
        @click="toggleFullscreen"
      />
    </div>
  </div>
</template>
