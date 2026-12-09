<script setup lang="ts">
import type { FunnelStep } from '~/utils/analytics-admin-api'
import { share } from '~/utils/chart'

/**
 * The funnel: one bar per step with its count, the conversion from the step before and from
 * the first step; the drop-off between two steps is a button (count and %) that opens the
 * reasons. The previous period is a ghost bar behind. Plain HTML: the steps follow the reading
 * direction (right to left in Arabic) and every figure is text.
 */
const props = withDefaults(defineProps<{
  steps: FunnelStep[]
  previous?: FunnelStep[] | null
  /** The four step names. */
  labels: string[]
  /** The gap being shown (1 = between steps 1 and 2). */
  selected?: number | null
}>(), { previous: null, selected: null })

const emit = defineEmits<{ gap: [step: number] }>()
const { t } = useI18n()
const { number, percent } = useNumber()
const max = computed(() => Math.max(1, ...props.steps.map(s => s.count), ...(props.previous ?? []).map(s => s.count)))
const rate = (r: number | null | undefined) => (r == null ? '—' : percent(r))
</script>

<template>
  <div class="flex flex-col gap-4" data-testid="funnel-chart">
    <ol class="grid grid-cols-4 gap-3" :aria-label="t('admin.analytics.funnel.chartLabel')">
      <li v-for="(s, i) in props.steps" :key="s.step" class="flex min-w-0 flex-col gap-2" :data-testid="`funnel-step-${s.step}`">
        <p class="truncate text-small font-medium text-highlighted">{{ props.labels[i] }}</p>
        <p class="text-h3 font-medium tabular-nums text-highlighted" data-testid="funnel-count">{{ number(s.count) }}</p>
        <div class="relative flex h-40 items-end" aria-hidden="true">
          <div
            v-if="props.previous?.[i]"
            class="absolute inset-x-0 bottom-0 rounded-t-md border border-dashed border-accented"
            :style="{ height: `${share(props.previous[i]!.count, max) * 100}%` }"
            data-testid="funnel-ghost"
          />
          <div class="relative w-full rounded-t-md bg-primary" :style="{ height: `${Math.max(share(s.count, max) * 100, s.count ? 1 : 0)}%` }" />
        </div>
        <p class="text-caption text-muted">
          {{ t('admin.analytics.funnel.overall') }} <span class="tabular-nums">{{ rate(s.rate_overall) }}</span>
        </p>
        <p v-if="props.previous?.[i]" class="text-caption text-dimmed">
          {{ t('admin.analytics.funnel.previous', { n: number(props.previous[i]!.count) }) }}
        </p>
      </li>
    </ol>
    <ol class="grid grid-cols-4 gap-3" :aria-label="t('admin.analytics.funnel.gapsLabel')">
      <li v-for="s in props.steps.slice(1)" :key="s.step" class="col-span-1 flex min-w-0 flex-col gap-1" :class="s.step === 2 ? 'col-start-2' : ''">
        <p class="text-caption text-muted">{{ t('admin.analytics.funnel.stepRate') }} <span class="tabular-nums font-medium text-default">{{ rate(s.rate_step) }}</span></p>
        <UButton
          size="xs"
          color="error"
          :variant="props.selected === s.step - 1 ? 'soft' : 'ghost'"
          icon="i-lucide-trending-down"
          class="self-start"
          :aria-pressed="props.selected === s.step - 1"
          :aria-label="t('admin.analytics.funnel.gapAria', { from: props.labels[s.step - 2], to: props.labels[s.step - 1], n: number(s.dropoff ?? 0), rate: rate(s.dropoff_rate) })"
          :data-testid="`funnel-gap-${s.step - 1}`"
          @click="emit('gap', s.step - 1)"
        >
          <span class="tabular-nums">−{{ number(s.dropoff ?? 0) }} ({{ rate(s.dropoff_rate) }})</span>
        </UButton>
      </li>
    </ol>
  </div>
</template>
