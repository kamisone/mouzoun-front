<script setup lang="ts">
import type { TableColumn } from '@nuxt/ui'
import type { AdminReport, AdminReviewRow, RejectionReason, ReviewTab } from '~/utils/reviews-admin-api'
import { apiErrorCode } from '~/composables/useBookingApi'

/**
 * Avis clients: the moderation queue (À modérer, oldest first), Publiés, Rejetés, Signalés and
 * Tous, with filters kept in the URL; the review opens in a side panel (`?review=<id>`). Bulk:
 * publish, reject (one reason), feature. Staff never edit what guests wrote.
 */
definePageMeta({ layout: 'admin', middleware: 'admin-auth', i18n: false, title: 'admin.reviews.title' })

const { t, te } = useI18n()
const route = useRoute()
const router = useRouter()
const toast = useToast()
const admin = useAdminApi()
const { date } = useDate()

const TABS: ReviewTab[] = ['pending', 'approved', 'rejected', 'reported', 'all']
const first = (v: unknown) => (Array.isArray(v) ? v[0] : v) as string | undefined
const filters = computed(() => ({
  tab: (TABS.includes(first(route.query.tab) as ReviewTab) ? first(route.query.tab) : 'pending') as ReviewTab,
  rating: first(route.query.rating),
  subject: first(route.query.subject),
  lang: first(route.query.lang),
  photos: first(route.query.photos) === 'true' ? true : undefined,
  reply: first(route.query.reply),
  source: first(route.query.source),
  from: first(route.query.from),
  to: first(route.query.to),
  q: first(route.query.q),
  page: Number(first(route.query.page) ?? 1),
}))
const isReports = computed(() => filters.value.tab === 'reported')
const reportStatus = computed(() => {
  const s = first(route.query.report_status)
  return s === 'any' ? 'all' : s ?? 'open'
})

const { data, pending, refresh } = await useAsyncData(
  () => `admin-reviews-${JSON.stringify(filters.value)}`,
  () => admin.reviews.list({ ...filters.value, tab: isReports.value ? 'all' : filters.value.tab }),
  { watch: [filters] },
)
const { data: reports, pending: reportsPending, refresh: refreshReports } = await useAsyncData(
  () => `admin-review-reports-${reportStatus.value}-${filters.value.page}`,
  () => (isReports.value ? admin.reviews.reports({ status: reportStatus.value, page: filters.value.page }) : Promise.resolve(null)),
  { watch: [isReports, reportStatus, () => filters.value.page] },
)
const counts = computed(() => data.value?.counts)

function set(patch: Record<string, string | number | boolean | undefined>) {
  const q: Record<string, string> = {}
  for (const [k, v] of Object.entries({ ...route.query, page: undefined, ...patch })) if (v !== undefined && v !== '' && v !== null && v !== 'all') q[k] = String(v)
  router.replace({ query: q })
}
const search = ref(filters.value.q ?? '')
watchDebounced(search, q => set({ q }), { debounce: 300 })

const tabCount = (tab: ReviewTab) => (counts.value ? (tab === 'all' ? counts.value.all : counts.value[tab]) : undefined)
const opt = (value: string, label: string) => ({ value, label })
const ratingItems = computed(() => [opt('all', t('admin.reviews.filters.anyRating')), opt('low', t('admin.reviews.filters.low')), ...[5, 4, 3, 2, 1].map(n => opt(String(n), t('admin.reviews.stars', { n })))])
const subjectItems = computed(() => [opt('all', t('admin.reviews.filters.anySubject')), opt('camp', t('admin.reviews.subject.camp')), opt('product', t('admin.reviews.subject.product'))])
const { codes: localeCodes } = useAdminLocales()
const langItems = computed(() => [opt('all', t('admin.reviews.filters.anyLang')), ...localeCodes.value.map(l => opt(l, l.toUpperCase()))])
const replyItems = computed(() => [opt('all', t('admin.reviews.filters.anyReply')), opt('with', t('admin.reviews.filters.withReply')), opt('without', t('admin.reviews.filters.withoutReply'))])
const sourceItems = computed(() => [opt('all', t('admin.reviews.filters.anySource')), opt('website', t('admin.reviews.filters.website')), opt('manual', t('admin.reviews.manual.label'))])
const reportItems = computed(() => ['open', 'dismissed', 'actioned', 'all'].map(s => opt(s, t(`admin.reviews.reports.status.${s}`))))

// ---- Selection and bulk ----
const selected = ref<string[]>([])
watch(filters, () => { selected.value = [] })
const rows = computed(() => data.value?.items ?? [])
const allSelected = computed(() => rows.value.length > 0 && rows.value.every(r => selected.value.includes(r.id)))
function toggleAll(on: boolean) {
  selected.value = on ? rows.value.map(r => r.id) : []
}
function toggle(id: string, on: boolean) {
  selected.value = on ? [...selected.value, id] : selected.value.filter(x => x !== id)
}
const bulkBusy = ref(false)
const bulkRejectOpen = ref(false)
async function bulk(action: 'publish' | 'reject' | 'feature', reason?: { reason: RejectionReason, note: string | null }) {
  bulkBusy.value = true
  try {
    const out = await admin.reviews.bulk({ ids: selected.value, action, rejection_reason: reason?.reason, rejection_note: reason?.note })
    toast.add({
      title: t('admin.reviews.bulk.done', { n: out.done.length }),
      description: out.skipped.length ? t('admin.reviews.bulk.skipped', { n: out.skipped.length }) : undefined,
      color: out.skipped.length ? 'warning' : 'success',
    })
    selected.value = []
    bulkRejectOpen.value = false
    await refreshAll()
  }
  catch (e) {
    toast.add({ title: t('admin.reviews.errors.generic'), description: apiErrorCode(e), color: 'error' })
  }
  finally {
    bulkBusy.value = false
  }
}

// ---- Detail ----
const detailId = computed(() => first(route.query.review) ?? null)
const detailOpen = computed({
  get: () => !!detailId.value,
  set: (v: boolean) => { if (!v) set({ review: undefined, page: filters.value.page > 1 ? filters.value.page : undefined }) },
})
function openReview(id: string) {
  router.replace({ query: { ...route.query, review: id } })
}
const counter = useState<number>('admin-review-badge-refresh', () => 0)
async function refreshAll() {
  counter.value++
  await Promise.all([refresh(), refreshReports()])
}

// ---- Reports ----
const reportBusy = ref<string | null>(null)
const actOn = ref<AdminReport | null>(null)
async function handleReport(rep: AdminReport, status: 'dismissed' | 'actioned', reason?: { reason: RejectionReason, note: string | null }) {
  reportBusy.value = rep.id
  try {
    await admin.reviews.handleReport(rep.id, { status, note: reason?.note ?? null, rejection_reason: reason?.reason })
    toast.add({ title: status === 'dismissed' ? t('admin.reviews.reports.dismissed') : t('admin.reviews.reports.actioned'), color: 'success' })
    actOn.value = null
    await refreshAll()
  }
  catch (e) {
    const key = `admin.reviews.errors.${apiErrorCode(e)}`
    toast.add({ title: te(key) ? t(key) : t('admin.reviews.errors.generic'), color: 'error' })
  }
  finally {
    reportBusy.value = null
  }
}

// ---- Alerts and manual reviews ----
const alerts = ref<boolean | null>(null)
onMounted(async () => {
  alerts.value = (await admin.reviews.alerts().catch(() => null))?.enabled ?? null
})
async function setAlerts(on: boolean) {
  const previous = alerts.value
  alerts.value = on
  try {
    await admin.reviews.setAlerts(on)
    toast.add({ title: on ? t('admin.reviews.alerts.on') : t('admin.reviews.alerts.off'), color: 'success' })
  }
  catch {
    alerts.value = previous
    toast.add({ title: t('admin.reviews.errors.generic'), color: 'error' })
  }
}
const manualOpen = ref(false)
async function created(id: string) {
  await refreshAll()
  openReview(id)
}

const statusColor = (s: string) => ({ pending: 'warning', approved: 'success', rejected: 'error', spam: 'neutral', archived: 'neutral' } as const)[s as 'pending'] ?? 'neutral'
const columns: TableColumn<AdminReviewRow>[] = [
  { id: 'select', header: '' },
  { accessorKey: 'rating', header: t('admin.reviews.columns.rating') },
  { accessorKey: 'excerpt', header: t('admin.reviews.columns.review') },
  { accessorKey: 'subject', header: t('admin.reviews.columns.subject') },
  { accessorKey: 'display_name', header: t('admin.reviews.columns.author') },
  { accessorKey: 'created_at', header: t('admin.reviews.columns.date') },
  { accessorKey: 'status', header: t('admin.reviews.columns.status') },
]
const reportColumns: TableColumn<AdminReport>[] = [
  { accessorKey: 'created_at', header: t('admin.reviews.columns.date') },
  { accessorKey: 'reason', header: t('admin.reviews.reports.reason') },
  { accessorKey: 'review', header: t('admin.reviews.columns.review') },
  { accessorKey: 'status', header: t('admin.reviews.columns.status') },
  { id: 'actions', header: '' },
]
</script>

<template>
  <div class="flex flex-col gap-4">
    <MzPageHeader :title="t('admin.reviews.title')" :description="t('admin.reviews.intro')">
      <template #actions>
        <USwitch v-if="alerts !== null" :model-value="alerts" :label="t('admin.reviews.alerts.label')" :description="t('admin.reviews.alerts.help')" @update:model-value="setAlerts" />
        <UButton to="/admin/reviews/requests" icon="i-lucide-send" color="neutral" variant="outline" :label="t('admin.reviews.requests.title')" />
        <UButton icon="i-lucide-plus" :label="t('admin.reviews.manual.add')" data-testid="manual-review-add" @click="manualOpen = true" />
      </template>
    </MzPageHeader>

    <div class="flex flex-wrap gap-1" role="tablist" :aria-label="t('admin.reviews.title')">
      <UButton
        v-for="tab in TABS"
        :key="tab"
        role="tab"
        :aria-selected="filters.tab === tab"
        size="sm"
        :color="filters.tab === tab ? 'primary' : 'neutral'"
        :variant="filters.tab === tab ? 'solid' : 'ghost'"
        :data-testid="`reviews-tab-${tab}`"
        @click="set({ tab: tab === 'pending' ? undefined : tab, report_status: undefined })"
      >
        {{ t(`admin.reviews.tabs.${tab}`) }}
        <UBadge v-if="tabCount(tab)" :label="String(tabCount(tab))" size="sm" :color="tab === 'pending' || tab === 'reported' ? 'warning' : 'neutral'" variant="soft" />
      </UButton>
    </div>

    <!-- Reports -->
    <template v-if="isReports">
      <div class="flex flex-wrap gap-2">
        <USelect :model-value="reportStatus" :items="reportItems" :aria-label="t('admin.reviews.columns.status')" class="w-44" @update:model-value="v => set({ report_status: v === 'open' ? undefined : v === 'all' ? 'any' : String(v) })" />
      </div>
      <UTable :data="reports?.items ?? []" :columns="reportColumns" :loading="reportsPending" class="rounded-md border border-default" data-testid="review-reports">
        <template #created_at-cell="{ row }">{{ date(row.original.created_at) }}</template>
        <template #reason-cell="{ row }">
          <div class="font-medium">{{ t(`reviews.report.reasons.${row.original.reason}`) }}</div>
          <div class="max-w-xs text-small whitespace-pre-line text-muted">{{ row.original.details }}</div>
        </template>
        <template #review-cell="{ row }">
          <button type="button" class="flex max-w-md flex-col items-start gap-1 text-start" @click="openReview(row.original.review_id)">
            <span class="flex items-center gap-2"><MzStars :value="row.original.review.rating" size="sm" /> <span class="font-medium">{{ row.original.review.display_name }}</span></span>
            <span class="line-clamp-2 text-small text-muted">{{ row.original.review.excerpt }}</span>
          </button>
        </template>
        <template #status-cell="{ row }">
          <UBadge :color="row.original.status === 'open' ? 'warning' : 'neutral'" variant="soft" :label="t(`admin.reviews.reports.status.${row.original.status}`)" />
          <div v-if="row.original.note" class="text-small text-muted">{{ row.original.note }}</div>
        </template>
        <template #actions-cell="{ row }">
          <div v-if="row.original.status === 'open'" class="flex justify-end gap-1">
            <UButton size="xs" color="neutral" variant="outline" :label="t('admin.reviews.reports.dismiss')" :loading="reportBusy === row.original.id" @click="handleReport(row.original, 'dismissed')" />
            <UButton size="xs" color="error" variant="soft" :label="t('admin.reviews.reports.act')" @click="actOn = row.original" />
          </div>
        </template>
      </UTable>
      <UPagination v-if="(reports?.total ?? 0) > 25" :page="filters.page" :total="reports?.total ?? 0" :items-per-page="25" @update:page="p => set({ page: p })" />
    </template>

    <!-- Reviews -->
    <template v-else>
      <div class="flex flex-wrap gap-2">
        <UInput v-model="search" icon="i-lucide-search" :placeholder="t('admin.reviews.filters.search')" :aria-label="t('admin.reviews.filters.search')" class="w-64" />
        <USelect :model-value="filters.rating ?? 'all'" :items="ratingItems" :aria-label="t('admin.reviews.columns.rating')" class="w-36" @update:model-value="v => set({ rating: String(v) })" />
        <USelect :model-value="filters.subject ?? 'all'" :items="subjectItems" :aria-label="t('admin.reviews.columns.subject')" class="w-40" @update:model-value="v => set({ subject: String(v) })" />
        <USelect :model-value="filters.lang ?? 'all'" :items="langItems" :aria-label="t('admin.reviews.filters.lang')" class="w-32" @update:model-value="v => set({ lang: String(v) })" />
        <USelect :model-value="filters.reply ?? 'all'" :items="replyItems" :aria-label="t('admin.reviews.filters.reply')" class="w-40" @update:model-value="v => set({ reply: String(v) })" />
        <USelect :model-value="filters.source ?? 'all'" :items="sourceItems" :aria-label="t('admin.reviews.filters.source')" class="w-40" @update:model-value="v => set({ source: String(v) })" />
        <UCheckbox :model-value="filters.photos === true" :label="t('admin.reviews.filters.photos')" class="self-center" @update:model-value="v => set({ photos: v ? 'true' : undefined })" />
        <UInput type="date" :model-value="filters.from" :aria-label="t('admin.reviews.filters.from')" @update:model-value="v => set({ from: String(v) || undefined })" />
        <UInput type="date" :model-value="filters.to" :aria-label="t('admin.reviews.filters.to')" @update:model-value="v => set({ to: String(v) || undefined })" />
      </div>

      <div v-if="selected.length" class="flex flex-wrap items-center gap-2 rounded-md border border-default bg-elevated p-2" data-testid="reviews-bulk">
        <span class="text-small">{{ t('admin.reviews.bulk.selected', { n: selected.length }) }}</span>
        <UButton size="sm" icon="i-lucide-check" :label="t('admin.reviews.actions.publish')" :loading="bulkBusy" @click="bulk('publish')" />
        <UButton size="sm" color="error" variant="soft" icon="i-lucide-x" :label="t('admin.reviews.actions.reject')" @click="bulkRejectOpen = true" />
        <UButton size="sm" color="neutral" variant="outline" icon="i-lucide-star" :label="t('admin.reviews.actions.feature')" :loading="bulkBusy" @click="bulk('feature')" />
        <UButton size="sm" color="neutral" variant="ghost" :label="t('admin.reviews.bulk.clear')" @click="selected = []" />
      </div>

      <UTable :data="rows" :columns="columns" :loading="pending" class="rounded-md border border-default" data-testid="admin-reviews">
        <template #select-header>
          <UCheckbox :model-value="allSelected" :aria-label="t('admin.reviews.bulk.selectAll')" @update:model-value="v => toggleAll(!!v)" />
        </template>
        <template #select-cell="{ row }">
          <UCheckbox :model-value="selected.includes(row.original.id)" :aria-label="t('admin.reviews.bulk.select', { name: row.original.display_name })" @update:model-value="v => toggle(row.original.id, !!v)" />
        </template>
        <template #rating-cell="{ row }"><MzStars :value="row.original.rating" size="sm" :label="t('admin.reviews.stars', { n: row.original.rating })" /></template>
        <template #excerpt-cell="{ row }">
          <button type="button" class="flex max-w-md flex-col items-start gap-1 text-start" :data-testid="`review-row-${row.original.id}`" @click="openReview(row.original.id)">
            <span class="line-clamp-2" :dir="row.original.locale === 'ar' ? 'rtl' : 'auto'">{{ row.original.excerpt || t('admin.reviews.detail.ratingOnly') }}</span>
            <span class="flex flex-wrap gap-1">
              <UBadge v-if="row.original.photo_count" size="sm" color="neutral" variant="outline" icon="i-lucide-image" :label="String(row.original.photo_count)" />
              <UBadge v-if="row.original.has_reply" size="sm" color="info" variant="soft" :label="t('admin.reviews.replied')" />
              <UBadge v-if="row.original.open_reports" size="sm" color="warning" variant="soft" icon="i-lucide-flag" :label="String(row.original.open_reports)" />
              <UBadge v-if="row.original.is_featured" size="sm" color="primary" variant="soft" icon="i-lucide-star" :label="t('admin.reviews.featured')" />
              <UBadge v-if="row.original.source === 'manual'" size="sm" color="neutral" variant="outline" :label="t('admin.reviews.manual.label')" />
            </span>
          </button>
        </template>
        <template #subject-cell="{ row }">{{ row.original.subject === 'camp' ? t('admin.reviews.subject.camp') : row.original.product_name }}</template>
        <template #display_name-cell="{ row }">
          <div>{{ row.original.display_name }}<span v-if="row.original.country" class="text-muted"> ({{ row.original.country }})</span></div>
          <div class="text-small text-muted">{{ row.original.locale.toUpperCase() }}<span v-if="row.original.verified"> · {{ t('admin.reviews.verified') }}</span></div>
        </template>
        <template #created_at-cell="{ row }">{{ date(row.original.created_at) }}</template>
        <template #status-cell="{ row }"><UBadge :color="statusColor(row.original.status)" variant="soft" :label="t(`admin.reviews.status.${row.original.status}`)" /></template>
        <template #empty>
          <MzEmptyState :title="filters.tab === 'pending' ? t('admin.reviews.empty.pending') : t('admin.reviews.empty.other')" description="" icon="i-lucide-message-square-quote" class="border-0" />
        </template>
      </UTable>
      <UPagination v-if="(data?.total ?? 0) > 25" :page="filters.page" :total="data?.total ?? 0" :items-per-page="25" @update:page="p => set({ page: p })" />
    </template>

    <MzReviewDetail :id="detailId" v-model:open="detailOpen" @changed="refreshAll" />
    <MzReviewManualForm v-model:open="manualOpen" @created="created" />
    <MzReviewRejectDialog v-model:open="bulkRejectOpen" :count="selected.length" :loading="bulkBusy" @confirm="v => bulk('reject', v)" />
    <MzReviewRejectDialog :open="!!actOn" unpublish :loading="!!actOn && reportBusy === actOn.id" @update:open="v => { if (!v) actOn = null }" @confirm="v => actOn && handleReport(actOn, 'actioned', v)" />
  </div>
</template>
