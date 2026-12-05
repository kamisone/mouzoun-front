import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, nextTick, ref } from 'vue'
import MzMediaPicker from '~/components/admin/media/MzMediaPicker.vue'
import MzMediaListField from '~/components/admin/media/MzMediaListField.vue'
import MzFocalPoint from '~/components/admin/media/MzFocalPoint.vue'

/** The shared picker, the ordered list field and the focal point editor. */
const item = (id: string, extra: Record<string, unknown> = {}) => ({
  id, kind: 'image', mime_type: 'image/jpeg', status: 'ready', processing_error: null, original_filename: `${id}.jpg`, visibility: 'public',
  url: `https://cdn/${id}.jpg`, thumb_url: `https://cdn/${id}-sq.webp`, width: 1600, height: 1067, size_bytes: 1000, duration_seconds: null,
  page_count: null, folder_id: null, is_decorative: false, blurhash: null, dominant_color: null, focal: [0.5, 0.5], license: 'owned',
  license_expires_at: null, created_at: '2026-12-05T10:00:00Z', deleted_at: null, uploaded_by: 'Amina', alt_locales: ['fr'], usage_count: 0, ...extra,
})
const LIBRARY = [item('dune'), item('puits'), item('palmier', { alt_locales: [], width: 800, height: 800 })]

const { browse, items, texts } = vi.hoisted(() => ({
  browse: vi.fn(),
  items: vi.fn(),
  texts: vi.fn(async () => ({})),
}))
mockNuxtImport('useAdminApi', () => () => ({
  media: { texts, statuses: vi.fn(async () => []), upload: vi.fn() },
  library: {
    browse,
    items,
    folders: vi.fn(async () => ({ data: [], counts: { all: 3, unfiled: 3, trash: 0 }, trash_retention_days: 30 })),
    tags: vi.fn(async () => ({ data: [] })),
  },
}))
mockNuxtImport('useAuth', () => () => ({ user: ref({ permissions: ['media.read', 'media.write'] }) }))

beforeEach(() => {
  browse.mockImplementation(async (q: { kind?: string }) => {
    const kinds = (q.kind ?? 'image').split(',')
    const data = LIBRARY.filter(m => kinds.includes(m.kind)).map(m => structuredClone(m))
    return { data, next_cursor: null, total: data.length }
  })
  items.mockImplementation(async (ids: string[]) => ids.map(id => LIBRARY.find(m => m.id === id)).filter(Boolean).map(m => structuredClone(m)))
})
afterEach(() => {
  document.body.innerHTML = ''
  vi.clearAllMocks()
})

async function settle() {
  for (let i = 0; i < 3; i++) {
    await flushPromises()
    await nextTick()
    await new Promise(r => setTimeout(r, 300))
  }
}
const $ = (sel: string) => document.body.querySelector<HTMLElement>(sel)
const tile = (name: string) => $(`[data-testid="media-tile-${name}.jpg"]`)!
const confirmButton = () => $('[data-testid="picker-confirm"]') as HTMLButtonElement

function host(props: Record<string, unknown>) {
  const picked = ref<string[] | null>(null)
  const open = ref(false)
  const Host = defineComponent({
    setup: () => () => h('div', [
      h('button', { 'data-testid': 'opener', 'onClick': () => (open.value = true) }, 'Choisir'),
      h(MzMediaPicker, { ...props, 'open': open.value, 'onUpdate:open': (v: boolean) => (open.value = v), 'onSelect': (ids: string[]) => (picked.value = ids) }),
    ]),
  })
  return { Host, picked, open }
}
async function openPicker(props: Record<string, unknown>) {
  const h = host(props)
  await mountSuspended(h.Host, { attachTo: document.body })
  const opener = $('[data-testid="opener"]')!
  opener.focus()
  opener.click()
  await settle()
  return { ...h, opener }
}

describe('MzMediaPicker', () => {
  it('opens on Récents, picks one file and inserts it', async () => {
    const { picked } = await openPicker({ accept: ['image'] })
    expect(browse).toHaveBeenCalledWith(expect.objectContaining({ sort: 'recent', kind: 'image' }))
    tile('dune').click()
    await settle()
    tile('puits').click()
    await settle()
    expect($('[data-testid="picker-tray"]')).not.toBeNull()
    expect(document.body.querySelectorAll('[data-testid^="tray-"]:not([data-testid^="tray-alt"])').length).toBe(1)
    expect(confirmButton().textContent).toContain('(1)')
    confirmButton().click()
    await settle()
    expect(picked.value).toEqual(['puits'])
  })

  it('keeps the order of several files, which the tray can change', async () => {
    const { picked } = await openPicker({ accept: ['image'], multiple: true, requireAlt: false })
    tile('dune').click()
    await settle()
    tile('puits').dispatchEvent(new MouseEvent('click', { bubbles: true, ctrlKey: true }))
    await settle()
    // "Plus tôt" on the second one.
    const second = $('[data-testid="tray-puits.jpg"]')!
    second.querySelector<HTMLButtonElement>('button[aria-label="Plus tôt"]')!.click()
    await settle()
    confirmButton().click()
    await settle()
    expect(picked.value).toEqual(['puits', 'dune'])
  })

  it('only shows the accepted kinds and respects min and max', async () => {
    await openPicker({ accept: ['video'], multiple: true, min: 2, max: 2 })
    expect(browse).toHaveBeenCalledWith(expect.objectContaining({ kind: 'video' }))
    expect(confirmButton().disabled).toBe(true)
  })

  it('asks the French alt text of a picked image that has none before inserting', async () => {
    const { picked } = await openPicker({ accept: ['image'] })
    tile('palmier').click()
    await settle()
    expect(confirmButton().disabled).toBe(true)
    const alt = $('[data-testid="tray-alt-palmier.jpg"]') as HTMLInputElement
    alt.value = 'Un palmier dattier au soleil'
    alt.dispatchEvent(new Event('input'))
    await settle()
    expect(confirmButton().disabled).toBe(false)
    confirmButton().click()
    await settle()
    expect(texts).toHaveBeenCalledWith('palmier', { fr: { alt_text: 'Un palmier dattier au soleil' } })
    expect(picked.value).toEqual(['palmier'])
  })

  it('closes on Escape and gives the focus back to its opener', async () => {
    const { opener } = await openPicker({ accept: ['image'] })
    expect($('[role="dialog"]')!.getAttribute('aria-modal')).toBe('true')
    document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
    await settle()
    expect($('[role="dialog"]')).toBeNull()
    expect(document.activeElement).toBe(opener)
  })
})

describe('MzMediaListField', () => {
  it('reorders, removes a marked file and keeps ids only', async () => {
    const updates: string[][] = []
    const wrapper = await mountSuspended(MzMediaListField, {
      props: { 'title': 'Galerie', 'modelValue': ['dune', 'puits', 'palmier'], 'onUpdate:modelValue': (v: string[]) => updates.push(v) },
    })
    await settle()
    await wrapper.find('[data-testid="media-list-item-0"] button[aria-label="Plus tard"]').trigger('click')
    expect(updates.at(-1)).toEqual(['puits', 'dune', 'palmier'])
    await wrapper.setProps({ modelValue: updates.at(-1) })
    await wrapper.find('[data-testid="media-list-item-2"] [role="checkbox"]').trigger('click')
    await wrapper.find('[data-testid="media-list-remove"]').trigger('click')
    expect(updates.at(-1)).toEqual(['puits', 'dune'])
    // The image without alt text says so.
    await wrapper.setProps({ modelValue: ['palmier'] })
    await settle()
    expect(wrapper.text()).toContain('Alt manquant')
  })
})

describe('MzFocalPoint', () => {
  it('moves with the mouse and the keyboard, and the crops follow', async () => {
    const values: [number, number][] = []
    const wrapper = await mountSuspended(MzFocalPoint, {
      props: { 'src': 'https://cdn/dune.jpg', 'width': 1600, 'height': 900, 'modelValue': [0.5, 0.5], 'onUpdate:modelValue': (v: [number, number]) => values.push(v) },
    })
    const frame = wrapper.get('[data-testid="focal-frame"]')
    frame.element.getBoundingClientRect = () => ({ left: 0, top: 0, width: 400, height: 225, right: 400, bottom: 225, x: 0, y: 0, toJSON: () => ({}) })
    await frame.trigger('pointerdown', { clientX: 100, clientY: 45, pointerId: 1 })
    expect(values.at(-1)).toEqual([0.25, 0.2])
    await wrapper.setProps({ modelValue: [0.25, 0.2] })
    await frame.trigger('keydown', { key: 'ArrowRight' })
    expect(values.at(-1)).toEqual([0.26, 0.2])
    await frame.trigger('keydown', { key: 'ArrowDown', shiftKey: true })
    expect(values.at(-1)![1]).toBeCloseTo(0.3)
    expect(frame.attributes('aria-valuetext')).toContain('25%')
    // Six crops: the 1:1 preview of a point at 25 % starts at the left edge.
    const previews = wrapper.findAll('[data-testid="focal-preview"]')
    expect(previews).toHaveLength(6)
    expect(previews[0]!.find('img').attributes('style')).toContain('left: 0%')
    await wrapper.get('[data-testid="focal-reset"]').trigger('click')
    expect(values.at(-1)).toEqual([0.5, 0.5])
  })
})
