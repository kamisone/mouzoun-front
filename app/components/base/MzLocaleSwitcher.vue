<script setup lang="ts">
import type { DropdownMenuItem } from '@nuxt/ui'

/**
 * Language switch: each language named in itself, with its own `lang`, the current one marked.
 * - `route` (public site): the **public** languages (API), in their order. Each leads to the same
 *   content in that language when it exists there (the route registry's versions, the same as
 *   hreflang), otherwise to the nearest public parent (the listing of the kind, then the home),
 *   with a note in its title. Pages the registry does not know (cart, checkout, account, search)
 *   keep their path and query string. The choice is remembered (`mz-locale`, read for `/`).
 * - `state` (admin): switches the interface language in place, among the languages that have the
 *   back-office strings.
 */
const props = withDefaults(defineProps<{
  size?: 'xs' | 'sm' | 'md' | 'lg'
  showLabel?: boolean
  mode?: 'route' | 'state'
  /** `text`: just the language code (editorial header); `icon`: with the languages icon. */
  variant?: 'icon' | 'text'
}>(), { size: undefined, showLabel: true, mode: 'route', variant: 'icon' })

const { t, locale, locales, setLocale } = useI18n()
const switchLocalePath = useSwitchLocalePath()
const localePath = useLocalePath()
const routeBaseName = useRouteBaseName()
const route = useRoute()
const { size: densitySize } = useDensity()
const { locales: publicLocales } = usePublicLocales()
const preview = useState<string | null>('locale-preview', () => null)
const seo = props.mode === 'route' ? useSeoHead() : computed(() => null)

// Admin choice, kept apart from the public site's cookie.
const adminLocale = useCookie<string | null>(ADMIN_LOCALE_COOKIE, { maxAge: 60 * 60 * 24 * 365, sameSite: 'lax', path: '/' })
const siteLocale = useCookie<string | null>('mz-locale', { maxAge: 60 * 60 * 24 * 365, sameSite: 'lax', path: '/' })
async function choose(code: string) {
  adminLocale.value = code
  await setLocale(code as typeof locale.value)
}

interface Option { code: string, name: string, lang: string }
const options = computed<Option[]>(() => {
  if (props.mode === 'state') {
    return locales.value
      .filter(l => ADMIN_UI_LOCALES.includes(l.code))
      .map(l => ({ code: l.code, name: l.name ?? l.code, lang: l.language ?? l.code }))
  }
  const built = new Set<string>(locales.value.map(l => l.code))
  const pub = publicLocales.value.filter(l => built.has(l.code))
  if (!pub.length) return locales.value.map(l => ({ code: l.code, name: l.name ?? l.code, lang: l.language ?? l.code }))
  const list = pub.map(l => ({ code: l.code, name: l.native_name, lang: l.hreflang }))
  // A language shown through a preview link is listed too (current, not public).
  const own = locales.value.find(l => l.code === locale.value)
  if (preview.value === locale.value && own && !list.some(l => l.code === own.code)) {
    list.push({ code: own.code, name: own.name ?? own.code, lang: own.code })
  }
  return list
})

/** The nearest public parent of the current page in `code`: listing of its kind, else home. */
function parentPath(code: string): string {
  const name = String(routeBaseName(route) ?? '')
  const listing: Record<string, string> = {
    'stays-slug': 'stays',
    'activities-slug': 'activities',
    'packages-slug': 'activities',
    'shop-p-slug': 'shop',
    'shop-category': 'shop',
  }
  const target = listing[name]
  return localePath(target ? { name: target } : '/', code as typeof locale.value)
}

function pathOf(href: string): string {
  try {
    const u = new URL(href)
    return `${u.pathname}${u.search}`
  }
  catch {
    return href
  }
}

/** Where `code` leads from here, and whether that is the same page. */
function target(code: string): { to: string, same: boolean } {
  if (code === locale.value) return { to: route.fullPath, same: true }
  const head = seo.value
  if (head?.known) {
    const hreflang = publicLocales.value.find(l => l.code === code)?.hreflang ?? code
    const alt = head.alternates.find(a => a.hreflang === hreflang)
    if (alt) return { to: pathOf(alt.href), same: true }
    return { to: parentPath(code), same: false }
  }
  // Keeps the query string (search, filters).
  const path = switchLocalePath(code as typeof locale.value)
  return path ? { to: path, same: true } : { to: parentPath(code), same: false }
}

const current = computed(() => options.value.find(l => l.code === locale.value))
// Plain items (a `checkbox` item ignores its link); the current one has a check and `aria-current`.
const items = computed<DropdownMenuItem[]>(() =>
  options.value.map((l) => {
    const isCurrent = l.code === locale.value
    const dest = props.mode === 'route' ? target(l.code) : null
    return {
      label: l.name,
      // `locale: false`: the path is already localized (Nuxt UI would prefix it again).
      ...(dest
        ? { to: dest.to, locale: false, onSelect: () => { siteLocale.value = l.code } }
        : { onSelect: () => choose(l.code) }),
      title: dest && !dest.same ? t('locale.notTranslated', { language: l.name }) : undefined,
      trailingIcon: isCurrent ? 'i-lucide-check' : undefined,
      'aria-current': isCurrent ? 'true' : undefined,
      lang: l.lang,
      'data-testid': `locale-${l.code}`,
      'data-fallback': dest && !dest.same ? 'true' : undefined,
    }
  }),
)
</script>

<template>
  <UDropdownMenu :items="items" :content="{ align: 'end' }">
    <UButton
      :icon="props.variant === 'icon' ? 'i-lucide-languages' : undefined"
      color="neutral"
      variant="ghost"
      :size="props.size ?? densitySize"
      :label="props.showLabel ? locale.toUpperCase() : undefined"
      :aria-label="props.showLabel ? `${locale.toUpperCase()} — ${t('locale.label')}: ${current?.name ?? locale}` : `${t('locale.label')}: ${current?.name ?? locale}`"
    />
    <!-- Screen readers pronounce each language name in its own language. -->
    <template #item-label="{ item }">
      <span :lang="(item as { lang?: string }).lang">{{ item.label }}</span>
    </template>
  </UDropdownMenu>
</template>
