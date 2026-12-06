<script setup lang="ts">
import type { ReviewItem } from '~/utils/review-types'

/**
 * One published review: who (public name, country, type of trip), the stars with their text,
 * "Vérifié" only when linked to a booking or order, the date of the experience and of
 * publication, the language when it differs from the page, "Lire la suite" for long texts,
 * photos (open the gallery lightbox), the owner's reply indented, any incentive disclosure, and
 * "Signaler".
 */
const props = defineProps<{ review: ReviewItem }>()
const emit = defineEmits<{ photo: [id: string], report: [] }>()
const { t, locale } = useI18n()
const LONG = 420
const expanded = ref(false)
const r = computed(() => props.review)
const long = computed(() => (r.value.body?.length ?? 0) > LONG)
const body = computed(() => (long.value && !expanded.value ? `${r.value.body!.slice(0, LONG).trimEnd()}…` : r.value.body))
const country = computed(() => {
  if (!r.value.country) return null
  try {
    return new Intl.DisplayNames([locale.value], { type: 'region' }).of(r.value.country) ?? r.value.country
  }
  catch { return r.value.country }
})
const language = computed(() => {
  if (r.value.locale === locale.value) return null
  try {
    return new Intl.DisplayNames([locale.value], { type: 'language' }).of(r.value.locale) ?? r.value.locale
  }
  catch { return r.value.locale }
})
const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString(locale.value, { day: 'numeric', month: 'long', year: 'numeric' }) : '')
const stars = computed(() => t('reviews.stars', { n: r.value.rating }, r.value.rating))
</script>

<template>
  <article :id="`review-${r.id}`" class="flex scroll-mt-24 flex-col gap-3 border-b border-default pb-8" :lang="r.locale" data-testid="review-card">
    <header class="flex flex-wrap items-center gap-x-3 gap-y-1 text-small text-muted" :lang="locale">
      <span class="font-medium text-highlighted">{{ r.display_name }}</span>
      <span v-if="country">{{ country }}</span>
      <span v-if="r.traveller_type">{{ t(`reviews.traveller.${r.traveller_type}`) }}</span>
      <UBadge v-if="r.verified" :label="t('reviews.verified')" :title="t('reviews.verifiedHint')" icon="i-lucide-badge-check" color="success" variant="subtle" size="sm" />
      <UBadge v-if="language" :label="language" color="neutral" variant="outline" size="sm" data-testid="review-language" />
    </header>
    <div class="flex flex-wrap items-center gap-3" :lang="locale">
      <MzStars :value="r.rating" :label="stars" />
      <span v-if="r.product_name" class="text-small text-muted">{{ r.product_name }}</span>
    </div>
    <h3 v-if="r.title" class="font-medium text-highlighted">{{ r.title }}</h3>
    <p v-if="body" class="whitespace-pre-line text-body">{{ body }}</p>
    <button v-if="long" type="button" class="self-start text-small font-medium text-highlighted underline" :lang="locale" data-testid="review-more-text" :aria-expanded="expanded" @click="expanded = !expanded">
      {{ expanded ? t('reviews.readLess') : t('reviews.readMore') }}
    </button>
    <ul v-if="r.photos.length" class="flex flex-wrap gap-2" :aria-label="t('reviews.photosOf', { name: r.display_name })">
      <li v-for="p in r.photos" :key="p.id">
        <button type="button" class="block size-24 overflow-hidden rounded-md focus-visible:outline-2 focus-visible:outline-primary" @click="emit('photo', p.id)">
          <img :src="p.square_url ?? p.url" :alt="p.alt" loading="lazy" class="size-full object-cover">
        </button>
      </li>
    </ul>
    <p v-if="r.incentive_disclosure" class="text-small text-warning" :lang="locale">{{ t('reviews.incentive', { text: r.incentive_disclosure }) }}</p>
    <div v-if="r.reply" class="flex flex-col gap-1 border-s-2 border-default ps-4" data-testid="review-reply">
      <p class="text-small font-medium text-highlighted" :lang="locale">{{ t('reviews.reply') }} · {{ day(r.reply.date) }}</p>
      <p class="whitespace-pre-line text-small text-muted" :lang="r.reply.locale ?? undefined">{{ r.reply.body }}</p>
    </div>
    <footer class="flex flex-wrap items-center gap-x-4 gap-y-1 text-caption text-muted" :lang="locale">
      <span v-if="r.experience_month">{{ t('reviews.experience', { month: formatMonth(r.experience_month, locale) }) }}</span>
      <span v-if="r.published_at">{{ t('reviews.published', { date: day(r.published_at) }) }}</span>
      <span>{{ t(`reviews.source.${r.source}`) }}</span>
      <button type="button" class="underline hover:text-highlighted" data-testid="review-report" @click="emit('report')">{{ t('reviews.report.link') }}</button>
    </footer>
  </article>
</template>
