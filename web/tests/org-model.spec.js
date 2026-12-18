// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { nextTick } from 'vue'
import { flushPromises } from '@vue/test-utils'
import { mountWith } from './helpers/vue-utils.js'
import { setLang } from '../src/lib/use-copy.js'
import { errorMessage } from '../src/lib/errors.js'

vi.mock('../src/lib/api.js')

import {
  createResource, getResource, listResources, updateResource,
} from '../src/lib/api.js'
import OrgView from '../src/views/OrgView.vue'

let modelRows

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({}) }))
  window.localStorage.clear()
  modelRows = []
  listResources.mockReset()
  listResources.mockImplementation((kind) => Promise.resolve(
    kind === 'skill' ? { resources: [] } : { resources: modelRows, total: modelRows.length },
  ))
  createResource.mockReset()
  createResource.mockResolvedValue({ id: 'm-new' })
  getResource.mockReset()
  updateResource.mockReset()
  updateResource.mockResolvedValue({ id: 'm1' })
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.clearAllMocks()
  document.body.innerHTML = ''
  setLang('en')
})

function buttonByText(wrapper, text) {
  return wrapper.findAll('button').find((b) => b.text() === text)
}

async function chooseModel(wrapper) {
  await wrapper.find('select').setValue('model')
  await nextTick()
}

describe('OrgView model creation', () => {
  it('creates a mock model with the shared endpoint in its descriptor', async () => {
    const { wrapper } = mountWith(OrgView)
    await flushPromises()

    await chooseModel(wrapper)
    expect(wrapper.find('#resource-provider-mode').element.value).toBe('mock')
    await wrapper.find('#resource-name').setValue('local-model')
    await wrapper.find('input[placeholder="1.0.0"]').setValue('1.0.0')
    await wrapper.find('#resource-endpoint').setValue('https://api.example/v1')
    await buttonByText(wrapper, 'Create').trigger('click')
    await flushPromises()

    expect(createResource).toHaveBeenCalledWith({
      kind: 'model',
      name: 'local-model',
      display_name: 'local-model',
      version: '1.0.0',
      endpoint: 'https://api.example/v1',
      kind_config: {
        model: {
          provider_mode: 'mock',
          endpoint: 'https://api.example/v1',
        },
      },
    })
    expect(wrapper.find('#resource-name').element.value).toBe('')
    expect(wrapper.text()).toContain('m-new')
    expect(listResources).toHaveBeenLastCalledWith('skill', { limit: 0 })
  })

  it('creates an OpenAI-compatible model using an environment variable', async () => {
    const { wrapper } = mountWith(OrgView)
    await flushPromises()

    await chooseModel(wrapper)
    await wrapper.find('#resource-provider-mode').setValue('openai_compatible')
    await nextTick()
    expect(wrapper.find('#resource-endpoint').attributes('aria-required')).toBe('true')
    expect(wrapper.find('#resource-auth-mode').element.value).toBe('env')
    expect(wrapper.find('#resource-api-key').exists()).toBe(false)

    await wrapper.find('#resource-name').setValue('gpt')
    await wrapper.find('#resource-endpoint').setValue('https://api.example/v1')
    await wrapper.find('#resource-model-id').setValue('gpt-4o')
    await wrapper.find('#resource-model-id').setValue('')
    await wrapper.find('#resource-model-id').setValue('gpt-4o')
    await wrapper.find('#resource-api-key-env').setValue('OPENAI_API_KEY')
    await buttonByText(wrapper, 'Create').trigger('click')
    await flushPromises()

    expect(createResource).toHaveBeenCalledWith({
      kind: 'model',
      name: 'gpt',
      display_name: 'gpt',
      version: '',
      endpoint: 'https://api.example/v1',
      kind_config: {
        model: {
          provider_mode: 'openai_compatible',
          endpoint: 'https://api.example/v1',
          model_id: 'gpt-4o',
          api_key_env: 'OPENAI_API_KEY',
        },
      },
    })
  })

  it('drops a typed direct key when the provider mode switches back to mock', async () => {
    const { wrapper } = mountWith(OrgView)
    await flushPromises()

    await chooseModel(wrapper)
    await wrapper.find('#resource-provider-mode').setValue('openai_compatible')
    await nextTick()
    await wrapper.find('#resource-auth-mode').setValue('direct')
    await nextTick()
    await wrapper.find('#resource-name').setValue('mock-after-key')
    await wrapper.find('#resource-endpoint').setValue('https://api.example/v1')
    await wrapper.find('#resource-api-key').setValue('sk-typed')
    await wrapper.find('#resource-provider-mode').setValue('mock')
    await nextTick()

    expect(wrapper.find('#resource-api-key').exists()).toBe(false)
    await buttonByText(wrapper, 'Create').trigger('click')
    await flushPromises()
    expect(createResource).toHaveBeenCalledWith({
      kind: 'model',
      name: 'mock-after-key',
      display_name: 'mock-after-key',
      version: '',
      endpoint: 'https://api.example/v1',
      kind_config: {
        model: { provider_mode: 'mock', endpoint: 'https://api.example/v1' },
      },
    })
  })

  it('rejects a non-http endpoint and a bad environment variable name before posting', async () => {
    const { wrapper } = mountWith(OrgView)
    await flushPromises()

    await chooseModel(wrapper)
    await wrapper.find('#resource-provider-mode').setValue('openai_compatible')
    await nextTick()
    await wrapper.find('#resource-name').setValue('bad-endpoint')
    await wrapper.find('#resource-endpoint').setValue('api.example.test/v1')
    await buttonByText(wrapper, 'Create').trigger('click')
    await nextTick()

    expect(createResource).not.toHaveBeenCalled()
    expect(wrapper.find('#field-error-model-endpoint').text())
      .toBe('Enter a full http:// or https:// address.')
    expect(wrapper.find('.validation-summary').text()).toBe('Please correct the highlighted fields.')
    expect(wrapper.find('#resource-endpoint').attributes('aria-invalid')).toBe('true')
    expect(wrapper.find('#resource-endpoint').attributes('aria-describedby'))
      .toBe('field-error-model-endpoint')
    expect(document.activeElement.id).toBe('resource-endpoint')

    await wrapper.find('#resource-endpoint').setValue('https://api.example.test/v1')
    await wrapper.find('#resource-api-key-env').setValue('not a var!')
    await nextTick()
    expect(wrapper.find('#field-error-model-api-key-env').text())
      .toBe('Use letters, digits and underscores only, and do not start with a digit.')
    expect(wrapper.find('#resource-api-key-env').attributes('aria-invalid')).toBe('true')
    expect(wrapper.find('#resource-api-key-env').attributes('aria-describedby'))
      .toBe('field-error-model-api-key-env')
    await buttonByText(wrapper, 'Create').trigger('click')
    await nextTick()
    expect(createResource).not.toHaveBeenCalled()
    expect(document.activeElement.id).toBe('resource-api-key-env')

    await wrapper.find('#resource-api-key-env').setValue('OPENAI_API_KEY')
    await nextTick()
    expect(wrapper.find('.validation-summary').exists()).toBe(false)
    await buttonByText(wrapper, 'Create').trigger('click')
    await flushPromises()
    expect(createResource).toHaveBeenCalledTimes(1)
  })

  it('rejects an over-long direct API key before posting (13-language message)', async () => {
    const { wrapper } = mountWith(OrgView)
    await flushPromises()

    await chooseModel(wrapper)
    await wrapper.find('#resource-provider-mode').setValue('openai_compatible')
    await nextTick()
    await wrapper.find('#resource-name').setValue('long-key')
    await wrapper.find('#resource-endpoint').setValue('https://api.example.test/v1')
    await wrapper.find('#resource-auth-mode').setValue('direct')
    await nextTick()
    await wrapper.find('#resource-api-key').setValue('a'.repeat(4097))
    await buttonByText(wrapper, 'Create').trigger('click')
    await nextTick()

    expect(createResource).not.toHaveBeenCalled()
    expect(wrapper.find('#field-error-model-api-key').text())
      .toBe('The API key must be at most 4096 bytes.')
    expect(wrapper.find('#resource-api-key').attributes('aria-invalid')).toBe('true')
    expect(wrapper.find('#resource-api-key').attributes('aria-describedby'))
      .toBe('field-error-model-api-key')
    expect(document.activeElement.id).toBe('resource-api-key')

    await wrapper.find('#resource-api-key').setValue('a'.repeat(4096))
    await nextTick()
    expect(wrapper.find('.validation-summary').exists()).toBe(false)
    await buttonByText(wrapper, 'Create').trigger('click')
    await flushPromises()
    expect(createResource).toHaveBeenCalledTimes(1)
  })

  it('marks and checks required fields for a direct API key before posting', async () => {
    const { wrapper } = mountWith(OrgView)
    await flushPromises()

    await chooseModel(wrapper)
    await wrapper.find('#resource-provider-mode').setValue('openai_compatible')
    await wrapper.find('#resource-auth-mode').setValue('direct')
    await nextTick()

    await buttonByText(wrapper, 'Create').trigger('click')
    await nextTick()
    expect(createResource).not.toHaveBeenCalled()
    expect(wrapper.find('#field-error-name').text()).toBe('This field is required')
    expect(wrapper.find('#field-error-model-endpoint').text()).toBe('This field is required')
    expect(wrapper.find('#field-error-model-api-key').text()).toBe('This field is required')
    expect(wrapper.find('.validation-summary').text()).toBe('Please fill in the required fields.')
    expect(wrapper.find('#resource-name').attributes('aria-invalid')).toBe('true')
    expect(wrapper.find('#resource-name').attributes('aria-describedby')).toBe('field-error-name')
    expect(document.activeElement.id).toBe('resource-name')

    await wrapper.find('#resource-name').setValue('gpt')
    await nextTick()
    expect(wrapper.find('#field-error-name').exists()).toBe(false)
    expect(wrapper.find('#field-error-model-endpoint').exists()).toBe(true)

    await wrapper.find('#resource-endpoint').setValue('https://api.example/v1')
    await nextTick()
    expect(wrapper.find('#field-error-model-endpoint').exists()).toBe(false)
    expect(wrapper.find('#field-error-model-api-key').exists()).toBe(true)

    // Switching to the environment-variable mode drops the direct-key requirement.
    await wrapper.find('#resource-auth-mode').setValue('env')
    await nextTick()
    expect(wrapper.find('#field-error-model-api-key').exists()).toBe(false)
    expect(wrapper.find('.validation-summary').exists()).toBe(false)
    expect(wrapper.find('#resource-api-key-env').exists()).toBe(true)

    // Back to direct: saving without a key focuses the key input.
    await wrapper.find('#resource-auth-mode').setValue('direct')
    await nextTick()
    await buttonByText(wrapper, 'Create').trigger('click')
    await nextTick()
    expect(wrapper.find('#field-error-model-api-key').text()).toBe('This field is required')
    expect(document.activeElement.id).toBe('resource-api-key')

    await wrapper.find('#resource-api-key').setValue('sk-live')
    await nextTick()
    expect(wrapper.find('#field-error-model-api-key').exists()).toBe(false)
    expect(wrapper.find('.validation-summary').exists()).toBe(false)
    await buttonByText(wrapper, 'Create').trigger('click')
    await flushPromises()

    const sent = createResource.mock.calls[0][0]
    expect(sent.kind_config.model).toEqual({
      provider_mode: 'openai_compatible',
      endpoint: 'https://api.example/v1',
      api_key: 'sk-live',
    })
    expect(sent.kind_config.model.api_key_configured).toBeUndefined()
    expect(sent.kind_config.model.api_key_env).toBeUndefined()
    expect(sent.kind_config.model.clear_api_key).toBeUndefined()
  })
})

describe('OrgView model editing', () => {
  const savedModel = {
    id: 'm1',
    kind: 'model',
    name: 'gpt',
    display_name: 'GPT',
    version: '4o',
    endpoint: 'https://api.example/v1',
    status: 'approved',
    health: 'healthy',
    metadata: { owner: 'ops' },
    kind_config: {
      model: {
        provider_mode: 'openai_compatible',
        model_id: 'gpt-4o',
        endpoint: 'https://api.example/v1',
        api_key_configured: true,
        targets: [{ name: 'primary' }],
      },
    },
  }

  beforeEach(() => {
    modelRows = [{ id: 'm1', kind: 'model', name: 'gpt', display_name: 'GPT', health: 'healthy' }]
  })

  it('preserves a saved key on a blank edit, clears it explicitly, and clears it on env mode', async () => {
    getResource.mockResolvedValue(savedModel)
    const { wrapper } = mountWith(OrgView)
    await flushPromises()

    await buttonByText(wrapper, 'Edit').trigger('click')
    await flushPromises()
    expect(getResource).toHaveBeenCalledWith('m1')
    expect(wrapper.text()).toContain('Edit model resource')
    expect(wrapper.find('select').attributes('disabled')).toBeDefined()
    expect(wrapper.find('#resource-name').element.value).toBe('gpt')
    expect(wrapper.find('#resource-endpoint').element.value).toBe('https://api.example/v1')
    expect(wrapper.find('#resource-model-id').element.value).toBe('gpt-4o')
    expect(wrapper.find('#resource-auth-mode').element.value).toBe('direct')
    expect(wrapper.find('#resource-api-key').element.value).toBe('')
    expect(wrapper.find('#resource-api-key').attributes('placeholder')).toBe('Saved; leave blank to keep')
    expect(buttonByText(wrapper, 'Clear saved key').exists()).toBe(true)
    expect(buttonByText(wrapper, 'Cancel').exists()).toBe(true)

    await buttonByText(wrapper, 'Save').trigger('click')
    await flushPromises()
    expect(updateResource).toHaveBeenCalledWith('m1', expect.objectContaining({
      id: 'm1',
      kind: 'model',
      name: 'gpt',
      display_name: 'GPT',
      version: '4o',
      endpoint: 'https://api.example/v1',
      metadata: { owner: 'ops' },
      kind_config: {
        model: {
          provider_mode: 'openai_compatible',
          model_id: 'gpt-4o',
          endpoint: 'https://api.example/v1',
          targets: [{ name: 'primary' }],
        },
      },
    }))
    const preserved = updateResource.mock.calls[0][1]
    expect(preserved.kind_config.model.api_key).toBeUndefined()
    expect(preserved.kind_config.model.api_key_configured).toBeUndefined()
    expect(preserved.kind_config.model.clear_api_key).toBeUndefined()
    expect(wrapper.text()).toContain('Register a resource')
    expect(wrapper.text()).toContain('m1')

    updateResource.mockClear()
    await buttonByText(wrapper, 'Edit').trigger('click')
    await flushPromises()
    await buttonByText(wrapper, 'Clear saved key').trigger('click')
    await nextTick()
    expect(wrapper.find('#resource-api-key').attributes('placeholder')).toBe('Paste API key')
    expect(wrapper.text()).toContain('The saved key will be removed on save.')
    await buttonByText(wrapper, 'Save').trigger('click')
    await flushPromises()
    expect(updateResource).toHaveBeenCalledWith('m1', expect.objectContaining({
      kind_config: {
        model: {
          provider_mode: 'openai_compatible',
          model_id: 'gpt-4o',
          endpoint: 'https://api.example/v1',
          targets: [{ name: 'primary' }],
          clear_api_key: true,
        },
      },
    }))

    updateResource.mockClear()
    await buttonByText(wrapper, 'Edit').trigger('click')
    await flushPromises()
    await wrapper.find('#resource-auth-mode').setValue('env')
    await nextTick()
    await wrapper.find('#resource-api-key-env').setValue('OPENAI_API_KEY')
    await buttonByText(wrapper, 'Save').trigger('click')
    await flushPromises()
    const switched = updateResource.mock.calls[0][1]
    expect(switched.kind_config.model).toEqual({
      provider_mode: 'openai_compatible',
      model_id: 'gpt-4o',
      endpoint: 'https://api.example/v1',
      targets: [{ name: 'primary' }],
      clear_api_key: true,
      api_key_env: 'OPENAI_API_KEY',
    })
    expect(updateResource.mock.calls[0][0]).toBe('m1')
  })

  it('handles legacy and bare model records and cancels an edit', async () => {
    getResource
      .mockResolvedValueOnce({
        id: 'legacy',
        kind_config: {
          model: {
            provider_mode: 'openai_compatible',
            endpoint: 'https://legacy.example/v1',
            api_key_configured: false,
          },
        },
      })
      .mockResolvedValueOnce({ id: 'bare' })
    const { wrapper } = mountWith(OrgView)
    await flushPromises()

    await buttonByText(wrapper, 'Edit').trigger('click')
    await flushPromises()
    expect(wrapper.find('select').element.value).toBe('model')
    expect(wrapper.find('#resource-name').element.value).toBe('')
    expect(wrapper.find('#resource-endpoint').element.value).toBe('https://legacy.example/v1')
    expect(wrapper.find('#resource-provider-mode').element.value).toBe('openai_compatible')
    expect(wrapper.find('#resource-auth-mode').element.value).toBe('env')

    await buttonByText(wrapper, 'Cancel').trigger('click')
    await nextTick()
    expect(wrapper.text()).toContain('Register a resource')
    expect(wrapper.find('#resource-provider-mode').element.value).toBe('mock')

    await buttonByText(wrapper, 'Edit').trigger('click')
    await flushPromises()
    expect(wrapper.find('#resource-name').element.value).toBe('')
    expect(wrapper.find('#resource-endpoint').element.value).toBe('')
    expect(wrapper.find('#resource-provider-mode').element.value).toBe('mock')
    await wrapper.find('#resource-name').setValue('bare-model')
    await buttonByText(wrapper, 'Save').trigger('click')
    await flushPromises()
    expect(updateResource).toHaveBeenCalledWith('bare', {
      id: 'bare',
      kind: 'model',
      name: 'bare-model',
      display_name: 'bare-model',
      version: '',
      endpoint: '',
      kind_config: { model: { provider_mode: 'mock' } },
    })
  })

  it('flags an unknown provider mode loaded from a record and focuses the select', async () => {
    modelRows = [{ id: 'm-bogus', kind: 'model', name: 'odd', health: 'healthy' }]
    getResource.mockResolvedValue({
      id: 'm-bogus',
      kind: 'model',
      name: 'odd',
      kind_config: { model: { provider_mode: 'bogus' } },
    })
    const { wrapper } = mountWith(OrgView)
    await flushPromises()

    await buttonByText(wrapper, 'Edit').trigger('click')
    await flushPromises()
    await buttonByText(wrapper, 'Save').trigger('click')
    await nextTick()

    expect(updateResource).not.toHaveBeenCalled()
    expect(wrapper.find('#field-error-model-provider-mode').text())
      .toBe('Choose a supported provider mode.')
    expect(wrapper.find('#resource-provider-mode').attributes('aria-invalid')).toBe('true')
    expect(wrapper.find('#resource-provider-mode').attributes('aria-describedby'))
      .toBe('field-error-model-provider-mode')
    expect(document.activeElement.id).toBe('resource-provider-mode')
  })

  it('reports load failures with localized copy and keeps the create form', async () => {
    getResource
      .mockRejectedValueOnce(Object.assign(new Error('denied'), { code: 'forbidden' }))
      .mockRejectedValueOnce(new Error('load failed'))
    const { wrapper } = mountWith(OrgView)
    await flushPromises()

    await buttonByText(wrapper, 'Edit').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain(errorMessage('forbidden'))
    expect(wrapper.text()).toContain('Register a resource')
    expect(buttonByText(wrapper, 'Edit').attributes('disabled')).toBeUndefined()

    await buttonByText(wrapper, 'Edit').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('load failed')
  })

  it('keeps the edit draft and shows localized copy when saving fails', async () => {
    getResource.mockResolvedValue(savedModel)
    updateResource.mockRejectedValueOnce(
      Object.assign(new Error('locked'), { code: 'credential_encryption_unavailable' }),
    )
    const { wrapper } = mountWith(OrgView)
    await flushPromises()

    await buttonByText(wrapper, 'Edit').trigger('click')
    await flushPromises()
    await wrapper.find('#resource-model-id').setValue('gpt-4o-mini')
    await buttonByText(wrapper, 'Save').trigger('click')
    await flushPromises()

    expect(wrapper.text()).toContain(errorMessage('credential_encryption_unavailable'))
    expect(wrapper.text()).toContain('Edit model resource')
    expect(wrapper.find('#resource-model-id').element.value).toBe('gpt-4o-mini')
    expect(buttonByText(wrapper, 'Save').exists()).toBe(true)
    expect(buttonByText(wrapper, 'Cancel').exists()).toBe(true)
  })

  it('drops overlapping edits and ignores an edit while a create is in flight', async () => {
    let releaseLoad
    getResource.mockImplementationOnce(() => new Promise((resolve) => {
      releaseLoad = () => resolve({ id: 'm1', kind: 'model', name: 'gpt', kind_config: { model: { provider_mode: 'mock' } } })
    }))
    const { wrapper } = mountWith(OrgView)
    await flushPromises()

    const first = wrapper.vm.startEdit(modelRows[0])
    await wrapper.vm.startEdit(modelRows[0])
    await nextTick()
    expect(getResource).toHaveBeenCalledTimes(1)
    expect(buttonByText(wrapper, 'Edit').attributes('disabled')).toBeDefined()
    releaseLoad()
    await first
    await flushPromises()

    let releaseCreate
    createResource.mockImplementationOnce(() => new Promise((resolve) => {
      releaseCreate = () => resolve({ id: 'm-new' })
    }))
    await buttonByText(wrapper, 'Cancel').trigger('click')
    await wrapper.find('#resource-name').setValue('gpt-new')
    await buttonByText(wrapper, 'Create').trigger('click')
    await nextTick()
    expect(createResource).toHaveBeenCalledTimes(1)
    expect(buttonByText(wrapper, 'Edit').attributes('disabled')).toBeDefined()
    await wrapper.vm.submit()
    expect(createResource).toHaveBeenCalledTimes(1)
    await wrapper.vm.startEdit(modelRows[0])
    expect(getResource).toHaveBeenCalledTimes(1)
    releaseCreate()
    await flushPromises()
  })

  it('ignores same-mode auth switches and missing focus targets', async () => {
    const { wrapper } = mountWith(OrgView)
    await flushPromises()

    wrapper.vm.switchAuth('env')
    wrapper.vm.focusField('missing')
    expect(wrapper.find('#resource-api-key').exists()).toBe(false)
  })
})
