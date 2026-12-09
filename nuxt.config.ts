import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

// UI languages: one strings file per language (i18n/locales/<code>.json), its `locale` block
// giving the native name, the BCP 47 tag (og:locale, Intl), the direction and the order. Every file is
// built; the API's `locales` table decides at runtime which ones the public site serves
// (server/middleware/locale-gate.ts), so a new language is a row plus a file, no config change.
const localesDir = fileURLToPath(new URL('./i18n/locales', import.meta.url))
const uiLocales = readdirSync(localesDir)
  .filter(f => /^[a-z]{2,3}\.json$/.test(f))
  .map((file) => {
    const meta = (JSON.parse(readFileSync(`${localesDir}/${file}`, 'utf8')) as { locale?: { name?: string, language?: string, dir?: string, order?: string } }).locale ?? {}
    const code = file.slice(0, -5)
    return { code, file, name: meta.name ?? code, language: meta.language ?? code, dir: (meta.dir === 'rtl' ? 'rtl' : 'ltr') as 'rtl' | 'ltr', order: Number(meta.order ?? 99) }
  })
  // Same order as `locales.sort_order` (admin tabs; the public switcher reads the API's order).
  .sort((a, b) => a.order - b.order || a.code.localeCompare(b.code))
  .map(({ order: _order, ...l }) => l)

// Image hosts @nuxt/image may optimise (public GCS bucket, CDN). Comma-separated, build time.
const imageDomains = (process.env.NUXT_IMAGE_DOMAINS ?? 'storage.googleapis.com')
  .split(',')
  .map(d => d.trim())
  .filter(Boolean)

export default defineNuxtConfig({
  compatibilityDate: '2026-11-01',
  devtools: { enabled: true },

  // @nuxt/ui brings Tailwind CSS v4, color-mode, icons and @nuxt/fonts.
  modules: ['@nuxt/ui', '@nuxtjs/i18n', '@nuxt/image', '@vueuse/nuxt', '@nuxt/eslint'],
  css: ['~/assets/css/main.css'],
  // Components are organised in folders (base/, layout/...) but named by their file: <MzPrice>.
  // Page builder sections are loaded by <PageSections> (lazy imports); registered as <SectionHero>…
  // so their short names never clash. Nested directories must be listed first.
  components: [
    { path: '~/components/sections', prefix: 'Section', pathPrefix: false },
    { path: '~/components', pathPrefix: false },
  ],

  // Public site: light by default (an explicit choice is remembered; admin defaults to
  // "system", see app/composables/useThemePreference.ts). The inline script avoids any flash.
  colorMode: {
    preference: 'light',
    fallback: 'light',
    storageKey: 'mz-color-mode',
  },

  fonts: {
    defaults: { weights: [400, 500], styles: ['normal'], subsets: ['latin', 'latin-ext'] },
    families: [
      { name: 'Cormorant Garamond', provider: 'google', weights: [400, 500], styles: ['normal', 'italic'] },
      { name: 'Inter', provider: 'google', weights: [400, 500] },
      { name: 'Noto Naskh Arabic', provider: 'google', subsets: ['arabic'], weights: [400, 500, 600] },
      { name: 'IBM Plex Sans Arabic', provider: 'google', subsets: ['arabic'], weights: [400, 500] },
    ],
  },

  image: {
    domains: imageDomains,
    format: ['avif', 'webp'],
    quality: 75,
    // @nuxt/image 2 has no `xs` screen: `sizes="xs:80px"` (thumbnails) gave no src at all and
    // `xs:100vw` entries were dropped. Same values as app/utils/image-sizes.ts.
    screens: { 'xs': 320, 'sm': 640, 'md': 768, 'lg': 1024, 'xl': 1280, '2xl': 1536 },
  },

  eslint: { config: { stylistic: false } },

  // Request-scoped context (`useEvent()`): a language preview token reaches the API calls of its
  // own request only (server/plugins/locale-preview.ts).
  nitro: { experimental: { asyncContext: true } },

  runtimeConfig: {
    // Server-side API URL (inside Docker network); override with NUXT_API_INTERNAL_BASE
    apiInternalBase: 'http://localhost:8080',
    // Shared with the API's INTERNAL_API_TOKEN (redirect / 404 visit counts); NUXT_INTERNAL_API_TOKEN
    internalApiToken: '',
    // production: robots.txt allows crawling; anything else is never indexed. NUXT_SITE_ENV
    siteEnv: 'development',
    public: {
      // Browser-side API URL; override with NUXT_PUBLIC_API_BASE
      apiBase: 'http://localhost:8080',
      // Absolute base for hreflang/canonical SEO links; override with NUXT_PUBLIC_I18N_BASE_URL
      i18n: { baseUrl: 'http://localhost:3001' },
      // Default social sharing image (absolute URL); override with NUXT_PUBLIC_OG_IMAGE
      ogImage: '',
      // Serve /_styleguide outside dev without staff login (CI accessibility checks only)
      styleguide: false,
      // Languages with a strings file (build time); which ones are public comes from the API.
      uiLocales: uiLocales.map(l => l.code),
    },
  },

  i18n: {
    strategy: 'prefix_except_default',
    defaultLocale: 'fr',
    locales: uiLocales,
    // The root `/` is negotiated on the server among the public languages only (cookie
    // `mz-locale` set by the switcher, then Accept-Language): server/middleware/locale-gate.ts.
    detectBrowserLanguage: false,
    // Pages opt out of localized routes with definePageMeta({ i18n: false }) (used by /admin)
    customRoutes: 'meta',
  },

  routeRules: {
    // Personal and back-office routes below say `cache: false`: in Nitro, `swr: false` does not
    // undo the `cache` they inherit from `/**`, so a page rendered for one visitor could be
    // served to the next (tests/fullstack/privacy.spec.ts checks two visitors never mix).
    // Public pages: cache rendered HTML at the server (stale-while-revalidate)
    '/**': { swr: 300 },
    // Self-hosted map (scripts/map-assets.mjs): binary tiles and glyphs, never through the HTML
    // cache (it corrupts binary bodies); tile URLs carry the build, so they can be kept a year.
    '/map/**': { cache: false, headers: { 'Cache-Control': 'public, max-age=31536000, immutable' } },
    // Admin back-office: client-rendered SPA, never cached or indexed
    // `/**` patterns do not match the bare path: the dashboard needs its own rule.
    '/admin': { ssr: false, cache: false, headers: { 'X-Robots-Tag': 'noindex, nofollow', 'Cache-Control': 'no-store' } },
    '/admin/**': { ssr: false, cache: false, headers: { 'X-Robots-Tag': 'noindex, nofollow', 'Cache-Control': 'no-store' } },
    // Style guide: client-rendered review tool, guarded by app/middleware/styleguide.ts
    '/_styleguide': { ssr: false, cache: false, headers: { 'X-Robots-Tag': 'noindex, nofollow' } },
    '/*/_styleguide': { ssr: false, cache: false, headers: { 'X-Robots-Tag': 'noindex, nofollow' } },
    // Booking funnel and guest pages: personal, never cached nor indexed.
    '/trip': { cache: false, headers: { 'X-Robots-Tag': 'noindex', 'Cache-Control': 'no-store' } },
    '/*/trip': { cache: false, headers: { 'X-Robots-Tag': 'noindex', 'Cache-Control': 'no-store' } },
    '/checkout': { cache: false, headers: { 'X-Robots-Tag': 'noindex', 'Cache-Control': 'no-store' } },
    '/*/checkout': { cache: false, headers: { 'X-Robots-Tag': 'noindex', 'Cache-Control': 'no-store' } },
    '/booking/**': { ssr: false, cache: false, headers: { 'X-Robots-Tag': 'noindex', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' } },
    '/*/booking/**': { ssr: false, cache: false, headers: { 'X-Robots-Tag': 'noindex', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' } },
    // Shop: cart, checkout and order pages are personal (never cached nor indexed).
    '/boutique/cart': { cache: false, headers: { 'X-Robots-Tag': 'noindex', 'Cache-Control': 'no-store' } },
    '/*/boutique/cart': { cache: false, headers: { 'X-Robots-Tag': 'noindex', 'Cache-Control': 'no-store' } },
    '/*/shop/cart': { cache: false, headers: { 'X-Robots-Tag': 'noindex', 'Cache-Control': 'no-store' } },
    '/*/tienda/cart': { cache: false, headers: { 'X-Robots-Tag': 'noindex', 'Cache-Control': 'no-store' } },
    '/boutique/checkout': { cache: false, headers: { 'X-Robots-Tag': 'noindex', 'Cache-Control': 'no-store' } },
    '/*/boutique/checkout': { cache: false, headers: { 'X-Robots-Tag': 'noindex', 'Cache-Control': 'no-store' } },
    '/*/shop/checkout': { cache: false, headers: { 'X-Robots-Tag': 'noindex', 'Cache-Control': 'no-store' } },
    '/*/tienda/checkout': { cache: false, headers: { 'X-Robots-Tag': 'noindex', 'Cache-Control': 'no-store' } },
    '/boutique/orders/**': { ssr: false, cache: false, headers: { 'X-Robots-Tag': 'noindex', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' } },
    '/*/boutique/orders/**': { ssr: false, cache: false, headers: { 'X-Robots-Tag': 'noindex', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' } },
    '/*/shop/orders/**': { ssr: false, cache: false, headers: { 'X-Robots-Tag': 'noindex', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' } },
    '/*/tienda/orders/**': { ssr: false, cache: false, headers: { 'X-Robots-Tag': 'noindex', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' } },
    // Review form and unsubscribe page (`/{locale}/avis/{token}`): the token in the URL is the
    // guest's credential: client-rendered, never cached, never indexed, no referrer. The list page
    // itself (`/avis`) stays public and cached (`/**` patterns do not match the bare path).
    // Arabic: one rule, percent-encoded, as Nitro matches the raw request path (a second, decoded
    // copy was a duplicate key, NUXT_B7022).
    ...Object.fromEntries(['/avis/**', '/*/reviews/**', '/*/opiniones/**', '/*/bewertungen/**', `/ar/${encodeURIComponent('تقييم')}/**`].map(path => [
      path, { ssr: false, cache: false as const, headers: { 'X-Robots-Tag': 'noindex, nofollow', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' } },
    ])),
    // Guest account: private, client-rendered (its API session must never rotate during SSR).
    '/account/**': { ssr: false, cache: false, headers: { 'X-Robots-Tag': 'noindex', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' } },
    '/*/account/**': { ssr: false, cache: false, headers: { 'X-Robots-Tag': 'noindex', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' } },
    '/account': { ssr: false, cache: false, headers: { 'X-Robots-Tag': 'noindex', 'Cache-Control': 'no-store' } },
    '/*/account': { ssr: false, cache: false, headers: { 'X-Robots-Tag': 'noindex', 'Cache-Control': 'no-store' } },
    '/wishlists/**': { cache: false, headers: { 'X-Robots-Tag': 'noindex' } },
    '/*/wishlists/**': { cache: false, headers: { 'X-Robots-Tag': 'noindex' } },
    // Sitemaps: cached by the API in Redis and dropped on every SEO change (seo.changed); the
    // `/**` cache here would keep serving renamed addresses for 5 minutes. (`cache: false` does
    // not undo the inherited `cache` in Nitro: `cache: false` does.)
    '/sitemap.xml': { cache: false },
    '/sitemaps/**': { cache: false },
    // Resized images (@nuxt/image IPX): Nitro's route cache cannot store binary bodies, so the
    // `/**` swr served `{}` (JSON) from the second request on: images showed only their alt
    // text. IPX sends its own long-lived Cache-Control, so browsers and the CDN still cache them.
    '/_ipx/**': { cache: false },
    // Public languages for the app (server/routes/api/_mz/locales.get.ts): kept fresh by the
    // process copy (15 s); the `/**` cache would hide a launch or a withdrawal for 5 minutes.
    '/api/_mz/**': { cache: false },
    // Availability-dependent search results: short cache only.
    '/stays': { swr: 30 },
    '/*/stays': { swr: 30 },
    '/*/alojamientos': { swr: 30 },
    '/*/unterkuenfte': { swr: 30 },
  },

  app: {
    head: {
      meta: [{ name: 'viewport', content: 'width=device-width, initial-scale=1' }],
      link: [{ rel: 'icon', type: 'image/svg+xml', href: '/favicon.svg' }],
    },
  },
})
