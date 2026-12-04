/**
 * vue-i18n options. A UI string missing at runtime falls back along the languages'
 * `fallback_code` (set by plugins/public-locales.ts; French until then), never to the key name.
 * In production each missing key is logged once per language; in development vue-i18n warns.
 */
const logged = new Set<string>()

export default defineI18nConfig(() => ({
  fallbackLocale: 'fr',
  fallbackWarn: false,
  missingWarn: import.meta.dev,
  missing: (locale: string, key: string) => {
    if (import.meta.dev || logged.has(`${locale}:${key}`)) return
    logged.add(`${locale}:${key}`)
    console.warn(`[i18n] missing UI string ${key} in ${locale}`)
  },
}))
