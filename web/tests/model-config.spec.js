import { describe, it, expect } from 'vitest'
import {
  buildModelKindConfig,
  clearModelApiKey,
  fieldErrorId,
  initialModelAuthMode,
  invalidFieldPaths,
  missingRequiredFields,
  prepareModelConfig,
  requiredFieldPaths,
  setModelProviderMode,
  switchModelAuthMode,
  withModelApiKey,
  MAX_MODEL_API_KEY_BYTES,
} from '../src/lib/model-config.js'

describe('model config helpers', () => {
  it('builds stable field error ids', () => {
    expect(fieldErrorId('model.api_key')).toBe('field-error-model-api-key')
    expect(fieldErrorId('Name 1')).toBe('field-error-Name-1')
  })

  it('starts in the credential mode the stored descriptor implies', () => {
    expect(initialModelAuthMode(undefined)).toBe('env')
    expect(initialModelAuthMode({})).toBe('env')
    expect(initialModelAuthMode({ api_key_env: '   ' })).toBe('env')
    expect(initialModelAuthMode({ api_key_env: 'OPENAI_API_KEY' })).toBe('env')
    expect(initialModelAuthMode({ api_key_configured: true })).toBe('direct')
    expect(initialModelAuthMode({ api_key: 'sk-typed' })).toBe('direct')
  })

  it('drops a typed direct key when leaving the OpenAI-compatible provider mode', () => {
    expect(setModelProviderMode(
      { provider_mode: 'openai_compatible', api_key: 'sk-typed', api_key_env: 'KEY' },
      'mock',
    )).toEqual({ provider_mode: 'mock', api_key_env: 'KEY' })
    expect(setModelProviderMode(
      { provider_mode: 'mock', api_key: 'sk-typed' },
      'openai_compatible',
    )).toEqual({ provider_mode: 'openai_compatible', api_key: 'sk-typed' })
    expect(setModelProviderMode(undefined, 'mock')).toEqual({ provider_mode: 'mock' })
  })

  it('switches auth modes and records only a meaningful clear flag', () => {
    expect(switchModelAuthMode(undefined, 'env')).toEqual({})
    expect(switchModelAuthMode(
      { api_key_env: 'KEY', clear_api_key: true, api_key_configured: true },
      'direct',
    )).toEqual({ api_key_configured: true })
    expect(switchModelAuthMode(
      { api_key: 'sk-old', api_key_configured: true, clear_api_key: false },
      'env',
    )).toEqual({ api_key_configured: true, clear_api_key: true })
    expect(switchModelAuthMode({ api_key: 'sk-old', clear_api_key: true }, 'env')).toEqual({})
  })

  it('edits the write-only key without touching a pending clear unless typing', () => {
    expect(withModelApiKey(undefined, 'sk-new')).toEqual({ api_key: 'sk-new' })
    expect(withModelApiKey({ api_key: 'sk-old', clear_api_key: true }, 'sk-new')).toEqual({
      api_key: 'sk-new',
    })
    expect(withModelApiKey({ api_key: 'sk-old' }, '')).toEqual({})
    expect(withModelApiKey({ api_key: 'sk-old' }, null)).toEqual({})
  })

  it('clears a saved key explicitly', () => {
    expect(clearModelApiKey(undefined)).toEqual({ clear_api_key: true })
    expect(clearModelApiKey({ api_key: 'sk-old', api_key_configured: true })).toEqual({
      api_key_configured: true,
      clear_api_key: true,
    })
  })

  it('prepares the descriptor for the wire', () => {
    expect(prepareModelConfig(undefined, 'env')).toEqual({})
    expect(prepareModelConfig({
      api_key: ' sk-new ',
      api_key_env: 'OPENAI_API_KEY',
      api_key_configured: true,
      clear_api_key: true,
    }, 'direct')).toEqual({ api_key: 'sk-new', clear_api_key: true })
    // Go strings.TrimSpace trims U+0085 but keeps U+FEFF; JS trim() is the
    // reverse. The wire key must carry exactly what the server stores.
    expect(prepareModelConfig({ api_key: '\u0085 sk-new \u0085' }, 'direct'))
      .toEqual({ api_key: 'sk-new' })
    expect(prepareModelConfig({ api_key: '\uFEFFsk-new' }, 'direct'))
      .toEqual({ api_key: '\uFEFFsk-new' })
    expect(prepareModelConfig({
      api_key: '   ',
      api_key_configured: true,
      clear_api_key: false,
    }, 'direct')).toEqual({})
    expect(prepareModelConfig({
      api_key: 'sk-old',
      api_key_env: 'OPENAI_API_KEY',
      clear_api_key: true,
    }, 'env')).toEqual({ api_key_env: 'OPENAI_API_KEY', clear_api_key: true })
  })

  it('marks the fields the current model form requires', () => {
    expect(requiredFieldPaths({ kind: 'agent' }, {}, 'direct')).toEqual(['name'])
    expect(requiredFieldPaths({ kind: 'model' }, {}, 'direct')).toEqual(['name'])
    expect(requiredFieldPaths(
      { kind: 'model' },
      { provider_mode: 'openai_compatible' },
      'env',
    )).toEqual(['name', 'model.endpoint'])
    expect(requiredFieldPaths(
      { kind: 'model' },
      { provider_mode: 'openai_compatible' },
      'direct',
    )).toEqual(['name', 'model.endpoint', 'model.api_key'])
    expect(requiredFieldPaths(
      { kind: 'model' },
      { provider_mode: 'openai_compatible', api_key_configured: true },
      'direct',
    )).toEqual(['name', 'model.endpoint'])
    expect(requiredFieldPaths(
      { kind: 'model' },
      { provider_mode: 'openai_compatible', clear_api_key: true },
      'direct',
    )).toEqual(['name', 'model.endpoint'])
  })

  it('reports the required fields that are still blank', () => {
    expect(missingRequiredFields({ kind: 'agent', name: '  ', endpoint: '' }, {}, 'env'))
      .toEqual(['name'])
    expect(missingRequiredFields({ kind: 'agent', name: 'planner' }, {}, 'env')).toEqual([])
    expect(missingRequiredFields(
      { kind: 'model', name: '', endpoint: 'https://api.example/v1' },
      { provider_mode: 'openai_compatible' },
      'env',
    )).toEqual(['name'])
    expect(missingRequiredFields(
      { kind: 'model', name: 'gpt', endpoint: '  ' },
      { provider_mode: 'openai_compatible' },
      'env',
    )).toEqual(['model.endpoint'])
    expect(missingRequiredFields(
      { kind: 'model', name: 'gpt', endpoint: 'https://api.example/v1' },
      { provider_mode: 'openai_compatible' },
      'direct',
    )).toEqual(['model.api_key'])
    expect(missingRequiredFields(
      { kind: 'model', name: 'gpt', endpoint: 'https://api.example/v1' },
      { provider_mode: 'openai_compatible', api_key: '   ' },
      'direct',
    )).toEqual(['model.api_key'])
    expect(missingRequiredFields(
      { kind: 'model', name: 'gpt', endpoint: 'https://api.example/v1' },
      { provider_mode: 'openai_compatible', api_key: 'sk-live' },
      'direct',
    )).toEqual([])
  })

  it('flags model descriptor fields the server would refuse', () => {
    expect(invalidFieldPaths({ kind: 'agent' }, { provider_mode: 'bogus' }, 'env')).toEqual([])
    expect(invalidFieldPaths({ kind: 'model', endpoint: 'https://api.example/v1' }, {}, 'env')).toEqual([])
    expect(invalidFieldPaths(
      { kind: 'model', endpoint: 'http://api.example/v1' },
      { provider_mode: 'openai_compatible', api_key_env: 'A_1' },
      'env',
    )).toEqual([])
    expect(invalidFieldPaths(
      { kind: 'model', endpoint: 'api.example.com' },
      { provider_mode: 'openai_compatible' },
      'env',
    )).toEqual(['model.endpoint'])
    expect(invalidFieldPaths(
      { kind: 'model', endpoint: 'ftp://api.example/v1' },
      { provider_mode: 'openai_compatible' },
      'env',
    )).toEqual(['model.endpoint'])
    expect(invalidFieldPaths(
      { kind: 'model', endpoint: 'mailto:a@b.example' },
      { provider_mode: 'openai_compatible' },
      'env',
    )).toEqual(['model.endpoint'])
    // A blank endpoint is the required-field check, not an invalid URL.
    expect(invalidFieldPaths(
      { kind: 'model', endpoint: '   ' },
      { provider_mode: 'OPENAI_COMPATIBLE' },
      'env',
    )).toEqual([])
    expect(invalidFieldPaths(
      { kind: 'model', endpoint: '' },
      { provider_mode: 'bogus' },
      'env',
    )).toEqual(['model.provider_mode'])
    expect(invalidFieldPaths(
      { kind: 'model', endpoint: 'https://api.example/v1' },
      { provider_mode: 'openai_compatible', api_key_env: 'not a var!' },
      'env',
    )).toEqual(['model.api_key_env'])
    expect(invalidFieldPaths(
      { kind: 'model', endpoint: 'https://api.example/v1' },
      { provider_mode: 'openai_compatible', api_key_env: 'not a var!' },
      'direct',
    )).toEqual([])
  })

  it('mirrors the server 4096-byte direct-key ceiling', () => {
    const form = { kind: 'model', endpoint: 'https://api.example/v1' }
    const model = { provider_mode: 'openai_compatible' }
    expect(MAX_MODEL_API_KEY_BYTES).toBe(4096)
    expect(invalidFieldPaths(form, { ...model, api_key: 'a'.repeat(4096) }, 'direct')).toEqual([])
    expect(invalidFieldPaths(form, { ...model, api_key: 'a'.repeat(4097) }, 'direct'))
      .toEqual(['model.api_key'])
    // Go counts bytes, not JS code units: 1366 three-byte glyphs exceed the
    // cap even though the string is only 1366 characters long.
    expect(invalidFieldPaths(form, { ...model, api_key: '中'.repeat(1365) }, 'direct')).toEqual([])
    expect(invalidFieldPaths(form, { ...model, api_key: '中'.repeat(1366) }, 'direct'))
      .toEqual(['model.api_key'])
    // agenthub trims before measuring (strings.TrimSpace), so padding around a
    // key that fits after trim is accepted instead of being rejected locally.
    expect(invalidFieldPaths(
      form,
      { ...model, api_key: `${' '.repeat(4097)}${'a'.repeat(4096)}  ` },
      'direct',
    )).toEqual([])
    expect(invalidFieldPaths(form, { ...model, api_key: ' '.repeat(5000) }, 'direct')).toEqual([])
    expect(invalidFieldPaths(form, { ...model, api_key: ` ${'中'.repeat(1365)} ` }, 'direct')).toEqual([])
    expect(invalidFieldPaths(form, { ...model, api_key: ` ${'中'.repeat(1366)} ` }, 'direct'))
      .toEqual(['model.api_key'])
    // Go trims U+0085 before measuring, so the key fits; it does not trim
    // U+FEFF, so the trailing BOM pushes 4096 bytes over the cap.
    expect(invalidFieldPaths(form, { ...model, api_key: `\u0085${'a'.repeat(4096)}` }, 'direct'))
      .toEqual([])
    expect(invalidFieldPaths(form, { ...model, api_key: `${'a'.repeat(4096)}\uFEFF` }, 'direct'))
      .toEqual(['model.api_key'])
    expect(invalidFieldPaths(form, { ...model, api_key: `\u0085${'a'.repeat(4097)}` }, 'direct'))
      .toEqual(['model.api_key'])
    // env mode owns api_key_env, not the direct key.
    expect(invalidFieldPaths(form, { ...model, api_key: 'a'.repeat(4097) }, 'env')).toEqual([])
    expect(invalidFieldPaths({ kind: 'agent' }, { api_key: 'a'.repeat(4097) }, 'direct')).toEqual([])
  })

  it('builds the kind_config block for both provider modes', () => {
    expect(buildModelKindConfig(undefined, { endpoint: ' https://api.example/v1 ' }, 'env')).toEqual({
      model: { provider_mode: 'mock', endpoint: 'https://api.example/v1' },
    })
    expect(buildModelKindConfig(
      {
        provider_mode: 'openai_compatible',
        endpoint: 'https://old.example/v1',
        model_id: ' gpt-4o ',
        api_key_env: 'OPENAI_API_KEY',
        api_key_configured: true,
      },
      { endpoint: '' },
      'env',
    )).toEqual({
      model: {
        provider_mode: 'openai_compatible',
        model_id: 'gpt-4o',
        api_key_env: 'OPENAI_API_KEY',
      },
    })
    expect(buildModelKindConfig(
      {
        provider_mode: 'openai_compatible',
        model_id: '   ',
        api_key: 'sk-live',
        api_key_env: 'IGNORED',
      },
      { endpoint: 'https://api.example/v1' },
      'direct',
    )).toEqual({
      model: {
        provider_mode: 'openai_compatible',
        api_key: 'sk-live',
        endpoint: 'https://api.example/v1',
      },
    })
    expect(buildModelKindConfig({ provider_mode: 'mock' }, undefined, 'env')).toEqual({
      model: { provider_mode: 'mock' },
    })
    // A key left in the draft cannot leak onto a non-OpenAI descriptor.
    expect(buildModelKindConfig(
      { provider_mode: 'mock', api_key: 'sk-typed' },
      { endpoint: 'https://api.example/v1' },
      'direct',
    )).toEqual({
      model: { provider_mode: 'mock', endpoint: 'https://api.example/v1' },
    })
    // Direct keys leave the form trimmed with Go's space set.
    expect(buildModelKindConfig(
      { provider_mode: 'openai_compatible', api_key: '\u0085 sk-live \u0085' },
      { endpoint: 'https://api.example/v1' },
      'direct',
    ).model.api_key).toBe('sk-live')
  })
})
