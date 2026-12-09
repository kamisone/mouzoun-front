<script setup lang="ts">
import type { Funnel, FunnelGroup, Masked } from '~/utils/analytics-admin-api'

/**
 * Entonnoir de réservation / Entonnoir boutique: the funnel chart (closed or open, previous
 * period as ghost bars), the drop-off reasons of the gap clicked, the median delays, and a
 * breakdown table (product, kind, channel, device, country, language) with rows far below the
 * average highlighted.
 */
const props = defineProps<{ funnel: Funnel }>()
const { t } = useI18n()
const admin = useAdminApi()
const { query, update } = useAnalyticsQuery()
const { money } = useMoney()
const { number, percent } = useNumber()
const labels = useAnalyticsLabels()

const params = computed(() => ({ compare: 'previous_period' as const, ...query.value, funnel: props.funnel, group_by: query.value.group_by ?? 'item' }))
const { data, pending, error } = await useAsyncData(`analytics-funnel-${props.funnel}`, () => admin.analytics.funnel(params.value), { watch: [params] })
const gap = computed(() => (query.value.step && query.value.step >= 1 && query.value.step <= 3 ? query.value.step : null))
const dropoffParams = computed(() => ({ ...query.value, funnel: props.funnel, step: gap.value ?? 1 }))
const { data: dropoff, pending: dropoffPending } = await useAsyncData(
  `analytics-dropoff-${props.funnel}`,
  () => (gap.value ? admin.analytics.dropoff(dropoffParams.value) : Promise.resolve(null)),
  { watch: [dropoffParams] },
)

const stepNames = computed(() => labels.steps(props.funnel))
const pct = (v: number | null | undefined) => (v == null ? '—' : percent(v))
const fmt = (v: Masked) => (typeof v === 'number' ? number(v) : v)

const modes = computed(() => [
  { label: t('admin.analytics.funnel.closed'), value: 'closed' },
  { label: t('admin.analytics.funnel.open'), value: 'open' },
])
const groupItems = computed(() => ['none', 'item', ...(props.funnel === 'booking' ? ['item_kind'] : []), 'channel', 'device', 'country', 'locale']
  .map(g => ({ label: t(`admin.analytics.funnel.groups.${g}`), value: g })))
const kindItems = computed(() => [
  { label: t('admin.analytics.funnel.allKinds'), value: 'any' },
  ...['accommodation', 'activity', 'package'].map(k => ({ label: labels.kind(k), value: k })),
])

// Breakdown table: client-side sort over the rows the API returned.
const sort = ref<{ key: string, dir: 'asc' | 'desc' }>({ key: 'step1', dir: 'desc' })
const num = (v: Masked | number | null) => (typeof v === 'number' ? v : -1)
const sortValue = (g: FunnelGroup, key: string): number | string => {
  if (key === 'label') return labels.dimension(data.value?.group_by ?? '', g.key, g.label).toLowerCase()
  if (key === 'rate') return g.rate_overall ?? -1
  if (key === 'value') return num(g.value_minor)
  return num(g.steps[Number(key.slice(4)) - 1] ?? null)
}
const rows = computed(() => [...(data.value?.groups ?? [])].sort((a, b) => {
  const x = sortValue(a, sort.value.key)
  const y = sortValue(b, sort.value.key)
  const o = typeof x === 'string' ? x.localeCompare(String(y)) : x - (y as number)
  return sort.value.dir === 'asc' ? o : -o
}))
function sortBy(key: string) {
  sort.value = { key, dir: sort.value.key === key && sort.value.dir === 'desc' ? 'asc' : 'desc' }
}
const ariaSort = (key: string) => (sort.value.key === key ? (sort.value.dir === 'asc' ? 'ascending' : 'descending') : 'none')
const sortIcon = (key: string) => (sort.value.key !== key ? 'i-lucide-arrow-up-down' : sort.value.dir === 'asc' ? 'i-lucide-arrow-up' : 'i-lucide-arrow-down')
const editLink = (g: FunnelGroup) => {
  if (data.value?.group_by !== 'item' || g.label === 'Produit supprimé') return undefined
  return props.funnel === 'shop' ? `/admin/shop/products/${g.key}` : undefined
}
const columns = computed(() => [
  { key: 'step1', label: stepNames.value[0] },
  { key: 'step2', label: stepNames.value[1] },
  { key: 'step3', label: stepNames.value[2] },
  { key: 'step4', label: stepNames.value[3] },
])
const definitions = computed(() => {
  const codes = new Set<string>(['no_dates', 'no_error', 'hold_expired', 'payment_failed', 'promo_invalid'])
  for (const r of dropoff.value?.reasons ?? []) codes.add(r.reason.split(':')[0]!)
  return [...codes].map(c => ({ code: c, label: labels.reason(c === 'payment_failed' ? 'payment_failed:…' : c), help: labels.reasonHelp(c) })).filter(d => d.help)
})
</script>

<template>
  <div class="flex flex-col gap-6">
    <MzPageHeader :title="t(`admin.analytics.nav.${props.funnel}`)" :description="t(`admin.analytics.funnel.description.${props.funnel}`)">
      <template #actions>
        <MzAnalyticsExport report="funnel" :query="params" />
      </template>
    </MzPageHeader>
    <MzAnalyticsFilters :range="data ? { from: data.from, to: data.to } : null">
      <USelect
        :model-value="query.mode ?? 'closed'"
        :items="modes"
        class="w-48"
        :aria-label="t('admin.analytics.funnel.mode')"
        data-testid="funnel-mode"
        @update:model-value="(v: string) => update({ mode: v === 'open' ? 'open' : undefined })"
      />
      <USelect
        v-if="props.funnel === 'booking'"
        :model-value="query.item_kind ?? 'any'"
        :items="kindItems"
        class="w-48"
        :aria-label="t('admin.analytics.funnel.kind')"
        @update:model-value="(v: string) => update({ item_kind: v === 'any' ? undefined : v })"
      />
    </MzAnalyticsFilters>
    <p class="text-small text-muted">{{ t(`admin.analytics.funnel.modeHelp.${query.mode === 'open' ? 'open' : 'closed'}`) }}</p>
    <MzAnalyticsError :error="error" />

    <MzChartCard :title="t('admin.analytics.funnel.chart')" :loading="pending && !data">
      <MzFunnelChart
        v-if="data"
        :steps="data.steps"
        :previous="data.previous"
        :labels="stepNames"
        :selected="gap"
        @gap="(s: number) => update({ step: gap === s ? undefined : s })"
      />
      <template #table>
        <table v-if="data" class="w-full text-small" data-testid="funnel-table">
          <thead>
            <tr class="text-muted">
              <th scope="col" class="py-1 text-start font-medium">{{ t('admin.analytics.funnel.step') }}</th>
              <th scope="col" class="py-1 text-end font-medium">{{ t('admin.analytics.funnel.sessions') }}</th>
              <th scope="col" class="py-1 text-end font-medium">{{ t('admin.analytics.funnel.stepRateShort') }}</th>
              <th scope="col" class="py-1 text-end font-medium">{{ t('admin.analytics.funnel.overallShort') }}</th>
              <th scope="col" class="py-1 text-end font-medium">{{ t('admin.analytics.funnel.dropoffShort') }}</th>
              <th v-if="data.previous" scope="col" class="py-1 text-end font-medium">{{ t('admin.analytics.funnel.previousShort') }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(s, i) in data.steps" :key="s.step" class="border-t border-default">
              <th scope="row" class="py-1 text-start font-normal">{{ stepNames[i] }}</th>
              <td class="py-1 text-end tabular-nums">{{ number(s.count) }}</td>
              <td class="py-1 text-end tabular-nums">{{ pct(s.rate_step) }}</td>
              <td class="py-1 text-end tabular-nums">{{ pct(s.rate_overall) }}</td>
              <td class="py-1 text-end tabular-nums">{{ s.dropoff == null ? '—' : `${number(s.dropoff)} (${pct(s.dropoff_rate)})` }}</td>
              <td v-if="data.previous" class="py-1 text-end tabular-nums">{{ number(data.previous[i]?.count ?? 0) }}</td>
            </tr>
          </tbody>
        </table>
      </template>
    </MzChartCard>

    <div v-if="data" class="flex flex-wrap gap-x-6 gap-y-1 text-small text-muted" data-testid="funnel-summary">
      <span>{{ t('admin.analytics.funnel.split', { paid: number(data.split.paid), requests: number(data.split.requests) }) }}</span>
      <span>{{ t('admin.analytics.funnel.value', { amount: money(data.value_minor) }) }}</span>
      <span v-if="props.funnel === 'shop'" data-testid="cart-abandonment">{{ t('admin.analytics.funnel.cartAbandonment', { rate: pct(data.cart_abandonment) }) }}</span>
    </div>

    <div class="grid gap-6 xl:grid-cols-3">
      <MzChartCard
        class="xl:col-span-2"
        :title="gap ? t('admin.analytics.dropoff.title', { from: stepNames[gap - 1], to: stepNames[gap] }) : t('admin.analytics.dropoff.titleNone')"
        :loading="dropoffPending && !!gap"
        data-testid="dropoff-panel"
      >
        <template #actions>
          <MzAnalyticsExport v-if="gap" report="dropoff" :query="dropoffParams" />
        </template>
        <p v-if="!gap" class="text-small text-muted">{{ t('admin.analytics.dropoff.pick') }}</p>
        <template v-else-if="dropoff">
          <p class="mb-3 text-small text-muted">{{ t('admin.analytics.dropoff.intro', { dropped: number(dropoff.dropped), reached: number(dropoff.reached) }) }}</p>
          <ul class="flex flex-col gap-2" data-testid="dropoff-reasons">
            <li v-for="r in dropoff.reasons" :key="r.reason" class="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-3 text-small">
              <a :href="`#reason-${r.reason.split(':')[0]}`" class="truncate text-default underline decoration-dotted underline-offset-4">{{ labels.reason(r.reason) }}</a>
              <span class="tabular-nums">{{ number(r.count) }}</span>
              <span class="w-16 text-end tabular-nums text-muted">{{ pct(r.share) }}</span>
            </li>
          </ul>
          <p v-if="!dropoff.reasons.length" class="text-small text-muted">{{ t('admin.analytics.empty') }}</p>
        </template>
      </MzChartCard>

      <UCard>
        <template #header><h2 class="font-medium text-highlighted">{{ t('admin.analytics.funnel.medians.title') }}</h2></template>
        <dl v-if="data" class="flex flex-col gap-2 text-small" data-testid="funnel-medians">
          <div v-for="(key, i) in (['seconds_1_2', 'seconds_2_3', 'seconds_3_4'] as const)" :key="key" class="flex justify-between gap-3">
            <dt class="text-muted">{{ stepNames[i] }} → {{ stepNames[i + 1] }}</dt>
            <dd class="tabular-nums">{{ labels.duration(data.medians[key]) }}</dd>
          </div>
          <div v-if="props.funnel === 'booking'" class="flex justify-between gap-3">
            <dt class="text-muted">{{ t('admin.analytics.funnel.medians.dateSearches') }}</dt>
            <dd class="tabular-nums">{{ data.medians.date_searches == null ? '—' : number(data.medians.date_searches) }}</dd>
          </div>
        </dl>
        <p class="mt-3 text-caption text-dimmed">{{ t('admin.analytics.funnel.medians.note') }}</p>
      </UCard>
    </div>

    <UCard>
      <template #header>
        <div class="flex flex-wrap items-center justify-between gap-3">
          <h2 class="font-medium text-highlighted">{{ t('admin.analytics.funnel.breakdown') }}</h2>
          <USelect
            :model-value="query.group_by ?? 'item'"
            :items="groupItems"
            class="w-48"
            :aria-label="t('admin.analytics.funnel.groupBy')"
            data-testid="funnel-group-by"
            @update:model-value="(v: string) => update({ group_by: v })"
          />
        </div>
      </template>
      <div v-if="data && data.group_by !== 'none'" class="overflow-x-auto">
        <table class="w-full text-small" data-testid="funnel-breakdown">
          <thead>
            <tr class="text-muted">
              <th scope="col" class="py-1 text-start font-medium" :aria-sort="ariaSort('label')">
                <UButton :label="t(`admin.analytics.funnel.groups.${data.group_by}`)" :trailing-icon="sortIcon('label')" color="neutral" variant="ghost" size="xs" @click="sortBy('label')" />
              </th>
              <th scope="col" class="py-1"><span class="sr-only">{{ t('admin.analytics.funnel.spark') }}</span></th>
              <th v-for="c in columns" :key="c.key" scope="col" class="py-1 text-end font-medium" :aria-sort="ariaSort(c.key)">
                <UButton :label="c.label" :trailing-icon="sortIcon(c.key)" color="neutral" variant="ghost" size="xs" @click="sortBy(c.key)" />
              </th>
              <th scope="col" class="py-1 text-end font-medium" :aria-sort="ariaSort('rate')">
                <UButton :label="t('admin.analytics.funnel.conversion')" :trailing-icon="sortIcon('rate')" color="neutral" variant="ghost" size="xs" @click="sortBy('rate')" />
              </th>
              <th scope="col" class="py-1 text-end font-medium" :aria-sort="ariaSort('value')">
                <UButton :label="t('admin.analytics.funnel.revenue')" :trailing-icon="sortIcon('value')" color="neutral" variant="ghost" size="xs" @click="sortBy('value')" />
              </th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="g in rows" :key="g.key" class="border-t border-default" :class="g.low ? 'bg-warning/10' : ''" :data-low="g.low ? 'true' : undefined">
              <th scope="row" class="py-2 text-start font-normal">
                <NuxtLink v-if="editLink(g)" :to="editLink(g)" class="hover:underline">{{ labels.dimension(data.group_by, g.key, g.label) }}</NuxtLink>
                <span v-else>{{ labels.dimension(data.group_by, g.key, g.label) }}</span>
                <UBadge v-if="g.low" color="warning" variant="soft" size="sm" class="ms-2" :label="t('admin.analytics.funnel.low')" />
              </th>
              <td class="py-2"><MzSparkFunnel :steps="g.steps" /></td>
              <td v-for="(s, i) in g.steps" :key="i" class="py-2 text-end tabular-nums">{{ fmt(s) }}</td>
              <td class="py-2 text-end tabular-nums">{{ pct(g.rate_overall) }}</td>
              <td class="py-2 text-end tabular-nums">{{ typeof g.value_minor === 'number' ? money(g.value_minor) : g.value_minor }}</td>
            </tr>
          </tbody>
        </table>
        <p v-if="!rows.length" class="text-small text-muted">{{ t('admin.analytics.empty') }}</p>
        <p class="mt-3 text-caption text-dimmed">{{ t('admin.analytics.funnel.lowHint') }}</p>
      </div>
    </UCard>

    <UCard>
      <template #header><h2 class="font-medium text-highlighted">{{ t('admin.analytics.dropoff.help') }}</h2></template>
      <dl class="flex flex-col gap-3 text-small" data-testid="reason-help">
        <div v-for="d in definitions" :id="`reason-${d.code}`" :key="d.code" class="scroll-mt-24">
          <dt class="font-medium text-highlighted">{{ d.label }}</dt>
          <dd class="text-muted">{{ d.help }}</dd>
        </div>
      </dl>
    </UCard>
  </div>
</template>
