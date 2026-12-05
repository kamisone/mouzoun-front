<script setup lang="ts">
import { cropBox } from '~/utils/media-admin-api'

/**
 * Focal point editor: click or drag on the image; with the keyboard, arrows move the point by
 * 1 % (Shift: 10 %). The crops the site uses (1:1, 4:3, 3:2, 16:9, 21:9 and the 3:4 mobile hero)
 * are previewed live, computed with the media worker's own rule.
 */
const props = defineProps<{ src: string, width: number, height: number, alt?: string }>()
const model = defineModel<[number, number]>({ required: true })
const { t } = useI18n()

const RATIOS: [number, number][] = [[1, 1], [4, 3], [3, 2], [16, 9], [21, 9], [3, 4]]
const frame = useTemplateRef<HTMLElement>('frame')
const dragging = ref(false)

const clamp = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 1000) / 1000
function fromPointer(e: PointerEvent) {
  const r = frame.value?.getBoundingClientRect()
  if (!r) return
  model.value = [clamp((e.clientX - r.left) / r.width), clamp((e.clientY - r.top) / r.height)]
}
function down(e: PointerEvent) {
  dragging.value = true
  ;(e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId)
  fromPointer(e)
}
function move(e: PointerEvent) {
  if (dragging.value) fromPointer(e)
}
function key(e: KeyboardEvent) {
  const step = e.shiftKey ? 0.1 : 0.01
  const [x, y] = model.value
  const moves: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }
  const d = moves[e.key]
  if (!d) return
  e.preventDefault()
  model.value = [clamp(x + d[0]), clamp(y + d[1])]
}
const percent = (v: number) => `${Math.round(v * 100)}%`
const previews = computed(() => RATIOS.map(([rw, rh]) => {
  const box = cropBox(props.width, props.height, rw, rh, model.value[0], model.value[1])
  return {
    label: rw === 3 && rh === 4 ? t('admin.media.focal.mobileHero') : `${rw}:${rh}`,
    ratio: `${rw} / ${rh}`,
    style: { width: `${100 / box.w}%`, height: `${100 / box.h}%`, left: `${(-box.x / box.w) * 100}%`, top: `${(-box.y / box.h) * 100}%` },
  }
}))
</script>

<template>
  <div class="flex flex-col gap-3" data-testid="focal-editor">
    <div
      ref="frame"
      class="relative cursor-crosshair touch-none select-none overflow-hidden rounded-xs bg-muted focus-visible:outline-2 focus-visible:outline-primary"
      :style="{ aspectRatio: `${props.width} / ${props.height}` }"
      role="slider"
      tabindex="0"
      :aria-label="t('admin.media.focal.label')"
      :aria-valuetext="t('admin.media.focal.value', { x: percent(model[0]), y: percent(model[1]) })"
      :aria-valuenow="Math.round(model[0] * 100)"
      aria-valuemin="0"
      aria-valuemax="100"
      data-testid="focal-frame"
      @pointerdown="down"
      @pointermove="move"
      @pointerup="dragging = false"
      @pointercancel="dragging = false"
      @keydown="key"
    >
      <!-- Image coordinates are physical (the photo is never mirrored in RTL). -->
      <img :src="props.src" :alt="props.alt ?? ''" class="pointer-events-none size-full object-fill" draggable="false" dir="ltr">
      <span
        class="pointer-events-none absolute size-6 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-inverted bg-primary/40 shadow-md"
        :style="{ left: percent(model[0]), top: percent(model[1]) }"
        data-testid="focal-dot"
        aria-hidden="true"
      />
    </div>
    <div class="flex items-center justify-between gap-2">
      <p class="text-caption text-muted">{{ t('admin.media.focal.help') }}</p>
      <UButton size="xs" color="neutral" variant="ghost" icon="i-lucide-crosshair" :label="t('admin.media.focal.reset')" data-testid="focal-reset" @click="model = [0.5, 0.5]" />
    </div>
    <ul class="grid grid-cols-3 gap-2 sm:grid-cols-6" :aria-label="t('admin.media.focal.previews')">
      <li v-for="p in previews" :key="p.label" class="flex flex-col gap-1" data-testid="focal-preview">
        <div class="relative w-full overflow-hidden rounded-xs bg-muted" :style="{ aspectRatio: p.ratio }">
          <img :src="props.src" alt="" class="absolute max-w-none" :style="p.style" draggable="false">
        </div>
        <span class="text-center text-caption text-muted" dir="ltr">{{ p.label }}</span>
      </li>
    </ul>
  </div>
</template>
