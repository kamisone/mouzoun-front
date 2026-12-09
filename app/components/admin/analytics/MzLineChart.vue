<script setup lang="ts">
import { labelIndices, linePath, niceMax, ticks } from '~/utils/chart'

/**
 * Lines over time (SVG, no library). `labels` are the formatted x values; each series has a
 * tone (design token). Right to left in Arabic: time runs from the right edge.
 */
export interface LineSeries {
  name: string
  values: number[]
  tone: 'primary' | 'info' | 'success' | 'warning' | 'secondary' | 'error'
}

const props = withDefaults(defineProps<{
  labels: string[]
  series: LineSeries[]
  /** Accessible summary of the chart. */
  label: string
  height?: number
}>(), { height: 220 })

const { number } = useNumber()
// The page's direction (set on <html> from the language), like the other admin components.
const dir = useTextDirection({ selector: 'html' })
const rtl = computed(() => dir.value === 'rtl')
const W = 640
const PAD = { top: 12, bottom: 28, side: 44 }
const H = computed(() => props.height)
const max = computed(() => niceMax(Math.max(0, ...props.series.flatMap(s => s.values))))
const yTicks = computed(() => ticks(max.value))
const n = computed(() => Math.max(1, ...props.series.map(s => s.values.length)))
const step = computed(() => (W - PAD.side * 2) / Math.max(1, n.value - 1))
const x = (i: number) => (rtl.value ? W - PAD.side - i * step.value : PAD.side + i * step.value)
const y = (v: number) => PAD.top + (1 - v / max.value) * (H.value - PAD.top - PAD.bottom)
const paths = computed(() => props.series.map(s => ({
  ...s,
  d: linePath(s.values.map((v, i) => [x(i), y(v)])),
})))
const xLabels = computed(() => labelIndices(props.labels.length).map(i => ({ i, text: props.labels[i]! })))
const STROKE = { primary: 'stroke-primary', info: 'stroke-info', success: 'stroke-success', warning: 'stroke-warning', secondary: 'stroke-secondary', error: 'stroke-error' }
const BG = { primary: 'bg-primary', info: 'bg-info', success: 'bg-success', warning: 'bg-warning', secondary: 'bg-secondary', error: 'bg-error' }
</script>

<template>
  <figure class="flex flex-col gap-2">
    <svg :viewBox="`0 0 ${W} ${H}`" role="img" :aria-label="props.label" class="h-auto w-full">
      <g class="text-caption">
        <g v-for="tick in yTicks" :key="tick">
          <line :x1="PAD.side" :x2="W - PAD.side" :y1="y(tick)" :y2="y(tick)" class="stroke-(--ui-border)" stroke-width="1" />
          <text
            :x="rtl ? W - PAD.side + 6 : PAD.side - 6"
            :y="y(tick) + 4"
            :text-anchor="rtl ? 'start' : 'end'"
            class="fill-(--ui-text-muted)"
            font-size="11"
          >{{ number(tick) }}</text>
        </g>
        <text
          v-for="l in xLabels"
          :key="l.i"
          :x="x(l.i)"
          :y="H - 8"
          text-anchor="middle"
          class="fill-(--ui-text-muted)"
          font-size="11"
        >{{ l.text }}</text>
      </g>
      <path
        v-for="p in paths"
        :key="p.name"
        :d="p.d"
        fill="none"
        stroke-width="2"
        stroke-linejoin="round"
        stroke-linecap="round"
        :class="STROKE[p.tone]"
        vector-effect="non-scaling-stroke"
      />
    </svg>
    <figcaption v-if="props.series.length > 1" class="flex flex-wrap gap-4 text-small text-muted">
      <span v-for="s in props.series" :key="s.name" class="inline-flex items-center gap-2">
        <span class="inline-block h-1 w-4 rounded-full" :class="BG[s.tone]" aria-hidden="true" />{{ s.name }}
      </span>
    </figcaption>
  </figure>
</template>
