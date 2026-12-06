<script setup lang="ts">
definePageMeta({ i18n: { paths: { fr: '/avis/[token]/unsubscribe', en: '/reviews/[token]/unsubscribe', ar: '/تقييم/[token]/unsubscribe', es: '/opiniones/[token]/unsubscribe', de: '/bewertungen/[token]/unsubscribe' } } })

/**
 * "Ne plus recevoir de demandes d'avis" (footer link of the review emails). Opening the page
 * changes nothing (mail scanners open links): the guest confirms with the button.
 */
const { t } = useI18n()
const route = useRoute()
const localePath = useLocalePath()
const api = useReviewsApi()
const token = computed(() => String(route.params.token ?? ''))
const state = ref<'loading' | 'ready' | 'done' | 'already' | 'invalid'>('loading')
const sending = ref(false)
const failed = ref(false)

useHead({ meta: [{ name: 'robots', content: 'noindex, nofollow' }, { name: 'referrer', content: 'no-referrer' }] })
useSeo({ title: () => `${t('reviews.unsubscribe.title')} · ${t('common.siteName')}`, description: () => t('reviews.unsubscribe.text') })

onMounted(async () => {
  try {
    const s = await api.unsubscribe.status(token.value)
    state.value = s.unsubscribed ? 'already' : 'ready'
  }
  catch {
    state.value = 'invalid'
  }
})
async function confirm() {
  sending.value = true
  failed.value = false
  try {
    await api.unsubscribe.confirm(token.value)
    state.value = 'done'
  }
  catch {
    failed.value = true
  }
  finally {
    sending.value = false
  }
}
</script>

<template>
  <MzContainer class="flex max-w-editorial flex-col gap-6 py-24">
    <h1 class="text-display-lg">{{ t('reviews.unsubscribe.title') }}</h1>
    <MzSkeleton v-if="state === 'loading'" class="h-24" />
    <template v-else-if="state === 'ready'">
      <p class="text-body">{{ t('reviews.unsubscribe.text') }}</p>
      <div class="flex flex-wrap gap-4">
        <UButton :loading="sending" :label="t('reviews.unsubscribe.confirm')" data-testid="unsubscribe-confirm" @click="confirm" />
        <UButton :to="localePath({ name: 'reviews-token', params: { token } })" color="neutral" variant="outline" :label="t('reviews.unsubscribe.giveReview')" />
      </div>
      <p v-if="failed" class="text-small text-error" role="alert">{{ t('reviews.unsubscribe.failed') }}</p>
    </template>
    <p v-else-if="state === 'done'" class="text-body" role="status" data-testid="unsubscribe-done">{{ t('reviews.unsubscribe.done') }}</p>
    <p v-else-if="state === 'already'" class="text-body">{{ t('reviews.unsubscribe.already') }}</p>
    <p v-else class="text-body">{{ t('reviews.form.invalid.text') }}</p>
  </MzContainer>
</template>
