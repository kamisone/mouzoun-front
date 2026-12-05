<script setup lang="ts">
import type { MediaItem } from '~/utils/media-admin-api'
import { acceptedTypes, formatList } from '~/composables/useMediaUpload'

/**
 * A media field of any editor (cover, video, share image, swatch, logo, builder field). One file:
 * its thumbnail with the focal point, its alt status, and Choisir / Remplacer (the shared
 * picker), Téléverser (straight from the computer, kept for speed), Modifier (the library's detail
 * panel, in a drawer: alt texts edit the file for all its uses) and Retirer. With `multiple`, the
 * ordered list field. Stores media ids only.
 *
 * Every field says what it is for: `purpose` (`media.purposes.<purpose>.title | hint | button`)
 * gives its title, a one-line hint and the upload button's name; the accepted formats and the
 * size limit, from `kinds`, close the hint. `label` / `hint` / `button` override them.
 */
const props = withDefaults(defineProps<{
  multiple?: boolean
  kinds?: string[]
  /** Key under `media.purposes` (cover, video, gallery, builder.video.media_id...). */
  purpose?: string
  label?: string
  hint?: string
  button?: string
  /** Folder opened first in the picker (its name). */
  folderHint?: string
  requireAlt?: boolean
}>(), { multiple: false, kinds: () => ['image'], purpose: undefined, label: undefined, hint: undefined, button: undefined, folderHint: undefined, requireAlt: undefined })
const model = defineModel<string | string[] | undefined>()
const { t, te } = useI18n()
const api = useAdminApi()
const { upload, uploading, error: uploadError, notice: uploadNotice } = useMediaUpload(() => props.kinds)
const uid = useId()
const picking = ref(false)
const editing = ref(false)
const item = ref<MediaItem | null>(null)
const input = useTemplateRef<HTMLInputElement>('file')
const dir = useTextDirection({ selector: 'html' })

/** What each purpose recommends (a warning in the picker, never a refusal) and opens first. */
const PURPOSES: Record<string, { recommended?: { minWidth?: number, ratio?: number }, folder?: string }> = {
  cover: { recommended: { minWidth: 1600, ratio: 3 / 2 } },
  shopCover: { recommended: { minWidth: 1200, ratio: 1 }, folder: 'Boutique' },
  shopGallery: { recommended: { minWidth: 1200 }, folder: 'Boutique' },
  swatch: { folder: 'Boutique' },
  gallery: { recommended: { minWidth: 1600 } },
  ogImage: { recommended: { minWidth: 1200, ratio: 1200 / 630 } },
  categoryCover: { recommended: { minWidth: 1600, ratio: 16 / 9 } },
  logo: { folder: 'Marque et logos' },
}
const purposeInfo = computed(() => PURPOSES[props.purpose ?? ''] ?? {})

const text = (part: 'title' | 'hint' | 'button') => {
  const key = props.purpose ? `media.purposes.${props.purpose}.${part}` : ''
  return key && te(key) ? t(key) : undefined
}
const fallbackKind = computed(() => (props.kinds.includes('video') && !props.kinds.includes('image') ? 'video' : props.multiple ? 'images' : 'image'))
const title = computed(() => props.label ?? text('title') ?? t(`media.purposes.generic.${fallbackKind.value}.title`))
const hint = computed(() => [props.hint ?? text('hint'), formatList(props.kinds, t)].filter(Boolean).join(' '))
const buttonLabel = computed(() => props.button ?? text('button') ?? t(`media.purposes.generic.${fallbackKind.value}.button`))
const accept = computed(() => acceptedTypes(props.kinds).join(','))
const single = computed(() => (typeof model.value === 'string' ? model.value : undefined))

async function load() {
  item.value = single.value ? (await api.library.items([single.value]).catch(() => []))[0] ?? null : null
}
watch(single, load, { immediate: true })

async function onFile(event: Event) {
  const file = (event.target as HTMLInputElement).files?.[0]
  if (!file) return
  const media = await upload(file)
  if (media) model.value = media.id
  if (input.value) input.value.value = ''
}
function picked(ids: string[]) {
  model.value = ids[0]
}
const altMissing = computed(() => !!item.value && item.value.kind === 'image' && !item.value.is_decorative && !item.value.alt_locales.includes('fr'))
</script>

<template>
  <MzMediaListField
    v-if="props.multiple"
    :model-value="Array.isArray(model) ? model : []"
    :kinds="props.kinds"
    :title="title"
    :hint="hint"
    :button="buttonLabel"
    :folder-hint="props.folderHint ?? purposeInfo.folder"
    :recommended="purposeInfo.recommended"
    :require-alt="props.requireAlt"
    @update:model-value="v => (model = v)"
  />
  <div v-else class="flex flex-col gap-2" role="group" :aria-labelledby="`${uid}-title`" :aria-describedby="`${uid}-hint`" data-testid="media-field">
    <div>
      <p :id="`${uid}-title`" class="text-small font-medium" data-testid="media-field-title">{{ title }}</p>
      <p :id="`${uid}-hint`" class="text-caption text-muted" data-testid="media-field-hint">{{ hint }}</p>
    </div>
    <div v-if="single" class="flex items-start gap-3" data-testid="media-field-value">
      <div class="relative size-28 shrink-0 overflow-hidden rounded-xs bg-muted">
        <img v-if="item?.thumb_url && item.kind !== 'video'" :src="item.thumb_url" alt="" class="size-full object-cover">
        <span v-else-if="item?.kind === 'video'" class="flex size-full flex-col items-center justify-center gap-1 p-2 text-center text-caption" data-testid="media-field-video">
          <UIcon name="i-lucide-film" class="size-6 text-muted" aria-hidden="true" />
          <span class="line-clamp-2 break-all">{{ item.original_filename }}</span>
        </span>
        <span
          v-if="item?.kind === 'image'"
          class="pointer-events-none absolute size-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-inverted bg-primary"
          :style="{ left: `${item.focal[0] * 100}%`, top: `${item.focal[1] * 100}%` }"
          aria-hidden="true"
        />
      </div>
      <div class="flex min-w-0 flex-1 flex-col gap-2">
        <p class="truncate text-small">{{ item?.original_filename }}</p>
        <UBadge
          v-if="item?.kind === 'image'"
          :label="altMissing ? t('admin.media.field.altMissing') : item.is_decorative ? t('admin.media.field.decorative') : t('admin.media.field.altOk')"
          :color="altMissing ? 'warning' : 'success'"
          variant="subtle"
          class="self-start"
          data-testid="media-field-alt"
        />
        <div class="flex flex-wrap gap-1">
          <UButton size="xs" color="neutral" variant="outline" icon="i-lucide-images" :label="t('admin.media.field.replace')" @click="picking = true" />
          <UButton size="xs" color="neutral" variant="ghost" icon="i-lucide-pencil" :label="t('admin.media.field.edit')" data-testid="media-field-edit" @click="editing = true" />
          <UButton size="xs" color="neutral" variant="ghost" icon="i-lucide-x" :label="t('admin.media.field.remove')" @click="model = undefined" />
        </div>
      </div>
    </div>
    <div class="flex flex-wrap gap-2">
      <UButton v-if="!single" :label="t('admin.media.field.choose')" icon="i-lucide-images" size="sm" color="neutral" variant="outline" data-testid="media-field-choose" @click="picking = true" />
      <UButton :label="buttonLabel" icon="i-lucide-upload" size="sm" color="neutral" variant="ghost" :loading="uploading" data-testid="media-field-upload" @click="input?.click()" />
      <input ref="file" type="file" class="sr-only" :accept="accept" tabindex="-1" aria-hidden="true" @change="onFile">
    </div>
    <UAlert v-if="uploadError" :title="uploadError" color="error" variant="subtle" icon="i-lucide-circle-alert" role="alert" />
    <UAlert v-else-if="uploadNotice" :title="uploadNotice" color="info" variant="subtle" icon="i-lucide-copy-check" role="status" data-testid="media-field-duplicate" />
    <p v-if="editing" class="sr-only">{{ t('admin.media.field.editHelp') }}</p>

    <MzMediaPicker
      v-model:open="picking"
      :accept="props.kinds"
      :initial="single ? [single] : []"
      :folder-hint="props.folderHint ?? purposeInfo.folder"
      :recommended="purposeInfo.recommended"
      :require-alt="props.requireAlt"
      :title="title"
      @select="picked"
    />
    <USlideover v-model:open="editing" :title="t('admin.media.field.editTitle')" :description="t('admin.media.field.editHelp')" :side="dir === 'rtl' ? 'left' : 'right'" :ui="{ content: 'max-w-2xl', body: 'flex-1 overflow-y-auto' }">
      <template #body>
        <MzMediaDetail v-if="single && editing" :id="single" @saved="load" @deleted="model = undefined; editing = false" />
      </template>
    </USlideover>
  </div>
</template>
