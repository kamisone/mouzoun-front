<script setup lang="ts">
import type { BrowserState } from '~/components/admin/media/MzMediaBrowser.vue'
import type { License, MediaFolder, MediaItem, MediaTag } from '~/utils/media-admin-api'
import { folderTree } from '~/utils/media-admin-api'

/**
 * Admin › Médiathèque: every photo, video and document of the site. Folder tree, search and
 * filters (kept in the URL with the open file, so a link can be shared and Back works), grid or
 * list, bulk actions, uploads by button, drag and drop anywhere on the page or paste, the trash,
 * and the detail of a file in a side panel (a full page on phones).
 */
definePageMeta({ layout: 'admin', middleware: 'admin-auth', i18n: false, title: 'admin.media.title' })

const { t } = useI18n()
const api = useAdminApi()
const toast = useToast()
const route = useRoute()
const router = useRouter()
const { user } = useAuth()
const queue = useUploadQueue()
const dir = useTextDirection({ selector: 'html' })
const phone = useMediaQuery('(max-width: 640px)')

const can = (p: string) => !!user.value?.permissions.includes(p)
const browser = useTemplateRef<{ reload: () => Promise<void>, itemsById: (ids: string[]) => MediaItem[] }>('browser')

// ---- State in the URL ----
const KEYS = ['place', 'q', 'kind', 'orientation', 'tag', 'missing_alt', 'used_in', 'licence', 'too_small', 'heavy', 'from', 'to', 'sort', 'view', 'density'] as const
const state = computed<BrowserState>({
  get: () => {
    const q = route.query
    const out: Record<string, unknown> = { place: typeof q.place === 'string' ? q.place : 'all' }
    for (const k of KEYS.slice(1)) {
      const v = q[k]
      if (typeof v === 'string' && v) out[k] = v === 'true' ? true : v
    }
    return out as unknown as BrowserState
  },
  set: (s) => {
    const query: Record<string, string> = {}
    for (const k of KEYS) {
      const v = s[k]
      if (v !== undefined && v !== '' && v !== false && !(k === 'place' && v === 'all')) query[k] = String(v)
    }
    if (route.query.media) query.media = String(route.query.media)
    router.replace({ query })
  },
})
const selected = ref<string[]>([])
watch(() => state.value.place, () => (selected.value = []))

// ---- Detail ----
const openId = computed({
  get: () => (typeof route.query.media === 'string' ? route.query.media : null),
  set: (id: string | null) => router.push({ query: { ...route.query, media: id ?? undefined } }),
})
const detailOpen = computed({ get: () => !!openId.value, set: (o: boolean) => !o && (openId.value = null) })

// ---- Upload: button, drop anywhere, paste ----
const fileInput = useTemplateRef<HTMLInputElement>('fileInput')
const dragging = ref(false)
let depth = 0
const uploadFolder = computed(() => (['all', 'recent', 'unfiled', 'unused', 'trash'].includes(state.value.place) ? null : state.value.place))
function addFiles(files: FileList | File[] | null | undefined) {
  if (!files?.length || !can('media.write')) return
  queue.add(files, { folderId: uploadFolder.value })
}
const hasFiles = (e: DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes('Files')
useEventListener(import.meta.client ? window : undefined, 'dragenter', (e: DragEvent) => {
  if (!hasFiles(e)) return
  depth++
  dragging.value = true
})
useEventListener(import.meta.client ? window : undefined, 'dragleave', (e: DragEvent) => {
  if (!hasFiles(e)) return
  depth = Math.max(0, depth - 1)
  if (!depth) dragging.value = false
})
useEventListener(import.meta.client ? window : undefined, 'dragover', (e: DragEvent) => {
  if (hasFiles(e)) e.preventDefault()
})
useEventListener(import.meta.client ? window : undefined, 'drop', (e: DragEvent) => {
  if (!hasFiles(e)) return
  e.preventDefault()
  depth = 0
  dragging.value = false
  addFiles(e.dataTransfer?.files)
})
useEventListener(import.meta.client ? window : undefined, 'paste', (e: ClipboardEvent) => {
  const target = e.target as HTMLElement | null
  if (target?.closest('input, textarea, [contenteditable]')) return
  const files = Array.from(e.clipboardData?.files ?? [])
  if (files.length) addFiles(files)
})
// Ready uploads appear in the grid.
watch(() => queue.items.value.filter(i => i.state === 'ready' || i.state === 'failed').length, () => browser.value?.reload())

// ---- Bulk actions ----
const folders = ref<MediaFolder[]>([])
const bulkFolder = ref('none')
const bulkTags = ref<MediaTag[]>([])
const bulkLicence = ref<{ license: License, credit: string, until: string }>({ license: 'owned', credit: '', until: '' })
const bulkPanel = ref<'' | 'move' | 'tags' | 'licence'>('')
const deleting = ref<MediaItem[]>([])
const deleteOpen = ref(false)
const purging = ref(false)
const busy = ref(false)
const inTrash = computed(() => state.value.place === 'trash')

onMounted(async () => (folders.value = (await api.library.folders()).data))
const folderItems = computed(() => [
  { label: t('admin.media.nav.unfiled'), value: 'none' },
  ...folderTree(folders.value).map(f => ({ label: `${'· '.repeat(f.depth - 1)}${f.name}`, value: f.id })),
])
const licenceItems = computed(() => (['owned', 'licensed', 'stock', 'user_submitted', 'unknown'] as const).map(v => ({ label: t(`admin.media.licence.${v}`), value: v })))
const errorOf = (e: unknown) => (e as { data?: { error?: { message?: string } } }).data?.error?.message || t('admin.media.error')

async function run(action: () => Promise<unknown>, done: string) {
  busy.value = true
  try {
    await action()
    toast.add({ title: done, color: 'success' })
    bulkPanel.value = ''
    selected.value = []
    await browser.value?.reload()
  }
  catch (e) {
    toast.add({ title: errorOf(e), color: 'error' })
  }
  finally {
    busy.value = false
  }
}
const move = () => run(() => api.library.bulk(selected.value, { action: 'move', folder_id: bulkFolder.value === 'none' ? null : bulkFolder.value }), t('admin.media.bulk.moved', { n: selected.value.length }))
const tagAdd = () => run(() => api.library.bulk(selected.value, { action: 'tag_add', tag_ids: bulkTags.value.map(x => x.id) }), t('admin.media.bulk.tagged'))
const tagRemove = () => run(() => api.library.bulk(selected.value, { action: 'tag_remove', tag_ids: bulkTags.value.map(x => x.id) }), t('admin.media.bulk.untagged'))
const licence = () => run(() => api.library.bulk(selected.value, {
  action: 'licence', license: bulkLicence.value.license, credit: bulkLicence.value.credit || undefined, license_expires_at: bulkLicence.value.until || null,
}), t('admin.media.bulk.licensed'))
const restore = () => run(() => Promise.all(selected.value.map(id => api.library.restore(id))), t('admin.media.bulk.restored', { n: selected.value.length }))
async function purge() {
  await run(async () => {
    for (const id of selected.value) await api.library.purge(id)
  }, t('admin.media.bulk.purged', { n: selected.value.length }))
  purging.value = false
}
/** Originals one by one (signed links, opened in turn). */
async function download() {
  for (const id of selected.value) {
    const { url } = await api.library.download(id)
    window.open(url, '_blank', 'noopener')
  }
}
function askDelete(ids: string[]) {
  if (!can('media.delete') || inTrash.value) return
  deleting.value = browser.value?.itemsById(ids) ?? []
  if (deleting.value.length) deleteOpen.value = true
}
const purgeNames = computed(() => (browser.value?.itemsById(selected.value) ?? []).map(i => i.original_filename).join(', '))
</script>

<template>
  <div class="flex min-h-full flex-col gap-4" data-testid="media-library">
    <MzPageHeader :title="t('admin.media.title')" :description="t('admin.media.description')">
      <template #actions>
        <UButton v-if="can('media.write')" icon="i-lucide-upload" :label="t('admin.media.upload')" data-testid="media-upload" @click="fileInput?.click()" />
        <input ref="fileInput" type="file" class="sr-only" multiple accept="image/*,video/mp4,video/webm,application/pdf,.heic,.heif" tabindex="-1" aria-hidden="true" data-testid="media-upload-input" @change="addFiles(($event.target as HTMLInputElement).files)">
      </template>
    </MzPageHeader>

    <!-- Bulk actions -->
    <!-- Floating at the bottom: selecting never moves the grid (a double-click stays on its file). -->
    <div v-if="selected.length" class="fixed inset-x-0 bottom-4 z-30 mx-auto flex w-fit max-w-[calc(100vw-2rem)] flex-col gap-2 rounded-sm border border-default bg-default p-2 shadow-lg" data-testid="bulk-bar">
      <div class="flex flex-wrap items-center gap-2">
        <span class="text-small font-medium">{{ t('admin.media.selectedCount', { n: selected.length }) }}</span>
        <!-- Opening without a double-click (phones; Entrée does it from the keyboard). -->
        <UButton v-if="selected.length === 1 && !inTrash" size="sm" icon="i-lucide-panel-right-open" :label="t('admin.media.details')" data-testid="bulk-open" @click="openId = selected[0]!" />
        <template v-if="!inTrash">
          <UButton v-if="can('media.write')" size="sm" color="neutral" variant="outline" icon="i-lucide-folder-input" :label="t('admin.media.bulk.move')" @click="bulkPanel = bulkPanel === 'move' ? '' : 'move'" />
          <UButton v-if="can('media.write')" size="sm" color="neutral" variant="outline" icon="i-lucide-tags" :label="t('admin.media.bulk.tags')" @click="bulkPanel = bulkPanel === 'tags' ? '' : 'tags'" />
          <UButton v-if="can('media.write')" size="sm" color="neutral" variant="outline" icon="i-lucide-badge-check" :label="t('admin.media.bulk.licence')" @click="bulkPanel = bulkPanel === 'licence' ? '' : 'licence'" />
          <UButton size="sm" color="neutral" variant="outline" icon="i-lucide-download" :label="t('admin.media.bulk.download')" @click="download" />
          <UButton v-if="can('media.delete')" size="sm" color="error" variant="outline" icon="i-lucide-trash-2" :label="t('common.delete')" data-testid="bulk-delete" @click="askDelete(selected)" />
        </template>
        <template v-else-if="can('media.delete')">
          <UButton size="sm" icon="i-lucide-undo-2" :label="t('admin.media.bulk.restore')" :loading="busy" data-testid="bulk-restore" @click="restore" />
          <UButton size="sm" color="error" variant="outline" icon="i-lucide-trash-2" :label="t('admin.media.bulk.purge')" data-testid="bulk-purge" @click="purging = true" />
        </template>
        <UButton size="sm" color="neutral" variant="ghost" :label="t('admin.media.bulk.clear')" class="ms-auto" @click="selected = []" />
      </div>
      <div v-if="bulkPanel === 'move'" class="flex flex-wrap items-end gap-2">
        <UFormField :label="t('admin.media.bulk.moveTo')"><USelect v-model="bulkFolder" :items="folderItems" class="w-64" data-testid="bulk-folder" /></UFormField>
        <UButton :label="t('admin.media.bulk.apply')" :loading="busy" data-testid="bulk-move-apply" @click="move" />
      </div>
      <div v-else-if="bulkPanel === 'tags'" class="flex flex-wrap items-end gap-2">
        <UFormField :label="t('admin.media.bulk.tags')" class="min-w-64"><MzTagInput v-model="bulkTags" /></UFormField>
        <UButton :label="t('admin.media.bulk.addTags')" :disabled="!bulkTags.length" :loading="busy" @click="tagAdd" />
        <UButton color="neutral" variant="outline" :label="t('admin.media.bulk.removeTags')" :disabled="!bulkTags.length" :loading="busy" @click="tagRemove" />
      </div>
      <div v-else-if="bulkPanel === 'licence'" class="flex flex-wrap items-end gap-2">
        <UFormField :label="t('admin.media.detail.licence')"><USelect v-model="bulkLicence.license" :items="licenceItems" class="w-48" /></UFormField>
        <UFormField :label="t('admin.media.detail.credit')"><UInput v-model="bulkLicence.credit" /></UFormField>
        <UFormField :label="t('admin.media.detail.licenceEnd')"><UInput v-model="bulkLicence.until" type="date" /></UFormField>
        <UButton :label="t('admin.media.bulk.apply')" :loading="busy" @click="licence" />
      </div>
    </div>

    <MzMediaBrowser
      ref="browser"
      v-model:state="state"
      v-model:selected="selected"
      :can-write="can('media.write')"
      :can-delete="can('media.delete')"
      @open="m => (openId = m.id)"
      @delete="askDelete"
    />

    <div v-if="dragging" class="pointer-events-none fixed inset-0 z-40 flex items-center justify-center bg-primary/10 ring-4 ring-inset ring-primary" data-testid="drop-overlay">
      <p class="rounded-sm bg-default px-6 py-4 font-serif text-h3 shadow-lg">{{ t('admin.media.dropHere') }}</p>
    </div>

    <USlideover
      v-model:open="detailOpen"
      :title="t('admin.media.detail.panel')"
      :side="dir === 'rtl' ? 'left' : 'right'"
      :ui="{ content: phone ? 'max-w-none w-full' : 'max-w-2xl', body: 'flex-1 overflow-y-auto' }"
    >
      <template #body>
        <MzMediaDetail v-if="openId" :id="openId" @saved="browser?.reload()" @deleted="openId = null; browser?.reload()" />
      </template>
    </USlideover>

    <MzMediaDeleteDialog v-model:open="deleteOpen" :items="deleting" @done="selected = []; browser?.reload()" />
    <MzConfirmDialog v-model:open="purging" danger :title="t('admin.media.bulk.purgeTitle', { n: selected.length })" :description="t('admin.media.bulk.purgeConfirm', { names: purgeNames })" :confirm-label="t('admin.media.bulk.purge')" :loading="busy" @confirm="purge" />
  </div>
</template>
