import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { flushPromises } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import MzLocaleSwitcher from '~/components/base/MzLocaleSwitcher.vue'
import type { PublicLocalesState } from '~/composables/usePublicLocales'
import type { SeoHead } from '~/composables/useSeoHead'

/**
 * The public language switch: public languages only (API order and native names), each linking
 * to the same content in that language (route registry versions), else to the nearest listing
 * or the home with a note; `lang` on each name, the current one `aria-current`.
 */
const { head, baseName } = vi.hoisted(() => ({
  head: { value: null as SeoHead | null },
  baseName: { value: 'activities-slug' },
}))
mockNuxtImport('useSeoHead', () => () => computed(() => head.value))
mockNuxtImport('useRouteBaseName', () => () => () => baseName.value)

const locale = (code: string, name: string, sort: number, extra: Partial<PublicLocalesState['locales'][number]> = {}) => ({
  code, native_name: name, hreflang: code, intl_locale: code, is_rtl: code === 'ar', is_default: code === 'fr', sort_order: sort, fallback_code: null, ...extra,
})

async function open(state: PublicLocalesState) {
  document.body.innerHTML = ''
  useState<PublicLocalesState>('public-locales').value = state
  const wrapper = await mountSuspended(MzLocaleSwitcher, { attachTo: document.body })
  await wrapper.find('button').trigger('click')
  await flushPromises()
  const items = [...document.body.querySelectorAll<HTMLElement>('[data-testid^="locale-"]')]
  return items.map(el => ({
    code: el.dataset.testid!.slice(7),
    href: el.getAttribute('href'),
    fallback: el.dataset.fallback === 'true',
    title: el.getAttribute('title'),
    lang: el.querySelector('[lang]')?.getAttribute('lang'),
    current: el.getAttribute('aria-current') === 'true',
    text: el.textContent?.trim(),
  }))
}

afterEach(() => {
  document.body.innerHTML = ''
})

describe('MzLocaleSwitcher (public site)', () => {
  const state: PublicLocalesState = {
    locales: [locale('fr', 'Français', 1), locale('en', 'English', 2), locale('ar', 'العربية', 3), locale('es', 'Español', 4)],
    fallbacks: { fr: null, en: 'fr', ar: 'fr', es: 'en', de: 'en' },
  }

  it('lists the public languages only, in order, named in themselves', async () => {
    head.value = null
    const items = await open(state)
    expect(items.map(i => i.code)).toEqual(['fr', 'en', 'ar', 'es'])
    expect(items.map(i => i.text)).toEqual(['Français', 'English', 'العربية', 'Español'])
    expect(items.map(i => i.lang)).toEqual(['fr', 'en', 'ar', 'es'])
    expect(items.filter(i => i.current).map(i => i.code)).toEqual(['fr'])
  })

  it('links to the same content where it exists, else to the listing with a note', async () => {
    head.value = {
      known: true, canonical: 'https://mouzoun.test/activities/quad', noindex: false, reason: null,
      alternates: [
        { hreflang: 'fr', href: 'https://mouzoun.test/activities/quad' },
        { hreflang: 'en', href: 'https://mouzoun.test/en/activities/quad-bike' },
        { hreflang: 'x-default', href: 'https://mouzoun.test/activities/quad' },
      ],
    }
    baseName.value = 'activities-slug'
    const items = await open(state)
    const by = (c: string) => items.find(i => i.code === c)!
    expect(by('en')).toMatchObject({ href: '/en/activities/quad-bike', fallback: false })
    expect(by('es')).toMatchObject({ href: '/es/actividades', fallback: true })
    expect(by('es').title).toContain('Español')
    // No translation and no listing of the kind: the home of that language.
    baseName.value = 'index'
    const home = await open(state)
    expect(home.find(i => i.code === 'ar')).toMatchObject({ href: '/ar', fallback: true })
  })
})
