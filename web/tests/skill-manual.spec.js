// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { setLang } from '../src/lib/use-copy.js'
import { errorMessage } from '../src/lib/errors.js'
import { mountWith } from './helpers/vue-utils.js'

vi.mock('../src/lib/api.js')

import { getResourceManual } from '../src/lib/api.js'
import SkillManualPanel from '../src/components/SkillManualPanel.vue'

const MANUAL = {
  resource_id: 'skill_1',
  name: 'triage',
  version: '1.0.0',
  title: 'Triage（triage）',
  content: '# Triage（triage）\n\n1. read the alert\n2. report the finding\n',
  bytes: 64,
  sha256: 'ab12',
}

beforeEach(() => {
  vi.clearAllMocks()
  setLang('en')
})

afterEach(() => {
  document.body.innerHTML = ''
  setLang('en')
})

function mountPanel(resourceId = 'skill_1') {
  return mountWith(SkillManualPanel, { props: { resourceId } })
}

describe('SkillManualPanel', () => {
  it('fetches the manual only when opened, and reuses it afterwards', async () => {
    getResourceManual.mockResolvedValue({ ...MANUAL })
    const { wrapper } = mountPanel()
    expect(wrapper.text()).toContain('View manual')
    expect(getResourceManual).not.toHaveBeenCalled()

    await wrapper.find('button').trigger('click')
    await flushPromises()
    expect(getResourceManual).toHaveBeenCalledWith('skill_1')
    expect(wrapper.text()).toContain('Triage（triage）')
    expect(wrapper.text()).toContain('read the alert')
    expect(wrapper.find('pre').exists()).toBe(true)

    // Collapsing and reopening is a local toggle: the body is already here, and
    // a catalogue page must not re-download every manual it showed once.
    await wrapper.find('button').trigger('click')
    await flushPromises()
    expect(wrapper.find('pre').exists()).toBe(false)
    expect(wrapper.text()).toContain('View manual')

    await wrapper.find('button').trigger('click')
    await flushPromises()
    expect(getResourceManual).toHaveBeenCalledTimes(1)
  })

  it('says the record has no manual when the server answers 404', async () => {
    getResourceManual.mockRejectedValue(Object.assign(new Error('gone'), { code: 'not_found' }))
    const { wrapper } = mountPanel()
    await wrapper.find('button').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('This record has no readable manual.')
    expect(wrapper.find('pre').exists()).toBe(false)
  })

  it('treats a 404 without a JSON envelope as no manual, not a bare status code', async () => {
    // A reverse proxy or an old gateway can answer 404 with plain text; api.js
    // keeps HTTP status 404 and degrades `code` to the string "404". The panel
    // must read the status rather than printing that string.
    getResourceManual.mockRejectedValue(Object.assign(new Error('gone'), { code: '404', status: 404 }))
    const { wrapper } = mountPanel()
    await wrapper.find('button').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('This record has no readable manual.')
    expect(wrapper.text()).not.toContain('404')
  })

  it('localises any other failure by its machine code', async () => {
    getResourceManual.mockRejectedValue(Object.assign(new Error('down'), { code: 'resource_unreachable' }))
    const { wrapper } = mountPanel()
    await wrapper.find('button').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain(errorMessage('resource_unreachable'))
  })

  it('reports an empty manual instead of showing an empty panel', async () => {
    getResourceManual.mockResolvedValue({ ...MANUAL, content: '   ', bytes: 0 })
    const { wrapper } = mountPanel()
    await wrapper.find('button').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('The manual is empty.')
    expect(wrapper.find('pre').exists()).toBe(false)
  })

  it('forgets the body when the card is reused for another record', async () => {
    getResourceManual.mockResolvedValue({ ...MANUAL })
    const { wrapper } = mountPanel('skill_1')
    await wrapper.find('button').trigger('click')
    await flushPromises()
    expect(wrapper.find('pre').exists()).toBe(true)

    await wrapper.setProps({ resourceId: 'skill_2' })
    await flushPromises()
    expect(wrapper.find('pre').exists()).toBe(false)
    expect(wrapper.text()).toContain('View manual')
  })

  it('drops a late answer for a record the card no longer shows', async () => {
    let settle
    getResourceManual.mockReturnValue(new Promise((resolve) => { settle = resolve }))
    const { wrapper } = mountPanel('skill_1')
    await wrapper.find('button').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('Loading the manual…')

    await wrapper.setProps({ resourceId: 'skill_2' })
    settle({ ...MANUAL, title: 'Stale', content: '# Stale\n' })
    await flushPromises()
    expect(wrapper.text()).not.toContain('Stale')
    expect(wrapper.find('pre').exists()).toBe(false)
  })

  it('retries a failed read instead of caching the failure', async () => {
    getResourceManual
      .mockRejectedValueOnce(Object.assign(new Error('down'), { code: 'internal_error' }))
      .mockResolvedValueOnce({ ...MANUAL })
    const { wrapper } = mountPanel()
    await wrapper.find('button').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain(errorMessage('internal_error'))
    expect(wrapper.find('pre').exists()).toBe(false)

    // Collapse, then open again: nothing is cached, so this is a new read.
    await wrapper.find('button').trigger('click')
    await wrapper.find('button').trigger('click')
    await flushPromises()
    expect(getResourceManual).toHaveBeenCalledTimes(2)
    expect(wrapper.text()).not.toContain(errorMessage('internal_error'))
    expect(wrapper.text()).toContain('read the alert')
  })

  it('keeps a manual that arrived while the panel was collapsed', async () => {
    let settle
    getResourceManual.mockReturnValue(new Promise((resolve) => { settle = resolve }))
    const { wrapper } = mountPanel()
    await wrapper.find('button').trigger('click')
    await flushPromises()
    // The body was already on its way, so hiding the panel must not throw it
    // away: reopening shows it without a second request.
    await wrapper.find('button').trigger('click')
    settle({ ...MANUAL })
    await flushPromises()
    expect(wrapper.find('pre').exists()).toBe(false)

    await wrapper.find('button').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('read the alert')
    expect(getResourceManual).toHaveBeenCalledTimes(1)
  })

  it('falls back to plain "could not be loaded" when the failure carries no machine code', async () => {
    getResourceManual.mockRejectedValue(new Error('socket closed'))
    const { wrapper } = mountPanel()
    await wrapper.find('button').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('The manual could not be loaded.')
    expect(wrapper.text()).not.toContain('socket closed')
  })

  it('shows an unlocalised machine code instead of swallowing it', async () => {
    // `errorMessage` answers the code itself when the copy table has no key:
    // the operator gets something to search for rather than a blank panel.
    getResourceManual.mockRejectedValue(Object.assign(new Error('odd'), { code: 'not_a_code' }))
    const { wrapper } = mountPanel()
    await wrapper.find('button').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('not_a_code')
  })

  it('treats a manual without any content field as empty', async () => {
    // The route computes `content`, but a record missing the field must read as
    // "nothing to show" rather than throwing inside the template.
    const { content, ...withoutBody } = MANUAL
    getResourceManual.mockResolvedValue({ ...withoutBody })
    const { wrapper } = mountPanel()
    await wrapper.find('button').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('The manual is empty.')
    expect(wrapper.find('pre').exists()).toBe(false)
  })

  it('drops a late failure for a record the card no longer shows', async () => {
    let fail
    getResourceManual.mockReturnValue(new Promise((_resolve, reject) => { fail = reject }))
    const { wrapper } = mountPanel('skill_1')
    await wrapper.find('button').trigger('click')
    await flushPromises()

    await wrapper.setProps({ resourceId: 'skill_2' })
    fail(Object.assign(new Error('down'), { code: 'internal_error' }))
    await flushPromises()
    expect(wrapper.text()).not.toContain(errorMessage('internal_error'))
    expect(wrapper.find('pre').exists()).toBe(false)
  })

  it('names the panel after the record when the manual has no heading', async () => {
    getResourceManual.mockResolvedValue({ ...MANUAL, title: '', content: '1. do it\n', bytes: 9 })
    const { wrapper } = mountPanel()
    expect(wrapper.find('button').attributes('aria-expanded')).toBe('false')

    await wrapper.find('button').trigger('click')
    await flushPromises()
    expect(wrapper.find('button').attributes('aria-expanded')).toBe('true')
    // No `#` heading in the manual, so the record's own name titles the panel;
    // the size is the server's byte count, not the character count.
    expect(wrapper.find('.skill-manual-head').text()).toContain('triage')
    expect(wrapper.find('.skill-manual-head').text()).toContain('9 B')
    expect(wrapper.text()).toContain('do it')
  })
})
