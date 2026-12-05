import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { flushPromises } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import MzMediaField from '~/components/admin/media/MzMediaField.vue'

/** Builder image field: the file goes to the API; an upload that fails must say why. */
const { upload, statuses, items } = vi.hoisted(() => ({
  upload: vi.fn(async (): Promise<unknown> => ({ id: 'm1', kind: 'image', url: 'https://storage.googleapis.com/b/media/m1.png' })),
  statuses: vi.fn(async (): Promise<unknown[]> => []),
  // The field shows what the library says of the chosen file.
  items: vi.fn(async (ids: string[]): Promise<unknown[]> => ids.map(id => ({
    id, kind: 'image', thumb_url: `https://cdn/${id}-square.webp`, original_filename: `${id}.jpg`, alt_locales: ['fr'], is_decorative: false, focal: [0.5, 0.5],
  }))),
}))
mockNuxtImport('useAdminApi', () => () => ({
  media: { upload, statuses, list: vi.fn(), get: vi.fn() },
  library: { items, folders: vi.fn(async () => ({ data: [], counts: { all: 0, unfiled: 0, trash: 0 }, trash_retention_days: 30 })), browse: vi.fn(async () => ({ data: [], next_cursor: null, total: 0 })) },
}))

async function pick(type: string) {
  const updates: unknown[] = []
  const wrapper = await mountSuspended(MzMediaField, { props: { 'label': 'Image', 'onUpdate:modelValue': (v: unknown) => updates.push(v) } })
  const input = wrapper.find('input[type="file"]')
  Object.defineProperty(input.element, 'files', { value: [new File(['x'], 'photo', { type })] })
  await input.trigger('change')
  await flushPromises()
  return { wrapper, updates }
}

afterEach(() => {
  vi.clearAllMocks()
})

describe('MzMediaField upload', () => {
  it('sends the file to the API as public and selects the new image', async () => {
    const { updates } = await pick('image/png')
    expect(upload).toHaveBeenCalledWith(expect.any(File), 'public')
    expect(updates.at(-1)).toBe('m1')
  })

  it('shows why the API refused the file', async () => {
    upload.mockRejectedValueOnce(Object.assign(new Error('400'), {
      statusCode: 400,
      data: { error: { code: 'bad_request', details: 'the file content does not match its type' } },
    }))
    const { wrapper, updates } = await pick('image/png')
    expect(wrapper.find('[role="alert"]').text()).toContain('does not match its type')
    expect(updates).toEqual([])
  })

  it('explains a file over the size limit', async () => {
    upload.mockRejectedValueOnce(Object.assign(new Error('413'), { statusCode: 413 }))
    const { wrapper } = await pick('image/png')
    expect(wrapper.find('[role="alert"]').text()).toMatch(/too large|trop volumineux/)
  })

  it('refuses unsupported formats before asking the API', async () => {
    const { wrapper } = await pick('image/tiff')
    expect(wrapper.find('[role="alert"]').text()).toContain('JPEG, PNG, WebP')
    expect(upload).not.toHaveBeenCalled()
  })
})

async function pickFile(file: File, props: Record<string, unknown>) {
  const updates: unknown[] = []
  const wrapper = await mountSuspended(MzMediaField, { props: { ...props, 'onUpdate:modelValue': (v: unknown) => updates.push(v) } })
  const input = wrapper.find('input[type="file"]')
  Object.defineProperty(input.element, 'files', { value: [file] })
  await input.trigger('change')
  await flushPromises()
  return { wrapper, updates }
}
const sized = (name: string, type: string, bytes: number) => {
  const f = new File(['x'], name, { type })
  Object.defineProperty(f, 'size', { value: bytes })
  return f
}

describe('MzMediaField processing', () => {
  it('waits until the media worker has processed the upload before selecting it', async () => {
    vi.useFakeTimers()
    upload.mockResolvedValueOnce({ id: 'p1', kind: 'image', status: 'processing', url: '', thumb_url: null })
    statuses
      .mockResolvedValueOnce([{ id: 'p1', kind: 'image', status: 'processing', url: '' }])
      .mockResolvedValueOnce([{ id: 'p1', kind: 'image', status: 'ready', url: 'https://cdn/p1.jpg', thumb_url: 'https://cdn/p1-square.webp' }])
    const { wrapper, updates } = await pick('image/jpeg')
    expect(updates).toEqual([])
    await vi.advanceTimersByTimeAsync(1600)
    expect(updates).toEqual([])
    await vi.advanceTimersByTimeAsync(1600)
    await flushPromises()
    expect(statuses).toHaveBeenCalledWith(['p1'])
    expect(updates.at(-1)).toBe('p1')
    expect(wrapper.find('img').attributes('src')).toBe('https://cdn/p1-square.webp')
    vi.useRealTimers()
  })

  it('shows the worker refusal in French', async () => {
    vi.useFakeTimers()
    upload.mockResolvedValueOnce({ id: 'p2', kind: 'image', status: 'processing', url: '' })
    statuses.mockResolvedValueOnce([{ id: 'p2', kind: 'image', status: 'failed', url: '', processing_error: 'Image trop grande (20000 × 20000 px).' }])
    const { wrapper, updates } = await pick('image/jpeg')
    await vi.advanceTimersByTimeAsync(1600)
    await flushPromises()
    expect(wrapper.find('[role="alert"]').text()).toContain('Image trop grande')
    expect(updates).toEqual([])
    vi.useRealTimers()
  })

  it('reuses a file already in the library and says so', async () => {
    upload.mockRejectedValueOnce(Object.assign(new Error('409'), {
      statusCode: 409,
      data: { error: { code: 'duplicate', details: { media: { id: 'old', kind: 'image', status: 'ready', url: 'https://cdn/old.jpg' } } } },
    }))
    const { wrapper, updates } = await pick('image/jpeg')
    expect(updates.at(-1)).toBe('old')
    expect(wrapper.find('[data-testid="media-field-duplicate"]').text()).toContain('existe déjà')
  })
})

describe('MzMediaField videos', () => {
  it('a video field offers MP4 and WebM and uploads them', async () => {
    upload.mockResolvedValueOnce({ id: 'v1', kind: 'video', url: 'https://storage.googleapis.com/b/media/v1.mp4', original_filename: 'quad.mp4' })
    const { wrapper, updates } = await pickFile(sized('quad.mp4', 'video/mp4', 80 * 1024 * 1024), { kinds: ['video'], purpose: 'video' })
    expect(wrapper.find('input[type="file"]').attributes('accept')).toBe('video/mp4,video/webm')
    expect(upload).toHaveBeenCalledOnce()
    expect(updates.at(-1)).toBe('v1')
  })

  it('refuses a .mov with a French message asking for an MP4 export', async () => {
    for (const file of [sized('IMG_0001.MOV', 'video/quicktime', 1000), sized('clip.mov', '', 1000)]) {
      const { wrapper } = await pickFile(file, { kinds: ['video'], purpose: 'video' })
      expect(wrapper.find('[role="alert"]').text()).toContain('Exportez la vidéo en MP4 (H.264)')
    }
    expect(upload).not.toHaveBeenCalled()
  })

  it('applies each kind its own size limit before asking the API', async () => {
    const big = await pickFile(sized('long.mp4', 'video/mp4', 201 * 1024 * 1024), { kinds: ['video'] })
    expect(big.wrapper.find('[role="alert"]').text()).toContain('200 Mo')
    const image = await pickFile(sized('dune.jpg', 'image/jpeg', 41 * 1024 * 1024), { kinds: ['image'] })
    expect(image.wrapper.find('[role="alert"]').text()).toContain('40 Mo')
    // An image field does not take a video.
    const wrong = await pickFile(sized('quad.mp4', 'video/mp4', 1000), { kinds: ['image'] })
    expect(wrong.wrapper.find('[role="alert"]').text()).toContain('JPEG, PNG, WebP, AVIF, HEIC ou GIF')
    expect(upload).not.toHaveBeenCalled()
  })

  it('shows the API refusal of a .mov in French too', async () => {
    upload.mockRejectedValueOnce(Object.assign(new Error('415'), { statusCode: 415, data: { error: { code: 'video_mov' } } }))
    const { wrapper } = await pickFile(sized('export.mp4', 'video/mp4', 1000), { kinds: ['video'] })
    expect(wrapper.find('[role="alert"]').text()).toContain('MP4 (H.264)')
  })
})

describe('MzMediaField purpose', () => {
  it('titles, explains and names the upload after its purpose, with the formats and limit', async () => {
    const cover = await mountSuspended(MzMediaField, { props: { purpose: 'cover' } })
    expect(cover.find('[data-testid="media-field-title"]').text()).toBe('Image de couverture')
    expect(cover.find('[data-testid="media-field-hint"]').text()).toMatch(/cartes.*affiche de la vidéo.*1600 px.*JPEG, PNG, WebP, AVIF, HEIC ou GIF, 40 Mo max\./)
    expect(cover.find('[data-testid="media-field-upload"]').text()).toBe("Choisir l'image de couverture")
    const video = await mountSuspended(MzMediaField, { props: { purpose: 'video', kinds: ['video'] } })
    expect(video.find('[data-testid="media-field-title"]').text()).toBe('Vidéo de présentation')
    expect(video.find('[data-testid="media-field-hint"]').text()).toMatch(/première diapositive.*1080p.*MP4 \(H\.264\) ou WebM, 200 Mo max\./)
    expect(video.find('[data-testid="media-field-upload"]').text()).toBe('Choisir la vidéo')
    const gallery = await mountSuspended(MzMediaField, { props: { purpose: 'gallery', multiple: true } })
    expect(gallery.find('[data-testid="media-field-title"]').text()).toBe('Galerie photos')
    expect(gallery.find('[data-testid="media-field-upload"]').text()).toBe('Ajouter des photos')
  })

  it('falls back to a generic title by kind, and keeps an explicit label', async () => {
    const plain = await mountSuspended(MzMediaField, { props: { kinds: ['video'] } })
    expect(plain.find('[data-testid="media-field-title"]').text()).toBe('Vidéo')
    expect(plain.find('[data-testid="media-field-hint"]').text()).toBe('MP4 (H.264) ou WebM, 200 Mo max.')
    const labelled = await mountSuspended(MzMediaField, { props: { label: 'Image · Rouge', purpose: 'swatch' } })
    expect(labelled.find('[data-testid="media-field-title"]').text()).toBe('Image · Rouge')
    expect(labelled.find('[data-testid="media-field-upload"]').text()).toBe("Choisir l'image de la variante")
  })
})
