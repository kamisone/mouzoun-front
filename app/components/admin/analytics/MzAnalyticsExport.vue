<script setup lang="ts">
import { type AnalyticsQuery, analyticsParams } from '~/utils/analytics-admin-api'

/** "Exporter (CSV)" for a report with its current filters (permission analytics.export; audited). */
const props = defineProps<{ report: 'overview' | 'funnel' | 'dropoff' | 'demand' | 'products' | 'traffic', query: AnalyticsQuery }>()
const { t } = useI18n()
const { user } = useAuth()
const admin = useAdminApi()
const href = computed(() => {
  const params = new URLSearchParams({ report: props.report })
  for (const [k, v] of Object.entries(analyticsParams(props.query))) params.set(k, String(v))
  return admin.url(`/analytics/export.csv?${params}`)
})
</script>

<template>
  <UButton
    v-if="user?.permissions.includes('analytics.export')"
    :to="href"
    external
    target="_blank"
    color="neutral"
    variant="outline"
    size="sm"
    icon="i-lucide-download"
    :label="t('admin.analytics.export')"
    :data-testid="`export-${props.report}`"
  />
</template>
