<script setup lang="ts">
import { heatLevel } from '~/utils/chart'

/**
 * Searched arrival dates over the coming months: one small calendar per month, each day
 * coloured by the number of searches, and a separate layer (a ring and a dot) for the dates
 * that were searched but unavailable. Each day's figures are in its accessible label.
 */
export interface HeatDay { date: string, searches: number, unavailable: number, bookings: number }

const props = defineProps<{
  days: HeatDay[]
  from: string
  to: string
  /** Show only the unavailable layer. */
  soldOutOnly?: boolean
}>()

const { t } = useI18n()
const { date } = useDate()
const intl = useIntlLocale()
const monthName = (d: Date) => new Intl.DateTimeFormat(intl.value, { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(d)
const byDate = computed(() => new Map(props.days.map(d => [d.date, d])))
const max = computed(() => Math.max(1, ...props.days.map(d => (props.soldOutOnly ? d.unavailable : d.searches))))
const iso = (d: Date) => d.toISOString().slice(0, 10)

const months = computed(() => {
  const out: { key: string, label: string, blanks: number, days: { iso: string, day: number }[] }[] = []
  const start = new Date(`${props.from.slice(0, 7)}-01T00:00:00Z`)
  const end = new Date(`${props.to}T00:00:00Z`)
  for (let m = new Date(start); m <= end && out.length < 24; m.setUTCMonth(m.getUTCMonth() + 1)) {
    const first = new Date(m)
    const days: { iso: string, day: number }[] = []
    for (let d = new Date(first); d.getUTCMonth() === first.getUTCMonth(); d.setUTCDate(d.getUTCDate() + 1)) {
      days.push({ iso: iso(d), day: d.getUTCDate() })
    }
    out.push({
      key: iso(first).slice(0, 7),
      label: monthName(first),
      // Monday first.
      blanks: (first.getUTCDay() + 6) % 7,
      days,
    })
  }
  return out
})
const LEVEL = ['bg-elevated', 'bg-primary/20', 'bg-primary/40', 'bg-primary/65', 'bg-primary']
function cell(iso: string) {
  const d = byDate.value.get(iso)
  const value = d ? (props.soldOutOnly ? d.unavailable : d.searches) : 0
  return { d, level: heatLevel(value, max.value) }
}
function aria(iso: string) {
  const d = byDate.value.get(iso)
  return t('admin.analytics.demand.dayAria', { date: date(iso, 'medium'), searches: d?.searches ?? 0, unavailable: d?.unavailable ?? 0, bookings: d?.bookings ?? 0 })
}
</script>

<template>
  <div class="flex flex-col gap-3">
    <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4" data-testid="demand-heatmap">
      <section v-for="m in months" :key="m.key" :aria-label="m.label">
        <h3 class="mb-2 text-small font-medium capitalize text-highlighted">{{ m.label }}</h3>
        <div class="grid grid-cols-7 gap-1">
          <span v-for="b in m.blanks" :key="`b${b}`" aria-hidden="true" />
          <span
            v-for="d in m.days"
            :key="d.iso"
            role="img"
            :aria-label="aria(d.iso)"
            :title="aria(d.iso)"
            class="relative flex aspect-square items-center justify-center rounded-sm text-caption tabular-nums"
            :class="[LEVEL[cell(d.iso).level], cell(d.iso).level >= 3 ? 'text-inverted' : 'text-muted', cell(d.iso).d?.unavailable ? 'ring-2 ring-error' : '']"
            :data-unavailable="cell(d.iso).d?.unavailable ? 'true' : undefined"
          >
            {{ d.day }}
            <span v-if="cell(d.iso).d?.unavailable" class="absolute end-1 top-1 size-1 rounded-full bg-error" aria-hidden="true" />
          </span>
        </div>
      </section>
    </div>
    <p class="flex flex-wrap items-center gap-4 text-caption text-muted">
      <span class="inline-flex items-center gap-1">
        <span v-for="l in [1, 2, 3, 4]" :key="l" class="inline-block size-3 rounded-sm" :class="LEVEL[l]" aria-hidden="true" />
        {{ t('admin.analytics.demand.legendSearches') }}
      </span>
      <span class="inline-flex items-center gap-2"><span class="inline-block size-3 rounded-sm ring-2 ring-error" aria-hidden="true" />{{ t('admin.analytics.demand.legendUnavailable') }}</span>
    </p>
  </div>
</template>
