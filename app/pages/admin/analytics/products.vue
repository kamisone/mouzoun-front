<script setup lang="ts">
import type { ProductRow } from '~/utils/analytics-admin-api'

/**
 * Statistiques › Produits: per bookable product or shop product, views, dates chosen (or added
 * to the cart), checkouts, paid, conversion, revenue, average nights and party size, and the
 * "from" price visitors saw. Every column sorts; the name links to the product editor.
 */
definePageMeta({ layout: 'admin', middleware: 'admin-auth', i18n: false, title: 'admin.analytics.nav.products' })

const { t } = useI18n()
const admin = useAdminApi()
const { query, update } = useAnalyticsQuery()
const { money } = useMoney()
const { number, percent } = useNumber()
const labels = useAnalyticsLabels()
const funnel = computed<'booking' | 'shop'>(() => (query.value.funnel === 'shop' ? 'shop' : 'booking'))
const params = computed(() => ({ ...query.value, funnel: funnel.value, sort: query.value.sort ?? 'views', dir: query.value.dir ?? 'desc' }))
const { data, pending, error } = await useAsyncData('analytics-products', () => admin.analytics.products(params.value), { watch: [params] })

const SEGMENT: Record<string, string> = { accommodation: 'stays', activity: 'activities', package: 'packages', extra: 'extras' }
const editor = (r: ProductRow) => (r.deleted ? undefined : r.kind === 'shop_product' ? `/admin/shop/products/${r.item_id}` : SEGMENT[r.kind] ? `/admin/catalog/${SEGMENT[r.kind]}/${r.item_id}` : undefined)
const columns = computed(() => [
  { key: 'name', label: t('admin.analytics.products.name'), align: 'start' },
  { key: 'views', label: t('admin.analytics.products.views') },
  { key: 'step2', label: funnel.value === 'shop' ? t('admin.analytics.products.addedToCart') : t('admin.analytics.products.datesChosen') },
  { key: 'checkouts', label: t('admin.analytics.products.checkouts') },
  { key: 'paid', label: t('admin.analytics.products.paid') },
  { key: 'conversion', label: t('admin.analytics.products.conversion') },
  { key: 'revenue_minor', label: t('admin.analytics.products.revenue') },
  ...(funnel.value === 'booking' ? [{ key: 'avg_nights', label: t('admin.analytics.products.nights') }, { key: 'avg_party', label: t('admin.analytics.products.party') }] : []),
  { key: 'price_from_minor', label: t('admin.analytics.products.price') },
])
const sortIcon = (key: string) => (params.value.sort !== key ? 'i-lucide-arrow-up-down' : params.value.dir === 'asc' ? 'i-lucide-arrow-up' : 'i-lucide-arrow-down')
const ariaSort = (key: string) => (params.value.sort === key ? (params.value.dir === 'asc' ? 'ascending' : 'descending') : 'none')
const sortBy = (key: string) => update({ sort: key, dir: params.value.sort === key && params.value.dir === 'desc' ? 'asc' : 'desc' })
function cell(r: ProductRow, key: string): string {
  switch (key) {
    case 'conversion': return r.conversion == null ? '—' : percent(r.conversion)
    case 'revenue_minor': return money(r.revenue_minor)
    case 'price_from_minor': return r.price_from_minor == null ? '—' : money(r.price_from_minor)
    case 'avg_nights': return r.avg_nights == null ? '—' : number(r.avg_nights)
    case 'avg_party': return r.avg_party == null ? '—' : number(r.avg_party)
    default: return number((r as unknown as Record<string, number>)[key] ?? 0)
  }
}
</script>

<template>
  <div class="flex flex-col gap-6">
    <MzPageHeader :title="t('admin.analytics.nav.products')" :description="t('admin.analytics.products.description')">
      <template #actions>
        <MzAnalyticsExport report="products" :query="params" />
      </template>
    </MzPageHeader>
    <MzAnalyticsFilters :range="data ? { from: data.from, to: data.to } : null" :compare="false">
      <UFieldGroup>
        <UButton :variant="funnel === 'booking' ? 'soft' : 'outline'" color="neutral" size="sm" :label="t('admin.analytics.products.booking')" :aria-pressed="funnel === 'booking'" @click="update({ funnel: undefined, sort: undefined })" />
        <UButton :variant="funnel === 'shop' ? 'soft' : 'outline'" color="neutral" size="sm" :label="t('admin.analytics.products.shop')" :aria-pressed="funnel === 'shop'" data-testid="products-shop" @click="update({ funnel: 'shop', sort: undefined })" />
      </UFieldGroup>
    </MzAnalyticsFilters>
    <MzAnalyticsError :error="error" />
    <UCard>
      <USkeleton v-if="pending && !data" class="h-48 w-full" />
      <div v-else class="overflow-x-auto">
        <table class="w-full text-small" data-testid="products-table">
          <thead>
            <tr class="text-muted">
              <th v-for="c in columns" :key="c.key" scope="col" class="py-1 font-medium" :class="c.align === 'start' ? 'text-start' : 'text-end'" :aria-sort="ariaSort(c.key)">
                <UButton :label="c.label" :trailing-icon="sortIcon(c.key)" color="neutral" variant="ghost" size="xs" @click="sortBy(c.key)" />
              </th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="r in data?.rows ?? []" :key="r.item_id" class="border-t border-default">
              <th scope="row" class="py-2 text-start font-normal">
                <NuxtLink v-if="editor(r)" :to="editor(r)" class="font-medium text-highlighted hover:underline">{{ r.name }}</NuxtLink>
                <span v-else class="text-muted">{{ r.name }}</span>
                <span class="block text-caption text-muted">{{ labels.kind(r.kind) }}</span>
              </th>
              <td v-for="c in columns.slice(1)" :key="c.key" class="py-2 text-end tabular-nums">{{ cell(r, c.key) }}</td>
            </tr>
          </tbody>
        </table>
        <p v-if="data && !data.rows.length" class="py-4 text-small text-muted">{{ t('admin.analytics.empty') }}</p>
        <p class="mt-3 text-caption text-dimmed">{{ t('admin.analytics.products.note') }}</p>
      </div>
    </UCard>
  </div>
</template>
