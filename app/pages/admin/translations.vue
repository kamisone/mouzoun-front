<script setup lang="ts">
import type { TranslationRow, TranslationState } from '~/utils/i18n-admin-api'
import { TRANSLATION_GROUPS, editorLink } from '~/utils/i18n-admin-api'
import { apiError } from '~/utils/catalog-admin-api'

/**
 * Admin › Traductions: what is translated and published in each language.
 * - the matrix: per type and language, "publiés / complets / total" of the entities live in the
 *   default language (drafts apart);
 * - the list of what is left (missing, incomplete, complete but not published, "fr modifié",
 *   identical to the default text), filtered in the URL, each row opening the editor on the
 *   right language with the first missing field focused;
 * - "Publier tous les complets" for one language and one type, and the CSV export.
 * Everything comes from the API's `completeness()`, the rule the editors and the publish actions use.
 */
definePageMeta({ layout: 'admin', middleware: 'admin-auth', i18n: false, title: 'admin.i18n.translationsTitle' })

const { t } = useI18n()
const api = useAdminApi()
const toast = useToast()
const route = useRoute()
const router = useRouter()
const { user } = useAuth()
const { dateTime } = useDate()

const STATES: TranslationState[] = ['missing', 'incomplete', 'complete_unpublished', 'source_changed', 'identical']
const q = computed(() => ({
  locale: typeof route.query.locale === 'string' ? route.query.locale : undefined,
  type: typeof route.query.type === 'string' ? route.query.type : undefined,
  state: typeof route.query.state === 'string' ? route.query.state : undefined,
  live: route.query.live === 'true' ? true : route.query.live === 'false' ? false : undefined,
  q: typeof route.query.q === 'string' ? route.query.q : undefined,
  sort: typeof route.query.sort === 'string' ? route.query.sort : 'name',
  page: Number(route.query.page ?? 1) || 1,
  per_page: 50,
}))
function setQuery(patch: Record<string, string | number | boolean | undefined>) {
  const next: Record<string, string> = {}
  for (const [k, v] of Object.entries({ ...route.query, page: undefined, ...patch })) {
    if (v !== undefined && v !== '' && v !== null) next[k] = String(v)
  }
  router.replace({ query: next })
}

const { data: summary, refresh: refreshSummary } = await useAsyncData('admin-translations-summary', () => api.i18n.translations.summary())
const { data: list, refresh: refreshList, status } = await useAsyncData('admin-translations-missing', () => api.i18n.translations.missing(q.value), { watch: [q] })
const locales = computed(() => summary.value?.data.locales ?? [])
const groups = computed(() => summary.value?.data.groups ?? [])
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0)

const search = ref(q.value.q ?? '')
watchDebounced(search, v => setQuery({ q: v || undefined }), { debounce: 300 })

// `all`: no filter (a select item cannot have an empty value).
const localeItems = computed(() => [{ label: t('admin.i18n.allLanguages'), value: 'all' }, ...locales.value.map(l => ({ label: l.native_name, value: l.code }))])
const typeItems = computed(() => [{ label: t('admin.i18n.allTypes'), value: 'all' }, ...TRANSLATION_GROUPS.map(g => ({ label: t(`admin.i18n.groups.${g}`), value: g }))])
const stateItems = computed(() => [{ label: t('admin.i18n.allStates'), value: 'all' }, ...STATES.map(s => ({ label: t(`admin.i18n.states.${s}`), value: s }))])
const stateColor = (s: TranslationState) => (s === 'missing' || s === 'incomplete' ? 'error' : s === 'complete_unpublished' ? 'info' : 'warning')
const firstFocus = (r: TranslationRow) => r.missing[0]?.path

// ---- Bulk publication -------------------------------------------------------------------------
const canBulk = computed(() => !!q.value.locale && !!q.value.type && locales.value.find(l => l.code === q.value.locale)?.strict)
const bulk = ref<TranslationRow[] | null>(null)
const busy = ref(false)
async function openBulk() {
  const out = await api.i18n.translations.missing({ locale: q.value.locale, type: q.value.type, state: 'complete_unpublished', live: true, per_page: 200 })
  bulk.value = out.data
}
async function publishBulk() {
  if (!bulk.value || !q.value.locale || !q.value.type) return
  busy.value = true
  try {
    const out = await api.i18n.translations.publishComplete({ locale: q.value.locale, type: q.value.type, ids: bulk.value.map(r => r.id) })
    toast.add({ title: t('admin.i18n.bulkDone', { n: out.published.length }), description: out.failed.map(f => `${f.name}: ${f.error}`).join('\n') || undefined, color: out.failed.length ? 'warning' : 'success' })
    bulk.value = null
    await Promise.all([refreshSummary(), refreshList()])
  }
  catch (e) {
    toast.add({ title: t(`admin.i18n.errors.${apiError(e).code ?? 'generic'}`), color: 'error' })
  }
  finally {
    busy.value = false
  }
}

// ---- CSV ------------------------------------------------------------------------------------------
async function exportCsv() {
  const params = new URLSearchParams(Object.entries({ ...q.value, page: undefined, per_page: undefined }).filter(([, v]) => v !== undefined).map(([k, v]) => [k, String(v)]))
  const res = await fetch(api.url(`/translations/missing?${params}`), { credentials: 'include', headers: { Accept: 'text/csv' } })
  if (!res.ok) {
    toast.add({ title: t('admin.i18n.errors.generic'), color: 'error' })
    return
  }
  const blob = await res.blob()
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = `traductions${q.value.locale ? `-${q.value.locale}` : ''}.csv`
  a.click()
  URL.revokeObjectURL(a.href)
}
const canRead = computed(() => user.value?.permissions.includes('content.read') ?? false)
</script>

<template>
  <div class="flex flex-col gap-6">
    <MzPageHeader :title="t('admin.i18n.translationsTitle')" :description="t('admin.i18n.translationsIntro')">
      <template #actions>
        <UButton :label="t('admin.i18n.exportCsv')" icon="i-lucide-download" color="neutral" variant="outline" :disabled="!canRead" data-testid="export-csv" @click="exportCsv" />
      </template>
    </MzPageHeader>

    <!-- Matrix -->
    <div class="overflow-x-auto rounded-md border border-default">
      <table class="w-full text-small" data-testid="translations-matrix">
        <thead class="bg-muted text-caption text-muted">
          <tr>
            <th class="p-2 text-start">{{ t('admin.i18n.columns.type') }}</th>
            <th v-for="l in locales" :key="l.code" class="p-2 text-start">
              <span :lang="l.code">{{ l.native_name }}</span>
              <UBadge v-if="!l.is_public" :label="t('admin.i18n.notPublic')" size="xs" color="neutral" variant="outline" class="ms-1" />
            </th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="g in groups" :key="g.group" class="border-t border-default">
            <th class="p-2 text-start font-medium">{{ t(`admin.i18n.groups.${g.group}`) }}</th>
            <td v-for="l in locales" :key="l.code" class="p-2">
              <button
                v-if="g.locales[l.code]?.total || g.locales[l.code]?.drafts"
                type="button"
                class="flex w-full flex-col gap-1 text-start hover:opacity-80"
                :data-testid="`cell-${g.group}-${l.code}`"
                @click="setQuery({ locale: l.code, type: g.group })"
              >
                <span>{{ g.locales[l.code]!.published }} / {{ g.locales[l.code]!.complete }} / {{ g.locales[l.code]!.total }}</span>
                <UProgress :model-value="pct(g.locales[l.code]!.published, g.locales[l.code]!.total)" size="xs" />
                <span v-if="g.locales[l.code]!.drafts" class="text-caption text-muted">{{ t('admin.i18n.drafts', { n: g.locales[l.code]!.drafts }, g.locales[l.code]!.drafts) }}</span>
              </button>
              <span v-else class="text-muted">—</span>
            </td>
          </tr>
        </tbody>
      </table>
      <p class="p-2 text-caption text-muted">{{ t('admin.i18n.matrixLegend') }}</p>
    </div>

    <!-- List -->
    <section class="flex flex-col gap-3">
      <div class="flex flex-wrap items-end gap-2">
        <USelect :model-value="q.locale ?? 'all'" :items="localeItems" class="w-40" :aria-label="t('admin.i18n.columns.language')" @update:model-value="v => setQuery({ locale: v === 'all' ? undefined : String(v) })" />
        <USelect :model-value="q.type ?? 'all'" :items="typeItems" class="w-48" :aria-label="t('admin.i18n.columns.type')" @update:model-value="v => setQuery({ type: v === 'all' ? undefined : String(v) })" />
        <USelect :model-value="q.state ?? 'all'" :items="stateItems" class="w-56" :aria-label="t('admin.i18n.columns.state')" @update:model-value="v => setQuery({ state: v === 'all' ? undefined : String(v) })" />
        <UCheckbox :model-value="q.live === true" :label="t('admin.i18n.liveOnly')" @update:model-value="v => setQuery({ live: v ? true : undefined })" />
        <UInput v-model="search" icon="i-lucide-search" :placeholder="t('common.search')" class="w-56" :aria-label="t('common.search')" />
        <USelect :model-value="q.sort" :items="['name', 'updated', 'state', 'missing'].map(s => ({ label: t(`admin.i18n.sorts.${s}`), value: s }))" class="w-44" :aria-label="t('admin.i18n.sort')" @update:model-value="v => setQuery({ sort: String(v) })" />
        <UButton v-if="canBulk" :label="t('admin.i18n.publishAllComplete')" icon="i-lucide-send" class="ms-auto" data-testid="bulk-publish" @click="openBulk" />
      </div>

      <div class="overflow-x-auto rounded-md border border-default">
        <table class="w-full text-small" data-testid="translations-list">
          <thead class="bg-muted text-caption text-muted">
            <tr>
              <th class="p-2 text-start">{{ t('admin.i18n.columns.type') }}</th>
              <th class="p-2 text-start">{{ t('admin.i18n.columns.name') }}</th>
              <th class="p-2 text-start">{{ t('admin.i18n.columns.language') }}</th>
              <th class="p-2 text-start">{{ t('admin.i18n.columns.state') }}</th>
              <th class="p-2 text-start">{{ t('admin.i18n.columns.missing') }}</th>
              <th class="p-2 text-start">{{ t('admin.i18n.columns.updated') }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="r in list?.data ?? []" :key="`${r.id}-${r.locale}`" class="border-t border-default align-top" :data-testid="`row-${r.id}-${r.locale}`">
              <td class="p-2 text-muted">{{ t(`admin.i18n.groups.${r.group}`) }}</td>
              <td class="p-2">
                <ULink :to="editorLink(r, r.locale, firstFocus(r))" class="font-medium underline-offset-2 hover:underline">{{ r.name || '—' }}</ULink>
                <UBadge v-if="!r.live" :label="t('admin.i18n.draft')" size="xs" color="neutral" variant="outline" class="ms-1" />
              </td>
              <td class="p-2 uppercase">{{ r.locale }}</td>
              <td class="p-2">
                <UBadge :label="r.state === 'incomplete' ? t('admin.i18n.states.incompleteN', { n: r.missing.length }, r.missing.length) : t(`admin.i18n.states.${r.state}`)" :color="stateColor(r.state)" variant="soft" size="sm" />
              </td>
              <td class="p-2 text-caption text-muted">
                {{ (r.state === 'identical' ? r.identical : r.missing).slice(0, 4).map(m => m.label).join(', ') }}<template v-if="(r.state === 'identical' ? r.identical : r.missing).length > 4"> …</template>
              </td>
              <td class="p-2 text-caption text-muted">{{ dateTime(r.updated_at) }}</td>
            </tr>
            <tr v-if="status !== 'pending' && !(list?.data.length)">
              <td colspan="6" class="p-6 text-center text-muted">{{ t('admin.i18n.nothingLeft') }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <UPagination v-if="(list?.total ?? 0) > q.per_page" :page="q.page" :total="list?.total ?? 0" :items-per-page="q.per_page" @update:page="p => setQuery({ ...route.query, page: p })" />
    </section>

    <UModal :open="!!bulk" :title="t('admin.i18n.bulkTitle', { n: bulk?.length ?? 0 })" @update:open="v => { if (!v) bulk = null }">
      <template #body>
        <p v-if="!bulk?.length" class="text-muted">{{ t('admin.i18n.bulkNone') }}</p>
        <ul v-else class="list-disc ps-6 text-small" data-testid="bulk-list">
          <li v-for="r in bulk" :key="r.id">{{ r.name }}</li>
        </ul>
      </template>
      <template #footer>
        <div class="flex w-full justify-end gap-2">
          <UButton :label="t('common.cancel')" color="neutral" variant="ghost" @click="bulk = null" />
          <UButton :label="t('admin.i18n.publishAllComplete')" :disabled="!bulk?.length" :loading="busy" data-testid="bulk-confirm" @click="publishBulk" />
        </div>
      </template>
    </UModal>
  </div>
</template>
