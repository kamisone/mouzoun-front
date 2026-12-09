<script setup lang="ts">
import { delta } from '~/utils/chart'

/**
 * Admin home: bookings paid this week, the booking conversion this week against last week, and
 * the main drop-off reason this week, each linking to the booking funnel.
 */
const { t } = useI18n()
const admin = useAdminApi()
const { number, percent } = useNumber()
const labels = useAnalyticsLabels()
const { data, pending } = await useAsyncData('admin-analytics-home', () => admin.analytics.home().catch(() => null))
const conversion = computed(() => (data.value?.booking_conversion == null ? '—' : percent(data.value.booking_conversion)))
</script>

<template>
  <section class="flex flex-col gap-3" :aria-label="t('admin.analytics.home.title')" data-testid="analytics-home">
    <h2 class="flex items-center gap-2 font-medium text-highlighted">
      <UIcon name="i-lucide-chart-column" class="size-4 text-muted" />{{ t('admin.analytics.home.title') }}
    </h2>
    <MzGrid :cols="3" gap="sm">
      <NuxtLink to="/admin/analytics/booking" class="block rounded-md focus-visible:outline-2 focus-visible:outline-primary">
        <MzStatCard :label="t('admin.analytics.home.bookingsPaid')" :value="data ? number(data.bookings_paid) : null" icon="i-lucide-calendar-check" :loading="pending" />
      </NuxtLink>
      <NuxtLink to="/admin/analytics/booking" class="block rounded-md focus-visible:outline-2 focus-visible:outline-primary">
        <MzStatCard
          :label="t('admin.analytics.home.conversion')"
          :value="data ? conversion : null"
          :delta="delta(data?.booking_conversion, data?.booking_conversion_previous)"
          icon="i-lucide-percent"
          :loading="pending"
        />
      </NuxtLink>
      <NuxtLink :to="data?.top_dropoff ? `/admin/analytics/booking?step=${data.top_dropoff.step}` : '/admin/analytics/booking'" class="block rounded-md focus-visible:outline-2 focus-visible:outline-primary">
        <MzStatCard
          :label="t('admin.analytics.home.topDropoff')"
          :value="data ? (data.top_dropoff ? labels.reason(data.top_dropoff.reason) : t('admin.analytics.home.none')) : null"
          icon="i-lucide-trending-down"
          :loading="pending"
        />
      </NuxtLink>
    </MzGrid>
  </section>
</template>
