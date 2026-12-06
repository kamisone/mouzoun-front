import { mountSuspended } from '@nuxt/test-utils/runtime'
import { flushPromises } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import MzReviewRejectDialog from '~/components/admin/reviews/MzReviewRejectDialog.vue'

/**
 * Rejecting a review: the rule is repeated ("never because it is negative"), a reason is
 * required, and the note to the author is prefilled per reason in the author's language without
 * overwriting what staff typed.
 */
const notes = {
  personal_data: 'Tu opinión contiene datos personales.',
  off_topic: 'Tu opinión no habla de tu estancia.',
}

async function mount() {
  const wrapper = await mountSuspended(MzReviewRejectDialog, { props: { open: true, locale: 'es', notes } })
  await flushPromises()
  const body = () => document.body
  const confirm = () => body().querySelector<HTMLButtonElement>('[data-testid="reject-confirm"]')!
  const note = () => body().querySelector<HTMLTextAreaElement>('[data-testid="reject-note"] textarea, textarea[data-testid="reject-note"]')!
  const choose = async (reason: string) => {
    wrapper.findComponent({ name: 'USelect' }).vm.$emit('update:modelValue', reason)
    await flushPromises()
  }
  return { wrapper, body, confirm, note, choose }
}

afterEach(() => {
  document.body.innerHTML = ''
})

describe('MzReviewRejectDialog', () => {
  it('repeats the rule and waits for a reason', async () => {
    const { body, confirm } = await mount()
    expect(body().querySelector('[data-testid="reject-dialog"]')!.textContent).toMatch(/jamais un avis parce qu'il est négatif|never rejected because it is negative/)
    expect(confirm().disabled).toBe(true)
  })

  it('prefills the note in the author\'s language and sends reason and note', async () => {
    const { wrapper, confirm, note, choose } = await mount()
    await choose('personal_data')
    expect(note().value).toBe(notes.personal_data)
    expect(confirm().disabled).toBe(false)
    // An untouched prefill follows the reason.
    await choose('off_topic')
    expect(note().value).toBe(notes.off_topic)
    confirm().click()
    await flushPromises()
    expect(wrapper.emitted('confirm')?.[0]).toEqual([{ reason: 'off_topic', note: notes.off_topic }])
  })

  it('keeps a note typed by staff when the reason changes', async () => {
    const { wrapper, confirm, note, choose } = await mount()
    await choose('personal_data')
    note().value = 'Merci de retirer le numéro de téléphone du guide.'
    note().dispatchEvent(new Event('input'))
    await flushPromises()
    await choose('off_topic')
    expect(note().value).toBe('Merci de retirer le numéro de téléphone du guide.')
    confirm().click()
    await flushPromises()
    expect(wrapper.emitted('confirm')?.[0]).toEqual([{ reason: 'off_topic', note: 'Merci de retirer le numéro de téléphone du guide.' }])
  })
})
