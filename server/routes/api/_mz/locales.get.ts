/** Public languages for the Nuxt app (plugins/public-locales.ts), from the process copy. */
export default defineEventHandler(async (event) => {
  setResponseHeader(event, 'Cache-Control', 'public, max-age=15')
  const { locales, fallbacks } = await publicLocales(event)
  return { locales, fallbacks }
})
