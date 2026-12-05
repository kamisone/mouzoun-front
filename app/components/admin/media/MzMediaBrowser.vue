<script setup lang="ts">
import type { BrowseQuery, MediaFolder, MediaItem, MediaTag } from '~/utils/media-admin-api'
import { formatBytes, formatDuration } from '~/utils/media-admin-api'

/**
 * The library browser, shared by the Médiathèque (full layout) and the picker (compact): folder
 * tree, search and filters, sort, grid or list, keyset pages loaded while scrolling, and the
 * selection (click, Ctrl/Cmd-click, Shift-click ranges, "tout sélectionner", arrows, Space,
 * Enter to open, Delete to delete). The state lives in `state` (the page keeps it in the URL).
 */
export interface BrowserState {
  /** `all`, `recent`, `unfiled`, `unused`, `trash` or a folder id. */
  place: string
  q?: string
  kind?: string
  orientation?: '' | 'landscape' | 'portrait' | 'square'
  tag?: string
  missing_alt?: string
  used_in?: string
  licence?: '' | 'expired' | 'expiring'
  too_small?: boolean
  heavy?: boolean
  from?: string
  to?: string
  sort?: 'recent' | 'name' | 'size' | 'used'
  view?: 'grid' | 'list'
  density?: 'sm' | 'md' | 'lg'
}

const props = withDefaults(defineProps<{
  compact?: boolean
  /** Kinds that may be shown (the picker's `accept`). */
  kinds?: string[]
  multiple?: boolean
  excludeIds?: string[]
  canWrite?: boolean
  canDelete?: boolean
}>(), { compact: false, kinds: () => ['image', 'video', 'document'], multiple: true, excludeIds: () => [], canWrite: false, canDelete: false })
const state = defineModel<BrowserState>('state', { required: true })
const selected = defineModel<string[]>('selected', { default: () => [] })
const emit = defineEmits<{ 'open': [item: MediaItem], 'delete': [ids: string[]], 'loaded': [items: MediaItem[]] }>()
defineExpose({ reload, itemsById: (ids: string[]) => ids.map(id => items.value.find(i => i.id === id)).filter(Boolean) as MediaItem[] })

const { t, locale } = useI18n()
const api = useAdminApi()
const { codes: adminCodes } = useAdminLocales()

const items = ref<MediaItem[]>([])
const cursor = ref<string | null>(null)
const total = ref(0)
const loading = ref(false)
const folders = ref<MediaFolder[]>([])
const counts = ref<{ all: number, unfiled: number, trash: number }>()
const retention = ref(30)
const tag = ref<MediaTag[]>([])
const anchor = ref<number | null>(null)
const focusIndex = ref(0)
const grid = useTemplateRef<HTMLElement>('grid')
const sentinel = useTemplateRef<HTMLElement>('sentinel')

const query = computed<BrowseQuery>(() => {
  const s = state.value
  const kinds = s.kind ? [s.kind] : props.kinds
  return {
    q: s.q || undefined,
    kind: kinds.join(','),
    folder: s.place === 'unfiled' ? 'none' : ['all', 'recent', 'unused', 'trash'].includes(s.place) ? undefined : s.place,
    trash: s.place === 'trash',
    unused: s.place === 'unused',
    used_in: s.used_in || undefined,
    orientation: s.orientation || undefined,
    tag: s.tag || undefined,
    missing_alt: s.missing_alt || undefined,
    licence: s.licence || undefined,
    too_small: s.too_small,
    heavy: s.heavy,
    from: s.from || undefined,
    to: s.to || undefined,
    sort: s.place === 'recent' ? 'recent' : s.sort,
    exclude: props.excludeIds.length ? props.excludeIds.join(',') : undefined,
    limit: 60,
  }
})

async function loadFolders() {
  const r = await api.library.folders()
  folders.value = r.data
  counts.value = r.counts
  retention.value = r.trash_retention_days
}

async function reload() {
  loading.value = true
  try {
    const page = await api.library.browse(query.value)
    items.value = page.data
    cursor.value = page.next_cursor
    total.value = page.total
    emit('loaded', page.data)
  }
  finally {
    loading.value = false
  }
  loadFolders()
}

async function more() {
  if (!cursor.value || loading.value) return
  loading.value = true
  try {
    const page = await api.library.browse({ ...query.value, cursor: cursor.value })
    items.value.push(...page.data)
    cursor.value = page.next_cursor
    emit('loaded', page.data)
  }
  finally {
    loading.value = false
  }
}

const debouncedReload = useDebounceFn(reload, 250)
watch(query, debouncedReload, { deep: true })
onMounted(reload)
useIntersectionObserver(sentinel, ([entry]) => {
  if (entry?.isIntersecting) more()
})
watch(tag, v => (state.value = { ...state.value, tag: v[0]?.id }))

// ---- Selection ----
function click(e: MouseEvent | KeyboardEvent, index: number) {
  const item = items.value[index]
  if (!item) return
  focusIndex.value = index
  if (!props.multiple) {
    selected.value = [item.id]
    anchor.value = index
    return
  }
  if (e.shiftKey && anchor.value !== null) {
    const [a, b] = [Math.min(anchor.value, index), Math.max(anchor.value, index)]
    const range = items.value.slice(a, b + 1).map(i => i.id)
    selected.value = [...new Set([...selected.value, ...range])]
    return
  }
  if (e.ctrlKey || e.metaKey || e.type === 'keydown') {
    selected.value = selected.value.includes(item.id) ? selected.value.filter(id => id !== item.id) : [...selected.value, item.id]
  }
  else {
    selected.value = selected.value.length === 1 && selected.value[0] === item.id ? [] : [item.id]
  }
  anchor.value = index
}
/** The list's checkbox: adds or removes one file. */
function toggle(index: number) {
  const id = items.value[index]?.id
  if (!id) return
  selected.value = selected.value.includes(id) ? selected.value.filter(x => x !== id) : [...selected.value, id]
  anchor.value = index
}
const allOnPage = computed(() => items.value.length > 0 && items.value.every(i => selected.value.includes(i.id)))
function toggleAll() {
  selected.value = allOnPage.value ? [] : items.value.map(i => i.id)
}

function columns(): number {
  if (!grid.value || state.value.view === 'list') return 1
  return getComputedStyle(grid.value).gridTemplateColumns.split(' ').filter(Boolean).length || 1
}
function focusTile(index: number) {
  focusIndex.value = Math.max(0, Math.min(items.value.length - 1, index))
  nextTick(() => grid.value?.querySelector<HTMLElement>(`[data-index="${focusIndex.value}"]`)?.focus())
}
function keydown(e: KeyboardEvent, index: number) {
  const rtl = document.documentElement.dir === 'rtl'
  const cols = columns()
  const moves: Record<string, number> = {
    ArrowRight: rtl ? -1 : 1, ArrowLeft: rtl ? 1 : -1, ArrowDown: cols, ArrowUp: -cols, Home: -index, End: items.value.length,
  }
  if (e.key in moves) {
    e.preventDefault()
    focusTile(index + moves[e.key]!)
  }
  else if (e.key === ' ') {
    e.preventDefault()
    click(e, index)
  }
  else if (e.key === 'Enter') {
    e.preventDefault()
    const item = items.value[index]
    if (item) emit('open', item)
  }
  else if ((e.key === 'Delete' || e.key === 'Backspace') && props.canDelete) {
    e.preventDefault()
    emit('delete', selected.value.length ? selected.value : [items.value[index]!.id])
  }
}
function dragStart(e: DragEvent, item: MediaItem) {
  const ids = selected.value.includes(item.id) ? selected.value : [item.id]
  e.dataTransfer?.setData('application/x-mz-media', ids.join(','))
  if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move'
}
async function dropFiles(ids: string[], folderId: string | null) {
  await api.library.bulk(ids, { action: 'move', folder_id: folderId })
  reload()
}

// ---- Filters ----
const activeLocales = computed(() => adminCodes.value)
const kindItems = computed(() => [
  { label: t('admin.media.filters.allKinds'), value: 'all' },
  ...props.kinds.map(k => ({ label: t(`admin.media.kinds.${k}`), value: k })),
])
const orientationItems = computed(() => [
  { label: t('admin.media.filters.anyOrientation'), value: 'any' },
  ...(['landscape', 'portrait', 'square'] as const).map(o => ({ label: t(`admin.media.orientation.${o}`), value: o })),
])
const altItems = computed(() => [
  { label: t('admin.media.filters.altAny'), value: 'none' },
  { label: t('admin.media.filters.altMissingAny'), value: 'any' },
  ...activeLocales.value.map(code => ({ label: t('admin.media.filters.altMissingIn', { locale: code.toUpperCase() }), value: code })),
])
const usageItems = computed(() => [
  { label: t('admin.media.filters.anyUse'), value: 'any' },
  ...['product', 'page', 'page_section', 'category', 'place', 'setting'].map(v => ({ label: t(`admin.media.usedIn.${v}`), value: v })),
])
const licenceItems = computed(() => [
  { label: t('admin.media.filters.anyLicence'), value: 'any' },
  { label: t('admin.media.filters.licenceExpired'), value: 'expired' },
  { label: t('admin.media.filters.licenceExpiring'), value: 'expiring' },
])
const sortItems = computed(() => (['recent', 'name', 'size', 'used'] as const).map(s => ({ label: t(`admin.media.sort.${s}`), value: s as string })))
const sel = (key: keyof BrowserState, empty: string) => computed({
  get: () => (state.value[key] as string | undefined) || empty,
  set: (v: string) => (state.value = { ...state.value, [key]: v === empty ? undefined : v }),
})
const kindModel = sel('kind', 'all')
const orientationModel = sel('orientation', 'any')
const altModel = sel('missing_alt', 'none')
const usageModel = sel('used_in', 'any')
const licenceModel = sel('licence', 'any')
const sortModel = sel('sort', 'recent')
const search = computed({ get: () => state.value.q ?? '', set: (q: string) => (state.value = { ...state.value, q: q || undefined }) })
const filtersOpen = ref(false)
const activeFilters = computed(() => ['kind', 'orientation', 'tag', 'missing_alt', 'used_in', 'licence', 'too_small', 'heavy', 'from', 'to'].filter(k => state.value[k as keyof BrowserState]).length)
function clearFilters() {
  const { place, view, density, sort } = state.value
  state.value = { place, view, density, sort }
  tag.value = []
}
const density = computed(() => state.value.density ?? 'md')
const gridClass = computed(() => ({
  sm: 'grid-cols-[repeat(auto-fill,minmax(6.5rem,1fr))]',
  md: 'grid-cols-[repeat(auto-fill,minmax(9rem,1fr))]',
  lg: 'grid-cols-[repeat(auto-fill,minmax(13rem,1fr))]',
}[density.value]))

function badges(item: MediaItem) {
  const out: { label: string, color: 'neutral' | 'warning' | 'error' | 'info' }[] = []
  if (item.deleted_at) {
    const left = Math.max(0, retention.value - Math.floor((Date.now() - new Date(item.deleted_at).getTime()) / 86_400_000))
    out.push({ label: t('admin.media.badges.daysLeft', { n: left }), color: 'error' })
    return out
  }
  if (item.kind === 'video' && item.duration_seconds) out.push({ label: formatDuration(item.duration_seconds), color: 'neutral' })
  if (item.kind === 'document' && item.page_count) out.push({ label: t('admin.media.pages', { n: item.page_count }), color: 'neutral' })
  if (item.kind === 'image' && !item.is_decorative && !item.alt_locales.includes('fr') && item.status === 'ready') out.push({ label: t('admin.media.badges.noAlt'), color: 'warning' })
  if (item.usage_count === 0 && item.status === 'ready' && !item.deleted_at && !props.compact) out.push({ label: t('admin.media.badges.unused'), color: 'info' })
  return out
}
const dateFmt = computed(() => new Intl.DateTimeFormat(locale.value, { dateStyle: 'medium' }))
</script>

<template>
  <div class="flex min-h-0 flex-1 gap-4" :class="props.compact ? 'flex-col sm:flex-row' : 'flex-col lg:flex-row'">
    <aside class="shrink-0" :class="props.compact ? 'sm:w-48' : 'lg:w-60'">
      <MzFolderTree
        :folders="folders"
        :counts="counts"
        :selected="state.place"
        :compact="props.compact"
        :can-write="props.canWrite"
        @select="place => (state = { ...state, place })"
        @changed="reload"
        @drop-files="dropFiles"
      />
    </aside>

    <section class="flex min-w-0 flex-1 flex-col gap-3" :aria-label="t('admin.media.files')">
      <div class="flex flex-wrap items-center gap-2" data-testid="media-toolbar">
        <UInput v-model="search" icon="i-lucide-search" :placeholder="t('admin.media.search')" :aria-label="t('admin.media.search')" class="min-w-48 flex-1" data-testid="media-search" />
        <USelect v-model="sortModel" :items="sortItems" :aria-label="t('admin.media.sort.label')" class="w-40" data-testid="media-sort" />
        <UButton :label="t('admin.media.filters.button')" icon="i-lucide-sliders-horizontal" color="neutral" variant="outline" :aria-expanded="filtersOpen" data-testid="media-filters-toggle" @click="filtersOpen = !filtersOpen">
          <template v-if="activeFilters" #trailing>
            <UBadge :label="String(activeFilters)" size="sm" />
          </template>
        </UButton>
        <div v-if="!props.compact" class="flex items-center gap-1">
          <UButton icon="i-lucide-layout-grid" color="neutral" :variant="state.view !== 'list' ? 'soft' : 'ghost'" :aria-label="t('admin.media.view.grid')" :aria-pressed="state.view !== 'list'" data-testid="view-grid" @click="state = { ...state, view: 'grid' }" />
          <UButton icon="i-lucide-list" color="neutral" :variant="state.view === 'list' ? 'soft' : 'ghost'" :aria-label="t('admin.media.view.list')" :aria-pressed="state.view === 'list'" data-testid="view-list" @click="state = { ...state, view: 'list' }" />
          <USelect
            v-if="state.view !== 'list'"
            :model-value="density"
            :items="[{ label: t('admin.media.density.sm'), value: 'sm' }, { label: t('admin.media.density.md'), value: 'md' }, { label: t('admin.media.density.lg'), value: 'lg' }]"
            :aria-label="t('admin.media.density.label')"
            class="w-28"
            @update:model-value="v => (state = { ...state, density: v as 'sm' | 'md' | 'lg' })"
          />
        </div>
      </div>

      <div v-if="filtersOpen" class="grid grid-cols-1 gap-2 rounded-xs border border-default p-3 sm:grid-cols-2 xl:grid-cols-4" data-testid="media-filters">
        <UFormField :label="t('admin.media.filters.kind')"><USelect v-model="kindModel" :items="kindItems" class="w-full" data-testid="filter-kind" /></UFormField>
        <UFormField :label="t('admin.media.filters.orientation')"><USelect v-model="orientationModel" :items="orientationItems" class="w-full" /></UFormField>
        <UFormField :label="t('admin.media.filters.alt')"><USelect v-model="altModel" :items="altItems" class="w-full" data-testid="filter-alt" /></UFormField>
        <UFormField :label="t('admin.media.filters.usage')"><USelect v-model="usageModel" :items="usageItems" class="w-full" /></UFormField>
        <UFormField :label="t('admin.media.filters.tag')"><MzTagInput v-model="tag" /></UFormField>
        <UFormField :label="t('admin.media.filters.licence')"><USelect v-model="licenceModel" :items="licenceItems" class="w-full" /></UFormField>
        <UFormField :label="t('admin.media.filters.from')"><UInput type="date" :model-value="state.from ?? ''" class="w-full" @update:model-value="v => (state = { ...state, from: String(v) || undefined })" /></UFormField>
        <UFormField :label="t('admin.media.filters.to')"><UInput type="date" :model-value="state.to ?? ''" class="w-full" @update:model-value="v => (state = { ...state, to: String(v) || undefined })" /></UFormField>
        <UCheckbox :model-value="!!state.too_small" :label="t('admin.media.filters.tooSmall')" @update:model-value="v => (state = { ...state, too_small: !!v || undefined })" />
        <UCheckbox :model-value="!!state.heavy" :label="t('admin.media.filters.heavy')" @update:model-value="v => (state = { ...state, heavy: !!v || undefined })" />
        <div class="flex items-end sm:col-span-2 xl:col-span-2">
          <UButton :label="t('admin.media.filters.clear')" color="neutral" variant="ghost" icon="i-lucide-x" @click="clearFilters" />
        </div>
      </div>

      <div class="flex items-center gap-3 text-small text-muted">
        <UCheckbox v-if="props.multiple" :model-value="allOnPage" :label="t('admin.media.selectAll')" data-testid="select-all" @update:model-value="toggleAll" />
        <span aria-live="polite">{{ t('admin.media.count', { n: total }) }}</span>
        <span v-if="selected.length" data-testid="selection-count">· {{ t('admin.media.selectedCount', { n: selected.length }) }}</span>
      </div>

      <!-- Grid -->
      <ul
        v-if="state.view !== 'list'"
        ref="grid"
        class="grid gap-3"
        :class="gridClass"
        role="listbox"
        :aria-multiselectable="props.multiple"
        :aria-label="t('admin.media.files')"
        data-testid="media-grid"
      >
        <li
          v-for="(item, i) in items"
          :key="item.id"
          role="option"
          :aria-selected="selected.includes(item.id)"
          :data-index="i"
          :tabindex="i === focusIndex ? 0 : -1"
          :draggable="props.canWrite"
          class="group relative flex cursor-pointer flex-col gap-1 rounded-xs p-1 outline-none focus-visible:ring-2 focus-visible:ring-primary"
          :class="selected.includes(item.id) && 'bg-elevated ring-2 ring-primary'"
          :data-testid="`media-tile-${item.original_filename}`"
          @click="click($event, i)"
          @dblclick="emit('open', item)"
          @keydown="keydown($event, i)"
          @dragstart="dragStart($event, item)"
        >
          <div class="relative aspect-square overflow-hidden rounded-xs bg-muted" :style="{ backgroundColor: item.dominant_color ?? undefined }">
            <img v-if="item.thumb_url" :src="item.thumb_url" alt="" loading="lazy" class="size-full object-cover">
            <div v-else class="flex size-full items-center justify-center">
              <UIcon :name="item.kind === 'video' ? 'i-lucide-film' : item.kind === 'document' ? 'i-lucide-file-text' : 'i-lucide-image'" class="size-8 text-muted" aria-hidden="true" />
            </div>
            <div v-if="item.status === 'processing' || item.status === 'uploading'" class="absolute inset-0 flex items-center justify-center bg-default/70" data-testid="tile-processing">
              <UIcon name="i-lucide-loader-circle" class="size-6 animate-spin" :aria-label="t('admin.media.processing')" />
            </div>
            <div v-else-if="item.status === 'failed'" class="absolute inset-0 flex items-center justify-center bg-error/20" :title="item.processing_error ?? ''">
              <UIcon name="i-lucide-triangle-alert" class="size-6 text-error" :aria-label="t('admin.media.failed')" />
            </div>
            <div class="absolute inset-x-1 bottom-1 flex flex-wrap gap-1">
              <UBadge v-for="b in badges(item)" :key="b.label" :label="b.label" :color="b.color" size="sm" variant="solid" />
            </div>
            <UIcon v-if="selected.includes(item.id)" name="i-lucide-circle-check" class="absolute end-1 top-1 size-5 text-primary" aria-hidden="true" />
          </div>
          <span class="truncate text-caption">{{ item.original_filename }}</span>
        </li>
      </ul>

      <!-- List -->
      <div v-else class="overflow-x-auto">
        <table class="w-full text-small" data-testid="media-list">
          <thead class="text-start text-caption text-muted">
            <tr>
              <th class="w-8 p-2"><span class="sr-only">{{ t('admin.media.list.select') }}</span></th>
              <th class="p-2 text-start">{{ t('admin.media.list.name') }}</th>
              <th class="p-2 text-start">{{ t('admin.media.list.type') }}</th>
              <th class="p-2 text-start">{{ t('admin.media.list.dimensions') }}</th>
              <th class="p-2 text-start">{{ t('admin.media.list.size') }}</th>
              <th class="p-2 text-start">{{ t('admin.media.list.folder') }}</th>
              <th class="p-2 text-start">{{ t('admin.media.list.uses') }}</th>
              <th class="p-2 text-start">{{ t('admin.media.list.alt') }}</th>
              <th class="p-2 text-start">{{ t('admin.media.list.uploaded') }}</th>
            </tr>
          </thead>
          <tbody ref="grid">
            <tr
              v-for="(item, i) in items"
              :key="item.id"
              :data-index="i"
              :tabindex="i === focusIndex ? 0 : -1"
              :aria-selected="selected.includes(item.id)"
              :draggable="props.canWrite"
              class="cursor-pointer border-t border-default outline-none focus-visible:ring-2 focus-visible:ring-primary"
              :class="selected.includes(item.id) && 'bg-elevated'"
              @click="click($event, i)"
              @dblclick="emit('open', item)"
              @keydown="keydown($event, i)"
              @dragstart="dragStart($event, item)"
            >
              <td class="p-2"><UCheckbox :model-value="selected.includes(item.id)" :aria-label="item.original_filename" @click.stop="toggle(i)" /></td>
              <td class="p-2">
                <div class="flex items-center gap-2">
                  <img v-if="item.thumb_url" :src="item.thumb_url" alt="" class="size-10 rounded-xs object-cover" loading="lazy">
                  <span class="truncate">{{ item.original_filename }}</span>
                </div>
              </td>
              <td class="p-2">{{ t(`admin.media.kinds.${item.kind}`) }}</td>
              <td class="p-2" dir="ltr">{{ item.width && item.height ? `${item.width} × ${item.height}` : '—' }}</td>
              <td class="p-2">{{ formatBytes(item.size_bytes, locale) }}</td>
              <td class="p-2">{{ folders.find(f => f.id === item.folder_id)?.name ?? '—' }}</td>
              <td class="p-2">{{ item.usage_count }}</td>
              <td class="p-2">
                <span class="flex gap-1">
                  <UBadge v-for="code in activeLocales" :key="code" :label="code.toUpperCase()" size="sm" :color="item.alt_locales.includes(code) || item.is_decorative ? 'success' : 'neutral'" :variant="item.alt_locales.includes(code) ? 'subtle' : 'outline'" />
                </span>
              </td>
              <td class="p-2 text-muted">{{ item.uploaded_by ?? '—' }} · {{ dateFmt.format(new Date(item.created_at)) }}</td>
            </tr>
          </tbody>
        </table>
      </div>

      <MzEmptyState v-if="!loading && !items.length" icon="i-lucide-image-off" :title="t('admin.media.empty')" />
      <div ref="sentinel" class="h-4" aria-hidden="true" />
      <UButton v-if="cursor" :label="t('admin.media.loadMore')" color="neutral" variant="ghost" class="self-center" :loading="loading" @click="more" />
    </section>
  </div>
</template>
