<script setup lang="ts">
import type { License, MediaDetail, MediaFolder, MediaTag, MediaUpdate } from '~/utils/media-admin-api'
import { folderTree, formatBytes, formatDuration } from '~/utils/media-admin-api'

/**
 * One file of the library: preview (focal point editor for images, player for videos, first
 * page for PDFs), alt text, title and caption per language, decorative toggle, folder, tags,
 * credit and licence, its uses, technical facts, and the actions (replace the file, download,
 * copy the URL, delete). Edits are saved together (sticky bar, unsaved-changes guard, 409 when
 * someone else saved first).
 */
const props = defineProps<{ id: string }>()
const emit = defineEmits<{ saved: [], deleted: [], close: [] }>()
const { t, locale } = useI18n()
const api = useAdminApi()
const toast = useToast()
const { user } = useAuth()
const { active: activeLocales, dir } = useAdminLocales()

const ALT_WARN = 125
const detail = ref<MediaDetail | null>(null)
const folders = ref<MediaFolder[]>([])
const form = ref<{
  translations: Record<string, { alt_text: string, title: string, caption: string }>
  is_decorative: boolean
  folder_id: string
  tags: MediaTag[]
  credit: string
  license: License
  license_expires_at: string
  source_url: string
  focal: [number, number]
} | null>(null)
const initial = ref('')
const saving = ref(false)
const conflict = ref(false)
const deleting = ref(false)
const tab = ref('fr')
const fileInput = useTemplateRef<HTMLInputElement>('replaceInput')
const canWrite = computed(() => !!user.value?.permissions.includes('media.write'))
const canDelete = computed(() => !!user.value?.permissions.includes('media.delete'))

function fill(d: MediaDetail) {
  detail.value = d
  const translations: Record<string, { alt_text: string, title: string, caption: string }> = {}
  for (const l of activeLocales.value) {
    const x = d.translations[l.code]
    translations[l.code] = { alt_text: x?.alt_text ?? '', title: x?.title ?? '', caption: x?.caption ?? '' }
  }
  form.value = {
    translations,
    is_decorative: d.is_decorative,
    folder_id: d.folder_id ?? 'none',
    tags: d.tags,
    credit: d.credit ?? '',
    license: d.license,
    license_expires_at: d.license_expires_at ?? '',
    source_url: d.source_url ?? '',
    focal: [...d.focal] as [number, number],
  }
  initial.value = JSON.stringify(form.value)
  conflict.value = false
}

async function load() {
  const [d, f] = await Promise.all([api.library.detail(props.id), api.library.folders()])
  folders.value = f.data
  fill(d)
}
watch(() => props.id, load, { immediate: true })

const dirty = computed(() => !!form.value && JSON.stringify(form.value) !== initial.value)
onBeforeRouteLeave(() => (dirty.value ? window.confirm(t('admin.media.detail.leave')) : true))
useEventListener(import.meta.client ? window : undefined, 'beforeunload', (e: BeforeUnloadEvent) => {
  if (dirty.value) e.preventDefault()
})

const item = computed(() => detail.value?.item)
const isImage = computed(() => item.value?.kind === 'image' && item.value.status === 'ready' && !!item.value.width && !!item.value.height)
const focalSrc = computed(() => detail.value?.crops.large || item.value?.url || '')
const folderItems = computed(() => [
  { label: t('admin.media.nav.unfiled'), value: 'none' },
  ...folderTree(folders.value).map(f => ({ label: `${'· '.repeat(f.depth - 1)}${f.name}`, value: f.id })),
])
const licenceItems = computed(() => (['owned', 'licensed', 'stock', 'user_submitted', 'unknown'] as const).map(v => ({ label: t(`admin.media.licence.${v}`), value: v })))
const tabs = computed(() => activeLocales.value.map(l => ({
  label: l.code.toUpperCase(),
  value: l.code,
  badge: form.value && !form.value.is_decorative && item.value?.kind === 'image' && !form.value.translations[l.code]?.alt_text.trim() ? t('admin.media.detail.missing') : undefined,
})))
const fmt = (d: string | null) => (d ? new Intl.DateTimeFormat(locale.value, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(d)) : '—')

async function save() {
  if (!form.value || !detail.value) return
  saving.value = true
  const f = form.value
  const body: MediaUpdate = {
    updated_at: detail.value.updated_at,
    is_decorative: f.is_decorative,
    folder_id: f.folder_id === 'none' ? null : f.folder_id,
    tag_ids: f.tags.map(x => x.id),
    credit: f.credit || null,
    license: f.license,
    license_expires_at: f.license_expires_at || null,
    source_url: f.source_url || null,
    focal: f.focal,
    translations: Object.fromEntries(Object.entries(f.translations).map(([code, x]) => [code, { alt_text: x.alt_text, title: x.title, caption: x.caption }])),
  }
  try {
    fill(await api.library.update(props.id, body))
    toast.add({ title: t('admin.media.detail.saved'), color: 'success' })
    emit('saved')
  }
  catch (e) {
    const err = e as { statusCode?: number, data?: { error?: { message?: string } } }
    if (err.statusCode === 409) conflict.value = true
    toast.add({ title: err.data?.error?.message || t('admin.media.error'), color: 'error' })
  }
  finally {
    saving.value = false
  }
}

async function replaceFile(e: Event) {
  const file = (e.target as HTMLInputElement).files?.[0]
  if (!file) return
  try {
    await api.library.replaceFile(props.id, file)
    toast.add({ title: t('admin.media.detail.replaceStarted', { name: file.name }), color: 'info' })
    await load()
  }
  catch (err) {
    toast.add({ title: (err as { data?: { error?: { message?: string } } }).data?.error?.message || t('admin.media.error'), color: 'error' })
  }
  finally {
    if (fileInput.value) fileInput.value.value = ''
  }
}
// While a replacement is processed, the panel follows it.
useIntervalFn(() => {
  if (detail.value?.replacing && !dirty.value) load()
}, 3000)

async function download() {
  const { url } = await api.library.download(props.id)
  window.open(url, '_blank', 'noopener')
}
async function copyUrl() {
  if (!item.value?.url) return
  await navigator.clipboard.writeText(item.value.url)
  toast.add({ title: t('admin.media.detail.copied'), color: 'success' })
}
</script>

<template>
  <div v-if="detail && form && item" class="flex flex-col gap-6" data-testid="media-detail">
    <header class="flex flex-col gap-1">
      <h2 class="break-all font-serif text-h3">{{ item.original_filename }}</h2>
      <p class="text-caption text-muted">
        {{ t(`admin.media.kinds.${item.kind}`) }}
        <template v-if="item.width && item.height"> · <span dir="ltr">{{ item.width }} × {{ item.height }}</span></template>
        · {{ formatBytes(item.size_bytes, locale) }}
      </p>
      <UAlert v-if="item.status === 'failed'" :title="item.processing_error ?? t('admin.media.failed')" color="error" variant="subtle" icon="i-lucide-triangle-alert" />
      <UAlert v-if="detail.replacing" :title="t('admin.media.detail.replacing', { name: detail.pending_filename ?? '' })" color="info" variant="subtle" icon="i-lucide-loader-circle" data-testid="detail-replacing" />
      <UAlert v-else-if="item.processing_error && item.status === 'ready'" :title="item.processing_error" color="warning" variant="subtle" icon="i-lucide-triangle-alert" />
      <UAlert v-if="conflict" :title="t('admin.media.detail.conflict')" color="error" variant="subtle" icon="i-lucide-git-compare">
        <template #actions><UButton size="xs" :label="t('admin.media.detail.reload')" @click="load" /></template>
      </UAlert>
    </header>

    <!-- Preview -->
    <section>
      <MzFocalPoint v-if="isImage && canWrite" v-model="form.focal" :src="focalSrc" :width="item.width!" :height="item.height!" :alt="form.translations.fr?.alt_text" />
      <img v-else-if="item.kind === 'image' && item.url" :src="focalSrc" :alt="form.translations.fr?.alt_text ?? ''" class="max-h-96 w-full rounded-xs object-contain">
      <video v-else-if="item.kind === 'video' && item.url" :src="item.url" :poster="detail.crops.large ?? undefined" controls preload="metadata" class="w-full rounded-xs" />
      <div v-else-if="item.kind === 'document'" class="flex items-center gap-3">
        <img v-if="item.thumb_url" :src="item.thumb_url" alt="" class="w-32 rounded-xs border border-default">
        <UIcon v-else name="i-lucide-file-text" class="size-12 text-muted" aria-hidden="true" />
        <UButton v-if="item.url" :to="item.url" target="_blank" icon="i-lucide-external-link" :label="t('admin.media.detail.openPdf')" color="neutral" variant="outline" />
      </div>
      <p v-if="item.kind === 'video' && item.duration_seconds" class="mt-1 text-caption text-muted">{{ formatDuration(item.duration_seconds) }}</p>
    </section>

    <!-- Texts per language -->
    <section v-if="item.kind !== 'document'" class="flex flex-col gap-3">
      <UTabs v-model="tab" :items="tabs" :content="false" variant="link" data-testid="detail-locales" />
      <div v-for="l in activeLocales" v-show="tab === l.code" :key="l.code" class="flex flex-col gap-3" :dir="dir(l.code)">
        <UFormField v-if="item.kind === 'image'" :label="t('admin.media.detail.alt')" :help="t('admin.media.detail.altHelp')">
          <UTextarea
            v-model="form.translations[l.code]!.alt_text"
            :rows="2"
            :maxlength="250"
            :disabled="!canWrite || form.is_decorative"
            class="w-full"
            :data-testid="`alt-${l.code}`"
          />
          <template #hint>
            <span :class="form.translations[l.code]!.alt_text.length > ALT_WARN ? 'text-warning' : 'text-muted'" dir="ltr">
              {{ form.translations[l.code]!.alt_text.length }} / {{ ALT_WARN }}
            </span>
          </template>
        </UFormField>
        <UFormField :label="t('admin.media.detail.title')">
          <UInput v-model="form.translations[l.code]!.title" :disabled="!canWrite" class="w-full" :data-testid="`title-${l.code}`" />
        </UFormField>
        <UFormField :label="t('admin.media.detail.caption')">
          <UTextarea v-model="form.translations[l.code]!.caption" :rows="2" :disabled="!canWrite" class="w-full" />
        </UFormField>
      </div>
      <USwitch v-if="item.kind === 'image'" v-model="form.is_decorative" :disabled="!canWrite" :label="t('admin.media.detail.decorative')" :description="t('admin.media.detail.decorativeHelp')" data-testid="detail-decorative" />
    </section>

    <!-- Organisation and rights -->
    <section class="grid grid-cols-1 gap-3 sm:grid-cols-2">
      <UFormField :label="t('admin.media.detail.folder')">
        <USelect v-model="form.folder_id" :items="folderItems" :disabled="!canWrite" class="w-full" data-testid="detail-folder" />
      </UFormField>
      <UFormField :label="t('admin.media.detail.tags')">
        <MzTagInput v-model="form.tags" :disabled="!canWrite" />
      </UFormField>
      <UFormField :label="t('admin.media.detail.credit')">
        <UInput v-model="form.credit" :disabled="!canWrite" class="w-full" />
      </UFormField>
      <UFormField :label="t('admin.media.detail.licence')">
        <USelect v-model="form.license" :items="licenceItems" :disabled="!canWrite" class="w-full" />
      </UFormField>
      <UFormField :label="t('admin.media.detail.licenceEnd')">
        <UInput v-model="form.license_expires_at" type="date" :disabled="!canWrite" class="w-full" />
      </UFormField>
      <UFormField :label="t('admin.media.detail.source')">
        <UInput v-model="form.source_url" type="url" dir="ltr" :disabled="!canWrite" class="w-full" />
      </UFormField>
    </section>

    <!-- Uses -->
    <section class="flex flex-col gap-2">
      <h3 class="font-medium">{{ t('admin.media.detail.usages', { n: detail.usages.length }) }}</h3>
      <p v-if="!detail.usages.length" class="text-small text-muted">{{ t('admin.media.detail.noUsage') }}</p>
      <ul v-else class="flex flex-col divide-y divide-default text-small" data-testid="detail-usages">
        <li v-for="u in detail.usages" :key="`${u.entity_type}-${u.entity_id}-${u.field}-${u.locale}`" class="flex items-center gap-2 py-2">
          <div class="min-w-0 flex-1">
            <p class="truncate">{{ u.name }}</p>
            <p class="text-caption text-muted">{{ u.type_label }} · {{ u.field_label }}<template v-if="u.status"> · {{ t(`admin.media.status.${u.status}`) }}</template></p>
          </div>
          <UButton v-if="u.admin_url" :to="u.admin_url" size="xs" color="neutral" variant="ghost" icon="i-lucide-external-link" :aria-label="t('admin.media.delete.open')" />
        </li>
      </ul>
    </section>

    <!-- Technical facts -->
    <details class="text-small">
      <summary class="cursor-pointer font-medium">{{ t('admin.media.detail.technical') }}</summary>
      <dl class="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
        <dt class="text-muted">{{ t('admin.media.detail.type') }}</dt><dd dir="ltr">{{ item.mime_type }}</dd>
        <dt class="text-muted">{{ t('admin.media.detail.original') }}</dt><dd>{{ formatBytes(detail.technical.original_bytes, locale) }}</dd>
        <dt class="text-muted">{{ t('admin.media.detail.variants') }}</dt><dd>{{ detail.technical.variant_count }} · {{ formatBytes(detail.technical.variant_bytes, locale) }}</dd>
        <dt class="text-muted">{{ t('admin.media.detail.takenAt') }}</dt><dd>{{ fmt(detail.technical.taken_at) }}</dd>
        <dt class="text-muted">{{ t('admin.media.detail.camera') }}</dt><dd>{{ detail.technical.camera ?? '—' }}</dd>
        <dt class="text-muted">{{ t('admin.media.detail.checksum') }}</dt><dd dir="ltr" class="font-mono">{{ detail.technical.checksum ?? '—' }}</dd>
        <dt class="text-muted">{{ t('admin.media.detail.uploaded') }}</dt><dd>{{ item.uploaded_by ?? '—' }} · {{ fmt(item.created_at) }}</dd>
        <dt class="text-muted">{{ t('admin.media.detail.version') }}</dt>
        <dd>
          {{ detail.technical.version }}
          <template v-if="detail.technical.replaced_at"> · {{ t('admin.media.detail.replacedOn', { date: fmt(detail.technical.replaced_at), by: detail.technical.replaced_by ?? '—' }) }}</template>
        </dd>
      </dl>
    </details>

    <!-- Actions -->
    <section class="flex flex-wrap gap-2">
      <template v-if="canWrite && !item.deleted_at">
        <UButton icon="i-lucide-file-up" :label="t('admin.media.detail.replace')" color="neutral" variant="outline" :disabled="detail.replacing || item.status !== 'ready'" data-testid="detail-replace" @click="fileInput?.click()" />
        <input ref="replaceInput" type="file" class="sr-only" tabindex="-1" aria-hidden="true" @change="replaceFile">
      </template>
      <UButton icon="i-lucide-download" :label="t('admin.media.detail.download')" color="neutral" variant="outline" :disabled="item.status !== 'ready'" @click="download" />
      <UButton v-if="item.visibility === 'public' && item.url" icon="i-lucide-link" :label="t('admin.media.detail.copyUrl')" color="neutral" variant="outline" @click="copyUrl" />
      <UButton v-if="canDelete && !item.deleted_at" icon="i-lucide-trash-2" :label="t('common.delete')" color="error" variant="outline" data-testid="detail-delete" @click="deleting = true" />
    </section>

    <div v-if="dirty && canWrite" class="sticky bottom-0 z-10 -mx-4 flex items-center justify-end gap-2 border-t border-default bg-default px-4 py-3" data-testid="detail-savebar">
      <span class="me-auto text-small text-muted">{{ t('admin.media.detail.unsaved') }}</span>
      <UButton color="neutral" variant="ghost" :label="t('common.cancel')" @click="fill(detail)" />
      <UButton :label="t('common.save')" :loading="saving" data-testid="detail-save" @click="save" />
    </div>

    <MzMediaDeleteDialog v-model:open="deleting" :items="[item]" @done="emit('deleted')" />
  </div>
  <div v-else class="flex justify-center p-8"><UIcon name="i-lucide-loader-circle" class="size-6 animate-spin" /></div>
</template>
