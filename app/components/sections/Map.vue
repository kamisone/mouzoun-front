<script setup lang="ts">
import type { RenderedSection } from '~/utils/page-types'

interface Place { id: string, name: string, description: string | null, lat: number | null, lng: number | null, distance_km: number | null }

/**
 * Where the camp is: a large map drawn from this site's own tiles (it shows by itself, nothing
 * goes to a third party), the address and GPS position, directions, and the places the editor
 * chose (M'ssici, Alnif, Rissani...) as a numbered list tied to the pins: choosing one frames it
 * with the camp and joins them with a line.
 */
const props = defineProps<{ section: RenderedSection, index: number }>()
const { t, locale } = useI18n()
const { text } = useSectionContext(() => props.section)
const s = computed(() => props.section.settings)
const places = computed(() => (props.section.data.places ?? []) as Place[])
const camp = computed(() => props.section.data.camp as { lat: number | null, lng: number | null, address?: string | null } | undefined)
const lat = computed(() => Number(s.value.center_lat ?? camp.value?.lat ?? 31.2389))
const lng = computed(() => Number(s.value.center_lng ?? camp.value?.lng ?? -4.7013))
const pinned = computed(() => places.value
  .filter(p => p.lat != null && p.lng != null)
  .map(p => ({ id: p.id, name: p.name, lat: Number(p.lat), lng: Number(p.lng) })))
const number = (p: Place) => pinned.value.findIndex(q => q.id === p.id) + 1
const selected = ref<string | null>(null)

const km = (n: number) => new Intl.NumberFormat(locale.value, { style: 'unit', unit: 'kilometer', maximumFractionDigits: 0 }).format(n)
const degrees = (v: number, pos: string, neg: string) => `${new Intl.NumberFormat(locale.value, { minimumFractionDigits: 4, maximumFractionDigits: 4 }).format(Math.abs(v))}° ${v >= 0 ? pos : neg}`
const position = computed(() => `${degrees(lat.value, t('sections.map.north'), t('sections.map.south'))}, ${degrees(lng.value, t('sections.map.east'), t('sections.map.west'))}`)
const directions = computed(() => `https://www.google.com/maps/dir/?api=1&destination=${lat.value},${lng.value}`)
const mapsUrl = computed(() => `https://www.google.com/maps?q=${lat.value},${lng.value}`)

const { copy, copied } = useClipboard({ copiedDuring: 2000, legacy: true })
</script>

<template>
  <MzSectionContainer :section="props.section">
    <!-- Small screens: title, map, details. Large: title and details beside a full-height map. -->
    <div class="grid gap-x-16 gap-y-12 lg:grid-cols-12 lg:grid-rows-[auto_1fr] lg:gap-y-0" data-testid="find-us">
      <div class="lg:col-span-4 lg:col-start-1 lg:row-start-1">
        <MzSectionHeading :section="props.section" />
        <p v-if="props.section.content.text" class="-mt-6 text-body-lg text-muted">{{ text(props.section.content.text) }}</p>
      </div>

      <div class="lg:col-span-8 lg:col-start-5 lg:row-span-2 lg:row-start-1">
        <div class="lg:h-full lg:min-h-full">
          <MzLocationMap
            v-model:selected="selected"
            :camp="{ lat, lng }"
            :places="s.show_distance_table ? pinned : []"
            :zoom="Number(s.zoom ?? 9)"
            :title="text(props.section.content.title)"
          />
        </div>
      </div>
      <div class="flex flex-col lg:col-span-4 lg:col-start-1 lg:row-start-2">
        <dl class="grid lg:mt-12 gap-6 border-t border-default pt-8 text-small">
          <div v-if="camp?.address" class="grid gap-1">
            <dt class="eyebrow text-muted">{{ t('sections.map.address') }}</dt>
            <dd class="text-body text-highlighted">{{ camp.address }}</dd>
          </div>
          <div class="grid gap-1">
            <dt class="eyebrow text-muted">{{ t('sections.map.gps') }}</dt>
            <dd class="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span class="text-body text-highlighted tabular-nums" dir="ltr">{{ position }}</span>
              <UButton
                :icon="copied ? 'i-lucide-check' : 'i-lucide-copy'"
                :label="copied ? t('sections.map.copied') : t('sections.map.copy')"
                color="neutral"
                variant="link"
                size="xs"
                class="px-0"
                data-testid="map-copy"
                @click="copy(`${lat}, ${lng}`)"
              />
              <span class="sr-only" aria-live="polite">{{ copied ? t('sections.map.copied') : '' }}</span>
            </dd>
          </div>
        </dl>

        <div v-if="s.show_distance_table && places.length" class="mt-12">
          <p :id="`${props.section.id}-places`" class="eyebrow mb-3 text-muted">{{ t('sections.map.distances') }}</p>
          <ol class="border-t border-default" :aria-labelledby="`${props.section.id}-places`" data-testid="map-places">
            <li v-for="p in places" :key="p.id" class="border-b border-default">
              <button
                v-if="number(p)"
                type="button"
                class="group flex w-full items-center gap-4 py-4 text-start transition-colors hover:text-highlighted"
                :aria-pressed="selected === p.id"
                :data-selected="selected === p.id"
                data-testid="map-place"
                @click="selected = selected === p.id ? null : p.id"
              >
                <span
                  class="flex size-7 shrink-0 items-center justify-center rounded-full border border-accented text-caption font-medium tabular-nums transition-colors group-hover:border-inverted group-data-[selected=true]:border-primary group-data-[selected=true]:bg-primary group-data-[selected=true]:text-inverted"
                  aria-hidden="true"
                >{{ new Intl.NumberFormat(locale).format(number(p)) }}</span>
                <span class="min-w-0 flex-1">
                  <span class="block text-body text-highlighted">{{ p.name }}</span>
                  <span v-if="p.description" class="block truncate text-small text-muted">{{ p.description }}</span>
                </span>
                <span v-if="p.distance_km != null" class="shrink-0 text-small text-toned tabular-nums">{{ km(p.distance_km) }}</span>
              </button>
              <div v-else class="flex items-center gap-4 py-4">
                <span class="min-w-0 flex-1">
                  <span class="block text-body text-highlighted">{{ p.name }}</span>
                  <span v-if="p.description" class="block truncate text-small text-muted">{{ p.description }}</span>
                </span>
                <span v-if="p.distance_km != null" class="shrink-0 text-small text-toned tabular-nums">{{ km(p.distance_km) }}</span>
              </div>
            </li>
          </ol>
        </div>

        <div class="mt-12 flex flex-wrap items-center gap-x-6 gap-y-3">
          <UButton
            v-if="s.show_directions"
            :to="directions"
            target="_blank"
            external
            :label="t('sections.map.directions')"
            icon="i-lucide-navigation"
            color="neutral"
            size="lg"
            class="w-full justify-center sm:w-auto"
            data-testid="map-directions"
          />
          <ULink :to="mapsUrl" target="_blank" rel="noopener" class="link-underline text-small font-medium text-highlighted">
            {{ t('common.openInMaps') }}<span class="sr-only"> {{ t('a11y.externalLink') }}</span>
          </ULink>
        </div>
      </div>

    </div>
  </MzSectionContainer>
</template>
