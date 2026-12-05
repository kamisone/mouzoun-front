<script setup lang="ts">
import type { DropdownMenuItem } from '@nuxt/ui'
import type { MediaFolder } from '~/utils/media-admin-api'
import { FOLDER_DEPTH_MAX, descendants, folderTree } from '~/utils/media-admin-api'

/**
 * The library's left column: fixed entries (Tous les fichiers, Récents, Non classés, Inutilisés,
 * Corbeille) and the folder tree. Folders are created, renamed, moved by drag and drop (or
 * "Déplacer"), and deleted when empty ("Déplacer le contenu vers…" first otherwise). Files dragged
 * from the grid onto a folder are moved into it (`drop-files`).
 */
const props = withDefaults(defineProps<{
  folders: MediaFolder[]
  counts?: { all: number, unfiled: number, trash: number }
  /** `all`, `recent`, `unfiled`, `unused`, `trash` or a folder id. */
  selected: string
  /** Picker: no trash, no folder actions. */
  compact?: boolean
  canWrite?: boolean
}>(), { counts: undefined, compact: false, canWrite: false })
const emit = defineEmits<{ 'select': [key: string], 'changed': [], 'drop-files': [ids: string[], folderId: string | null] }>()
const { t } = useI18n()
const api = useAdminApi()
const toast = useToast()

const tree = computed(() => folderTree(props.folders))
const fixed = computed(() => [
  { key: 'all', icon: 'i-lucide-images', label: t('admin.media.nav.all'), count: props.counts?.all },
  { key: 'recent', icon: 'i-lucide-clock', label: t('admin.media.nav.recent') },
  { key: 'unfiled', icon: 'i-lucide-inbox', label: t('admin.media.nav.unfiled'), count: props.counts?.unfiled },
  { key: 'unused', icon: 'i-lucide-circle-dashed', label: t('admin.media.nav.unused') },
  ...(props.compact ? [] : [{ key: 'trash', icon: 'i-lucide-trash-2', label: t('admin.media.nav.trash'), count: props.counts?.trash }]),
])

const errorOf = (e: unknown) => (e as { data?: { error?: { message?: string } } }).data?.error?.message || t('admin.media.error')

// ---- Create / rename ----
const editing = ref<{ id: string | null, parent: string | null, name: string } | null>(null)
function startCreate(parent: string | null) {
  editing.value = { id: null, parent, name: '' }
}
function startRename(f: MediaFolder) {
  editing.value = { id: f.id, parent: f.parent_id, name: f.name }
}
async function saveEdit() {
  const e = editing.value
  if (!e || !e.name.trim()) {
    editing.value = null
    return
  }
  try {
    if (e.id) await api.library.updateFolder(e.id, { name: e.name.trim() })
    else await api.library.createFolder(e.name.trim(), e.parent)
    editing.value = null
    emit('changed')
  }
  catch (err) {
    toast.add({ title: errorOf(err), color: 'error' })
  }
}

// ---- Delete / move contents ----
const removing = ref<MediaFolder | null>(null)
const target = ref<string>('none')
const busy = ref(false)
const removable = computed(() => !!removing.value && removing.value.count === 0 && !props.folders.some(f => f.parent_id === removing.value!.id))
const targets = computed(() => {
  const excluded = removing.value ? descendants(props.folders, removing.value.id) : new Set<string>()
  return [
    { label: t('admin.media.nav.unfiled'), value: 'none' },
    ...tree.value.filter(f => !excluded.has(f.id)).map(f => ({ label: `${'· '.repeat(f.depth - 1)}${f.name}`, value: f.id })),
  ]
})
async function confirmRemove() {
  const f = removing.value
  if (!f) return
  busy.value = true
  try {
    if (!removable.value) await api.library.moveFolderContents(f.id, target.value === 'none' ? null : target.value)
    await api.library.deleteFolder(f.id)
    removing.value = null
    if (props.selected === f.id) emit('select', 'all')
    emit('changed')
  }
  catch (err) {
    toast.add({ title: errorOf(err), color: 'error' })
  }
  finally {
    busy.value = false
  }
}

// ---- Drag and drop ----
const over = ref<string | null>(null)
function dragFolder(e: DragEvent, f: MediaFolder) {
  e.dataTransfer?.setData('application/x-mz-folder', f.id)
  if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move'
}
async function drop(e: DragEvent, targetId: string | null) {
  over.value = null
  const folder = e.dataTransfer?.getData('application/x-mz-folder')
  const media = e.dataTransfer?.getData('application/x-mz-media')
  if (media) {
    emit('drop-files', media.split(','), targetId)
    return
  }
  if (!folder || folder === targetId) return
  try {
    await api.library.updateFolder(folder, { parent_id: targetId })
    emit('changed')
  }
  catch (err) {
    toast.add({ title: errorOf(err), color: 'error' })
  }
}

function menu(f: MediaFolder): DropdownMenuItem[] {
  return [
    ...(f.depth < FOLDER_DEPTH_MAX ? [{ label: t('admin.media.folders.newSub'), icon: 'i-lucide-folder-plus', onSelect: () => startCreate(f.id) }] : []),
    { label: t('admin.media.folders.rename'), icon: 'i-lucide-pencil', onSelect: () => startRename(f) },
    ...(f.parent_id ? [{ label: t('admin.media.folders.toRoot'), icon: 'i-lucide-corner-left-up', onSelect: () => api.library.updateFolder(f.id, { parent_id: null }).then(() => emit('changed')).catch(err => toast.add({ title: errorOf(err), color: 'error' })) }] : []),
    { label: t('admin.media.folders.delete'), icon: 'i-lucide-trash-2', color: 'error' as const, onSelect: () => { removing.value = f; target.value = 'none' } },
  ]
}
</script>

<template>
  <nav class="flex flex-col gap-1 text-small" :aria-label="t('admin.media.folders.label')" data-testid="folder-tree">
    <ul class="flex flex-col">
      <li v-for="e in fixed" :key="e.key">
        <button
          type="button"
          class="flex w-full items-center gap-2 rounded-xs px-2 py-2 text-start hover:bg-elevated"
          :class="[props.selected === e.key && 'bg-elevated font-medium', over === e.key && 'ring-2 ring-primary']"
          :aria-current="props.selected === e.key ? 'page' : undefined"
          :data-testid="`folder-${e.key}`"
          @click="emit('select', e.key)"
          @dragover.prevent="e.key === 'unfiled' && (over = e.key)"
          @dragleave="over = null"
          @drop.prevent="e.key === 'unfiled' && drop($event, null)"
        >
          <UIcon :name="e.icon" class="size-4 shrink-0 text-muted" aria-hidden="true" />
          <span class="flex-1 truncate">{{ e.label }}</span>
          <span v-if="e.count !== undefined" class="text-caption text-muted">{{ e.count }}</span>
        </button>
      </li>
    </ul>
    <div class="mt-2 flex items-center justify-between px-2">
      <p class="text-caption font-medium uppercase text-muted">{{ t('admin.media.folders.title') }}</p>
      <UButton v-if="props.canWrite && !props.compact" icon="i-lucide-folder-plus" size="xs" color="neutral" variant="ghost" :aria-label="t('admin.media.folders.new')" data-testid="folder-new" @click="startCreate(null)" />
    </div>
    <ul class="flex flex-col">
      <li v-if="editing && !editing.id && editing.parent === null" class="px-2 py-1">
        <UInput v-model="editing.name" size="sm" autofocus :placeholder="t('admin.media.folders.name')" :aria-label="t('admin.media.folders.name')" data-testid="folder-name" @keydown.enter.prevent="saveEdit" @keydown.esc="editing = null" @blur="saveEdit" />
      </li>
      <template v-for="f in tree" :key="f.id">
        <li
          class="group flex items-center"
          :style="{ paddingInlineStart: `${(f.depth - 1) * 0.875}rem` }"
          :draggable="props.canWrite && !props.compact"
          @dragstart="dragFolder($event, f)"
          @dragover.prevent="over = f.id"
          @dragleave="over = null"
          @drop.prevent="drop($event, f.id)"
        >
          <UInput v-if="editing?.id === f.id" v-model="editing.name" size="sm" class="flex-1" autofocus :aria-label="t('admin.media.folders.name')" @keydown.enter.prevent="saveEdit" @keydown.esc="editing = null" @blur="saveEdit" />
          <button
            v-else
            type="button"
            class="flex min-w-0 flex-1 items-center gap-2 rounded-xs px-2 py-2 text-start hover:bg-elevated"
            :class="[props.selected === f.id && 'bg-elevated font-medium', over === f.id && 'ring-2 ring-primary']"
            :aria-current="props.selected === f.id ? 'page' : undefined"
            :data-testid="`folder-item-${f.name}`"
            @click="emit('select', f.id)"
          >
            <UIcon :name="props.selected === f.id ? 'i-lucide-folder-open' : 'i-lucide-folder'" class="size-4 shrink-0 text-muted" aria-hidden="true" />
            <span class="flex-1 truncate">{{ f.name }}</span>
            <span class="text-caption text-muted">{{ f.count }}</span>
          </button>
          <UDropdownMenu v-if="props.canWrite && !props.compact" :items="menu(f)">
            <UButton icon="i-lucide-ellipsis" size="xs" color="neutral" variant="ghost" class="opacity-0 group-hover:opacity-100 focus-visible:opacity-100" :aria-label="t('admin.media.folders.actions', { name: f.name })" />
          </UDropdownMenu>
        </li>
        <li v-if="editing && !editing.id && editing.parent === f.id" class="py-1" :style="{ paddingInlineStart: `${f.depth * 0.875 + 0.5}rem` }">
          <UInput v-model="editing.name" size="sm" autofocus :placeholder="t('admin.media.folders.name')" :aria-label="t('admin.media.folders.name')" @keydown.enter.prevent="saveEdit" @keydown.esc="editing = null" @blur="saveEdit" />
        </li>
      </template>
    </ul>

    <UModal :open="!!removing" :title="t('admin.media.folders.deleteTitle', { name: removing?.name ?? '' })" @update:open="o => !o && (removing = null)">
      <template #body>
        <p v-if="removable" class="text-small">{{ t('admin.media.folders.deleteEmpty') }}</p>
        <div v-else class="flex flex-col gap-3">
          <p class="text-small">{{ t('admin.media.folders.notEmpty') }}</p>
          <UFormField :label="t('admin.media.folders.moveTo')">
            <USelect v-model="target" :items="targets" class="w-full" data-testid="folder-move-target" />
          </UFormField>
        </div>
      </template>
      <template #footer>
        <div class="flex w-full justify-end gap-2">
          <UButton color="neutral" variant="ghost" :label="t('common.cancel')" @click="removing = null" />
          <UButton color="error" :loading="busy" :label="removable ? t('admin.media.folders.delete') : t('admin.media.folders.moveAndDelete')" data-testid="folder-delete-confirm" @click="confirmRemove" />
        </div>
      </template>
    </UModal>
  </nav>
</template>
