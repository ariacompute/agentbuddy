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
})
