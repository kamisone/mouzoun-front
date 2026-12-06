<script setup lang="ts">
import type { FormPhoto, ReviewFormView, ReviewSubmission, ReviewThanks, TravellerType } from '~/utils/review-types'

definePageMeta({ i18n: { paths: { fr: '/avis/[token]', en: '/reviews/[token]', ar: '/تقييم/[token]', es: '/opiniones/[token]', de: '/bewertungen/[token]' } } })

/**
 * The review form of a request email: one page, mobile first. Overall stars (pre-filled from the
 * email's `?rating=`), optional sub-ratings, title and text, type of trip, the experience month,
 * a collapsed card per product of the stay, photos, public name and country, consent. The same
 * link shows "thank you" once sent and lets the author edit within the window.
 *
 * Client-rendered and never cached (nuxt.config routeRules), no referrer, no third-party script:
 * the token in the URL is the only credential. The thank-you screen is the same for every
 * rating, with the Google link for everyone when the owner set it (no review gating).
 */
const { t, locale } = useI18n()
const route = useRoute()
const api = useReviewsApi()
const { track } = useAnalytics()
const toast = useToast()
const token = computed(() => String(route.params.token ?? ''))

useHead({ meta: [{ name: 'robots', content: 'noindex, nofollow' }, { name: 'referrer', content: 'no-referrer' }] })
useSeo({ title: () => `${t('reviews.form.metaTitle')} · ${t('common.siteName')}`, description: () => t('reviews.form.title') })

const view = ref<ReviewFormView | null>(null)
const failed = ref<'invalid' | null>(null)
const mode = ref<'form' | 'thanks' | 'done'>('form')
const editing = ref(false)
const thanks = ref<ReviewThanks | null>(null)

interface ProductDraft { open: boolean, rating: number | null, body: string, sub_ratings: Record<string, number | null> }
const form = reactive({
  rating: null as number | null,
  sub_ratings: {} as Record<string, number | null>,
  title: '',
  body: '',
  traveller_type: undefined as TravellerType | undefined,
  display_name: '',
  country: 'none' as string,
  consent: false,
  website: '',
  products: {} as Record<string, ProductDraft>,
})
const photos = ref<(FormPhoto & { preview?: string })[]>([])
const errors = ref<Record<string, string>>({})
const sending = ref(false)
let idempotencyKey = ''

const countryItems = computed(() => [{ value: 'none', label: t('reviews.form.noCountry') }, ...countries(locale.value)])
const travellerItems = computed(() => (view.value?.traveller_types ?? []).map(v => ({ value: v, label: t(`reviews.traveller.${v}`) })))
const limits = computed(() => view.value?.limits)
const bodyLength = computed(() => form.body.trim().length)

function prefillRating() {
  const r = Number.parseInt(String(route.query.rating ?? ''), 10)
  return r >= 1 && r <= 5 ? r : null
}

async function load() {
  try {
    const v = await api.form.get(token.value)
    view.value = v
    form.display_name = v.guest.display_name
    form.country = v.guest.country ?? 'none'
    for (const p of v.products) form.products[p.id] = { open: false, rating: null, body: '', sub_ratings: {} }
    photos.value = v.photos.items
    if (v.state === 'open') {
      form.rating = prefillRating()
      track('review_form_view', { rating_preselected: form.rating !== null })
    }
    else if (v.state === 'completed') {
      mode.value = 'done'
      thanks.value = v.thanks
    }
    pollPhotos()
  }
  catch {
    failed.value = 'invalid'
  }
}
onMounted(load)

/** "Modifier mon avis": the submitted reviews back in the form. */
function startEdit() {
  const v = view.value
  if (!v) return
  for (const r of v.edit.reviews) {
    const subs = Object.fromEntries(Object.entries(r.sub_ratings).map(([k, n]) => [k, n]))
    if (!r.product_id) {
      form.rating = r.rating
      form.sub_ratings = subs
      form.title = r.title ?? ''
      form.body = r.body ?? ''
      form.traveller_type = r.traveller_type ?? undefined
      form.display_name = r.display_name
      form.country = r.country ?? 'none'
      form.consent = true
    }
    else if (form.products[r.product_id]) {
      form.products[r.product_id] = { open: true, rating: r.rating, body: r.body ?? '', sub_ratings: subs }
    }
  }
  editing.value = true
  mode.value = 'form'
}

// ---- Photos -------------------------------------------------------------------------------------
const fileInput = ref<HTMLInputElement | null>(null)
const ACCEPT = 'image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif'
const usable = computed(() => photos.value.filter(p => p.status !== 'failed'))
let pollTimer: ReturnType<typeof setTimeout> | null = null
function pollPhotos() {
  if (pollTimer) clearTimeout(pollTimer)
  if (!photos.value.some(p => p.status === 'processing')) return
  pollTimer = setTimeout(async () => {
    try {
      const res = await api.form.photos(token.value)
      photos.value = photos.value.map(p => ({ ...p, ...(res.items.find(i => i.id === p.id) ?? {}) }))
    }
    catch { /* try again on the next tick */ }
    pollPhotos()
  }, 2000)
}
onBeforeUnmount(() => {
  if (pollTimer) clearTimeout(pollTimer)
  for (const p of photos.value) if (p.preview) URL.revokeObjectURL(p.preview)
})
async function addPhotos(event: Event) {
  const v = view.value
  const files = Array.from((event.target as HTMLInputElement).files ?? [])
  if (!v) return
  for (const file of files) {
    if (usable.value.length >= v.photos.max) {
      toast.add({ title: t('reviews.form.photoLimit'), color: 'warning' })
      break
    }
    if (file.size > v.photos.max_bytes) {
      toast.add({ title: t('reviews.form.photoTooLarge'), description: file.name, color: 'error' })
      continue
    }
    try {
      const res = await api.form.upload(token.value, file)
      photos.value.push({ id: res.id, status: 'processing', thumb_url: null, preview: URL.createObjectURL(file) })
    }
    catch (e) {
      const code = apiErrorCode(e)
      toast.add({
        title: code === 'too_many_photos' ? t('reviews.form.photoLimit') : code === 'file_too_large' ? t('reviews.form.photoTooLarge') : t('reviews.form.photoType'),
        description: file.name,
        color: 'error',
      })
    }
  }
  if (fileInput.value) fileInput.value.value = ''
  pollPhotos()
}
async function removePhoto(id: string) {
  const p = photos.value.find(x => x.id === id)
  photos.value = photos.value.filter(x => x.id !== id)
  if (p?.preview) URL.revokeObjectURL(p.preview)
  // Not yet submitted: removed now. Attached to a submitted review: dropped when saving.
  try {
    await api.form.removePhoto(token.value, id)
  }
  catch { /* attached photo: the PUT without it removes it */ }
}

// ---- Submit ------------------------------------------------------------------------------------
const clean = (o: Record<string, number | null>) => Object.fromEntries(Object.entries(o).filter(([, v]) => v != null)) as Record<string, number>

function validate(): boolean {
  const e: Record<string, string> = {}
  const l = limits.value!
  if (!form.rating) e.rating = 'required'
  if (!bodyLength.value) e.body = 'required'
  else if (bodyLength.value < l.body_min) e.body = 'too_short'
  else if (bodyLength.value > l.body_max) e.body = 'too_long'
  if (form.title.trim().length > l.title_max) e.title = 'too_long'
  if (!form.display_name.trim()) e.display_name = 'required'
  if (!form.consent) e.consent = 'required'
  Object.entries(form.products).forEach(([, p], i) => {
    if (p.open && (p.body.trim() || Object.values(p.sub_ratings).some(v => v != null)) && !p.rating) e[`products.${i}.rating`] = 'required'
  })
  errors.value = e
  return !Object.keys(e).length
}
function message(code: string | undefined) {
  if (!code) return undefined
  return t(`reviews.form.errors.${code}`, { min: limits.value?.body_min ?? 20 })
}
function payload(): ReviewSubmission {
  const products = (view.value?.products ?? [])
    .map(p => ({ id: p.id, d: form.products[p.id]! }))
    .filter(x => x.d.open && x.d.rating)
    .map(x => ({ product_id: x.id, rating: x.d.rating!, body: x.d.body.trim() || null, sub_ratings: clean(x.d.sub_ratings) }))
  return {
    rating: form.rating ?? 0,
    sub_ratings: clean(form.sub_ratings),
    title: form.title.trim() || null,
    body: form.body.trim(),
    traveller_type: form.traveller_type ?? null,
    display_name: form.display_name.trim(),
    country: form.country === 'none' ? null : form.country,
    consent: form.consent,
    website: form.website,
    products,
    photo_ids: usable.value.map(p => p.id),
    locale: locale.value,
  }
}
/** Server field paths (`products.<i>.rating`) use the submitted order: mapped back to the cards. */
async function submit() {
  if (!validate()) {
    toast.add({ title: t('reviews.form.fixErrors'), color: 'error' })
    await nextTick()
    document.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()
    return
  }
  sending.value = true
  idempotencyKey ||= typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : String(Date.now())
  const body = payload()
  try {
    thanks.value = editing.value ? await api.form.update(token.value, body) : await api.form.submit(token.value, body, idempotencyKey)
    if (!editing.value) {
      track('review_submit', {
        rating_bucket: body.rating <= 2 ? 'low' : body.rating === 3 ? 'mid' : 'high',
        product_reviews: body.products.length,
        photos: body.photo_ids.length > 0,
      })
    }
    mode.value = 'thanks'
    window.scrollTo({ top: 0 })
  }
  catch (err) {
    const fields = apiErrorDetails<{ fields?: Record<string, string> }>(err)?.fields
    if (fields) errors.value = toCardPaths(fields, body)
    toast.add({ title: fields ? t('reviews.form.fixErrors') : t('reviews.form.errors.generic'), color: 'error' })
    idempotencyKey = ''
  }
  finally {
    sending.value = false
  }
}

/** `products.<j>.…` of the sent list → `products.<i>.…` of the cards shown. */
function toCardPaths(fields: Record<string, string>, body: ReviewSubmission) {
  const ids = view.value?.products.map(p => p.id) ?? []
  return Object.fromEntries(Object.entries(fields).map(([k, v]) => {
    const m = /^products\.(\d+)\.(.+)$/.exec(k)
    const id = m ? body.products[Number(m[1])]?.product_id : undefined
    return [id ? `products.${ids.indexOf(id)}.${m![2]}` : k, v]
  }))
}

async function copyReview() {
  try {
    await navigator.clipboard.writeText([form.title.trim(), form.body.trim()].filter(Boolean).join('\n\n'))
    toast.add({ title: t('reviews.google.copied'), icon: 'i-lucide-clipboard-check', color: 'success' })
  }
  catch { /* clipboard refused: nothing to do */ }
}
const editDate = computed(() => (thanks.value?.edit_until ? new Date(thanks.value.edit_until).toLocaleDateString(locale.value, { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) : ''))
const canEdit = computed(() => (mode.value === 'thanks' ? !!thanks.value?.edit_until : !!view.value?.edit.editable))
const experience = computed(() => formatMonth(view.value?.experience.month, locale.value))
</script>

<template>
  <MzContainer class="flex max-w-editorial flex-col gap-12 py-24">
    <MzSkeleton v-if="!view && !failed" class="h-64" />

    <section v-else-if="failed" class="flex flex-col gap-4" data-testid="review-invalid">
      <h1 class="text-display-lg">{{ t('reviews.form.invalid.title') }}</h1>
      <p class="text-body text-muted">{{ t('reviews.form.invalid.text') }}</p>
    </section>

    <section v-else-if="view && (view.state === 'expired' || view.state === 'closed')" class="flex flex-col gap-4" :data-testid="`review-${view.state}`">
      <h1 class="text-display-lg">{{ t(`reviews.form.${view.state}.title`) }}</h1>
      <p class="text-body text-muted">{{ t(`reviews.form.${view.state}.text`) }}</p>
    </section>

    <!-- Thank you: the same for every rating (no review gating). -->
    <section v-else-if="view && (mode === 'thanks' || mode === 'done')" class="flex flex-col gap-6" data-testid="review-thanks">
      <h1 class="text-display-lg">{{ mode === 'thanks' ? t('reviews.form.thanks.title') : t('reviews.form.completed.title') }}</h1>
      <p class="text-body-lg">{{ mode === 'thanks' ? t('reviews.form.thanks.text') : t('reviews.form.completed.text') }}</p>
      <template v-if="canEdit">
        <p v-if="thanks?.edit_until" class="text-small text-muted">{{ t('reviews.form.thanks.edit', { date: editDate }) }}</p>
        <UButton color="neutral" variant="outline" class="self-start" :label="t('reviews.form.thanks.editButton')" data-testid="review-edit" @click="mode === 'thanks' ? (editing = true, mode = 'form') : startEdit()" />
      </template>
      <p v-else class="text-small text-muted">{{ t('reviews.form.completed.closedEdit') }}</p>
      <div v-if="thanks?.google_url" class="flex flex-col gap-3 rounded-lg border border-default p-6" data-testid="review-google">
        <h2 class="text-h4 text-highlighted">{{ t('reviews.google.shareTitle') }}</h2>
        <p class="text-small text-muted">{{ t('reviews.google.shareText') }}</p>
        <div class="flex flex-wrap gap-3">
          <UButton :to="thanks.google_url" target="_blank" rel="noopener" external icon="i-simple-icons-google" :label="t('reviews.google.shareButton')" @click="track('review_google_click', { place: 'thanks' })" />
          <UButton v-if="form.body" color="neutral" variant="outline" icon="i-lucide-clipboard" :label="t('reviews.google.copy')" @click="copyReview" />
        </div>
      </div>
      <NuxtLink :to="view.policy_url" class="self-start text-small text-muted underline">{{ t('reviews.policy') }}</NuxtLink>
    </section>

    <form v-else-if="view" class="flex flex-col gap-12" novalidate data-testid="review-form" @submit.prevent="submit">
      <header class="flex flex-col gap-3">
        <h1 class="text-display-lg">{{ t('reviews.form.title') }}</h1>
        <p class="text-body-lg text-muted">{{ view.guest.first_name ? t('reviews.form.intro', { name: view.guest.first_name }) : t('reviews.form.introAnonymous') }}</p>
      </header>

      <MzStarInput v-model="form.rating" :label="t('reviews.form.overall')" required :error="message(errors.rating)" />

      <fieldset v-if="view.criteria.length" class="flex flex-col gap-4">
        <legend class="pb-4 text-small font-medium text-highlighted">{{ t('reviews.form.criteria') }}</legend>
        <MzStarInput v-for="c in view.criteria" :key="c" v-model="form.sub_ratings[c]" :label="t(`reviews.criteria.${c}`)" size="md" :error="message(errors[`sub_ratings.${c}`])" />
      </fieldset>

      <UFormField :label="t('reviews.form.titleLabel')" name="title" :error="message(errors.title)">
        <UInput v-model="form.title" :maxlength="limits!.title_max" class="w-full" :aria-invalid="!!errors.title" />
      </UFormField>
      <UFormField :label="t('reviews.form.bodyLabel')" name="body" required :error="message(errors.body)" :hint="t('reviews.form.counter', { n: bodyLength, max: limits!.body_max })" :help="t('reviews.form.minChars', { min: limits!.body_min })">
        <UTextarea v-model="form.body" :rows="8" autoresize :maxlength="limits!.body_max" :placeholder="t('reviews.form.bodyPlaceholder')" class="w-full" :aria-invalid="!!errors.body" data-testid="review-body" />
      </UFormField>

      <fieldset class="grid gap-6 sm:grid-cols-2">
        <legend class="pb-4 text-small font-medium text-highlighted">{{ t('reviews.form.about') }}</legend>
        <UFormField :label="t('reviews.form.travellerType')" name="traveller_type">
          <USelect v-model="form.traveller_type" :items="travellerItems" class="w-full" />
        </UFormField>
        <UFormField v-if="experience" :label="t('reviews.form.month')">
          <UInput :model-value="experience" readonly class="w-full" />
        </UFormField>
      </fieldset>

      <fieldset v-if="view.products.length" class="flex flex-col gap-4">
        <legend class="pb-4 text-small font-medium text-highlighted">{{ t('reviews.form.products') }}</legend>
        <div v-for="(p, i) in view.products" :key="p.id" class="rounded-lg border border-default" :data-testid="`product-card-${i}`">
          <button type="button" class="flex w-full items-center justify-between gap-4 p-4 text-start" :aria-expanded="form.products[p.id]!.open" @click="form.products[p.id]!.open = !form.products[p.id]!.open">
            <span class="font-medium text-highlighted">{{ t('reviews.form.productCard', { name: p.name }) }}</span>
            <UIcon :name="form.products[p.id]!.open ? 'i-lucide-chevron-up' : 'i-lucide-chevron-down'" class="size-5" aria-hidden="true" />
          </button>
          <div v-if="form.products[p.id]!.open" class="flex flex-col gap-6 border-t border-default p-4">
            <MzStarInput v-model="form.products[p.id]!.rating" :label="p.name" size="md" :error="message(errors[`products.${i}.rating`])" />
            <UFormField :label="t('reviews.form.productBody', { name: p.name })">
              <UTextarea v-model="form.products[p.id]!.body" :rows="3" :maxlength="limits!.product_body_max" class="w-full" />
            </UFormField>
            <div v-if="p.criteria.length" class="flex flex-col gap-4">
              <p class="text-small text-muted">{{ t('reviews.form.productCriteria') }}</p>
              <MzStarInput v-for="c in p.criteria" :key="c" v-model="form.products[p.id]!.sub_ratings[c]" :label="t(`reviews.criteria.${c}`)" size="md" />
            </div>
          </div>
        </div>
      </fieldset>

      <fieldset v-if="view.photos.enabled" class="flex flex-col gap-4">
        <legend class="pb-2 text-small font-medium text-highlighted">{{ t('reviews.form.photos') }}</legend>
        <p class="text-small text-muted">{{ t('reviews.form.photosHint', { max: view.photos.max }) }}</p>
        <ul v-if="photos.length" class="flex flex-wrap gap-3">
          <li v-for="p in photos" :key="p.id" class="relative size-24 overflow-hidden rounded-md bg-elevated" data-testid="review-photo">
            <img v-if="p.preview || p.thumb_url" :src="p.preview ?? p.thumb_url!" alt="" class="size-full object-cover">
            <span v-if="p.status !== 'ready'" class="absolute inset-x-0 bottom-0 bg-default/80 px-2 text-caption" :class="p.status === 'failed' ? 'text-error' : 'text-muted'">
              {{ p.status === 'failed' ? t('reviews.form.photoFailed') : t('reviews.form.photoProcessing') }}
            </span>
            <UButton icon="i-lucide-x" size="xs" color="neutral" class="absolute end-1 top-1" :aria-label="t('reviews.form.removePhoto')" @click="removePhoto(p.id)" />
          </li>
        </ul>
        <input ref="fileInput" type="file" :accept="ACCEPT" multiple class="sr-only" data-testid="review-photo-input" @change="addPhotos">
        <UButton v-if="usable.length < view.photos.max" color="neutral" variant="outline" icon="i-lucide-image-plus" class="self-start" :label="t('reviews.form.addPhotos')" @click="fileInput?.click()" />
      </fieldset>

      <fieldset class="grid gap-6 sm:grid-cols-2">
        <UFormField :label="t('reviews.form.displayName')" name="display_name" required :help="t('reviews.form.displayNameHint')" :error="message(errors.display_name)">
          <UInput v-model="form.display_name" :maxlength="limits!.display_name_max" class="w-full" :aria-invalid="!!errors.display_name" />
        </UFormField>
        <UFormField :label="t('reviews.form.country')" name="country" :error="message(errors.country)">
          <USelect v-model="form.country" :items="countryItems" class="w-full" autocomplete="country" />
        </UFormField>
      </fieldset>

      <!-- Honeypot: hidden from people and screen readers, filled by bots. -->
      <div class="sr-only" aria-hidden="true">
        <label>Website <input v-model="form.website" type="text" name="website" tabindex="-1" autocomplete="off"></label>
      </div>

      <UFormField name="consent" :error="message(errors.consent)">
        <UCheckbox v-model="form.consent" required :aria-invalid="!!errors.consent" data-testid="review-consent">
          <template #label>
            {{ t('reviews.form.consent') }}
            <NuxtLink :to="view.policy_url" target="_blank" class="underline">{{ t('reviews.policy') }}</NuxtLink>
          </template>
        </UCheckbox>
      </UFormField>

      <UButton type="submit" size="xl" class="self-start" :loading="sending" :label="editing ? t('reviews.form.save') : t('reviews.form.submit')" data-testid="review-submit" />
    </form>
  </MzContainer>
</template>
