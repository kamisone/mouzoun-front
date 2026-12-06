<script setup lang="ts">
import type { RenderedSection } from '~/utils/page-types'
import type { ReviewGoogleLine, ReviewItem, ReviewSummary } from '~/utils/review-types'

/**
 * Published reviews chosen by the section (featured, minimum rating, count) and the summary with
 * its text equivalent. The API adds the camp's structured data once per page (services/reviews).
 * Google's own numbers are shown apart, never merged with ours.
 */
const props = defineProps<{ section: RenderedSection, index: number }>()
const { t, locale } = useI18n()
const { text } = useSectionContext(() => props.section)
const localePath = useLocalePath()
const reviews = computed(() => (props.section.data.reviews ?? []) as ReviewItem[])
const summary = computed(() => props.section.data.summary as ReviewSummary | undefined)
const google = computed(() => (props.section.data.google ?? null) as ReviewGoogleLine | null)
const policyUrl = computed(() => props.section.data.policy_url as string | undefined)
const country = (code: string | null) => {
  if (!code) return undefined
  try {
    return new Intl.DisplayNames([locale.value], { type: 'region' }).of(code)
  }
  catch { return code }
}
const origin = (r: ReviewItem) => [country(r.country), formatMonth(r.experience_month, locale.value)].filter(Boolean).join(' · ') || undefined
const label = computed(() => (summary.value?.average
  ? t('reviews.outOf', { average: formatAverage(summary.value.average, locale.value), count: summary.value.count }, summary.value.count)
  : ''))
</script>

<template>
  <MzSectionContainer :section="props.section">
    <MzSectionHeading :section="props.section" />
    <div v-if="props.section.settings.show_summary && summary?.displayable && summary.average" class="-mt-8 mb-12 flex flex-wrap items-center gap-x-4 gap-y-2 text-body-lg">
      <MzStars :value="summary.average" :label="label" />
      <span aria-hidden="true">{{ t('sections.rating', { average: formatAverage(summary.average, locale), count: summary.count }) }}</span>
      <a v-if="google?.profile_url" :href="google.profile_url" target="_blank" rel="noopener" class="link-underline text-small text-muted">{{ t('reviews.google.see') }}</a>
    </div>
    <MzCarousel v-if="props.section.settings.layout !== 'grid'" :count="reviews.length" :label="text(props.section.content.title) || t('sections.reviews')" slide-class="basis-full md:basis-1/2">
      <template #default="{ index: i }">
        <MzTestimonial :quote="reviews[i]!.body || reviews[i]!.title || ''" :author="reviews[i]!.display_name" :origin="origin(reviews[i]!)" :rating="reviews[i]!.rating" />
      </template>
    </MzCarousel>
    <ul v-else class="grid gap-12 md:grid-cols-2">
      <li v-for="r in reviews" :key="r.id">
        <MzTestimonial :quote="r.body || r.title || ''" :author="r.display_name" :origin="origin(r)" :rating="r.rating" />
      </li>
    </ul>
    <p class="flex flex-wrap gap-x-6 gap-y-2 pt-8 text-small">
      <NuxtLink :to="localePath({ name: 'reviews' })" class="link-underline font-medium text-highlighted">{{ t('reviews.title') }}</NuxtLink>
      <NuxtLink v-if="policyUrl" :to="policyUrl" class="text-muted underline">{{ t('reviews.policy') }}</NuxtLink>
    </p>
  </MzSectionContainer>
</template>
