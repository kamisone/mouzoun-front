<script setup lang="ts">
/**
 * Cookie banner (CNIL): shown until the visitor chooses; "Refuse" is a button exactly like
 * "Accept"; closing it without choosing is not consent. The choice lasts 6 months and can be
 * changed from the footer ("Cookies").
 *
 * Not a dialog: it blocks nothing (no overlay, no focus trap, the page stays usable), so it is a
 * region named by its title. It comes right after the skip link in the page (layouts/default.vue)
 * so the keyboard reaches it early; focus is never moved into it. It sits above a fixed bottom
 * action bar (`--mz-bottom-bar`, set by the booking widget on phones) instead of covering it.
 */
import { googleTags } from '~/utils/google-tags'

const { t } = useI18n()
const { open, panel, choices, init, decide, save } = useConsent()
const { data: config } = useShopConfig()
const legalLink = useLegalLink()
const policy = computed(() => (config.value ? legalLink('cookies')?.to ?? null : null))
onMounted(init)

// "Personnaliser": the two measurements, one switch each. The full one needs the anonymous one.
// Advertising (Google Ads) is offered only when the owner set up a conversion.
const draft = reactive({ anonymous: true, analytics: false, marketing: false })
watch(panel, (shown) => {
  if (!shown) return
  draft.anonymous = choices.value?.anonymous ?? true
  draft.analytics = choices.value?.analytics ?? false
  draft.marketing = choices.value?.marketing ?? false
}, { immediate: true })
watch(() => draft.anonymous, (on) => {
  if (!on) draft.analytics = false
})
const ads = computed(() => !!googleTags.value?.ads)
const ga4 = computed(() => !!googleTags.value?.ga4)
function saveDraft() {
  save({ analytics: draft.analytics, marketing: ads.value && draft.marketing, anonymous: draft.anonymous })
}
</script>

<template>
  <section
    v-if="open"
    aria-labelledby="cookie-title"
    aria-describedby="cookie-text"
    class="fixed inset-x-4 bottom-[calc(1rem+var(--mz-bottom-bar,0px))] z-(--z-toast) mx-auto flex max-w-2xl flex-col gap-4 rounded-md border border-default bg-elevated p-6 shadow-lifted"
    data-testid="cookie-banner"
  >
    <h2 id="cookie-title" class="font-display text-h4 text-highlighted">{{ t('consent.title') }}</h2>
    <p id="cookie-text" class="text-small text-default">
      {{ t('consent.text') }}
      <NuxtLink v-if="policy" :to="policy" class="underline">{{ t('consent.policy') }}</NuxtLink>
    </p>
    <div class="grid gap-3 sm:grid-cols-2">
      <UButton :label="t('consent.reject')" color="neutral" variant="solid" size="lg" block data-testid="cookie-reject" @click="decide('denied')" />
      <UButton :label="t('consent.accept')" color="neutral" variant="solid" size="lg" block data-testid="cookie-accept" @click="decide('granted')" />
    </div>
    <UButton
      v-if="!panel"
      :label="t('consent.customize')"
      color="neutral"
      variant="link"
      class="self-start p-0"
      aria-controls="cookie-preferences"
      :aria-expanded="false"
      data-testid="cookie-customize"
      @click="panel = true"
    />
    <fieldset v-else id="cookie-preferences" class="flex flex-col gap-4 border-t border-default pt-4" data-testid="cookie-preferences">
      <legend class="sr-only">{{ t('consent.preferences') }}</legend>
      <USwitch
        v-model="draft.anonymous"
        :label="t('consent.anonymous.title')"
        :description="t('consent.anonymous.text')"
        data-testid="cookie-anonymous"
      />
      <USwitch
        v-model="draft.analytics"
        :disabled="!draft.anonymous"
        :label="t('consent.full.title')"
        :description="t('consent.full.text')"
        data-testid="cookie-analytics"
      />
      <p v-if="ga4" class="-mt-2 ps-12 text-caption text-muted" data-testid="cookie-google">{{ t('consent.google') }}</p>
      <USwitch
        v-if="ads"
        v-model="draft.marketing"
        :label="t('consent.marketing.title')"
        :description="t('consent.marketing.text')"
        data-testid="cookie-marketing"
      />
      <UButton :label="t('consent.save')" color="neutral" variant="outline" size="lg" class="self-start" data-testid="cookie-save" @click="saveDraft" />
    </fieldset>
  </section>
</template>
