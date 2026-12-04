import { setIntlLocales } from '~/utils/i18n-format'

/**
 * Loads the public languages once (server render, or the browser for client-only pages) and
 * applies what does not depend on the page: the Intl tag of each language, and the fallback of a
 * UI string missing at runtime (`fallback_code`: es → en → fr), never the key name.
 */
export default defineNuxtPlugin({
  name: 'mz-public-locales',
  dependsOn: ['i18n:plugin'],
  async setup(nuxtApp) {
    const { state } = usePublicLocales()
    if (!state.value.locales.length) {
      state.value = await $fetch<PublicLocalesState>('/api/_mz/locales', { timeout: 3000 })
        .catch(() => ({ locales: [], fallbacks: {} }))
    }
    const { locales, fallbacks } = state.value
    setIntlLocales(Object.fromEntries(locales.map(l => [l.code, l.intl_locale])))
    const defaultCode = locales.find(l => l.is_default)?.code ?? 'fr'
    const codes = new Set([...Object.keys(fallbacks), ...locales.map(l => l.code)])
    if (codes.size) {
      const i18n = nuxtApp.$i18n as unknown as { fallbackLocale: { value: unknown } }
      i18n.fallbackLocale.value = {
        ...Object.fromEntries([...codes].map(c => [c, fallbackChain(c, fallbacks, defaultCode)])),
        default: [defaultCode],
      }
    }
  },
})
