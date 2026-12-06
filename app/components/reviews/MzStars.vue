<script setup lang="ts">
/**
 * Read-only stars (0–5, halves rounded to the nearest tenth by width). Decorative: the text
 * equivalent ("4,8 sur 5, 37 avis") is given by `label`, read by screen readers instead.
 */
const props = withDefaults(defineProps<{ value: number, label?: string, size?: 'sm' | 'md' | 'lg' }>(), { label: undefined, size: 'md' })
const sizes = { sm: 'size-3', md: 'size-4', lg: 'size-6' } as const
const fill = (i: number) => `${Math.round(Math.max(0, Math.min(1, props.value - i)) * 100)}%`
</script>

<template>
  <span class="inline-flex items-center" :role="props.label ? 'img' : undefined" :aria-label="props.label" :aria-hidden="props.label ? undefined : 'true'">
    <span v-for="i in 5" :key="i" class="relative inline-block" :class="sizes[props.size]" aria-hidden="true">
      <UIcon name="i-lucide-star" class="absolute inset-0 size-full text-dimmed" />
      <span class="absolute inset-0 overflow-hidden" :style="{ width: fill(i - 1) }">
        <UIcon name="i-lucide-star" class="size-full text-primary [&>path]:fill-current" :class="sizes[props.size]" />
      </span>
    </span>
  </span>
</template>
