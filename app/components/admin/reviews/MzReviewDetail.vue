<script setup lang="ts">
import type { AdminReviewDetail, AdminReviewPhoto, RejectionReason } from '~/utils/reviews-admin-api'
import { apiErrorCode, apiErrorDetails } from '~/composables/useBookingApi'

/**
 * One review in a side panel: the guest's text (read-only: staff never edit text or rating),
 * photos (approve / hide, alt text, reuse with the guest's agreement), the decision buttons,
 * the public reply with templates, the booking (with `bookings.read`), the request, related
 * reviews, reports and the audit history.
 */
const props = defineProps<{ id: string | null }>()
const open = defineModel<boolean>('open', { default: false })
const emit = defineEmits<{ changed: [] }>()
const { t, te } = useI18n()
const toast = useToast()
const admin = useAdminApi()
const { user } = useAuth()
const { date, dateTime } = useDate()
const dir = useTextDirection({ selector: 'html' })

const detail = ref<AdminReviewDetail | null>(null)
const loading = ref(false)
const busy = ref<string | null>(null)

async function load() {
  if (!props.id) return
  loading.value = true
  try {
    detail.value = await admin.reviews.get(props.id)
    reply.value = detail.value.review.reply?.body ?? ''
    replyLocale.value = detail.value.review.reply?.locale ?? detail.value.review.locale
    moderationNote.value = detail.value.review.moderation_note ?? ''
  }
  catch {
    toast.add({ title: t('admin.reviews.errors.load'), color: 'error' })
  }
  finally {
    loading.value = false
  }
}
watch(() => [props.id, open.value] as const, ([id, isOpen]) => {
  if (id && isOpen) load()
}, { immediate: true })

const r = computed(() => detail.value?.review)
const isPublished = computed(() => r.value?.status === 'approved')

function fail(e: unknown) {
  const code = apiErrorCode(e)
  const fields = apiErrorDetails<{ fields?: Record<string, string> }>(e)?.fields
  const key = `admin.reviews.errors.${code}`
  toast.add({
    title: te(key) ? t(key) : t('admin.reviews.errors.generic'),
    description: fields ? Object.entries(fields).map(([f, c]) => `${f}: ${c}`).join(', ') : undefined,
    color: 'error',
  })
}

async function run(name: string, action: () => Promise<unknown>, done?: string) {
  busy.value = name
  try {
    await action()
    if (done) toast.add({ title: done, color: 'success' })
    emit('changed')
    await load()
    return true
  }
  catch (e) {
    fail(e)
    return false
  }
  finally {
    busy.value = null
  }
}

// ---- Decisions ----
const rejectOpen = ref(false)
const spamOpen = ref(false)
const deleteOpen = ref(false)
function publish() {
  return run('publish', () => admin.reviews.patch(props.id!, { status: 'approved' }), t('admin.reviews.done.published'))
}
async function reject(v: { reason: RejectionReason, note: string | null }) {
  const ok = await run('reject', () => admin.reviews.patch(props.id!, { status: 'rejected', rejection_reason: v.reason, rejection_note: v.note }), isPublished.value ? t('admin.reviews.done.unpublished') : t('admin.reviews.done.rejected'))
  if (ok) rejectOpen.value = false
}
async function spam() {
  const ok = await run('spam', () => admin.reviews.patch(props.id!, { status: 'spam' }), t('admin.reviews.done.spam'))
  if (ok) spamOpen.value = false
}
function feature(on: boolean) {
  return run('feature', () => admin.reviews.patch(props.id!, { is_featured: on }))
}
async function destroy() {
  busy.value = 'delete'
  try {
    await admin.reviews.remove(props.id!)
    toast.add({ title: t('admin.reviews.done.deleted'), color: 'success' })
    deleteOpen.value = false
    open.value = false
    emit('changed')
  }
  catch (e) {
    fail(e)
  }
  finally {
    busy.value = null
  }
}
const moderationNote = ref('')
function saveNote() {
  return run('note', () => admin.reviews.patch(props.id!, { moderation_note: moderationNote.value }), t('admin.reviews.done.noteSaved'))
}

// ---- Reply ----
const reply = ref('')
const replyLocale = ref('fr')
const { codes: localeCodes } = useAdminLocales()
const replyLocales = computed(() => localeCodes.value.map(l => ({ value: l, label: l.toUpperCase() })))
const templates = computed(() => (detail.value?.reply_templates ?? []).map((tpl, i) => ({ value: String(i), label: `${tpl.label} (${tpl.locale.toUpperCase()})` })))
function useTemplate(i: string) {
  const tpl = detail.value?.reply_templates[Number(i)]
  if (!tpl) return
  reply.value = tpl.body.replace('{name}', r.value?.display_name ?? '')
  replyLocale.value = tpl.locale
}
function saveReply() {
  return run('reply', async () => {
    const out = await admin.reviews.reply(props.id!, { body: reply.value, locale: replyLocale.value })
    toast.add({ title: out.emailed ? t('admin.reviews.done.replyEmailed') : t('admin.reviews.done.replySaved'), color: 'success' })
  })
}
const deleteReplyOpen = ref(false)
async function deleteReply() {
  const ok = await run('deleteReply', () => admin.reviews.deleteReply(props.id!), t('admin.reviews.done.replyDeleted'))
  if (ok) deleteReplyOpen.value = false
}

// ---- Photos ----
const alts = reactive<Record<string, string>>({})
watch(detail, (d) => {
  for (const p of d?.photos ?? []) alts[p.id] = p.alt ?? ''
})
const reuseFor = ref<AdminReviewPhoto | null>(null)
const guestAgreed = ref(false)
const canReuse = computed(() => user.value?.permissions.includes('media.write') ?? false)
function photo(p: AdminReviewPhoto, body: Parameters<typeof admin.reviews.photo>[2], done?: string) {
  return run(`photo-${p.id}`, () => admin.reviews.photo(props.id!, p.id, body), done)
}
async function confirmReuse() {
  if (!reuseFor.value) return
  const ok = await photo(reuseFor.value, { reusable: true, guest_agreed: guestAgreed.value }, t('admin.reviews.photos.reused'))
  if (ok) reuseFor.value = null
}

const statusColor = (s: string) => ({ pending: 'warning', approved: 'success', rejected: 'error', spam: 'neutral', archived: 'neutral' } as const)[s as 'pending'] ?? 'neutral'
const relatedWhy = (x: AdminReviewDetail['related'][number]) => [
  x.same_request && t('admin.reviews.related.sameRequest'),
  x.same_customer && t('admin.reviews.related.sameCustomer'),
  x.same_email && t('admin.reviews.related.sameEmail'),
  x.same_ip && t('admin.reviews.related.sameIp'),
].filter(Boolean).join(' · ')
const historyLabel = (action: string) => {
  const key = `admin.reviews.history.actions.${action.split('.')[1]}`
  return te(key) ? t(key) : action
}
const booking = computed(() => {
  const b = detail.value?.booking
  return b && !('hidden' in b) ? b : null
})
</script>

<template>
  <USlideover
    v-model:open="open"
    :title="r ? t('admin.reviews.detail.title', { name: r.display_name }) : t('admin.reviews.detail.loading')"
    :side="dir === 'rtl' ? 'left' : 'right'"
    :ui="{ content: 'max-w-2xl', body: 'flex-1 overflow-y-auto' }"
  >
    <template #body>
      <div v-if="loading && !detail" class="flex justify-center p-8"><UIcon name="i-lucide-loader-circle" class="size-6 animate-spin text-muted" /></div>
      <div v-else-if="r && detail" class="flex flex-col gap-6" data-testid="review-detail">
        <!-- Header -->
        <section class="flex flex-col gap-2">
          <div class="flex flex-wrap items-center gap-2">
            <MzStars :value="r.rating" :label="t('admin.reviews.stars', { n: r.rating })" />
            <UBadge :color="statusColor(r.status)" variant="soft" :label="t(`admin.reviews.status.${r.status}`)" />
            <UBadge v-if="r.is_featured" color="primary" variant="soft" icon="i-lucide-star" :label="t('admin.reviews.featured')" />
            <UBadge v-if="r.verified" color="success" variant="outline" :label="t('admin.reviews.verified')" />
            <UBadge v-if="r.source === 'manual'" color="neutral" variant="outline" :label="t('admin.reviews.manual.label')" />
          </div>
          <p class="text-small text-muted">
            {{ r.subject === 'camp' ? t('admin.reviews.subject.camp') : r.product_name }}
            · {{ r.display_name }}<span v-if="r.country"> ({{ r.country }})</span>
            · {{ r.locale.toUpperCase() }}
            · {{ t('admin.reviews.detail.received', { date: dateTime(r.created_at) }) }}
            <span v-if="r.experience_date"> · {{ t('admin.reviews.detail.experience', { date: date(r.experience_date) }) }}</span>
          </p>
          <p v-if="r.author_name !== r.display_name" class="text-small text-muted">{{ t('admin.reviews.detail.authorName', { name: r.author_name }) }}</p>
        </section>

        <!-- The guest's words, never edited -->
        <section class="flex flex-col gap-2 rounded-md border border-default p-4" :dir="r.locale === 'ar' ? 'rtl' : 'auto'">
          <h3 v-if="r.title" class="font-semibold text-highlighted">{{ r.title }}</h3>
          <p v-if="r.body" class="whitespace-pre-line">{{ r.body }}</p>
          <p v-else class="text-muted italic">{{ t('admin.reviews.detail.ratingOnly') }}</p>
          <dl v-if="Object.keys(r.sub_ratings ?? {}).length" class="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-small">
            <template v-for="(v, k) in r.sub_ratings" :key="k">
              <dt class="text-muted">{{ t(`reviews.criteria.${k}`) }}</dt>
              <dd>{{ v }}/5</dd>
            </template>
          </dl>
          <p v-if="r.traveller_type" class="text-small text-muted">{{ t(`reviews.traveller.${r.traveller_type}`) }}</p>
          <p v-if="r.incentive_disclosure" class="text-small text-muted">{{ r.incentive_disclosure }}</p>
        </section>
        <p class="text-small text-muted">{{ t('admin.reviews.detail.neverEdit') }}</p>

        <UAlert v-if="r.status === 'rejected' && r.rejection_reason" color="error" variant="subtle" :title="t('admin.reviews.detail.rejectedFor', { reason: t(`admin.reviews.reasons.${r.rejection_reason}`) })" :description="r.rejection_note ?? undefined" />

        <!-- Decisions -->
        <section class="flex flex-wrap gap-2">
          <UButton v-if="r.status !== 'approved'" icon="i-lucide-check" :label="t('admin.reviews.actions.publish')" :loading="busy === 'publish'" data-testid="review-publish" @click="publish" />
          <UButton v-if="r.status === 'pending'" icon="i-lucide-x" color="error" variant="soft" :label="t('admin.reviews.actions.reject')" data-testid="review-reject" @click="rejectOpen = true" />
          <UButton v-if="isPublished" icon="i-lucide-eye-off" color="warning" variant="soft" :label="t('admin.reviews.actions.unpublish')" @click="rejectOpen = true" />
          <UButton v-if="r.status === 'pending' || isPublished" icon="i-lucide-ban" color="neutral" variant="soft" :label="t('admin.reviews.actions.spam')" @click="spamOpen = true" />
          <UButton
            v-if="isPublished && r.body"
            :icon="r.is_featured ? 'i-lucide-star-off' : 'i-lucide-star'"
            color="neutral"
            variant="outline"
            :label="r.is_featured ? t('admin.reviews.actions.unfeature') : t('admin.reviews.actions.feature')"
            :loading="busy === 'feature'"
            @click="feature(!r.is_featured)"
          />
          <UButton v-if="detail.can_delete" icon="i-lucide-trash-2" color="error" variant="ghost" :label="t('admin.reviews.actions.delete')" @click="deleteOpen = true" />
        </section>

        <!-- Photos -->
        <section v-if="detail.photos.length" class="flex flex-col gap-3">
          <h3 class="font-semibold text-highlighted">{{ t('admin.reviews.photos.title', { n: detail.photos.length }) }}</h3>
          <div class="grid gap-4 sm:grid-cols-2">
            <div v-for="p in detail.photos" :key="p.id" class="flex flex-col gap-2 rounded-md border border-default p-2" :class="{ 'opacity-60': p.status === 'rejected' }">
              <a v-if="p.url" :href="p.url" target="_blank" rel="noopener" class="block">
                <img :src="p.thumb_url ?? p.url" :alt="p.alt || p.default_alt" class="aspect-4/3 w-full rounded-sm object-cover" loading="lazy">
              </a>
              <div v-else class="flex aspect-4/3 items-center justify-center rounded-sm bg-muted text-small text-muted">{{ !p.deleted && p.processing !== 'ready' ? t('admin.reviews.photos.processing') : t('admin.reviews.photos.removed') }}</div>
              <div class="flex flex-wrap items-center gap-1">
                <UBadge :color="p.status === 'approved' ? 'success' : p.status === 'rejected' ? 'error' : 'warning'" variant="soft" size="sm" :label="t(`admin.reviews.photos.status.${p.status}`)" />
                <UBadge color="neutral" variant="outline" size="sm" :label="p.visibility === 'public' ? t('admin.reviews.photos.public') : t('admin.reviews.photos.private')" />
                <UBadge v-if="p.reusable" color="info" variant="soft" size="sm" :label="t('admin.reviews.photos.reusable')" />
              </div>
              <div v-if="p.status !== 'rejected'" class="flex flex-wrap gap-1">
                <UButton v-if="p.status === 'pending'" size="xs" icon="i-lucide-check" :label="t('admin.reviews.photos.approve')" :loading="busy === `photo-${p.id}`" @click="photo(p, { status: 'approved' })" />
                <UButton size="xs" color="error" variant="soft" icon="i-lucide-eye-off" :label="t('admin.reviews.photos.hide')" @click="photo(p, { status: 'rejected' }, t('admin.reviews.photos.hidden'))" />
                <UButton v-if="canReuse && p.status === 'approved' && isPublished && !p.reusable" size="xs" color="neutral" variant="outline" icon="i-lucide-images" :label="t('admin.reviews.photos.allowReuse')" @click="reuseFor = p; guestAgreed = false" />
              </div>
              <div v-if="p.status !== 'rejected'" class="flex items-end gap-1">
                <UFormField :label="t('admin.reviews.photos.alt')" class="flex-1">
                  <UInput v-model="alts[p.id]" size="xs" :placeholder="p.default_alt" :maxlength="250" class="w-full" />
                </UFormField>
                <UButton size="xs" color="neutral" variant="outline" :label="t('common.save')" :disabled="(alts[p.id] ?? '') === (p.alt ?? '')" @click="photo(p, { alt: alts[p.id] ?? '' }, t('admin.reviews.photos.altSaved'))" />
              </div>
            </div>
          </div>
          <p class="text-small text-muted">{{ t('admin.reviews.photos.help') }}</p>
        </section>

        <!-- Reply -->
        <section class="flex flex-col gap-2">
          <h3 class="font-semibold text-highlighted">{{ t('admin.reviews.reply.title') }}</h3>
          <p v-if="!isPublished" class="text-small text-muted">{{ t('admin.reviews.reply.onlyPublished') }}</p>
          <template v-else>
            <div class="flex flex-wrap gap-2">
              <USelect v-if="templates.length" :items="templates" :placeholder="t('admin.reviews.reply.template')" class="w-56" size="sm" @update:model-value="v => useTemplate(String(v))" />
              <USelect v-model="replyLocale" :items="replyLocales" size="sm" class="w-24" :aria-label="t('admin.reviews.reply.locale')" />
            </div>
            <UTextarea v-model="reply" :rows="4" :maxlength="2000" autoresize class="w-full" :dir="replyLocale === 'ar' ? 'rtl' : 'auto'" :aria-label="t('admin.reviews.reply.title')" data-testid="review-reply" />
            <div class="flex flex-wrap items-center justify-between gap-2">
              <span class="text-small text-muted">{{ reply.length }}/2000 · {{ r.reply?.notified_at || !detail.reply_email_enabled ? t('admin.reviews.reply.noEmail') : t('admin.reviews.reply.emailOnce') }}</span>
              <div class="flex gap-2">
                <UButton v-if="r.reply" size="sm" color="error" variant="ghost" :label="t('admin.reviews.reply.delete')" @click="deleteReplyOpen = true" />
                <UButton size="sm" :label="r.reply ? t('admin.reviews.reply.update') : t('admin.reviews.reply.publish')" :disabled="!reply.trim()" :loading="busy === 'reply'" @click="saveReply" />
              </div>
            </div>
            <p class="text-small text-muted">{{ t('admin.reviews.reply.help') }}</p>
          </template>
        </section>

        <!-- Internal note -->
        <section class="flex flex-col gap-2">
          <UFormField :label="t('admin.reviews.detail.internalNote')" :help="t('admin.reviews.detail.internalNoteHelp')">
            <UTextarea v-model="moderationNote" :rows="2" :maxlength="2000" autoresize class="w-full" />
          </UFormField>
          <div class="flex justify-end">
            <UButton size="sm" color="neutral" variant="outline" :label="t('common.save')" :disabled="moderationNote === (r.moderation_note ?? '')" :loading="busy === 'note'" @click="saveNote" />
          </div>
        </section>

        <!-- Context -->
        <section class="flex flex-col gap-2 text-small">
          <h3 class="font-semibold text-highlighted">{{ t('admin.reviews.detail.context') }}</h3>
          <p v-if="detail.booking && 'hidden' in detail.booking" class="text-muted">{{ t('admin.reviews.detail.bookingHidden') }}</p>
          <p v-else-if="booking">
            {{ t('admin.reviews.detail.booking') }} :
            <NuxtLink :to="`/admin/bookings/${booking.id}`" class="font-medium underline-offset-2 hover:underline">{{ booking.reference }}</NuxtLink>
            <span v-if="booking.arrival" class="text-muted"> · {{ date(booking.arrival) }}<span v-if="booking.departure"> → {{ date(booking.departure) }}</span></span>
          </p>
          <p v-if="r.order">{{ t('admin.reviews.detail.order') }} : <NuxtLink :to="`/admin/shop/orders/${r.order.id}`" class="font-medium underline-offset-2 hover:underline">{{ r.order.number }}</NuxtLink></p>
          <div v-if="detail.request" class="text-muted">
            {{ t('admin.reviews.detail.request') }} :
            {{ t(`admin.reviews.requests.status.${detail.request.status}`) }}
            <span v-if="detail.request.sent_at"> · {{ t('admin.reviews.requests.sent') }} {{ date(detail.request.sent_at) }}</span>
            <span v-if="detail.request.reminded_at"> · {{ t('admin.reviews.requests.reminded') }} {{ date(detail.request.reminded_at) }}</span>
            <span v-if="detail.request.opened_at"> · {{ t('admin.reviews.requests.opened') }} {{ date(detail.request.opened_at) }}</span>
            <span v-if="detail.request.completed_at"> · {{ t('admin.reviews.requests.completed') }} {{ date(detail.request.completed_at) }}</span>
          </div>
        </section>

        <section v-if="detail.related.length" class="flex flex-col gap-2 text-small">
          <h3 class="font-semibold text-highlighted">{{ t('admin.reviews.related.title') }}</h3>
          <ul class="flex flex-col gap-1">
            <li v-for="x in detail.related" :key="x.id" class="flex flex-wrap items-center gap-2">
              <MzStars :value="x.rating" size="sm" />
              <span>{{ x.display_name }}</span>
              <UBadge :color="statusColor(x.status)" variant="soft" size="sm" :label="t(`admin.reviews.status.${x.status}`)" />
              <span class="text-muted">{{ date(x.created_at) }} · {{ relatedWhy(x) }}</span>
            </li>
          </ul>
        </section>

        <section v-if="detail.reports.length" class="flex flex-col gap-2 text-small">
          <h3 class="font-semibold text-highlighted">{{ t('admin.reviews.reports.title') }}</h3>
          <ul class="flex flex-col gap-2">
            <li v-for="rep in detail.reports" :key="rep.id" class="rounded-md border border-default p-2">
              <div class="flex flex-wrap gap-2">
                <UBadge :color="rep.status === 'open' ? 'warning' : 'neutral'" variant="soft" size="sm" :label="t(`admin.reviews.reports.status.${rep.status}`)" />
                <span class="font-medium">{{ t(`reviews.report.reasons.${rep.reason}`) }}</span>
                <span class="text-muted">{{ dateTime(rep.created_at) }}</span>
              </div>
              <p class="mt-1 whitespace-pre-line">{{ rep.details }}</p>
              <p v-if="rep.note" class="mt-1 text-muted">{{ rep.note }}</p>
            </li>
          </ul>
        </section>

        <section v-if="detail.history.length" class="flex flex-col gap-2 text-small">
          <h3 class="font-semibold text-highlighted">{{ t('admin.reviews.history.title') }}</h3>
          <ol class="flex flex-col gap-1">
            <li v-for="(h, i) in detail.history" :key="i" class="text-muted">
              {{ dateTime(h.at) }} · {{ historyLabel(h.action) }}<span v-if="h.user"> · {{ h.user }}</span>
            </li>
          </ol>
        </section>
      </div>
    </template>
  </USlideover>

  <MzReviewRejectDialog
    v-if="r"
    v-model:open="rejectOpen"
    :locale="r.locale"
    :notes="detail?.rejection_notes"
    :unpublish="isPublished"
    :loading="busy === 'reject'"
    @confirm="reject"
  />
  <MzConfirmDialog v-model:open="spamOpen" :title="t('admin.reviews.spam.title')" :description="t('admin.reviews.spam.text')" :confirm-label="t('admin.reviews.actions.spam')" danger :loading="busy === 'spam'" @confirm="spam" />
  <MzConfirmDialog v-model:open="deleteOpen" :title="t('admin.reviews.delete.title')" :description="t('admin.reviews.delete.text')" :confirm-label="t('admin.reviews.actions.delete')" danger :loading="busy === 'delete'" @confirm="destroy" />
  <MzConfirmDialog v-model:open="deleteReplyOpen" :title="t('admin.reviews.reply.deleteTitle')" :confirm-label="t('admin.reviews.reply.delete')" danger :loading="busy === 'deleteReply'" @confirm="deleteReply" />
  <MzConfirmDialog :open="!!reuseFor" :title="t('admin.reviews.photos.reuseTitle')" :confirm-label="t('admin.reviews.photos.allowReuse')" :loading="!!reuseFor && busy === `photo-${reuseFor.id}`" @update:open="v => { if (!v) reuseFor = null }" @confirm="confirmReuse">
    <div class="flex flex-col gap-3">
      <p class="text-small">{{ t('admin.reviews.photos.reuseText') }}</p>
      <UCheckbox v-model="guestAgreed" :label="t('admin.reviews.photos.guestAgreed')" required />
    </div>
  </MzConfirmDialog>
</template>
