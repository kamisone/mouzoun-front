<script setup lang="ts">
import type { ReviewGoogleLine, ReviewSummary } from '~/utils/review-types'

/**
 * Rating summary: big average, stars with their text equivalent ("4,8 sur 5, 37 avis"),
 * histogram bars that filter the list (`v-model:rating`), sub-ratings, the Google profile link
 * and Google's own numbers on a separate, labelled line (never merged with ours), and the link
 * to "Comment nous recueillons les avis".
 */
const props = withDefaults(defineProps<{
  summary: ReviewSummary
  google?: ReviewGoogleLine | null
  policyUrl?: string
  /** "Avis sur le camp" when the camp stands in for a product without enough reviews. */
  caption?: string
}>(), { google: null, policyUrl: undefined, caption: undefined })
const rating = defineModel<number | null>('rating', { default: null })
const { t, locale } = useI18n()
const { track } = useAnalytics()

const average = computed(() => formatAverage(props.summary.average, locale.value))
const text = computed(() => t('reviews.outOf', { average: average.value, count: props.summary.count }, props.summary.count))
const max = computed(() => Math.max(1, ...props.summary.histogram))
const bars = computed(() => [5, 4, 3, 2, 1].map(stars => ({ stars, count: props.summary.histogram[stars - 1] ?? 0 })))
const googleDate = computed(() => (props.google?.updated_on ? new Date(`${props.google.updated_on}T12:00:00Z`).toLocaleDateString(locale.value, { day: 'numeric', month: 'long', year: 'numeric' }) : ''))
function toggle(stars: number) {
  rating.value = rating.value === stars ? null : stars
}
</script>

<template>
  <div class="flex flex-col gap-6" data-testid="review-summary">
    <p v-if="props.caption" class="eyebrow">{{ props.caption }}</p>
    <div v-if="props.summary.count" class="flex items-center gap-4">
      <span class="font-display text-display-lg text-highlighted" aria-hidden="true">{{ average }}</span>
      <div class="flex flex-col gap-1">
        <MzStars :value="props.summary.average ?? 0" size="lg" :label="text" />
        <span class="text-small text-muted" aria-hidden="true">{{ t('reviews.count', { count: props.summary.count }, props.summary.count) }}</span>
      </div>
    </div>
    <p v-else class="text-body text-muted">{{ t('reviews.none') }}</p>

    <ul v-if="props.summary.count" class="flex flex-col gap-2">
      <li v-for="b in bars" :key="b.stars">
        <button
          type="button"
          class="flex w-full items-center gap-3 rounded-sm text-small focus-visible:outline-2 focus-visible:outline-primary"
          :class="rating === b.stars ? 'text-highlighted' : 'text-muted hover:text-highlighted'"
          :aria-pressed="rating === b.stars"
          :aria-label="`${t('reviews.filterStars', { stars: b.stars })} (${t('reviews.histogram', { stars: b.stars, count: b.count })})`"
          :disabled="!b.count"
          :data-testid="`histogram-${b.stars}`"
          @click="toggle(b.stars)"
        >
          <span class="w-4 shrink-0 tabular-nums">{{ b.stars }}</span>
          <UIcon name="i-lucide-star" class="size-3 shrink-0 text-primary" aria-hidden="true" />
          <span class="relative h-2 flex-1 overflow-hidden rounded-full bg-elevated" aria-hidden="true">
            <span class="absolute inset-y-0 start-0 rounded-full bg-primary" :style="{ width: `${(b.count / max) * 100}%` }" />
          </span>
          <span class="w-8 shrink-0 text-end tabular-nums" aria-hidden="true">{{ b.count }}</span>
        </button>
      </li>
    </ul>
    <button v-if="rating" type="button" class="self-start text-small text-highlighted underline" @click="rating = null">{{ t('reviews.clearFilter') }}</button>

    <dl v-if="props.summary.criteria.length" class="grid gap-x-8 gap-y-2 sm:grid-cols-2">
      <div v-for="c in props.summary.criteria" :key="c.code" class="flex items-center gap-3 text-small">
        <dt class="w-32 shrink-0 text-muted">{{ t(`reviews.criteria.${c.code}`) }}</dt>
        <dd class="flex flex-1 items-center gap-2">
          <span class="relative h-2 flex-1 overflow-hidden rounded-full bg-elevated" aria-hidden="true">
            <span class="absolute inset-y-0 start-0 rounded-full bg-primary" :style="{ width: `${(c.average / 5) * 100}%` }" />
          </span>
          <span class="tabular-nums text-highlighted">{{ formatAverage(c.average, locale) }}</span>
        </dd>
      </div>
    </dl>

    <div class="flex flex-col gap-2 text-small">
      <template v-if="props.google?.profile_url">
        <a :href="props.google.profile_url" target="_blank" rel="noopener" class="link-underline self-start font-medium text-highlighted" data-testid="google-profile" @click="track('review_google_click', { place: 'summary' })">
          {{ t('reviews.google.see') }}
        </a>
        <p v-if="props.google.rating && props.google.count && props.google.updated_on" class="text-muted">
          {{ t('reviews.google.line', { rating: formatAverage(props.google.rating, locale), count: props.google.count, date: googleDate }) }}
        </p>
      </template>
      <NuxtLink v-if="props.policyUrl" :to="props.policyUrl" class="self-start text-muted underline hover:text-highlighted">{{ t('reviews.policy') }}</NuxtLink>
    </div>
  </div>
</template>
