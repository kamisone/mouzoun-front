/** One sitemap file of a language (`fr/pages.xml`, `de/activities-2.xml`...), built by the API. */
export default defineEventHandler((event) => {
  const locale = encodeURIComponent(getRouterParam(event, 'locale') ?? '')
  const file = encodeURIComponent(getRouterParam(event, 'file') ?? '')
  return proxySitemap(event, `/v1/seo/sitemaps/${locale}/${file}`)
})
