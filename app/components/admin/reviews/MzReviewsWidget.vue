<script setup lang="ts">
/**
 * Dashboard card "Avis clients": average and count over 12 months (our own reviews only, never
 * Google's), the queue, open reports, the response rate, the request funnel over 90 days and
 * the latest low ratings (≤ 3) to answer first.
 */
const { t } = useI18n()
const admin = useAdminApi()
const { date } = useDate()
const { number, percent: pct } = useNumber()
const { data } = await useAsyncData('admin-review-stats', () => admin.reviews.stats().catch(() => null))
const percent = (v: number | null | undefined) => (v === null || v === undefined ? '—' : pct(v))
</script>

<template>
  <UCard v-if="data" data-testid="reviews-widget">
    <template #header>
      <div class="flex items-center justify-between gap-2">
        <h2 class="font-medium text-highlighted">{{ t('admin.reviews.title') }}</h2>
        <UButton to="/admin/reviews" size="xs" color="neutral" variant="ghost" trailing-icon="i-lucide-arrow-right" :label="t('admin.reviews.widget.open')" />
      </div>
    </template>
    <div class="flex flex-col gap-4">
      <dl class="grid grid-cols-2 gap-4 text-small sm:grid-cols-4">
        <div>
          <dt class="text-muted">{{ t('admin.reviews.widget.average') }}</dt>
          <dd class="flex items-center gap-2 text-lg font-semibold text-highlighted">
            {{ data.last_12_months.average !== null ? number(data.last_12_months.average, { maximumFractionDigits: 1, minimumFractionDigits: 1 }) : '—' }}
            <span class="text-small font-normal text-muted">({{ data.last_12_months.count }})</span>
          </dd>
        </div>
        <div>
          <dt class="text-muted">{{ t('admin.reviews.tabs.pending') }}</dt>
          <dd class="text-lg font-semibold" :class="data.pending ? 'text-warning' : 'text-highlighted'">{{ data.pending }}</dd>
        </div>
        <div>
          <dt class="text-muted">{{ t('admin.reviews.widget.reports') }}</dt>
          <dd class="text-lg font-semibold" :class="data.open_reports ? 'text-warning' : 'text-highlighted'">{{ data.open_reports }}</dd>
        </div>
        <div>
          <dt class="text-muted">{{ t('admin.reviews.widget.responseRate') }}</dt>
          <dd class="text-lg font-semibold text-highlighted">{{ percent(data.response_rate) }}</dd>
        </div>
      </dl>
      <p class="text-small text-muted">
        {{ t('admin.reviews.widget.funnel', { sent: data.funnel_90_days.sent, opened: data.funnel_90_days.opened, completed: data.funnel_90_days.completed }) }}
      </p>
      <div v-if="data.latest_low.length" class="flex flex-col gap-2">
        <h3 class="text-small font-medium text-highlighted">{{ t('admin.reviews.widget.low') }}</h3>
        <ul class="flex flex-col divide-y divide-default">
          <li v-for="r in data.latest_low" :key="r.id" class="flex flex-col gap-1 py-2">
            <NuxtLink :to="{ path: '/admin/reviews', query: { tab: 'all', review: r.id } }" class="flex items-center gap-2">
              <MzStars :value="r.rating" size="sm" :label="t('admin.reviews.stars', { n: r.rating })" />
              <span class="font-medium text-highlighted">{{ r.display_name }}</span>
              <span class="text-small text-muted">{{ date(r.created_at) }}</span>
            </NuxtLink>
            <p class="line-clamp-2 text-small text-muted">{{ r.excerpt }}</p>
          </li>
        </ul>
      </div>
    </div>
  </UCard>
</template>
