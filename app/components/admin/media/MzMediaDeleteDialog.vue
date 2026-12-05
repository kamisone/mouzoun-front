<script setup lang="ts">
import type { MediaItem, MediaUsage } from '~/utils/media-admin-api'

/**
 * "Supprimer" in the library: an unused file goes to the trash after a confirmation; a used one
 * cannot be deleted: its uses are listed (with links to the editors) and "Remplacer partout par…"
 * opens the picker (same kind), swaps every reference, then trashes the file. Several files: the
 * unused ones go to the trash, the used ones are named.
 */
const props = defineProps<{ items: MediaItem[] }>()
const open = defineModel<boolean>('open', { default: false })
const emit = defineEmits<{ done: [] }>()
const { t } = useI18n()
const api = useAdminApi()
const toast = useToast()
const { user } = useAuth()

const usages = ref<MediaUsage[]>([])
const loading = ref(false)
const busy = ref(false)
const picking = ref(false)
const replacement = ref<string | undefined>()
const single = computed(() => (props.items.length === 1 ? props.items[0]! : null))
const canReplace = computed(() => !!user.value?.permissions.includes('media.delete'))

watch(open, async (o) => {
  usages.value = []
  replacement.value = undefined
  if (!o || !single.value) return
  loading.value = true
  try {
    usages.value = (await api.library.usages(single.value.id)).filter(u => !u.system)
  }
  finally {
    loading.value = false
  }
})

const errorOf = (e: unknown) => (e as { data?: { error?: { message?: string } } }).data?.error?.message || t('admin.media.error')

async function trash() {
  busy.value = true
  try {
    if (single.value) {
      await api.library.trash(single.value.id)
      toast.add({ title: t('admin.media.delete.trashed', { name: single.value.original_filename }), color: 'success' })
    }
    else {
      const r = await api.library.trashMany(props.items.map(i => i.id))
      toast.add({
        title: t('admin.media.delete.trashedMany', { n: r.trashed.length }),
        description: r.skipped.length ? t('admin.media.delete.skipped', { n: r.skipped.length }) : undefined,
        color: r.skipped.length ? 'warning' : 'success',
      })
    }
    open.value = false
    emit('done')
  }
  catch (e) {
    toast.add({ title: errorOf(e), color: 'error' })
  }
  finally {
    busy.value = false
  }
}

async function replaceEverywhere(id: string | string[] | undefined) {
  const target = Array.isArray(id) ? id[0] : id
  if (!target || !single.value) return
  busy.value = true
  try {
    const r = await api.library.replaceEverywhere(single.value.id, target)
    toast.add({ title: t('admin.media.delete.replaced', { n: r.replaced.length }), color: 'success' })
    open.value = false
    emit('done')
  }
  catch (e) {
    toast.add({ title: errorOf(e), color: 'error' })
  }
  finally {
    busy.value = false
  }
}
</script>

<template>
  <UModal
    v-model:open="open"
    :title="single ? t('admin.media.delete.title', { name: single.original_filename }) : t('admin.media.delete.titleMany', { n: props.items.length })"
    :dismissible="!busy"
    data-testid="media-delete-dialog"
  >
    <template #body>
      <div v-if="loading" class="flex justify-center p-4"><UIcon name="i-lucide-loader-circle" class="size-6 animate-spin" /></div>
      <div v-else-if="usages.length" class="flex flex-col gap-3" data-testid="media-usages">
        <UAlert :title="t('admin.media.delete.used', { n: usages.length })" color="warning" variant="subtle" icon="i-lucide-triangle-alert" />
        <ul class="flex flex-col divide-y divide-default text-small">
          <li v-for="u in usages" :key="`${u.entity_type}-${u.entity_id}-${u.field}-${u.locale}`" class="flex items-center gap-2 py-2">
            <div class="min-w-0 flex-1">
              <p class="truncate font-medium">{{ u.name }}</p>
              <p class="text-caption text-muted">{{ u.type_label }} · {{ u.field_label }}<template v-if="u.locale"> ({{ u.locale.toUpperCase() }})</template></p>
            </div>
            <UButton v-if="u.admin_url" :to="u.admin_url" size="xs" color="neutral" variant="outline" icon="i-lucide-external-link" :label="t('admin.media.delete.open')" />
          </li>
        </ul>
      </div>
      <p v-else-if="single" class="text-small">{{ t('admin.media.delete.confirm') }}</p>
      <p v-else class="text-small">{{ t('admin.media.delete.confirmMany', { n: props.items.length }) }}</p>
    </template>
    <template #footer>
      <div class="flex w-full flex-wrap justify-end gap-2">
        <UButton color="neutral" variant="ghost" :label="t('common.cancel')" autofocus @click="open = false" />
        <UButton
          v-if="usages.length && canReplace"
          icon="i-lucide-replace"
          :label="t('admin.media.delete.replaceEverywhere')"
          :loading="busy"
          data-testid="replace-everywhere"
          @click="picking = true"
        />
        <UButton v-else-if="!usages.length && !loading" color="error" icon="i-lucide-trash-2" :label="t('admin.media.delete.toTrash')" :loading="busy" data-testid="media-delete-confirm" @click="trash" />
      </div>
    </template>
  </UModal>
  <MzMediaPicker
    v-if="single"
    v-model:open="picking"
    :accept="[single.kind]"
    :exclude-ids="[single.id]"
    :require-alt="false"
    :title="t('admin.media.delete.pickReplacement')"
    @select="replaceEverywhere"
  />
</template>
