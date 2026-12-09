<script setup lang="ts">
import { share } from '~/utils/chart'

/**
 * Horizontal bars (top lists, distributions): a label, a bar and the figure; an optional second
 * value per row (e.g. searches vs bookings) drawn as a thinner bar underneath. Plain HTML, so the
 * bars grow from the start edge in either direction.
 */
export interface BarRow {
  key: string
  label: string
  value: number | '<5'
  /** Second series (e.g. bookings), on the same scale. */
  secondary?: number
  to?: string
}

const props = withDefaults(defineProps<{
  rows: BarRow[]
  label: string
  /** Names of the two series, for the legend (second one optional). */
  legend?: [string, string?]
  format?: (n: number) => string
}>(), { legend: undefined, format: undefined })

const { number } = useNumber()
const fmt = (v: number | '<5') => (typeof v === 'number' ? (props.format ?? number)(v) : v)
const max = computed(() => Math.max(1, ...props.rows.map(r => (typeof r.value === 'number' ? r.value : 0)), ...props.rows.map(r => r.secondary ?? 0)))
</script>

<template>
  <figure class="flex flex-col gap-3">
    <ul class="flex flex-col gap-2" :aria-label="props.label">
      <li v-for="r in props.rows" :key="r.key" class="grid grid-cols-[minmax(0,10rem)_1fr_auto] items-center gap-3 text-small">
        <NuxtLink v-if="r.to" :to="r.to" class="truncate text-default hover:underline">{{ r.label }}</NuxtLink>
        <span v-else class="truncate text-default">{{ r.label }}</span>
        <span class="flex flex-col gap-1" aria-hidden="true">
          <span class="block h-2 rounded-full bg-primary" :style="{ width: `${Math.max(share(r.value, max) * 100, 0.5)}%` }" />
          <span v-if="r.secondary !== undefined" class="block h-1 rounded-full bg-success" :style="{ width: `${share(r.secondary, max) * 100}%` }" />
        </span>
        <span class="tabular-nums text-muted">
          {{ fmt(r.value) }}<template v-if="r.secondary !== undefined"> · {{ fmt(r.secondary) }}</template>
        </span>
      </li>
    </ul>
    <figcaption v-if="props.legend" class="flex flex-wrap gap-4 text-caption text-muted">
      <span class="inline-flex items-center gap-2"><span class="inline-block h-2 w-4 rounded-full bg-primary" aria-hidden="true" />{{ props.legend[0] }}</span>
      <span v-if="props.legend[1]" class="inline-flex items-center gap-2"><span class="inline-block h-1 w-4 rounded-full bg-success" aria-hidden="true" />{{ props.legend[1] }}</span>
    </figcaption>
  </figure>
</template>
