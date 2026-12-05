<script setup lang="ts">
import type { MediaItem } from '~/utils/media-admin-api'
import { acceptedTypes } from '~/composables/useMediaUpload'

/**
 * An ordered list of media (galleries, preview photos, slides): drag to reorder (or the arrow
 * buttons), select several to remove them, "Ajouter des médias" (the shared picker, several at
 * once) or upload from the computer. The order of the ids is the order shown on the site.
 */
const props = withDefaults(defineProps<{
  kinds?: string[]
  title: string
  hint?: string
  button?: string
  folderHint?: string
  recommended?: { minWidth?: number, ratio?: number }
  requireAlt?: boolean
}>(), { kinds: () => ['image'], hint: undefined, button: undefined, folderHint: undefined, recommended: undefined, requireAlt: undefined })
const model = defineModel<string[]>({ default: () => [] })
const { t } = useI18n()
const api = useAdminApi()
const { upload, uploading, error: uploadError, notice: uploadNotice } = useMediaUpload(() => props.kinds)
const uid = useId()
const known = ref<Record<string, MediaItem>>({})
const marked = ref<string[]>([])
const picking = ref(false)
const dragFrom = ref<number | null>(null)
const input = useTemplateRef<HTMLInputElement>('file')

watch(model, async (ids) => {
  const missing = ids.filter(id => !known.value[id])
  if (missing.length) for (const m of await api.library.items(missing).catch(() => [])) known.value[m.id] = m
  marked.value = marked.value.filter(id => ids.includes(id))
}, { immediate: true })

function moveTo(from: number, to: number) {
  if (from === to || to < 0 || to >= model.value.length) return
  const list = [...model.value]
  const [moved] = list.splice(from, 1)
  list.splice(to, 0, moved!)
  model.value = list
}
function add(ids: string[], items: MediaItem[]) {
  for (const m of items) known.value[m.id] = m
  model.value = [...model.value, ...ids.filter(id => !model.value.includes(id))]
}
function removeMarked() {
  model.value = model.value.filter(id => !marked.value.includes(id))
  marked.value = []
}
async function onFiles(event: Event) {
  const files = Array.from((event.target as HTMLInputElement).files ?? [])
  for (const file of files) {
    const media = await upload(file)
    if (media && !model.value.includes(media.id)) model.value = [...model.value, media.id]
  }
  if (input.value) input.value.value = ''
}
</script>

<template>
  <div class="flex flex-col gap-2" role="group" :aria-labelledby="`${uid}-title`" :aria-describedby="`${uid}-hint`" data-testid="media-field">
    <div>
      <p :id="`${uid}-title`" class="text-small font-medium" data-testid="media-field-title">{{ props.title }}</p>
      <p :id="`${uid}-hint`" class="text-caption text-muted" data-testid="media-field-hint">{{ props.hint }}</p>
    </div>
    <ol v-if="model.length" class="grid grid-cols-3 gap-2 sm:grid-cols-4" data-testid="media-list-field">
      <li
        v-for="(id, i) in model"
        :key="id"
        class="group relative flex flex-col gap-1"
        draggable="true"
        :data-testid="`media-list-item-${i}`"
        @dragstart="dragFrom = i"
        @dragover.prevent
        @drop.prevent="dragFrom !== null && moveTo(dragFrom, i); dragFrom = null"
      >
        <div class="relative aspect-square overflow-hidden rounded-xs bg-muted" :class="marked.includes(id) && 'ring-2 ring-primary'">
          <img v-if="known[id]?.thumb_url" :src="known[id]!.thumb_url!" alt="" class="size-full object-cover">
          <span v-else class="flex size-full items-center justify-center p-1 text-center text-caption">
            <UIcon v-if="known[id]?.kind === 'video'" name="i-lucide-film" class="size-6 text-muted" aria-hidden="true" />
            <span v-else class="line-clamp-2 break-all">{{ known[id]?.original_filename }}</span>
          </span>
          <UCheckbox
            class="absolute start-1 top-1 rounded-xs bg-default p-1"
            :model-value="marked.includes(id)"
            :aria-label="t('admin.media.listField.mark', { name: known[id]?.original_filename ?? i + 1 })"
            @update:model-value="v => (marked = v ? [...marked, id] : marked.filter(x => x !== id))"
          />
          <UBadge v-if="known[id]?.kind === 'image' && !known[id]!.is_decorative && !known[id]!.alt_locales.includes('fr')" :label="t('admin.media.badges.noAlt')" color="warning" size="sm" class="absolute inset-x-1 bottom-1 justify-center" />
        </div>
        <div class="flex justify-center gap-1">
          <UButton icon="i-lucide-arrow-left" size="xs" color="neutral" variant="ghost" class="rtl:rotate-180" :disabled="i === 0" :aria-label="t('admin.media.picker.earlier')" @click="moveTo(i, i - 1)" />
          <UButton icon="i-lucide-arrow-right" size="xs" color="neutral" variant="ghost" class="rtl:rotate-180" :disabled="i === model.length - 1" :aria-label="t('admin.media.picker.later')" @click="moveTo(i, i + 1)" />
        </div>
      </li>
    </ol>
    <div class="flex flex-wrap gap-2">
      <UButton :label="t('admin.media.listField.add')" icon="i-lucide-images" size="sm" color="neutral" variant="outline" data-testid="media-field-choose" @click="picking = true" />
      <UButton :label="props.button ?? t('admin.media.listField.upload')" icon="i-lucide-upload" size="sm" color="neutral" variant="ghost" :loading="uploading" data-testid="media-field-upload" @click="input?.click()" />
      <UButton v-if="marked.length" :label="t('admin.media.listField.removeMarked', { n: marked.length })" icon="i-lucide-x" size="sm" color="error" variant="ghost" data-testid="media-list-remove" @click="removeMarked" />
      <input ref="file" type="file" class="sr-only" multiple :accept="acceptedTypes(props.kinds).join(',')" tabindex="-1" aria-hidden="true" @change="onFiles">
    </div>
    <UAlert v-if="uploadError" :title="uploadError" color="error" variant="subtle" icon="i-lucide-circle-alert" role="alert" />
    <UAlert v-else-if="uploadNotice" :title="uploadNotice" color="info" variant="subtle" icon="i-lucide-copy-check" role="status" />
    <MzMediaPicker
      v-model:open="picking"
      multiple
      :accept="props.kinds"
      :exclude-ids="model"
      :folder-hint="props.folderHint"
      :recommended="props.recommended"
      :require-alt="props.requireAlt"
      :title="props.title"
      @select="add"
    />
  </div>
</template>
