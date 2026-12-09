import { mountSuspended } from '@nuxt/test-utils/runtime'
import { flushPromises } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import MzFunnelChart from '~/components/admin/analytics/MzFunnelChart.vue'
import MzLineChart from '~/components/admin/analytics/MzLineChart.vue'
import MzAnalyticsFilters from '~/components/admin/analytics/MzAnalyticsFilters.vue'
import MzUtmBuilder from '~/components/admin/analytics/MzUtmBuilder.vue'
import { applyGoogleConsent, resetGoogleTags } from '~/utils/google-tags'
import type { FunnelStep } from '~/utils/analytics-admin-api'

/**
 * Statistiques components: the funnel chart (counts, rates, gaps as buttons, ghost bars, right
 * to left), the line chart in Arabic, the filters (period with comparison, kept in the URL), the
 * campaign link builder, and the Google tags rule (nothing requested before consent).
 */
const steps: FunnelStep[] = [
  { step: 1, count: 1000, rate_step: null, rate_overall: 1, dropoff: null, dropoff_rate: null },
  { step: 2, count: 400, rate_step: 0.4, rate_overall: 0.4, dropoff: 600, dropoff_rate: 0.6 },
  { step: 3, count: 120, rate_step: 0.3, rate_overall: 0.12, dropoff: 280, dropoff_rate: 0.7 },
  { step: 4, count: 50, rate_step: 50 / 120, rate_overall: 0.05, dropoff: 70, dropoff_rate: 70 / 120 },
]
const labels = ['Vue', 'Dates', 'Paiement', 'Payé']
const text = (s: string | undefined) => (s ?? '').replace(/\s/g, ' ')

afterEach(async () => {
  await useNuxtApp().$i18n.setLocale('fr')
  document.body.innerHTML = ''
})

describe('MzFunnelChart', () => {
  it('shows each step with its count and rates, and the gaps between them', async () => {
    const w = await mountSuspended(MzFunnelChart, { props: { steps, labels } })
    const counts = w.findAll('[data-testid="funnel-count"]').map(c => text(c.text()))
    expect(counts).toEqual(['1 000', '400', '120', '50'])
    expect(text(w.find('[data-testid="funnel-step-4"]').text())).toContain('5 %')
    const gap = w.find('[data-testid="funnel-gap-1"]')
    expect(text(gap.text())).toContain('−600 (60 %)')
    expect(gap.attributes('aria-label')).toContain('Vue → Dates')
    await gap.trigger('click')
    expect(w.emitted('gap')?.[0]).toEqual([1])
    expect(w.findAll('[data-testid="funnel-ghost"]')).toHaveLength(0)
  })

  it('draws the previous period as ghost bars and marks the open gap', async () => {
    const previous = steps.map(s => ({ ...s, count: s.count / 2 }))
    const w = await mountSuspended(MzFunnelChart, { props: { steps, labels, previous, selected: 2 } })
    expect(w.findAll('[data-testid="funnel-ghost"]')).toHaveLength(4)
    expect(w.find('[data-testid="funnel-gap-2"]').attributes('aria-pressed')).toBe('true')
    expect(text(w.text())).toContain('Période précédente : 500')
  })

  it('follows the reading direction in Arabic (no physical positions)', async () => {
    await useNuxtApp().$i18n.setLocale('ar')
    const w = await mountSuspended(MzFunnelChart, { props: { steps, labels } })
    // Steps stay in reading order in the DOM; the grid lays them out from the right in RTL.
    expect(w.findAll('[data-testid^="funnel-step-"]').map(s => s.attributes('data-testid'))).toEqual(['funnel-step-1', 'funnel-step-2', 'funnel-step-3', 'funnel-step-4'])
    expect(w.html()).not.toMatch(/\b(left|right):|ml-|mr-|text-left|text-right/)
  })
})

describe('MzLineChart', () => {
  it('runs time from the right edge in Arabic', async () => {
    const props = { labels: ['a', 'b', 'c'], series: [{ name: 'Visites', values: [1, 2, 3], tone: 'primary' as const }], label: 'Visites' }
    const ltr = await mountSuspended(MzLineChart, { props })
    const first = (w: typeof ltr) => Number(/^M([\d.]+)/.exec(w.find('path').attributes('d')!)![1])
    const xLtr = first(ltr)
    await useNuxtApp().$i18n.setLocale('ar')
    document.documentElement.dir = 'rtl'
    const rtl = await mountSuspended(MzLineChart, { props })
    document.documentElement.dir = 'ltr'
    expect(first(rtl)).toBeGreaterThan(xLtr)
    expect(rtl.find('svg').attributes('aria-label')).toBe('Visites')
  })
})

describe('MzAnalyticsFilters', () => {
  it('sets the period from a preset and the comparison, in the URL', async () => {
    const router = useRouter()
    await router.replace({ query: {} })
    const w = await mountSuspended(MzAnalyticsFilters, { props: { range: { from: '2026-11-10', to: '2026-12-09' } } })
    const preset = w.findAll('button').find(b => b.text() === '7 jours')!
    await preset.trigger('click')
    const settle = async () => {
      await new Promise(r => setTimeout(r, 50))
      await flushPromises()
    }
    await settle()
    const q = router.currentRoute.value.query
    expect(q.from).toBeTruthy()
    expect(new Date(`${q.to}T00:00:00Z`).getTime() - new Date(`${q.from}T00:00:00Z`).getTime()).toBe(6 * 86_400_000)
    w.findAllComponents({ name: 'USelect' })[0]!.vm.$emit('update:modelValue', 'previous_year')
    await settle()
    expect(router.currentRoute.value.query.compare).toBe('previous_year')
    w.findAllComponents({ name: 'USelect' })[0]!.vm.$emit('update:modelValue', 'none')
    await settle()
    expect(router.currentRoute.value.query.compare).toBeUndefined()
  })
})

describe('MzUtmBuilder', () => {
  it('builds the tagged link and its QR code once source, medium and campaign are set', async () => {
    const w = await mountSuspended(MzUtmBuilder, { props: { site: 'https://mouzoun.ma/fr' } })
    expect(w.find('[data-testid="utm-qr"]').exists()).toBe(false)
    await w.find('[data-testid="utm-source"] input, input[data-testid="utm-source"]').setValue('Instagram')
    await w.find('[data-testid="utm-medium"] input, input[data-testid="utm-medium"]').setValue('social')
    await w.find('[data-testid="utm-campaign"] input, input[data-testid="utm-campaign"]').setValue('Nuits étoilées')
    await flushPromises()
    const result = w.find<HTMLInputElement>('[data-testid="utm-result"] input, input[data-testid="utm-result"]').element.value
    expect(result).toBe('https://mouzoun.ma/fr?utm_source=instagram&utm_medium=social&utm_campaign=nuits-etoilees')
    expect(w.find('[data-testid="utm-qr"] svg').exists()).toBe(true)
  })
})

describe('Google tags', () => {
  const scripts = () => [...document.head.querySelectorAll('script')].filter(s => s.src.includes('googletagmanager.com'))
  afterEach(() => {
    resetGoogleTags()
    for (const s of scripts()) s.remove()
  })
  it('requests nothing from Google before consent, then loads gtag.js once', () => {
    const tags = { ga4: 'G-TEST123', ads: null }
    applyGoogleConsent(tags, null)
    applyGoogleConsent(tags, { analytics: false, marketing: false })
    expect(scripts()).toHaveLength(0)
    applyGoogleConsent(tags, { analytics: true, marketing: false })
    expect(scripts()).toHaveLength(1)
    expect(scripts()[0]!.src).toContain('id=G-TEST123')
    applyGoogleConsent(tags, { analytics: true, marketing: false })
    expect(scripts()).toHaveLength(1)
    // Withdrawal: GA4 is disabled for the rest of the page.
    applyGoogleConsent(tags, { analytics: false, marketing: false })
    expect((window as unknown as Record<string, unknown>)['ga-disable-G-TEST123']).toBe(true)
  })
})
