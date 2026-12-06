<script setup lang="ts">
/**
 * 1–5 star rating input: a radio group of big tappable stars. Keyboard: arrows move and select
 * (mirrored in right-to-left pages), Home/End, Space/Enter on a star. Required: `aria-required`
 * and the error message, linked with `aria-describedby`.
 */
const props = withDefaults(defineProps<{
  label: string
  required?: boolean
  error?: string
  size?: 'md' | 'lg'
  id?: string
}>(), { required: false, error: undefined, size: 'lg', id: undefined })
const model = defineModel<number | null>({ default: null })
const { t } = useI18n()
const uid = useId()
const groupId = computed(() => props.id ?? `stars-${uid}`)
const hover = ref<number | null>(null)
const dir = useTextDirection({ selector: 'html' })
const buttons = ref<HTMLButtonElement[]>([])

function set(n: number) {
  model.value = Math.max(1, Math.min(5, n))
  nextTick(() => buttons.value[model.value! - 1]?.focus())
}
function onKey(e: KeyboardEvent) {
  const rtl = dir.value === 'rtl'
  const current = model.value ?? 0
  const forward = rtl ? 'ArrowLeft' : 'ArrowRight'
  const back = rtl ? 'ArrowRight' : 'ArrowLeft'
  if (e.key === forward || e.key === 'ArrowUp') set(current + 1)
  else if (e.key === back || e.key === 'ArrowDown') set(current - 1 || 1)
  else if (e.key === 'Home') set(1)
  else if (e.key === 'End') set(5)
  else return
  e.preventDefault()
}
/** Roving focus: the checked star, else the first. */
const tabbable = (n: number) => (model.value ?? 1) === n
const lit = (n: number) => n <= (hover.value ?? model.value ?? 0)
const sizes = { md: 'size-8', lg: 'size-12' } as const
</script>

<template>
  <div class="flex flex-col gap-2">
    <span :id="`${groupId}-label`" class="text-small font-medium text-highlighted">
      {{ props.label }}<span v-if="props.required" aria-hidden="true"> *</span>
    </span>
    <div
      role="radiogroup"
      :aria-labelledby="`${groupId}-label`"
      :aria-required="props.required || undefined"
      :aria-invalid="!!props.error || undefined"
      :aria-describedby="props.error ? `${groupId}-error` : undefined"
      class="flex gap-1"
      @keydown="onKey"
      @mouseleave="hover = null"
    >
      <button
        v-for="n in 5"
        :key="n"
        :ref="el => { if (el) buttons[n - 1] = el as HTMLButtonElement }"
        type="button"
        role="radio"
        :aria-checked="model === n"
        :aria-label="t('reviews.stars', { n }, n)"
        :tabindex="tabbable(n) ? 0 : -1"
        :data-testid="`star-${n}`"
        class="rounded-sm p-1 focus-visible:outline-2 focus-visible:outline-primary"
        @click="set(n)"
        @mouseenter="hover = n"
      >
        <UIcon name="i-lucide-star" :class="[sizes[props.size], lit(n) ? 'text-primary [&>path]:fill-current' : 'text-dimmed']" aria-hidden="true" />
      </button>
    </div>
    <p v-if="props.error" :id="`${groupId}-error`" class="text-small text-error">{{ props.error }}</p>
  </div>
</template>
