<script setup lang="ts">
import type { ProductReviews } from '~/utils/review-types'

/**
 * The `#avis` section of a stay, activity, package or shop product: rendered with the page (the
 * first reviews are in the HTML, matching the structured data). Below the display threshold the
 * product's own stars are not shown: the camp's summary stands in, labelled "Avis sur le camp",
 * and the product's few reviews still follow.
 */
const props = defineProps<{ block: ProductReviews, productId: string, heading: string }>()
const { t } = useI18n()
const localePath = useLocalePath()
const { track } = useAnalytics()
const rating = ref<number | null>(null)
const shown = computed(() => (props.block.summary.displayable ? props.block.summary : props.block.camp))
const visible = computed(() => !!shown.value?.count || props.block.page.total > 0)

const root = ref<HTMLElement | null>(null)
onMounted(() => {
  if (!root.value || typeof IntersectionObserver === 'undefined') return
  const io = new IntersectionObserver((entries) => {
    if (entries.some(e => e.isIntersecting)) {
      track('review_section_view', { product_id: props.productId, count: props.block.summary.count })
      io.disconnect()
    }
  }, { threshold: 0.25 })
  io.observe(root.value)
  onBeforeUnmount(() => io.disconnect())
})
</script>

<template>
  <section v-if="visible" id="avis" ref="root" class="flex scroll-mt-24 flex-col gap-8" aria-labelledby="reviews-title" data-testid="product-reviews">
    <h2 id="reviews-title" class="text-h2">{{ props.heading }}</h2>
    <p v-if="!props.block.summary.displayable && props.block.camp?.count" class="text-small text-muted">{{ t('reviews.campFallback') }}</p>
    <ReviewSummary
      v-if="shown"
      v-model:rating="rating"
      :summary="shown"
      :google="props.block.google"
      :policy-url="props.block.policy_url"
      :caption="props.block.summary.displayable ? undefined : t('reviews.campReviews')"
    />
    <ReviewList v-if="props.block.page.total" v-model:rating="rating" :initial="props.block.page" :query="{ product_id: props.productId }" />
    <NuxtLink :to="localePath({ name: 'reviews' })" class="link-underline self-start text-small font-medium text-highlighted">{{ t('reviews.title') }}</NuxtLink>
  </section>
</template>
