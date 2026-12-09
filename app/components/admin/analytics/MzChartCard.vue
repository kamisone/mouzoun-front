<script setup lang="ts">
/**
 * A Statistiques chart with its table view: the same figures as a chart (default) or as a
 * table (screen readers, copy-paste). The choice is a pair of toggle buttons.
 */
const props = withDefaults(defineProps<{
  title: string
  description?: string
  /** Without a table slot, only the chart is shown. */
  loading?: boolean
  /** The view shown first. */
  initial?: 'chart' | 'table'
}>(), { description: undefined, loading: false, initial: 'chart' })

const slots = useSlots()
const { t } = useI18n()
const view = ref<'chart' | 'table'>(props.initial)
const id = useId()
</script>

<template>
  <UCard :aria-labelledby="`${id}-title`" role="region">
    <template #header>
      <div class="flex flex-wrap items-start justify-between gap-3">
        <div class="min-w-0">
          <h2 :id="`${id}-title`" class="font-medium text-highlighted">{{ props.title }}</h2>
          <p v-if="props.description" class="text-small text-muted">{{ props.description }}</p>
        </div>
        <div class="flex items-center gap-2">
          <slot name="actions" />
          <div v-if="slots.table" class="flex rounded-md border border-default p-1" role="group" :aria-label="t('admin.analytics.view.label')">
            <UButton
              size="xs"
              :variant="view === 'chart' ? 'soft' : 'ghost'"
              color="neutral"
              icon="i-lucide-chart-column"
              :label="t('admin.analytics.view.chart')"
              :aria-pressed="view === 'chart'"
              @click="view = 'chart'"
            />
            <UButton
              size="xs"
              :variant="view === 'table' ? 'soft' : 'ghost'"
              color="neutral"
              icon="i-lucide-table"
              :label="t('admin.analytics.view.table')"
              :aria-pressed="view === 'table'"
              data-testid="chart-table-toggle"
              @click="view = 'table'"
            />
          </div>
        </div>
      </div>
    </template>
    <USkeleton v-if="props.loading" class="h-48 w-full" />
    <div v-else-if="view === 'chart' || !slots.table">
      <slot />
    </div>
    <div v-else class="overflow-x-auto">
      <slot name="table" />
    </div>
  </UCard>
</template>
