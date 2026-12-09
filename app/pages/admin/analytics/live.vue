<script setup lang="ts">
/**
 * Statistiques › En direct: visitors in the last 5 minutes, the pages they are on and how many
 * are at each funnel step, from counters that expire on their own. No visitor list.
 */
definePageMeta({ layout: 'admin', middleware: 'admin-auth', i18n: false, title: 'admin.analytics.nav.live' })

const { t } = useI18n()
const admin = useAdminApi()
const { number } = useNumber()
const labels = useAnalyticsLabels()
const { data, error, refresh } = await useAsyncData('analytics-live', () => admin.analytics.realtime())
useIntervalFn(() => refresh(), 15_000)
const page = (route: string) => route.replace(/___[a-z]{2,3}$/, '')
</script>

<template>
  <div class="flex flex-col gap-6">
    <MzPageHeader :title="t('admin.analytics.nav.live')" :description="t('admin.analytics.live.description')">
      <template #actions>
        <UButton icon="i-lucide-refresh-cw" color="neutral" variant="ghost" :aria-label="t('admin.refresh')" @click="refresh()" />
      </template>
    </MzPageHeader>
    <MzAnalyticsError :error="error" />
    <div class="grid gap-3 sm:grid-cols-3">
      <MzStatCard :label="t('admin.analytics.live.visitors', { n: data?.window_minutes ?? 5 })" :value="data ? number(data.visitors) : null" icon="i-lucide-radio" data-testid="live-visitors" />
    </div>
    <div class="grid gap-6 xl:grid-cols-3">
      <MzChartCard :title="t('admin.analytics.live.pages')">
        <MzBarList :rows="(data?.pages ?? []).map(([route, n]) => ({ key: route, label: page(route), value: n }))" :label="t('admin.analytics.live.pages')" />
        <p v-if="data && !data.pages.length" class="text-small text-muted">{{ t('admin.analytics.live.nobody') }}</p>
      </MzChartCard>
      <MzChartCard v-for="f in (['booking', 'shop'] as const)" :key="f" :title="t(`admin.analytics.live.steps.${f}`)">
        <MzBarList
          :rows="(data?.steps[f] ?? [0, 0, 0, 0]).map((n, i) => ({ key: String(i), label: labels.steps(f)[i]!, value: n }))"
          :label="t(`admin.analytics.live.steps.${f}`)"
          :data-testid="`live-steps-${f}`"
        />
      </MzChartCard>
    </div>
    <p class="text-caption text-dimmed">{{ t('admin.analytics.live.note') }}</p>
  </div>
</template>
