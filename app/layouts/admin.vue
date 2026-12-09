<script setup lang="ts">
import type { DropdownMenuItem, NavigationMenuItem } from '@nuxt/ui'

/**
 * Back office: collapsible sidebar (Nuxt UI dashboard), top bar with the page title and the
 * user menu, compact density, follows the system theme unless the user chose one.
 */
provideDensity('compact')
const { t } = useI18n()
const route = useRoute()
const { user, logout } = useAuth()
const { applyDefault } = useThemePreference()
onMounted(() => applyDefault('system'))

// "Avis clients" badge: reviews waiting for moderation + open reports. Refreshed on navigation
// and whenever the moderation page changes something.
const canModerate = computed(() => user.value?.permissions.includes('reviews.moderate') ?? false)
const reviewBadgeTick = useState<number>('admin-review-badge-refresh', () => 0)
const reviewBadge = ref(0)
const adminApi = useAdminApi()
async function loadReviewBadge() {
  if (!canModerate.value) return
  const c = await adminApi.reviews.counts().catch(() => null)
  reviewBadge.value = c ? c.pending + c.reported : 0
}
onMounted(loadReviewBadge)
watch([() => route.path, reviewBadgeTick, canModerate], loadReviewBadge)

const navigation = computed<NavigationMenuItem[]>(() => [
  { label: t('admin.dashboard'), icon: 'i-lucide-layout-dashboard', to: '/admin', exact: true },
  { label: t('admin.bookings.title'), icon: 'i-lucide-calendar-check', to: '/admin/bookings' },
  { label: t('admin.goLive.title'), icon: 'i-lucide-rocket', to: '/admin/go-live' },
  ...(user.value?.permissions.includes('products.read')
    ? [{
        label: t('admin.catalog.title'),
        icon: 'i-lucide-tent',
        to: '/admin/catalog/stays',
        defaultOpen: route.path.startsWith('/admin/catalog') && !route.path.startsWith('/admin/catalog/pricing'),
        children: [
          { label: t('admin.catalog.nav.stays'), to: '/admin/catalog/stays' },
          { label: t('admin.catalog.nav.activities'), to: '/admin/catalog/activities' },
          { label: t('admin.catalog.nav.packages'), to: '/admin/catalog/packages' },
          { label: t('admin.catalog.nav.extras'), to: '/admin/catalog/extras' },
          { label: t('admin.catalog.nav.categories'), to: '/admin/catalog/categories' },
          ...(user.value?.permissions.includes('inventory.read') ? [{ label: t('admin.catalog.nav.resources'), to: '/admin/catalog/resources' }] : []),
        ],
      } as NavigationMenuItem]
    : []),
  ...(user.value?.permissions.includes('pricing.read')
    ? [{
        label: t('admin.catalog.pricingTitle'),
        icon: 'i-lucide-badge-euro',
        to: '/admin/catalog/pricing/seasons',
        defaultOpen: route.path.startsWith('/admin/catalog/pricing'),
        children: [
          { label: t('admin.catalog.nav.seasons'), to: '/admin/catalog/pricing/seasons' },
          { label: t('admin.catalog.nav.ratePlans'), to: '/admin/catalog/pricing/rate-plans' },
          { label: t('admin.catalog.nav.guestCategories'), to: '/admin/catalog/pricing/guest-categories' },
          { label: t('admin.catalog.nav.policies'), to: '/admin/catalog/pricing/cancellation-policies' },
        ],
      } as NavigationMenuItem]
    : []),
  ...(user.value?.permissions.includes('shop.read')
    ? [{
        label: t('admin.shop.title'),
        icon: 'i-lucide-shopping-basket',
        to: '/admin/shop',
        defaultOpen: route.path.startsWith('/admin/shop'),
        children: [
          { label: t('admin.shop.nav.dashboard'), to: '/admin/shop', exact: true },
          { label: t('admin.shop.nav.orders'), to: '/admin/shop/orders' },
          { label: t('admin.shop.nav.products'), to: '/admin/shop/products' },
          { label: t('admin.shop.nav.categories'), to: '/admin/shop/categories' },
          { label: t('admin.shop.nav.variations'), to: '/admin/shop/variations' },
          { label: t('admin.shop.nav.inventory'), to: '/admin/shop/inventory' },
          { label: t('admin.shop.nav.returns'), to: '/admin/shop/returns' },
          { label: t('admin.shop.nav.promotions'), to: '/admin/shop/promotions' },
          { label: t('admin.shop.nav.shipping'), to: '/admin/shop/shipping' },
          { label: t('admin.shop.nav.reports'), to: '/admin/shop/reports' },
          { label: t('admin.shop.nav.settings'), to: '/admin/shop/settings' },
          { label: t('admin.shop.nav.france'), to: '/admin/shop/france' },
        ],
      } as NavigationMenuItem]
    : []),
  { label: t('admin.customers'), icon: 'i-lucide-users', to: '/admin/customers' },
  ...(user.value?.permissions.includes('analytics.read')
    ? [{
        label: t('admin.analytics.title'),
        icon: 'i-lucide-chart-column',
        to: '/admin/analytics',
        defaultOpen: route.path.startsWith('/admin/analytics'),
        children: [
          { label: t('admin.analytics.nav.overview'), to: '/admin/analytics', exact: true },
          { label: t('admin.analytics.nav.booking'), to: '/admin/analytics/booking' },
          { label: t('admin.analytics.nav.shop'), to: '/admin/analytics/shop' },
          { label: t('admin.analytics.nav.acquisition'), to: '/admin/analytics/acquisition' },
          { label: t('admin.analytics.nav.products'), to: '/admin/analytics/products' },
          { label: t('admin.analytics.nav.demand'), to: '/admin/analytics/demand' },
          { label: t('admin.analytics.nav.live'), to: '/admin/analytics/live' },
          ...(user.value?.permissions.includes('analytics.manage') ? [{ label: t('admin.analytics.nav.settings'), to: '/admin/analytics/settings' }] : []),
        ],
      } as NavigationMenuItem]
    : []),
  ...(canModerate.value
    ? [{
        label: t('admin.reviews.title'),
        icon: 'i-lucide-message-square-quote',
        to: '/admin/reviews',
        badge: reviewBadge.value ? { label: String(reviewBadge.value), color: 'warning', variant: 'soft' } : undefined,
        defaultOpen: route.path.startsWith('/admin/reviews') || route.path === '/admin/settings/reviews',
        children: [
          { label: t('admin.reviews.nav.moderation'), to: '/admin/reviews', exact: true },
          { label: t('admin.reviews.requests.title'), to: '/admin/reviews/requests' },
          { label: t('admin.reviews.nav.settings'), to: '/admin/settings/reviews' },
        ],
      } as NavigationMenuItem]
    : []),
  { label: t('admin.scan.title'), icon: 'i-lucide-scan-qr-code', to: '/admin/scan' },
  { label: t('admin.content'), icon: 'i-lucide-file-text', to: '/admin/pages' },
  ...(user.value?.permissions.includes('content.read')
    ? [
        { label: t('admin.i18n.translationsTitle'), icon: 'i-lucide-languages', to: '/admin/translations' },
        { label: t('admin.emails.title'), icon: 'i-lucide-mail', to: '/admin/emails' },
      ]
    : []),
  ...(user.value?.permissions.some(p => p === 'seo.manage' || p === 'content.read')
    ? [{ label: t('admin.seo.title'), icon: 'i-lucide-search-check', to: '/admin/seo' }]
    : []),
  ...(user.value?.permissions.includes('media.read')
    ? [{ label: t('admin.media.title'), icon: 'i-lucide-images', to: '/admin/media' }]
    : []),
  ...(user.value?.permissions.some(p => p === 'settings.write' || p === 'locales.manage')
    ? [{
        label: t('admin.settings'),
        icon: 'i-lucide-settings',
        to: '/admin/settings',
        defaultOpen: route.path.startsWith('/admin/settings'),
        children: [
          { label: t('admin.settingsAccount'), to: '/admin/settings', exact: true },
          ...(user.value?.permissions.includes('settings.write') ? [{ label: t('admin.legalEntity.nav'), to: '/admin/settings/legal-entity' }] : []),
          ...(user.value?.permissions.includes('settings.write') ? [{ label: t('admin.media.settings.nav'), to: '/admin/settings/site-images' }] : []),
          ...(user.value?.permissions.includes('locales.manage') ? [{ label: t('admin.i18n.languagesTitle'), to: '/admin/settings/languages' }] : []),
        ],
      } as NavigationMenuItem]
    : [{ label: t('admin.settings'), icon: 'i-lucide-settings', to: '/admin/settings' }]),
])
const footerNavigation = computed<NavigationMenuItem[]>(() => [
  { label: t('admin.styleguide'), icon: 'i-lucide-palette', to: '/_styleguide' },
])

const userMenu = computed<DropdownMenuItem[][]>(() => [
  [{ label: user.value?.email ?? '', type: 'label' }],
  [
    { label: t('admin.account.menu'), icon: 'i-lucide-shield-check', to: '/admin/settings' },
    { label: t('auth.backToSite'), icon: 'i-lucide-globe', to: '/' },
  ],
  [{ label: t('auth.logout'), icon: 'i-lucide-log-out', color: 'error', onSelect: onLogout }],
])

async function onLogout() {
  await logout()
  await navigateTo('/admin/login')
}

const title = computed(() => (typeof route.meta.title === 'string' ? t(route.meta.title) : t('admin.title')))
useHead({ title, meta: [{ name: 'robots', content: 'noindex, nofollow' }] })
</script>

<template>
  <UDashboardGroup unit="rem" storage="local" storage-key="mz-admin">
    <UDashboardSidebar collapsible resizable :default-size="16" :ui="{ footer: 'border-t border-default' }" data-testid="admin-sidebar">
      <template #header="{ collapsed }">
        <MzLogo size="sm" to="/admin" :icon-only="collapsed" />
      </template>
      <template #default="{ collapsed }">
        <UNavigationMenu :items="navigation" orientation="vertical" :collapsed="collapsed" color="neutral" tooltip />
      </template>
      <template #footer="{ collapsed }">
        <UNavigationMenu :items="footerNavigation" orientation="vertical" :collapsed="collapsed" color="neutral" tooltip class="w-full" />
      </template>
    </UDashboardSidebar>

    <UDashboardPanel>
      <template #header>
        <!-- The page itself owns the single <h1> (MzPageHeader): the bar title is a paragraph. -->
        <UDashboardNavbar :title="title" :as="{ title: 'p' }">
          <template #leading>
            <UDashboardSidebarCollapse :aria-label="t('admin.collapse')" />
          </template>
          <template #right>
            <MzLocaleSwitcher mode="state" size="sm" />
            <MzThemeToggle size="sm" />
            <UDropdownMenu :items="userMenu" :content="{ align: 'end' }">
              <UButton color="neutral" variant="ghost" size="sm" :aria-label="user?.full_name ? `${user.full_name}, ${t('admin.userMenu')}` : t('admin.userMenu')">
                <UAvatar icon="i-lucide-user-round" size="xs" aria-hidden="true" />
                <span class="hidden sm:inline">{{ user?.full_name }}</span>
              </UButton>
            </UDropdownMenu>
          </template>
        </UDashboardNavbar>
      </template>
      <template #body>
        <slot />
      </template>
    </UDashboardPanel>
    <!-- Uploads keep going (and stay visible) while moving inside the admin. -->
    <ClientOnly><MzUploadQueue /></ClientOnly>
  </UDashboardGroup>
</template>
