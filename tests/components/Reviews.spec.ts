import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { flushPromises } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import MzStarInput from '~/components/reviews/MzStarInput.vue'
import ReviewSummary from '~/components/reviews/ReviewSummary.vue'
import ReviewList from '~/components/reviews/ReviewList.vue'
import type { ReviewItem, ReviewPage, ReviewSummary as Summary } from '~/utils/review-types'

/** Guest reviews: the star input (keyboard, RTL, required), the summary and the list. */
const { list } = vi.hoisted(() => ({ list: vi.fn() }))
mockNuxtImport('useReviewsApi', () => () => ({ list, report: vi.fn(), summary: vi.fn() }))
const plain = (s: string) => s.replace(/[\u00A0\u202F\u200F]/g, ' ').replace(/\s+/g, ' ').trim()

afterEach(() => {
  list.mockReset()
  document.documentElement.removeAttribute('dir')
})

describe('MzStarInput', () => {
  it('is a required radio group with a label per star', async () => {
    const w = await mountSuspended(MzStarInput, { props: { label: 'Votre séjour', required: true, modelValue: null } })
    const group = w.get('[role="radiogroup"]')
    expect(group.attributes('aria-required')).toBe('true')
    const stars = w.findAll('[role="radio"]')
    expect(stars).toHaveLength(5)
    expect(stars[3]!.attributes('aria-label')).toBe('4 étoiles sur 5')
    expect(stars[0]!.attributes('tabindex')).toBe('0')
    expect(stars[1]!.attributes('tabindex')).toBe('-1')
  })

  it('selects with a click and moves with the arrow keys', async () => {
    const w = await mountSuspended(MzStarInput, { props: { label: 'Note', modelValue: null } })
    await w.get('[data-testid="star-3"]').trigger('click')
    expect(w.emitted('update:modelValue')!.at(-1)).toEqual([3])
    await w.setProps({ modelValue: 3 })
    await w.get('[role="radiogroup"]').trigger('keydown', { key: 'ArrowRight' })
    expect(w.emitted('update:modelValue')!.at(-1)).toEqual([4])
    await w.setProps({ modelValue: 4 })
    await w.get('[role="radiogroup"]').trigger('keydown', { key: 'End' })
    expect(w.emitted('update:modelValue')!.at(-1)).toEqual([5])
    await w.setProps({ modelValue: 5 })
    await w.get('[role="radiogroup"]').trigger('keydown', { key: 'ArrowRight' })
    expect(w.emitted('update:modelValue')!.at(-1)).toEqual([5])
  })

  it('mirrors the arrows in right-to-left pages', async () => {
    document.documentElement.setAttribute('dir', 'rtl')
    const w = await mountSuspended(MzStarInput, { props: { label: 'Note', modelValue: 2 } })
    await flushPromises()
    await w.get('[role="radiogroup"]').trigger('keydown', { key: 'ArrowLeft' })
    expect(w.emitted('update:modelValue')!.at(-1)).toEqual([3])
  })

  it('links the error to the group', async () => {
    const w = await mountSuspended(MzStarInput, { props: { label: 'Note', required: true, error: 'Ce champ est obligatoire.', modelValue: null } })
    const group = w.get('[role="radiogroup"]')
    expect(group.attributes('aria-invalid')).toBe('true')
    expect(w.get(`#${group.attributes('aria-describedby')}`).text()).toBe('Ce champ est obligatoire.')
  })
})

const summary = (extra: Partial<Summary> = {}): Summary => ({
  subject: 'camp', product_id: null, count: 37, average: 4.8, histogram: [0, 1, 2, 6, 28],
  criteria: [{ code: 'cleanliness', average: 4.9, count: 30 }], photo_count: 3, displayable: true, ...extra,
})

describe('ReviewSummary', () => {
  it('gives the text equivalent of the stars and keeps Google apart', async () => {
    const w = await mountSuspended(ReviewSummary, {
      props: {
        summary: summary(),
        google: { profile_url: 'https://g.page/r/mouzoun/review', rating: 4.7, count: 212, updated_on: '2027-03-01' },
        policyUrl: '/comment-nous-recueillons-les-avis',
      },
    })
    expect(w.get('[role="img"]').attributes('aria-label')).toBe('4,8 sur 5, 37 avis')
    expect(w.text()).toContain('Propreté')
    const google = w.get('[data-testid="google-profile"]')
    expect(google.attributes('href')).toBe('https://g.page/r/mouzoun/review')
    expect(plain(w.text())).toContain('4,7 ★ sur Google · 212 avis (au 1 mars 2027)')
    expect(w.text()).toContain('Comment nous recueillons les avis')
  })

  it('filters by stars from the histogram, and empty bars are disabled', async () => {
    const w = await mountSuspended(ReviewSummary, { props: { summary: summary(), rating: null } })
    expect(w.get('[data-testid="histogram-1"]').attributes('disabled')).toBeDefined()
    await w.get('[data-testid="histogram-5"]').trigger('click')
    expect(w.emitted('update:rating')!.at(-1)).toEqual([5])
    await w.setProps({ rating: 5 })
    expect(w.get('[data-testid="histogram-5"]').attributes('aria-pressed')).toBe('true')
    await w.get('[data-testid="histogram-5"]').trigger('click')
    expect(w.emitted('update:rating')!.at(-1)).toEqual([null])
  })

  it('says so when there are no reviews', async () => {
    const w = await mountSuspended(ReviewSummary, { props: { summary: summary({ count: 0, average: null, histogram: [0, 0, 0, 0, 0], criteria: [] }) } })
    expect(w.text()).toContain('Pas encore d\'avis publié.')
  })
})

const item = (id: string, extra: Partial<ReviewItem> = {}): ReviewItem => ({
  id, subject: 'camp', product_id: null, product_name: null, display_name: 'Camille D.', country: 'FR', traveller_type: 'couple',
  rating: 5, sub_ratings: {}, title: 'Magique', body: 'Un accueil inoubliable et des nuits magiques sous les étoiles.', locale: 'fr',
  verified: true, source: 'website', experience_month: '2027-03', published_at: '2027-03-20T10:00:00Z', photos: [], reply: null,
  incentive_disclosure: null, ...extra,
})
const page = (items: ReviewItem[], extra: Partial<ReviewPage> = {}): ReviewPage => ({ items, page: 1, pages: 1, total: items.length, languages: ['fr'], ...extra })

describe('ReviewList', () => {
  it('shows who, verified, language, reply and the experience month', async () => {
    const w = await mountSuspended(ReviewList, {
      props: {
        initial: page([
          item('a', { reply: { body: 'Merci Camille !', date: '2027-03-21T10:00:00Z', locale: 'fr' } }),
          item('b', { display_name: 'John S.', country: 'GB', locale: 'en', verified: false, body: 'Wonderful nights.', title: null }),
        ], { languages: ['en', 'fr'] }),
      },
    })
    const cards = w.findAll('[data-testid="review-card"]')
    expect(cards).toHaveLength(2)
    expect(plain(cards[0]!.text())).toContain('Camille D.')
    expect(cards[0]!.text()).toContain('France')
    expect(cards[0]!.text()).toContain('Vérifié')
    expect(cards[0]!.text()).toContain('mars 2027')
    expect(cards[0]!.get('[data-testid="review-reply"]').text()).toContain('Merci Camille !')
    expect(cards[0]!.find('[data-testid="review-language"]').exists()).toBe(false)
    expect(cards[1]!.text()).not.toContain('Vérifié')
    expect(cards[1]!.get('[data-testid="review-language"]').text()).toBe('anglais')
    expect(cards[1]!.attributes('lang')).toBe('en')
  })

  it('cuts long reviews behind "Lire la suite"', async () => {
    const w = await mountSuspended(ReviewList, { props: { initial: page([item('a', { body: 'x'.repeat(900) })]) } })
    expect(w.text()).toContain('Lire la suite')
    expect(w.text().includes('x'.repeat(900))).toBe(false)
    await w.get('[data-testid="review-more-text"]').trigger('click')
    expect(w.text()).toContain('x'.repeat(900))
  })

  it('loads the next page and refetches on a star filter', async () => {
    list.mockResolvedValueOnce(page([item('c')], { page: 2, pages: 2, total: 2 }))
    const w = await mountSuspended(ReviewList, { props: { initial: page([item('a')], { pages: 2, total: 2 }), query: { product_id: 'p1' } } })
    const more = w.get('[data-testid="review-more"]')
    expect(more.attributes('href')).toContain('page=2')
    await more.trigger('click')
    await flushPromises()
    expect(list).toHaveBeenLastCalledWith({ product_id: 'p1', sort: 'recent', page: 2 })
    expect(w.findAll('[data-testid="review-card"]')).toHaveLength(2)

    list.mockResolvedValueOnce(page([item('d', { rating: 4 })]))
    await w.setProps({ rating: 4 })
    await flushPromises()
    expect(list).toHaveBeenLastCalledWith({ product_id: 'p1', sort: 'recent', page: 1, rating: 4 })
    expect(w.findAll('[data-testid="review-card"]')).toHaveLength(1)
  })
})
