<script setup lang="ts">
import type { Distribution } from '~/utils/analytics-admin-api'

/**
 * Statistiques › Demande et disponibilité (look-to-book): which arrival dates people searched
 * over the coming months, with the searches that found nothing available as their own layer
 * (dates wanted but not bookable), per accommodation type or activity; the detail table; and
 * the lead time, length of stay, party size and arrival weekday of searches and of bookings.
 */
definePageMeta({ layout: 'admin', middleware: 'admin-auth', i18n: false, title: 'admin.analytics.nav.demand' })

const { t } = useI18n()
const admin = useAdminApi()
const { query, update } = useAnalyticsQuery()
const { number } = useNumber()
const { date } = useDate()
const labels = useAnalyticsLabels()
const today = campToday()
const params = computed(() => ({
  ...query.value,
  arrival_from: query.value.arrival_from ?? today,
  arrival_to: query.value.arrival_to ?? addDays(today, 365),
}))
const { data, pending, error } = await useAsyncData('analytics-demand', () => admin.analytics.demand(params.value), { watch: [params] })

const layer = ref<'all' | 'unavailable'>('all')
const kindItems = computed(() => [
  { label: t('admin.analytics.demand.allKinds'), value: 'any' },
  ...['accommodation', 'activity', 'package'].map(k => ({ label: labels.kind(k), value: k })),
])
const arrival = computed({
  get: () => ({ start: params.value.arrival_from, end: params.value.arrival_to }),
  set: (v: { start: string | null, end: string | null }) => {
    if (v.start && v.end) update({ arrival_from: v.start, arrival_to: v.end })
  },
})
const dists = computed(() => [
  { key: 'lead_time', title: t('admin.analytics.demand.lead'), rows: data.value?.lead_time ?? [], label: (k: string) => k },
  { key: 'nights', title: t('admin.analytics.demand.nights'), rows: data.value?.nights ?? [], label: (k: string) => k },
  { key: 'party_size', title: t('admin.analytics.demand.party'), rows: data.value?.party_size ?? [], label: (k: string) => k },
  { key: 'weekday', title: t('admin.analytics.demand.weekday'), rows: data.value?.weekday ?? [], label: (k: string) => labels.weekday(k) },
])
const bars = (rows: Distribution[], label: (k: string) => string) => rows.map(r => ({ key: r.key, label: label(r.key), value: r.searches, secondary: r.bookings }))
const reasons = (r: Record<string, number>) => Object.entries(r).map(([k, n]) => `${labels.reason(k)} (${number(n)})`).join(', ')
</script>

<template>
  <div class="flex flex-col gap-6">
    <MzPageHeader :title="t('admin.analytics.nav.demand')" :description="t('admin.analytics.demand.description')">
      <template #actions>
        <MzAnalyticsExport report="demand" :query="params" />
      </template>
    </MzPageHeader>
    <div class="flex flex-wrap items-center gap-2" role="search" :aria-label="t('admin.analytics.filters.label')">
      <div class="w-72">
        <MzDateRangePicker v-model="arrival" :placeholder="t('admin.analytics.demand.arrivals')" />
      </div>
      <USelect :model-value="query.item_kind ?? 'any'" :items="kindItems" class="w-56" :aria-label="t('admin.analytics.funnel.kind')" @update:model-value="(v: string) => update({ item_kind: v === 'any' ? undefined : v })" />
      <UFieldGroup>
        <UButton :variant="layer === 'all' ? 'soft' : 'outline'" color="neutral" size="sm" :label="t('admin.analytics.demand.layerAll')" :aria-pressed="layer === 'all'" @click="layer = 'all'" />
        <UButton :variant="layer === 'unavailable' ? 'soft' : 'outline'" color="neutral" size="sm" :label="t('admin.analytics.demand.layerUnavailable')" :aria-pressed="layer === 'unavailable'" data-testid="demand-layer-unavailable" @click="layer = 'unavailable'" />
      </UFieldGroup>
    </div>
    <MzAnalyticsError :error="error" />

    <MzChartCard :title="t('admin.analytics.demand.calendar')" :description="t('admin.analytics.demand.calendarHelp')" :loading="pending && !data">
      <MzCalendarHeatmap v-if="data" :days="data.calendar" :from="data.arrival_from" :to="data.arrival_to" :sold-out-only="layer === 'unavailable'" />
      <template #table>
        <table class="w-full text-small" data-testid="demand-table">
          <thead>
            <tr class="text-muted">
              <th scope="col" class="py-1 text-start font-medium">{{ t('admin.analytics.demand.arrival') }}</th>
              <th scope="col" class="py-1 text-end font-medium">{{ t('admin.analytics.demand.nightsShort') }}</th>
              <th scope="col" class="py-1 text-end font-medium">{{ t('admin.analytics.demand.partyShort') }}</th>
              <th scope="col" class="py-1 text-end font-medium">{{ t('admin.analytics.demand.searches') }}</th>
              <th scope="col" class="py-1 text-end font-medium">{{ t('admin.analytics.demand.available') }}</th>
              <th scope="col" class="py-1 text-end font-medium">{{ t('admin.analytics.demand.unavailable') }}</th>
              <th scope="col" class="py-1 text-start font-medium">{{ t('admin.analytics.demand.reasons') }}</th>
              <th scope="col" class="py-1 text-end font-medium">{{ t('admin.analytics.demand.bookings') }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="r in data?.table ?? []" :key="`${r.arrival_date}-${r.nights}-${r.party_size}`" class="border-t border-default">
              <th scope="row" class="py-1 text-start font-normal">{{ date(r.arrival_date, 'medium') }}</th>
              <td class="py-1 text-end tabular-nums">{{ number(r.nights) }}</td>
              <td class="py-1 text-end tabular-nums">{{ number(r.party_size) }}</td>
              <td class="py-1 text-end tabular-nums">{{ number(r.searches) }}</td>
              <td class="py-1 text-end tabular-nums">{{ number(r.available) }}</td>
              <td class="py-1 text-end tabular-nums" :class="r.unavailable ? 'text-error' : ''">{{ number(r.unavailable) }}</td>
              <td class="py-1 text-start text-muted">{{ reasons(r.reasons) }}</td>
              <td class="py-1 text-end tabular-nums">{{ number(r.bookings) }}</td>
            </tr>
          </tbody>
        </table>
      </template>
    </MzChartCard>

    <div class="grid gap-6 lg:grid-cols-2">
      <MzChartCard v-for="d in dists" :key="d.key" :title="d.title" :loading="pending && !data">
        <MzBarList :rows="bars(d.rows, d.label)" :label="d.title" :legend="[t('admin.analytics.demand.searches'), t('admin.analytics.demand.bookings')]" />
        <template #table>
          <table class="w-full text-small">
            <thead>
              <tr class="text-muted">
                <th scope="col" class="py-1 text-start font-medium">{{ d.title }}</th>
                <th scope="col" class="py-1 text-end font-medium">{{ t('admin.analytics.demand.searches') }}</th>
                <th scope="col" class="py-1 text-end font-medium">{{ t('admin.analytics.demand.bookings') }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="r in d.rows" :key="r.key" class="border-t border-default">
                <th scope="row" class="py-1 text-start font-normal">{{ d.label(r.key) }}</th>
                <td class="py-1 text-end tabular-nums">{{ number(r.searches) }}</td>
                <td class="py-1 text-end tabular-nums">{{ number(r.bookings) }}</td>
              </tr>
            </tbody>
          </table>
        </template>
      </MzChartCard>
    </div>
  </div>
</template>
