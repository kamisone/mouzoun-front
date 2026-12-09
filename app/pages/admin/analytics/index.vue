<script setup lang="ts">
import type { LineSeries } from '~/components/admin/analytics/MzLineChart.vue'
import type { Kpis } from '~/utils/analytics-admin-api'
import { delta } from '~/utils/chart'

/**
 * Statistiques › Vue d'ensemble: key figures with the change against the comparison period,
 * how much of the real activity the statistics see (coverage), visits over time, top lists and
 * notes on the data.
 */
definePageMeta({ layout: 'admin', middleware: 'admin-auth', i18n: false, title: 'admin.analytics.nav.overview' })

const { t } = useI18n()
const admin = useAdminApi()
const { query } = useAnalyticsQuery()
const { money } = useMoney()
const { number, percent } = useNumber()
const { date, dateTime } = useDate()
const labels = useAnalyticsLabels()

const { data, pending, error } = await useAsyncData('analytics-overview', () => admin.analytics.overview({ compare: 'previous_period', ...query.value }), { watch: [query] })
const k = computed(() => data.value?.kpis)
const prev = computed(() => data.value?.previous)
const d = (key: keyof Kpis) => delta(k.value?.[key] as number | null, prev.value?.[key] as number | null)
const pct = (v: number | null | undefined) => (v == null ? '—' : percent(v))
const tiles = computed(() => {
  const v = k.value
  return [
    { key: 'sessions', label: t('admin.analytics.overview.kpi.sessions'), value: v ? number(v.sessions) : null, delta: d('sessions'), icon: 'i-lucide-eye' },
    { key: 'visitors', label: t('admin.analytics.overview.kpi.visitors'), value: v ? number(v.visitors) : null, delta: d('visitors'), icon: 'i-lucide-users', hint: t('admin.analytics.overview.kpi.visitorsHint') },
    { key: 'booking_conversion', label: t('admin.analytics.overview.kpi.bookingConversion'), value: v ? pct(v.booking_conversion) : null, delta: d('booking_conversion'), icon: 'i-lucide-percent' },
    { key: 'bookings_paid', label: t('admin.analytics.overview.kpi.bookingsPaid'), value: v ? number(v.bookings_paid) : null, delta: d('bookings_paid'), icon: 'i-lucide-calendar-check' },
    { key: 'booking_revenue_minor', label: t('admin.analytics.overview.kpi.bookingRevenue'), value: v ? money(v.booking_revenue_minor) : null, delta: d('booking_revenue_minor'), icon: 'i-lucide-euro' },
    { key: 'booking_avg_minor', label: t('admin.analytics.overview.kpi.bookingAvg'), value: v ? (v.booking_avg_minor == null ? '—' : money(v.booking_avg_minor)) : null, delta: d('booking_avg_minor'), icon: 'i-lucide-receipt' },
    { key: 'shop_conversion', label: t('admin.analytics.overview.kpi.shopConversion'), value: v ? pct(v.shop_conversion) : null, delta: d('shop_conversion'), icon: 'i-lucide-shopping-basket' },
    { key: 'orders', label: t('admin.analytics.overview.kpi.orders'), value: v ? number(v.orders) : null, delta: d('orders'), icon: 'i-lucide-package' },
    { key: 'shop_avg_minor', label: t('admin.analytics.overview.kpi.shopAvg'), value: v ? (v.shop_avg_minor == null ? '—' : money(v.shop_avg_minor)) : null, delta: d('shop_avg_minor'), icon: 'i-lucide-receipt' },
  ]
})

const showSteps = ref(false)
const seriesLabels = computed(() => (data.value?.series ?? []).map(p => date(p.date, 'short')))
const series = computed<LineSeries[]>(() => {
  const s = data.value?.series ?? []
  if (!showSteps.value) return [{ name: t('admin.analytics.overview.series.sessions'), values: s.map(p => p.sessions), tone: 'primary' }]
  const names = labels.steps('booking')
  const tones: LineSeries['tone'][] = ['primary', 'info', 'warning', 'success']
  return (['step1', 'step2', 'step3', 'step4'] as const).map((key, i) => ({ name: names[i]!, values: s.map(p => p[key]), tone: tones[i]! }))
})
</script>

<template>
  <div class="flex flex-col gap-6">
    <MzPageHeader :title="t('admin.analytics.nav.overview')" :description="t('admin.analytics.overview.description')">
      <template #actions>
        <MzAnalyticsExport report="overview" :query="query" />
      </template>
    </MzPageHeader>
    <MzAnalyticsFilters :range="data ? { from: data.from, to: data.to } : null" />
    <MzAnalyticsError :error="error" />

    <div class="grid gap-3 sm:grid-cols-2 xl:grid-cols-3" data-testid="analytics-kpis">
      <div v-for="tile in tiles" :key="tile.key" :data-testid="`kpi-${tile.key}`">
        <MzStatCard :label="tile.label" :value="tile.value" :icon="tile.icon" :delta="tile.delta" :loading="pending && !data" />
        <p v-if="tile.hint" class="mt-1 text-caption text-muted">{{ tile.hint }}</p>
      </div>
    </div>

    <UAlert v-if="data" color="info" variant="subtle" icon="i-lucide-scale" data-testid="analytics-coverage">
      <template #description>
        <p>{{ t('admin.analytics.overview.coverage.bookings', { database: number(data.coverage.bookings.database), measured: number(data.coverage.bookings.measured), share: pct(data.coverage.bookings.share) }) }}</p>
        <p>{{ t('admin.analytics.overview.coverage.orders', { database: number(data.coverage.orders.database), measured: number(data.coverage.orders.measured), share: pct(data.coverage.orders.share) }) }}</p>
        <p class="mt-1 text-muted">{{ t('admin.analytics.overview.coverage.gap') }}</p>
      </template>
    </UAlert>

    <MzChartCard :title="t('admin.analytics.overview.overTime')" :loading="pending && !data">
      <template #actions>
        <USwitch v-model="showSteps" :label="t('admin.analytics.overview.stepsToggle')" size="sm" />
      </template>
      <MzLineChart v-if="data?.series.length" :labels="seriesLabels" :series="series" :label="t('admin.analytics.overview.overTime')" />
      <MzEmptyState v-else icon="i-lucide-chart-line" :title="t('admin.analytics.empty')" />
      <template #table>
        <table class="w-full text-small">
          <thead>
            <tr class="text-muted">
              <th scope="col" class="py-1 text-start font-medium">{{ t('admin.analytics.columns.date') }}</th>
              <th scope="col" class="py-1 text-end font-medium">{{ t('admin.analytics.overview.series.sessions') }}</th>
              <th v-for="(s, i) in labels.steps('booking')" :key="i" scope="col" class="py-1 text-end font-medium">{{ s }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="p in data?.series ?? []" :key="p.date" class="border-t border-default">
              <th scope="row" class="py-1 text-start font-normal">{{ date(p.date, 'medium') }}</th>
              <td class="py-1 text-end tabular-nums">{{ number(p.sessions) }}</td>
              <td v-for="key in (['step1', 'step2', 'step3', 'step4'] as const)" :key="key" class="py-1 text-end tabular-nums">{{ number(p[key]) }}</td>
            </tr>
          </tbody>
        </table>
      </template>
    </MzChartCard>

    <div class="grid gap-6 xl:grid-cols-3">
      <MzChartCard :title="t('admin.analytics.overview.topChannels')" :loading="pending && !data">
        <MzBarList
          :rows="(data?.top_channels ?? []).map(r => ({ key: r.key, label: labels.channel(r.key), value: r.sessions }))"
          :label="t('admin.analytics.overview.topChannels')"
        />
        <p v-if="data && !data.top_channels.length" class="text-small text-muted">{{ t('admin.analytics.empty') }}</p>
      </MzChartCard>
      <MzChartCard :title="t('admin.analytics.overview.topLanding')" :loading="pending && !data">
        <MzBarList :rows="(data?.top_landing ?? []).map(r => ({ key: r.key, label: r.key, value: r.sessions }))" :label="t('admin.analytics.overview.topLanding')" />
        <p v-if="data && !data.top_landing.length" class="text-small text-muted">{{ t('admin.analytics.empty') }}</p>
      </MzChartCard>
      <MzChartCard :title="t('admin.analytics.overview.topProducts')" :loading="pending && !data">
        <MzBarList :rows="(data?.top_products ?? []).map(r => ({ key: r.item_id, label: r.name, value: r.bookings }))" :label="t('admin.analytics.overview.topProducts')" />
        <p v-if="data && !data.top_products.length" class="text-small text-muted">{{ t('admin.analytics.empty') }}</p>
      </MzChartCard>
    </div>

    <UCard v-if="data">
      <template #header><h2 class="font-medium text-highlighted">{{ t('admin.analytics.overview.notes.title') }}</h2></template>
      <ul class="flex flex-col gap-1 text-small text-muted" data-testid="analytics-notes">
        <li>{{ t('admin.analytics.overview.notes.lastRollup', { date: data.notes.last_rollup ? dateTime(data.notes.last_rollup) : t('admin.analytics.overview.notes.never') }) }}</li>
        <li>{{ t('admin.analytics.overview.notes.levels', { b: pct(data.kpis.level_b_share), a: pct(data.kpis.level_b_share == null ? null : 1 - data.kpis.level_b_share) }) }}</li>
        <li>{{ t('admin.analytics.overview.notes.bots', { n: number(data.notes.bot_sessions_excluded) }) }}</li>
        <li>{{ t('admin.analytics.overview.notes.internal', { n: number(data.notes.internal_sessions_excluded) }) }}</li>
      </ul>
    </UCard>
  </div>
</template>
