<script setup lang="ts">
import type { TableColumn } from '@nuxt/ui'
import type { AdminReviewRequest } from '~/utils/reviews-admin-api'
import { apiErrorCode } from '~/composables/useBookingApi'

/**
 * Demandes d'avis: every request with its state (scheduled, sent, reminded, opened, completed,
 * expired...), a manual resend (once), and the "ne plus écrire" list: an address leaves it only
 * when the person asks for it, never after an erasure.
 */
definePageMeta({ layout: 'admin', middleware: 'admin-auth', i18n: false, title: 'admin.reviews.requests.title' })

const { t, te } = useI18n()
const route = useRoute()
const router = useRouter()
const toast = useToast()
const admin = useAdminApi()
const { date, dateTime } = useDate()

const first = (v: unknown) => (Array.isArray(v) ? v[0] : v) as string | undefined
const view = computed(() => (first(route.query.view) === 'suppressions' ? 'suppressions' : 'requests'))
const filters = computed(() => ({
  status: first(route.query.status),
  q: first(route.query.q),
  page: Number(first(route.query.page) ?? 1),
}))
function set(patch: Record<string, string | number | undefined>) {
  const q: Record<string, string> = {}
  for (const [k, v] of Object.entries({ ...route.query, page: undefined, ...patch })) if (v !== undefined && v !== '' && v !== 'all') q[k] = String(v)
  router.replace({ query: q })
}
const search = ref(filters.value.q ?? '')
watchDebounced(search, q => set({ q }), { debounce: 300 })

const { data: requests, pending: requestsPending, refresh: refreshRequests } = await useAsyncData(
  () => `admin-review-requests-${view.value}-${JSON.stringify(filters.value)}`,
  () => (view.value === 'requests' ? admin.reviews.requests(filters.value) : Promise.resolve(null)),
  { watch: [filters, view] },
)
const { data: suppressions, pending: suppressionsPending, refresh: refreshSuppressions } = await useAsyncData(
  () => `admin-review-suppressions-${view.value}-${filters.value.q}-${filters.value.page}`,
  () => (view.value === 'suppressions' ? admin.reviews.suppressions({ q: filters.value.q, page: filters.value.page }) : Promise.resolve(null)),
  { watch: [filters, view] },
)

const STATUSES = ['scheduled', 'sent', 'reminded', 'opened', 'completed', 'expired', 'cancelled', 'suppressed', 'bounced']
const statusItems = computed(() => [{ value: 'all', label: t('admin.reviews.requests.anyStatus') }, ...STATUSES.map(s => ({ value: s, label: t(`admin.reviews.requests.status.${s}`) }))])
const statusColor = (s: string) => ({ scheduled: 'neutral', sent: 'info', reminded: 'info', opened: 'warning', completed: 'success', expired: 'neutral', cancelled: 'neutral', suppressed: 'error', bounced: 'error' } as const)[s as 'sent'] ?? 'neutral'

function fail(e: unknown) {
  const key = `admin.reviews.errors.${apiErrorCode(e)}`
  toast.add({ title: te(key) ? t(key) : t('admin.reviews.errors.generic'), color: 'error' })
}
const busy = ref<string | null>(null)
async function resend(r: AdminReviewRequest) {
  busy.value = r.id
  try {
    await admin.reviews.resend(r.id)
    toast.add({ title: t('admin.reviews.requests.resent', { email: r.email }), color: 'success' })
    await refreshRequests()
  }
  catch (e) {
    fail(e)
  }
  finally {
    busy.value = null
  }
}

const removing = ref<string | null>(null)
const personAsked = ref(false)
async function removeSuppression() {
  if (!removing.value) return
  busy.value = removing.value
  try {
    await admin.reviews.removeSuppression(removing.value)
    toast.add({ title: t('admin.reviews.suppressions.removed'), color: 'success' })
    removing.value = null
    await refreshSuppressions()
  }
  catch (e) {
    fail(e)
  }
  finally {
    busy.value = null
  }
}

const columns: TableColumn<AdminReviewRequest>[] = [
  { accessorKey: 'email', header: t('admin.reviews.requests.guest') },
  { accessorKey: 'reference', header: t('admin.reviews.requests.source') },
  { accessorKey: 'status', header: t('admin.reviews.columns.status') },
  { accessorKey: 'scheduled_for', header: t('admin.reviews.requests.timeline') },
  { id: 'actions', header: '' },
]
const suppressionColumns: TableColumn<{ email: string, reason: string, created_at: string }>[] = [
  { accessorKey: 'email', header: t('admin.reviews.suppressions.email') },
  { accessorKey: 'reason', header: t('admin.reviews.suppressions.reason') },
  { accessorKey: 'created_at', header: t('admin.reviews.suppressions.since') },
  { id: 'actions', header: '' },
]
</script>

<template>
  <div class="flex flex-col gap-4">
    <MzPageHeader :title="t('admin.reviews.requests.title')" :description="t('admin.reviews.requests.intro')">
      <template #actions>
        <UButton to="/admin/reviews" icon="i-lucide-arrow-left" color="neutral" variant="ghost" :label="t('admin.reviews.title')" />
      </template>
    </MzPageHeader>

    <div class="flex flex-wrap gap-1" role="tablist">
      <UButton role="tab" :aria-selected="view === 'requests'" size="sm" :color="view === 'requests' ? 'primary' : 'neutral'" :variant="view === 'requests' ? 'solid' : 'ghost'" :label="t('admin.reviews.requests.tab')" @click="set({ view: undefined, status: undefined })" />
      <UButton role="tab" :aria-selected="view === 'suppressions'" size="sm" :color="view === 'suppressions' ? 'primary' : 'neutral'" :variant="view === 'suppressions' ? 'solid' : 'ghost'" :label="t('admin.reviews.suppressions.tab')" data-testid="suppressions-tab" @click="set({ view: 'suppressions', status: undefined })" />
    </div>

    <div class="flex flex-wrap gap-2">
      <UInput v-model="search" icon="i-lucide-search" :placeholder="t('admin.reviews.requests.search')" :aria-label="t('admin.reviews.requests.search')" class="w-64" />
      <USelect v-if="view === 'requests'" :model-value="filters.status ?? 'all'" :items="statusItems" :aria-label="t('admin.reviews.columns.status')" class="w-44" @update:model-value="v => set({ status: String(v) })" />
    </div>

    <template v-if="view === 'requests'">
      <UTable :data="requests?.items ?? []" :columns="columns" :loading="requestsPending" class="rounded-md border border-default" data-testid="review-requests">
        <template #email-cell="{ row }">
          <div>{{ row.original.customer ?? row.original.email }}</div>
          <div class="text-small text-muted">{{ row.original.email }} · {{ row.original.locale.toUpperCase() }}</div>
          <UBadge v-if="row.original.suppressed" size="sm" color="error" variant="soft" :label="t('admin.reviews.suppressions.listed')" />
        </template>
        <template #reference-cell="{ row }">
          <NuxtLink v-if="row.original.booking_id" :to="`/admin/bookings/${row.original.booking_id}`" class="underline-offset-2 hover:underline">{{ row.original.reference }}</NuxtLink>
          <NuxtLink v-else-if="row.original.order_id" :to="`/admin/shop/orders/${row.original.order_id}`" class="underline-offset-2 hover:underline">{{ row.original.order_number }}</NuxtLink>
        </template>
        <template #status-cell="{ row }">
          <UBadge :color="statusColor(row.original.status)" variant="soft" :label="t(`admin.reviews.requests.status.${row.original.status}`)" />
          <div v-if="row.original.cancel_reason" class="text-small text-muted">{{ row.original.cancel_reason }}</div>
        </template>
        <template #scheduled_for-cell="{ row }">
          <div class="text-small">
            <div v-if="!row.original.sent_at">{{ t('admin.reviews.requests.scheduled') }} {{ dateTime(row.original.scheduled_for) }}</div>
            <div v-if="row.original.sent_at">{{ t('admin.reviews.requests.sent') }} {{ date(row.original.sent_at) }}</div>
            <div v-if="row.original.reminded_at">{{ t('admin.reviews.requests.reminded') }} {{ date(row.original.reminded_at) }}</div>
            <div v-if="row.original.opened_at">{{ t('admin.reviews.requests.opened') }} {{ date(row.original.opened_at) }}</div>
            <div v-if="row.original.completed_at">{{ t('admin.reviews.requests.completed') }} {{ date(row.original.completed_at) }}</div>
            <div class="text-muted">{{ t('admin.reviews.requests.expires') }} {{ date(row.original.expires_at) }}</div>
          </div>
        </template>
        <template #actions-cell="{ row }">
          <UButton v-if="row.original.can_resend" size="xs" color="neutral" variant="outline" icon="i-lucide-send" :label="t('admin.reviews.requests.resend')" :loading="busy === row.original.id" @click="resend(row.original)" />
        </template>
      </UTable>
      <p class="text-small text-muted">{{ t('admin.reviews.requests.resendHelp') }}</p>
      <UPagination v-if="(requests?.total ?? 0) > 25" :page="filters.page" :total="requests?.total ?? 0" :items-per-page="25" @update:page="p => set({ page: p })" />
    </template>

    <template v-else>
      <UAlert color="info" variant="subtle" icon="i-lucide-mail-x" :description="t('admin.reviews.suppressions.intro')" />
      <UTable :data="suppressions?.items ?? []" :columns="suppressionColumns" :loading="suppressionsPending" class="rounded-md border border-default" data-testid="review-suppressions">
        <template #reason-cell="{ row }">{{ t(`admin.reviews.suppressions.reasons.${row.original.reason}`) }}</template>
        <template #created_at-cell="{ row }">{{ date(row.original.created_at) }}</template>
        <template #actions-cell="{ row }">
          <UButton v-if="row.original.reason !== 'erasure'" size="xs" color="neutral" variant="ghost" icon="i-lucide-trash-2" :label="t('admin.reviews.suppressions.remove')" @click="removing = row.original.email; personAsked = false" />
        </template>
      </UTable>
      <UPagination v-if="(suppressions?.total ?? 0) > 25" :page="filters.page" :total="suppressions?.total ?? 0" :items-per-page="25" @update:page="p => set({ page: p })" />
    </template>

    <MzConfirmDialog
      :open="!!removing"
      :title="t('admin.reviews.suppressions.removeTitle', { email: removing ?? '' })"
      :confirm-label="t('admin.reviews.suppressions.remove')"
      danger
      :loading="!!removing && busy === removing"
      @update:open="v => { if (!v) removing = null }"
      @confirm="personAsked && removeSuppression()"
    >
      <div class="flex flex-col gap-3">
        <p class="text-small">{{ t('admin.reviews.suppressions.removeText') }}</p>
        <UCheckbox v-model="personAsked" :label="t('admin.reviews.suppressions.personAsked')" required data-testid="person-asked" />
      </div>
    </MzConfirmDialog>
  </div>
</template>
