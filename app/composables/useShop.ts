import type { Cart, LegalPageKey, ShopConfig } from '~/utils/shop-types'

/** Shop configuration (status, payment methods, prefixes), shared by every shop page. */
export function useShopConfig() {
  const api = useShopApi()
  return useAsyncData('shop-config', () => api.config(), { dedupe: 'defer', getCachedData: (key, nuxtApp) => nuxtApp.payload.data[key] as ShopConfig | undefined })
}

/**
 * Localized path of a shop page by route name: `''` the shop home, `cart`, `checkout`,
 * `p/<slug>`, `orders/<number>`, otherwise a category slug. The URL segment per language
 * (`/boutique`, `/en/shop`) is the pages' i18n `paths`, mirrored by the `shop.route_prefix` setting.
 */
export function useShopPath() {
  const localePath = useLocalePath()
  return (path = '') => {
    const p = path.replace(/^\//, '')
    if (!p) return localePath({ name: 'shop' })
    if (p === 'cart' || p === 'checkout') return localePath({ name: `shop-${p}` })
    if (p.startsWith('p/')) return localePath({ name: 'shop-p-slug', params: { slug: p.slice(2) } })
    if (p.startsWith('orders/')) {
      const [number, query] = p.slice(7).split('?')
      const base = localePath({ name: 'shop-orders-number', params: { number } })
      return query ? `${base}?${query}` : base
    }
    return localePath({ name: 'shop-category', params: { category: p } })
  }
}

/**
 * The visitor's cart: one shared state (header badge, drawer, cart page, checkout). Every change
 * is optimistic for the quantity, then replaced by the server's re-priced cart.
 */
export function useShopCart() {
  const api = useShopApi()
  const cart = useState<Cart | null>('shop-cart', () => null)
  const open = useState('shop-cart-open', () => false)
  /** What opened the drawer (focus returns there on close): set on the client only. */
  const trigger = useState<HTMLElement | null>('shop-cart-trigger', () => null)
  function openFrom(el: Element | null | undefined) {
    trigger.value = el instanceof HTMLElement ? markRaw(el) : null
    open.value = true
  }
  const busy = useState('shop-cart-busy', () => false)
  const error = useState<string | null>('shop-cart-error', () => null)
  const { t } = useI18n()
  const { track } = useAnalytics()

  async function run(op: () => Promise<Cart>) {
    busy.value = true
    error.value = null
    try {
      cart.value = await op()
    }
    catch (e) {
      error.value = apiErrorMessage(e, t)
      // The server is the truth: reload after a refused change.
      cart.value = await api.cart.get().catch(() => cart.value)
      throw e
    }
    finally {
      busy.value = false
    }
  }

  return {
    cart,
    open,
    trigger,
    openFrom,
    busy,
    error,
    count: computed(() => cart.value?.item_count ?? 0),
    load: () => run(() => api.cart.get()).catch(() => {}),
    add: async (variantId: string, quantity = 1) => {
      // The button that was pressed: it is disabled (loading) while the request runs, so by the
      // time the drawer opens focus has left it.
      const from = import.meta.client ? document.activeElement : null
      await run(() => api.cart.add(variantId, quantity))
      const line = cart.value?.items.find(i => i.variant_id === variantId)
      if (line) track('add_to_cart', { funnel: 'shop', item_id: line.product_id, item_kind: 'shop_product', value_minor: line.unit_price_minor * quantity, currency: cart.value?.currency, quantity })
      openFrom(from)
    },
    setQuantity: (id: string, quantity: number) => {
      const line = cart.value?.items.find(i => i.id === id)
      const before = line?.quantity ?? 0
      if (line) {
        line.quantity = quantity
        const item = { funnel: 'shop' as const, item_id: line.product_id, item_kind: 'shop_product' as const }
        if (quantity > before) track('add_to_cart', { ...item, quantity: quantity - before, value_minor: line.unit_price_minor * (quantity - before), currency: cart.value?.currency })
        else if (quantity < before) track('remove_from_cart', { ...item, quantity: before - quantity })
      }
      return run(() => (quantity > 0 ? api.cart.update(id, quantity) : api.cart.remove(id)))
    },
    remove: (id: string) => {
      const line = cart.value?.items.find(i => i.id === id)
      if (line) track('remove_from_cart', { funnel: 'shop', item_id: line.product_id, item_kind: 'shop_product', quantity: line.quantity })
      if (cart.value) cart.value.items = cart.value.items.filter(i => i.id !== id)
      return run(() => api.cart.remove(id))
    },
    addCode: async (code: string) => {
      try {
        await run(() => api.cart.addCode(code))
        track('apply_promo', { funnel: 'shop', valid: true })
      }
      catch (e) {
        track('apply_promo', { funnel: 'shop', valid: false, reason: apiErrorCode(e) })
        throw e
      }
    },
    removeCode: (code: string) => run(() => api.cart.removeCode(code)),
    fulfillment: (body: Parameters<typeof api.cart.fulfillment>[0]) => run(() => api.cart.fulfillment(body)),
  }
}

/** A user-facing message for an API error (stable code → translation, else a generic one). */
export function apiErrorMessage(e: unknown, t: (key: string, values?: Record<string, unknown>) => string): string {
  const data = (e as { data?: { error?: { code?: string, message?: string } } })?.data?.error
  const code = data?.code
  if (code) {
    const key = `shop.errors.${code}`
    const message = t(key)
    if (message !== key) return message
  }
  return t('shop.errors.generic')
}

/**
 * A legal page's link. Legal pages exist in fr and en only: in a language without its own
 * version (es, de) the link leads to the version of the language's fallback (en), with that
 * language's `hreflang` and a note for the visitor ("Disponible en inglés").
 */
export function useLegalLink() {
  const { data: config } = useShopConfig()
  const localePath = useLocalePath()
  const { locale, t } = useI18n()
  const { byCode } = usePublicLocales()
  return (key: LegalPageKey) => {
    const slug = config.value?.legal_pages?.[key]
    if (!slug) return null
    const lang = config.value?.legal_pages_locale?.[key] ?? locale.value
    const other = lang !== locale.value
    let note: string | undefined
    if (other) {
      const name = (() => {
        try {
          return new Intl.DisplayNames([locale.value], { type: 'language' }).of(lang) ?? lang
        }
        catch {
          return lang
        }
      })()
      note = t('legal.otherLanguage', { language: name })
    }
    return {
      to: localePath(`/${slug}`, lang as typeof locale.value),
      hreflang: other ? byCode(lang)?.hreflang ?? lang : undefined,
      note,
    }
  }
}
