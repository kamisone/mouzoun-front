<script setup lang="ts">
// URL segment per language, same as the API's route registry (back/src/modules/seo/routes.rs
// `segment("reviews", …)`).
definePageMeta({ i18n: { paths: { fr: '/avis', en: '/reviews', ar: '/تقييم', es: '/opiniones', de: '/bewertungen' } } })

/**
 * The public reviews page: the camp's summary and every published review (camp and products),
 * filterable, with the camp's `Campground` structured data from the API (one generator). Linked
 * from the footer and from every review block ("Comment nous recueillons les avis" next to it).
 */
const { t } = useI18n()
const api = useReviewsApi()
const route = useRoute()
const initialPage = computed(() => Math.max(1, Number.parseInt(String(route.query.page ?? '1'), 10) || 1))

const { data: summary } = await useAsyncData('reviews-page-summary', () => api.summary({ subject: 'camp' }))
const { data: list } = await useAsyncData(() => `reviews-page-list-${initialPage.value}`, () => api.list({ page: initialPage.value }), { watch: [initialPage] })
const rating = ref<number | null>(null)

useSeo({ title: () => `${t('reviews.pageTitle')} · ${t('common.siteName')}`, description: () => t('reviews.pageDescription') })
useHead(() => ({
  script: summary.value?.json_ld ? [{ type: 'application/ld+json', innerHTML: JSON.stringify(summary.value.json_ld) }] : [],
}))
</script>

<template>
  <MzContainer class="flex flex-col gap-12 py-12 pt-24">
    <header class="flex max-w-editorial flex-col gap-4">
      <h1 class="text-display-lg">{{ t('reviews.pageTitle') }}</h1>
      <p class="text-body-lg text-muted">{{ t('reviews.pageDescription') }}</p>
    </header>
    <div class="grid gap-12 lg:grid-cols-12">
      <aside class="lg:col-span-4">
        <ReviewSummary v-if="summary" v-model:rating="rating" :summary="summary.summary" :google="summary.google" :policy-url="summary.policy_url" />
      </aside>
      <div class="lg:col-span-8">
        <ReviewList v-if="list" v-model:rating="rating" :initial="list" subjects />
      </div>
    </div>
  </MzContainer>
</template>
