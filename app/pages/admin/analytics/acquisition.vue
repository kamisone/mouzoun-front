<script setup lang="ts">
import type { Masked, TrafficRow } from '~/utils/analytics-admin-api'

/**
 * Statistiques › Acquisition: visits by channel, source, medium, campaign, landing page,
 * country, device or language, with the booking conversion (from the statistics) and the paid
 * bookings and orders (from their attribution, full measurement only): each column says where
 * its figures come from. Below, the campaign link builder.
 */
definePageMeta({ layout: 'admin', middleware: 'admin-auth', i18n: false, title: 'admin.analytics.nav.acquisition' })

const { t } = useI18n()
const admin = useAdminApi()
const { query, update } = useAnalyticsQuery()
const { money } = useMoney()
const { number, percent } = useNumber()
const labels = useAnalyticsLabels()
const config = useRuntimeConfig().public
const params = computed(() => ({ ...query.value, group_by: query.value.group_by ?? 'channel' }))
const { data, pending, error } = await useAsyncData('analytics-traffic', () => admin.analytics.traffic(params.value), { watch: [params] })

const groups = ['channel', 'source', 'medium', 'campaign', 'landing', 'country', 'device', 'locale']
const groupItems = computed(() => groups.map(g => ({ label: t(`admin.analytics.acquisition.groups.${g}`), value: g })))
const fmt = (v: Masked) => (typeof v === 'number' ? number(v) : v)
const eur = (v: Masked) => (typeof v === 'number' ? money(v) : v)
const pct = (v: number | null) => (v == null ? '—' : percent(v))
const key = (r: TrafficRow) => labels.dimension(params.value.group_by, r.key)
const columns = computed(() => [
  { key: 'sessions', label: t('admin.analytics.acquisition.sessions'), source: 'events', value: (r: TrafficRow) => fmt(r.sessions) },
  { key: 'visitors', label: t('admin.analytics.acquisition.visitors'), source: 'eventsB', value: (r: TrafficRow) => fmt(r.visitors) },
  { key: 'bounce', label: t('admin.analytics.acquisition.bounce'), source: 'events', value: (r: TrafficRow) => pct(r.bounce_rate) },
  { key: 'duration', label: t('admin.analytics.acquisition.duration'), source: 'events', value: (r: TrafficRow) => labels.duration(r.avg_duration_seconds) },
  { key: 'conversion', label: t('admin.analytics.acquisition.conversion'), source: 'events', value: (r: TrafficRow) => pct(r.booking_conversion) },
  { key: 'bookings', label: t('admin.analytics.acquisition.bookings'), source: 'attribution', value: (r: TrafficRow) => fmt(r.bookings) },
  { key: 'booking_revenue', label: t('admin.analytics.acquisition.bookingRevenue'), source: 'attribution', value: (r: TrafficRow) => eur(r.booking_revenue_minor) },
  { key: 'orders', label: t('admin.analytics.acquisition.orders'), source: 'attribution', value: (r: TrafficRow) => fmt(r.orders) },
  { key: 'order_revenue', label: t('admin.analytics.acquisition.orderRevenue'), source: 'attribution', value: (r: TrafficRow) => eur(r.order_revenue_minor) },
])
</script>

<template>
  <div class="flex flex-col gap-6">
    <MzPageHeader :title="t('admin.analytics.nav.acquisition')" :description="t('admin.analytics.acquisition.description')">
      <template #actions>
        <MzAnalyticsExport report="traffic" :query="params" />
      </template>
    </MzPageHeader>
    <MzAnalyticsFilters :range="data ? { from: data.from, to: data.to } : null" :compare="false">
      <USelect
        :model-value="params.group_by"
        :items="groupItems"
        class="w-52"
        :aria-label="t('admin.analytics.acquisition.groupBy')"
        data-testid="traffic-group-by"
        @update:model-value="(v: string) => update({ group_by: v })"
      />
    </MzAnalyticsFilters>
    <MzAnalyticsError :error="error" />

    <MzChartCard :title="t(`admin.analytics.acquisition.groups.${params.group_by}`)" :loading="pending && !data" initial="table">
      <MzBarList
        :rows="(data?.rows ?? []).slice(0, 12).map(r => ({ key: r.key, label: key(r), value: r.sessions }))"
        :label="t('admin.analytics.acquisition.sessions')"
      />
      <p v-if="data && !data.rows.length" class="text-small text-muted">{{ t('admin.analytics.empty') }}</p>
      <template #table>
        <table class="w-full text-small" data-testid="traffic-table">
          <thead>
            <tr class="text-muted">
              <th scope="col" class="py-1 text-start align-bottom font-medium">{{ t(`admin.analytics.acquisition.groups.${params.group_by}`) }}</th>
              <th v-for="c in columns" :key="c.key" scope="col" class="py-1 text-end align-bottom font-medium">
                {{ c.label }}
                <span class="block text-caption font-normal text-dimmed">{{ t(`admin.analytics.acquisition.source.${c.source}`) }}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="r in data?.rows ?? []" :key="r.key" class="border-t border-default">
              <th scope="row" class="py-2 text-start font-normal">{{ key(r) }}</th>
              <td v-for="c in columns" :key="c.key" class="py-2 text-end tabular-nums">{{ c.value(r) }}</td>
            </tr>
          </tbody>
        </table>
      </template>
    </MzChartCard>
    <p class="text-caption text-dimmed">{{ t('admin.analytics.acquisition.note') }}</p>

    <MzUtmBuilder :site="config.i18n.baseUrl" />
  </div>
</template>
