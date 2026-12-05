import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it } from 'vitest'
import MzMedia from '~/components/page/MzMedia.vue'
import type { MediaView } from '~/utils/page-types'

/** A library media on the public site: AVIF and WebP sources, size, focal point, alt text. */
const media: MediaView = {
  id: 'm1',
  kind: 'image',
  mime_type: 'image/jpeg',
  url: 'https://cdn/w1600.webp',
  width: 1600,
  height: 1067,
  srcset: [{ url: 'https://cdn/w320.webp', width: 320 }, { url: 'https://cdn/w1600.webp', width: 1600 }],
  blurhash: 'LKO2?U%2Tw=w]~RBVZRi};RPxuwH',
  placeholder: null,
  position: '30% 70%',
  alt: 'Dromadaires au coucher du soleil',
  srcset_avif: 'https://cdn/w320.avif 320w, https://cdn/w1600.avif 1600w',
  srcset_webp: 'https://cdn/w320.webp 320w, https://cdn/w1600.webp 1600w',
  dominant_color: '#c28a4e',
  focal: [0.3, 0.7],
}

describe('MzMedia', () => {
  it('renders AVIF and WebP sources, its size and its focal point', async () => {
    const wrapper = await mountSuspended(MzMedia, { props: { media, sizes: '50vw' } })
    const sources = wrapper.findAll('source')
    expect(sources.map(s => s.attributes('type'))).toEqual(['image/avif', 'image/webp'])
    expect(sources[0]!.attributes('srcset')).toContain('w1600.avif 1600w')
    expect(sources[1]!.attributes('sizes')).toBe('50vw')
    const img = wrapper.find('img')
    expect(img.attributes('width')).toBe('1600')
    expect(img.attributes('height')).toBe('1067')
    expect(img.attributes('alt')).toBe('Dromadaires au coucher du soleil')
    expect(img.attributes('loading')).toBe('lazy')
    expect(img.attributes('style')).toContain('object-position: 30% 70%')
    expect(wrapper.find('div').attributes('style')).toContain('background-color: #c28a4e')
  })

  it('has an empty alt when decorative, and falls back to its own variants for older files', async () => {
    const older = { ...media, srcset_avif: '', srcset_webp: '', decorative: true }
    const wrapper = await mountSuspended(MzMedia, { props: { media: older, priority: true } })
    expect(wrapper.findAll('source')).toHaveLength(0)
    const img = wrapper.find('img')
    expect(img.attributes('alt')).toBe('')
    expect(img.attributes('srcset')).toContain('w320.webp 320w')
    expect(img.attributes('loading')).toBe('eager')
  })
})
