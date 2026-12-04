<script setup lang="ts">
import * as uiLocales from '@nuxt/ui/locale'

const { locale } = useI18n()
// <html lang dir> from the language's `hreflang` and `is_rtl` (API), else i18n's. Canonical, hreflang and robots from the route registry (the sitemap's
// rule) for public content; i18n's links for the rest (account, cart...).
const head = useLocaleHead()
const seo = useSeoHead()
const { byCode } = usePublicLocales()
useHead(() => {
  const s = seo.value
  const i18nLinks = head.value.link ?? []
  return {
    link: s
      ? [
          ...i18nLinks.filter(l => l.rel !== 'canonical' && l.rel !== 'alternate'),
          ...(s.canonical ? [{ key: 'canonical', rel: 'canonical' as const, href: s.canonical }] : []),
          ...s.alternates.map(a => ({ key: `alt-${a.hreflang}`, rel: 'alternate' as const, hreflang: a.hreflang, href: a.href })),
        ]
      : [...i18nLinks],
    meta: [
      ...(head.value.meta ?? []),
      ...(s?.noindex ? [{ key: 'robots', name: 'robots' as const, content: 'noindex, follow' }] : []),
    ],
  }
})

// The language attributes in an entry of their own, applied after i18n's (which sets its BCP 47
// `language`, `es-ES`): the API's `hreflang` (`es`) and `is_rtl` win.
useHead(() => {
  const l = byCode(locale.value)
  return {
    htmlAttrs: {
      lang: l?.hreflang ?? locale.value,
      dir: l ? (l.is_rtl ? 'rtl' : 'ltr') : head.value.htmlAttrs.dir,
    },
  }
}, { tagPriority: 'low' })

// Nuxt UI components (calendar, pagination, dialogs...) follow the language and direction.
const uiLocale = computed(() => uiLocales[locale.value as keyof typeof uiLocales] ?? uiLocales.fr)
</script>

<template>
  <UApp :locale="uiLocale" :toaster="{ position: 'bottom-right' }">
    <NuxtLayout>
      <NuxtPage />
    </NuxtLayout>
  </UApp>
</template>
