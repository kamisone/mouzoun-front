<script setup lang="ts">
import type { DateRangeValue } from '~/components/forms/MzDateRangePicker.vue'
import { CHANNELS } from '~/utils/analytics-admin-api'

/**
 * The filters of every Statistiques report: period (Casablanca days) with a comparison, then
 * measurement level, channel, device, country and language. Kept in the URL query.
 * `range` is the period the API answered for (its default: the last 30 days).
 */
const props = withDefaults(defineProps<{
  range?: { from: string, to: string } | null
  compare?: boolean
  /** Hide the dimension filters (live page, demand). */
  dimensions?: boolean
}>(), { range: null, compare: true, dimensions: true })

const { t } = useI18n()
const { query, update, reset } = useAnalyticsQuery()
const today = campToday()

const period = computed<DateRangeValue>({
  get: () => ({ start: query.value.from ?? props.range?.from ?? null, end: query.value.to ?? props.range?.to ?? null }),
  set: (v) => {
    if (v.start && v.end) update({ from: v.start, to: v.end })
  },
})
const presets = computed(() => [
  { label: t('admin.analytics.filters.last7'), value: 7 },
  { label: t('admin.analytics.filters.last30'), value: 30 },
  { label: t('admin.analytics.filters.last90'), value: 90 },
  { label: t('admin.analytics.filters.last365'), value: 365 },
])
function preset(days: number) {
  update({ from: addDays(today, -(days - 1)), to: today })
}
const compareItems = computed(() => [
  { label: t('admin.analytics.filters.compareNone'), value: 'none' },
  { label: t('admin.analytics.filters.comparePrevious'), value: 'previous_period' },
  { label: t('admin.analytics.filters.compareYear'), value: 'previous_year' },
])
const any = (label: string) => ({ label, value: 'any' })
const levelItems = computed(() => [
  { label: t('admin.analytics.filters.levelAll'), value: 'all' },
  { label: t('admin.analytics.filters.levelB'), value: 'B' },
])
const channelItems = computed(() => [any(t('admin.analytics.filters.allChannels')), ...CHANNELS.map(c => ({ label: t(`admin.analytics.channels.${c}`), value: c }))])
const deviceItems = computed(() => [any(t('admin.analytics.filters.allDevices')), ...['mobile', 'tablet', 'desktop', 'other'].map(d => ({ label: t(`admin.analytics.devices.${d}`), value: d }))])
const { all: languages } = useAdminLocales()
const localeItems = computed(() => [any(t('admin.analytics.filters.allLocales')), ...languages.value.map(l => ({ label: l.native_name, value: l.code }))])
const country = ref(query.value.country ?? '')
watch(() => query.value.country, v => (country.value = v ?? ''))
function setCountry() {
  const c = country.value.trim().toUpperCase()
  update({ country: /^[A-Z]{2}$/.test(c) ? c : undefined })
}
const pick = (v: string) => (v === 'any' ? undefined : v)
</script>

<template>
  <div class="flex flex-col gap-3" role="search" :aria-label="t('admin.analytics.filters.label')">
    <div class="flex flex-wrap items-center gap-2">
      <div class="w-72">
        <MzDateRangePicker v-model="period" :max="today" :placeholder="t('admin.analytics.filters.period')" />
      </div>
      <UFieldGroup>
        <UButton v-for="p in presets" :key="p.value" color="neutral" variant="outline" size="sm" :label="p.label" @click="preset(p.value)" />
      </UFieldGroup>
      <USelect
        v-if="props.compare"
        :model-value="query.compare ?? 'none'"
        :items="compareItems"
        class="w-56"
        :aria-label="t('admin.analytics.filters.compare')"
        data-testid="filter-compare"
        @update:model-value="(v: string) => update({ compare: v === 'none' ? undefined : (v as 'previous_period' | 'previous_year') })"
      />
      <slot />
    </div>
    <div v-if="props.dimensions" class="flex flex-wrap items-center gap-2">
      <USelect :model-value="query.level ?? 'all'" :items="levelItems" class="w-64" :aria-label="t('admin.analytics.filters.level')" @update:model-value="(v: string) => update({ level: v === 'all' ? undefined : 'B' })" />
      <USelect :model-value="query.channel ?? 'any'" :items="channelItems" class="w-48" :aria-label="t('admin.analytics.filters.channel')" @update:model-value="(v: string) => update({ channel: pick(v) })" />
      <USelect :model-value="query.device ?? 'any'" :items="deviceItems" class="w-40" :aria-label="t('admin.analytics.filters.device')" @update:model-value="(v: string) => update({ device: pick(v) })" />
      <USelect :model-value="query.locale ?? 'any'" :items="localeItems" class="w-36" :aria-label="t('admin.analytics.filters.locale')" @update:model-value="(v: string) => update({ locale: pick(v) })" />
      <UInput v-model="country" class="w-28" maxlength="2" :placeholder="t('admin.analytics.filters.country')" :aria-label="t('admin.analytics.filters.country')" @change="setCountry" @keydown.enter="setCountry" />
      <UButton color="neutral" variant="ghost" size="sm" icon="i-lucide-x" :label="t('admin.analytics.filters.reset')" @click="reset()" />
    </div>
  </div>
</template>
