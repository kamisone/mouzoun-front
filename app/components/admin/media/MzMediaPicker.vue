<script setup lang="ts">
import type { MediaItem } from '~/utils/media-admin-api'
import type { BrowserState } from '~/components/admin/media/MzMediaBrowser.vue'
import { acceptFor } from '~/composables/useUploadQueue'

/**
 * The one media picker of the admin (every editor opens it): "Bibliothèque" (the library browser,
 * compact, opening on Récents or on `folderHint`) and "Téléverser" (drop zone, paste, upload
 * queue; files are selected once processed). The tray at the bottom shows the picked files in
 * order (drag to reorder when `multiple`), warns about images that are too small or far from
 * the `recommended` ratio (never blocks), and asks the French alt text of picked images that miss
 * it when `requireAlt` (saved on "Insérer").
 */
const props = withDefaults(defineProps<{
  accept?: string[]
  multiple?: boolean
  min?: number
  max?: number
  /** Images must have a French alt text (or be decorative). Images: on by default. */
  requireAlt?: boolean
  /** Name of the folder opened first and where uploads go ("Hébergements"). */
  folderHint?: string
  recommended?: { minWidth?: number, ratio?: number }
  excludeIds?: string[]
  /** Already chosen (opened with them in the tray). */
  initial?: string[]
  title?: string
}>(), {
  accept: () => ['image'], multiple: false, min: 0, max: undefined, requireAlt: undefined, folderHint: undefined,
  recommended: undefined, excludeIds: () => [], initial: () => [], title: undefined,
})
const open = defineModel<boolean>('open', { default: false })
const emit = defineEmits<{ select: [ids: string[], items: MediaItem[]] }>()
const { t } = useI18n()
const api = useAdminApi()
const queue = useUploadQueue()
const toast = useToast()
const { user } = useAuth()

const tab = ref<'library' | 'upload'>('library')
const state = ref<BrowserState>({ place: 'recent' })
const selected = ref<string[]>([])
const known = ref<Record<string, MediaItem>>({})
const altDrafts = ref<Record<string, string>>({})
const batch = ref('')
const folderId = ref<string | null>(null)
const busy = ref(false)
const dropping = ref(false)
const fileInput = useTemplateRef<HTMLInputElement>('fileInput')
const canWrite = computed(() => !!user.value?.permissions.includes('media.write'))
const phone = useMediaQuery('(max-width: 640px)')
/** Announced as a modal dialog (like the shared overlay). */
const modalContent = { 'aria-modal': 'true' as const, 'onOpenAutoFocus': () => {} }
const needAlt = computed(() => props.requireAlt ?? props.accept.includes('image'))

watch(open, async (o) => {
  if (!o) return
  tab.value = 'library'
  selected.value = [...props.initial]
  altDrafts.value = {}
  batch.value = `picker-${Date.now().toString(36)}`
  folderId.value = null
  state.value = { place: 'recent' }
  if (props.folderHint) {
    const folder = (await api.library.folders()).data.find(f => f.name.toLowerCase() === props.folderHint!.toLowerCase())
    if (folder) {
      folderId.value = folder.id
      state.value = { place: folder.id }
    }
  }
  remember(await api.library.items(props.initial))
})

function remember(list: MediaItem[]) {
  for (const m of list) known.value[m.id] = m
}
// The browser tells which items it shows; anything else selected is fetched once.
watch(selected, async (ids) => {
  if (!props.multiple && ids.length > 1) {
    selected.value = [ids[ids.length - 1]!]
    return
  }
  if (props.max && ids.length > props.max) {
    selected.value = ids.slice(0, props.max)
    toast.add({ title: t('admin.media.picker.max', { n: props.max }), color: 'warning' })
    return
  }
  const missing = ids.filter(id => !known.value[id])
  if (missing.length) remember(await api.library.items(missing))
})

// Uploads of this picker are selected when they are ready.
watch(() => queue.items.value.filter(i => i.batch === batch.value && i.state === 'ready' && i.media).map(i => i.media!.id), async (ready) => {
  const fresh = ready.filter(id => !selected.value.includes(id))
  if (!fresh.length) return
  remember(await api.library.items(fresh))
  selected.value = props.multiple ? [...selected.value, ...fresh] : [fresh[fresh.length - 1]!]
})
const uploads = computed(() => queue.items.value.filter(i => i.batch === batch.value))

function addFiles(files: FileList | File[] | null | undefined) {
  if (!files?.length) return
  queue.add(props.multiple ? files : [Array.from(files)[0]!], { folderId: folderId.value, kinds: props.accept, batch: batch.value })
}
function onPaste(e: ClipboardEvent) {
  if (!open.value || tab.value !== 'upload') return
  const files = Array.from(e.clipboardData?.files ?? [])
  if (files.length) addFiles(files)
}
useEventListener(import.meta.client ? window : undefined, 'paste', onPaste)

const tray = computed(() => selected.value.map(id => known.value[id]).filter((m): m is MediaItem => !!m))
function warnings(m: MediaItem): string[] {
  const out: string[] = []
  const rec = props.recommended
  if (!rec || m.kind !== 'image' || !m.width || !m.height) return out
  if (rec.minWidth && m.width < rec.minWidth) out.push(t('admin.media.picker.tooSmall', { w: m.width, min: rec.minWidth }))
  if (rec.ratio && Math.abs(m.width / m.height - rec.ratio) / rec.ratio > 0.15) out.push(t('admin.media.picker.ratio'))
  return out
}
const missingAlt = (m: MediaItem) => needAlt.value && m.kind === 'image' && !m.is_decorative && !m.alt_locales.includes('fr')
const blocked = computed(() => tray.value.some(m => missingAlt(m) && !altDrafts.value[m.id]?.trim()))
const countOk = computed(() => tray.value.length >= Math.max(props.min, 1) && (!props.max || tray.value.length <= props.max))

// ---- Reorder (drag in the tray) ----
const dragFrom = ref<number | null>(null)
function dropAt(to: number) {
  if (dragFrom.value === null || dragFrom.value === to) return
  const list = [...selected.value]
  const [moved] = list.splice(dragFrom.value, 1)
  list.splice(to, 0, moved!)
  selected.value = list
  dragFrom.value = null
}
function moveBy(i: number, d: number) {
  const j = i + d
  if (j < 0 || j >= selected.value.length) return
  const list = [...selected.value]
  ;[list[i], list[j]] = [list[j]!, list[i]!]
  selected.value = list
}

async function confirm() {
  busy.value = true
  try {
    for (const m of tray.value.filter(missingAlt)) {
      await api.media.texts(m.id, { fr: { alt_text: altDrafts.value[m.id]!.trim() } })
      m.alt_locales = [...m.alt_locales, 'fr']
    }
    emit('select', [...selected.value], tray.value)
    open.value = false
  }
  catch (e) {
    toast.add({ title: (e as { data?: { error?: { message?: string } } }).data?.error?.message || t('admin.media.error'), color: 'error' })
  }
  finally {
    busy.value = false
  }
}
</script>

<template>
  <UModal
    v-model:open="open"
    :title="props.title ?? (props.multiple ? t('admin.media.picker.titleMany') : t('admin.media.picker.title'))"
    :ui="{ content: 'max-w-6xl', body: 'flex min-h-[60vh] flex-col gap-3' }"
    :fullscreen="phone"
    :content="modalContent"
    data-testid="media-picker"
  >
    <template #body>
      <UTabs
        v-model="tab"
        :items="[{ label: t('admin.media.picker.library'), value: 'library' }, ...(canWrite ? [{ label: t('admin.media.picker.upload'), value: 'upload' }] : [])]"
        :content="false"
        data-testid="picker-tabs"
      />
      <MzMediaBrowser
        v-if="tab === 'library'"
        v-model:state="state"
        v-model:selected="selected"
        compact
        :kinds="props.accept"
        :multiple="props.multiple"
        :exclude-ids="props.excludeIds"
        @loaded="remember"
        @open="m => { selected = props.multiple ? [...new Set([...selected, m.id])] : [m.id] }"
      />
      <div v-else class="flex flex-1 flex-col gap-3">
        <label
          class="flex flex-1 cursor-pointer flex-col items-center justify-center gap-2 rounded-sm border-2 border-dashed border-default p-8 text-center"
          :class="dropping && 'border-primary bg-elevated'"
          data-testid="picker-dropzone"
          @dragover.prevent="dropping = true"
          @dragleave="dropping = false"
          @drop.prevent="dropping = false; addFiles($event.dataTransfer?.files)"
        >
          <UIcon name="i-lucide-upload-cloud" class="size-10 text-muted" aria-hidden="true" />
          <span class="font-medium">{{ t('admin.media.picker.drop') }}</span>
          <span class="text-caption text-muted">{{ t('admin.media.picker.dropHelp') }}</span>
          <input ref="fileInput" type="file" class="sr-only" :multiple="props.multiple" :accept="acceptFor(props.accept).join(',')" data-testid="picker-file" @change="addFiles(($event.target as HTMLInputElement).files)">
        </label>
        <ul v-if="uploads.length" class="flex flex-col gap-1 text-small">
          <li v-for="u in uploads" :key="u.key" class="flex items-center gap-2">
            <span class="flex-1 truncate">{{ u.name }}</span>
            <span :class="u.state === 'failed' ? 'text-error' : 'text-muted'">{{ u.state === 'failed' ? u.error : t(`admin.media.queue.state.${u.state}`) }}</span>
            <UButton v-if="u.state === 'duplicate'" size="xs" :label="t('admin.media.queue.useExisting')" @click="queue.useExisting(u.key)" />
          </li>
        </ul>
      </div>

      <!-- Selection tray -->
      <section v-if="tray.length" class="border-t border-default pt-3" :aria-label="t('admin.media.picker.tray')" data-testid="picker-tray">
        <ol class="flex gap-3 overflow-x-auto pb-1">
          <li
            v-for="(m, i) in tray"
            :key="m.id"
            class="flex w-40 shrink-0 flex-col gap-1"
            :draggable="props.multiple"
            :data-testid="`tray-${m.original_filename}`"
            @dragstart="dragFrom = i"
            @dragover.prevent
            @drop.prevent="dropAt(i)"
          >
            <div class="relative aspect-square overflow-hidden rounded-xs bg-muted">
              <img v-if="m.thumb_url" :src="m.thumb_url" alt="" class="size-full object-cover">
              <span v-if="props.multiple" class="absolute start-1 top-1 rounded-xs bg-default px-1 text-caption">{{ i + 1 }}</span>
              <UButton icon="i-lucide-x" size="xs" color="neutral" class="absolute end-1 top-1" :aria-label="t('admin.media.picker.remove', { name: m.original_filename })" @click="selected = selected.filter(id => id !== m.id)" />
            </div>
            <div v-if="props.multiple" class="flex justify-center gap-1">
              <UButton icon="i-lucide-arrow-left" size="xs" color="neutral" variant="ghost" class="rtl:rotate-180" :disabled="i === 0" :aria-label="t('admin.media.picker.earlier')" @click="moveBy(i, -1)" />
              <UButton icon="i-lucide-arrow-right" size="xs" color="neutral" variant="ghost" class="rtl:rotate-180" :disabled="i === tray.length - 1" :aria-label="t('admin.media.picker.later')" @click="moveBy(i, 1)" />
            </div>
            <p v-for="w in warnings(m)" :key="w" class="text-caption text-warning">{{ w }}</p>
            <UInput
              v-if="missingAlt(m)"
              v-model="altDrafts[m.id]"
              size="xs"
              :placeholder="t('admin.media.picker.altPlaceholder')"
              :aria-label="t('admin.media.picker.altFor', { name: m.original_filename })"
              :data-testid="`tray-alt-${m.original_filename}`"
            />
          </li>
        </ol>
        <p v-if="blocked" class="mt-1 text-caption text-warning">{{ t('admin.media.picker.altRequired') }}</p>
      </section>
    </template>
    <template #footer>
      <div class="flex w-full items-center justify-end gap-2">
        <span v-if="props.min > 1" class="me-auto text-caption text-muted">{{ t('admin.media.picker.min', { n: props.min }) }}</span>
        <UButton color="neutral" variant="ghost" :label="t('common.cancel')" @click="open = false" />
        <UButton
          :label="t('admin.media.picker.insert', { n: tray.length })"
          :disabled="!countOk || blocked"
          :loading="busy"
          data-testid="picker-confirm"
          @click="confirm"
        />
      </div>
    </template>
  </UModal>
</template>
