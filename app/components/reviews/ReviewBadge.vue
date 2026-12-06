<script setup lang="ts">
/**
 * Compact stars + count for product cards and headers. Shown only past the display threshold
 * (the API sends no rating below it). Links to the reviews section when `to` is given.
 */
const props = withDefaults(defineProps<{ average: number, count: number, to?: string }>(), { to: undefined })
const { t, locale } = useI18n()
const label = computed(() => t('reviews.outOf', { average: formatAverage(props.average, locale.value), count: props.count }, props.count))
</script>

<template>
  <component :is="props.to ? 'a' : 'span'" :href="props.to" class="inline-flex items-center gap-2 text-small text-highlighted" :class="props.to && 'hover:underline'" data-testid="review-badge">
    <MzStars :value="props.average" size="sm" />
    <span aria-hidden="true">{{ formatAverage(props.average, locale) }} · {{ t('reviews.count', { count: props.count }, props.count) }}</span>
    <span class="sr-only">{{ label }}</span>
  </component>
</template>
