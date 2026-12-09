<script setup lang="ts">
import type { Masked } from '~/utils/analytics-admin-api'
import { share } from '~/utils/chart'

/** A four-bar funnel in a table cell (decorative: the row carries the figures as text). */
const props = defineProps<{ steps: Masked[] }>()
const max = computed(() => Math.max(1, ...props.steps.map(s => (typeof s === 'number' ? s : 0))))
</script>

<template>
  <span class="inline-flex h-6 w-16 items-end gap-1" aria-hidden="true">
    <span v-for="(s, i) in props.steps" :key="i" class="w-3 rounded-t-sm bg-primary/70" :style="{ height: `${Math.max(share(s, max) * 100, typeof s === 'number' && s > 0 ? 8 : 0)}%` }" />
  </span>
</template>
