<script setup lang="ts">
import type { GalleryPhoto } from '~/utils/page-types'
import type { ReviewItem, ReviewPage, ReviewQuery, ReviewSort } from '~/utils/review-types'

/**
 * Published reviews: sort, language filter ("Toutes les langues / Français…"), star filter (from
 * the summary's histogram, `v-model:rating`), cards, "Voir plus d'avis" (with a real `?page=`
 * link for search engines), photos in the gallery lightbox, "Signaler". The first page comes
 * rendered with the page (`initial`), so what search engines see matches the structured data.
 */
const props = withDefaults(defineProps<{
  initial: ReviewPage
  query?: Pick<ReviewQuery, 'subject' | 'product_id'>
  /** Shows the "Le camp / Hébergements et activités" filter (the reviews page). */
  subjects?: boolean
}>(), { query: () => ({}), subjects: false })
const rating = defineModel<number | null>('rating', { default: null })
const { t, locale } = useI18n()
const api = useReviewsApi()
const route = useRoute()

const items = ref<ReviewItem[]>([...props.initial.items])
const page = ref(props.initial.page)
const pages = ref(props.initial.pages)
const total = ref(props.initial.total)
const sort = ref<ReviewSort>('recent')
const lang = ref<string>('all')
const subject = ref<'all' | 'camp' | 'product'>('all')
const loading = ref(false)
watch(() => props.initial, (p) => {
  items.value = [...p.items]
  page.value = p.page
  pages.value = p.pages
  total.value = p.total
})

const languageName = (code: string) => {
  try {
    return new Intl.DisplayNames([locale.value], { type: 'language' }).of(code) ?? code
  }
  catch { return code }
}
const languageItems = computed(() => [{ value: 'all', label: t('reviews.languages.all') }, ...props.initial.languages.map(l => ({ value: l, label: languageName(l) }))])
const sortItems = computed(() => (['recent', 'highest', 'lowest', 'photos'] as ReviewSort[]).map(s => ({ value: s, label: t(`reviews.sort.${s}`) })))
const subjectItems = computed(() => [
  { value: 'all', label: t('reviews.subject.all') },
  { value: 'camp', label: t('reviews.subject.camp') },
  { value: 'product', label: t('reviews.subject.product') },
])

function q(p: number): ReviewQuery {
  return {
    ...props.query,
    ...(subject.value !== 'all' ? { subject: subject.value } : {}),
    sort: sort.value,
    page: p,
    ...(rating.value ? { rating: rating.value } : {}),
    ...(lang.value !== 'all' ? { lang: lang.value } : {}),
  }
}
async function load(p: number, append: boolean) {
  loading.value = true
  try {
    const res = await api.list(q(p))
    items.value = append ? [...items.value, ...res.items] : res.items
    page.value = res.page
    pages.value = res.pages
    total.value = res.total
  }
  finally {
    loading.value = false
  }
}
watch([sort, lang, rating, subject], () => load(1, false))
const nextHref = computed(() => ({ query: { ...route.query, page: String(page.value + 1) }, hash: route.hash }))

// ---- Photos in the gallery lightbox -----------------------------------------------------------
const photoId = ref<string | null>(null)
const GalleryLightbox = defineAsyncComponent(() => import('~/components/gallery/GalleryLightbox.vue'))
const lightboxItems = computed<GalleryPhoto[]>(() => items.value.flatMap(r => r.photos.map(p => ({
  album_id: r.id,
  caption: r.display_name,
  media: {
    id: p.id, kind: 'image', mime_type: 'image/webp', url: p.url, width: p.width, height: p.height,
    srcset: p.srcset.split(',').map(s => s.trim().split(/\s+/)).filter(([u, w]) => u && w).map(([u, w]) => ({ url: u!, width: Number.parseInt(w!, 10) })),
    blurhash: p.blurhash, placeholder: null, position: null, alt: p.alt,
  },
}))))

// ---- Report ------------------------------------------------------------------------------------
const reporting = ref<string | null>(null)
const reportOpen = computed({ get: () => !!reporting.value, set: (v) => { if (!v) reporting.value = null } })
</script>

<template>
  <div class="flex flex-col gap-8" data-testid="review-list">
    <div class="flex flex-wrap items-end gap-4">
      <UFormField v-if="props.subjects" :label="t('reviews.subject.label')">
        <USelect v-model="subject" :items="subjectItems" class="w-56" />
      </UFormField>
      <UFormField :label="t('reviews.sort.label')">
        <USelect v-model="sort" :items="sortItems" class="w-56" data-testid="review-sort" />
      </UFormField>
      <UFormField v-if="props.initial.languages.length > 1" :label="t('reviews.languages.label')">
        <USelect v-model="lang" :items="languageItems" class="w-56" data-testid="review-lang" />
      </UFormField>
    </div>
    <p class="sr-only" aria-live="polite">{{ t('reviews.count', { count: total }, total) }}</p>
    <p v-if="!items.length" class="text-body text-muted">{{ t('reviews.none') }}</p>
    <ul class="flex flex-col gap-8" :aria-busy="loading">
      <li v-for="r in items" :key="r.id">
        <ReviewCard :review="r" @photo="id => (photoId = id)" @report="reporting = r.id" />
      </li>
    </ul>
    <NuxtLink
      v-if="page < pages"
      :to="nextHref"
      rel="next"
      class="self-start rounded-md border border-default px-4 py-2 text-small font-medium text-highlighted hover:bg-elevated"
      data-testid="review-more"
      @click.prevent="load(page + 1, true)"
    >
      {{ t('reviews.loadMore') }}
    </NuxtLink>
    <GalleryLightbox
      v-if="photoId"
      :items="lightboxItems"
      :total="lightboxItems.length"
      :photo="photoId"
      :title="t('reviews.title')"
      :settings="{ allow_share: false, allow_download: false }"
      :has-more="false"
      share-url=""
      analytics-label="reviews"
      @go="id => (photoId = id)"
      @close="photoId = null"
    />
    <ReviewReportDialog v-model:open="reportOpen" :review-id="reporting" />
  </div>
</template>
