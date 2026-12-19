import { describe, it, expect } from 'vitest'
import { CODE_KEYS, errorMessage } from '../src/lib/errors.js'
import { errorsCopy } from '../src/lib/copy/errors-copy.js'

describe('errors', () => {
  it('localises a known code in English', () => {
    const msg = errorMessage('bad_request')
    expect(msg).toBeTruthy()
    // English fallback copy, never the raw machine code.
    expect(msg).not.toBe('bad_request')
  })

  it('falls back to the raw code for unknown/empty input', () => {
    expect(errorMessage('totally_unknown_code')).toBe('totally_unknown_code')
    expect(errorMessage('')).toBe('')
  })

  it('never presents a bare HTTP status as a localised message', () => {
    // api.js uses String(res.status) as the code when an error body is not
    // JSON. It is a transport fact, not a server code: callers fall back to
    // their own copy instead of leaking "404" onto the screen.
    expect(errorMessage('404')).toBe('')
    expect(errorMessage(500)).toBe('')
  })

  it('every registered code maps to an English copy key', () => {
    expect(errorsCopy.en).toBeTruthy()
    const enKeys = new Set(Object.keys(errorsCopy.en))
    for (const code of Object.keys(CODE_KEYS)) {
      const key = CODE_KEYS[code]
      expect(enKeys.has(key), `CODE_KEYS.${code} -> ${key} missing in errorsCopy.en`).toBe(true)
    }
  })

  it('every registered code has a non-empty English label', () => {
    for (const code of Object.keys(CODE_KEYS)) {
      const key = CODE_KEYS[code]
      expect(errorsCopy.en[key], `${code} (${key})`).toBeTruthy()
    }
  })

  it('maps the F10-F16 machine codes to non-empty localised copy', () => {
    const codes = [
      'computer_not_found',
      'schedule_not_found',
      'schedule_invalid',
      'knowledge_not_found',
      'knowledge_invalid',
      'skill_distill_disabled',
      'feature_unavailable',
    ]
    for (const code of codes) {
      expect(CODE_KEYS[code], `${code} should be registered`).toBeTruthy()
      const msg = errorMessage(code)
      expect(msg, `${code} should localise`).toBeTruthy()
      expect(msg).not.toBe(code) // never the raw machine code
      expect(errorsCopy.en[CODE_KEYS[code]], `${code} en label`).toBeTruthy()
    }
  })

  it('maps the model credential codes to non-empty localised copy', () => {
    for (const code of [
      'credential_encryption_unavailable',
      'model_provider_credential_unavailable',
    ]) {
      expect(CODE_KEYS[code], `${code} should be registered`).toBeTruthy()
      const msg = errorMessage(code)
      expect(msg, `${code} should localise`).toBeTruthy()
      expect(msg).not.toBe(code)
      expect(errorsCopy.en[CODE_KEYS[code]], `${code} en label`).toBeTruthy()
    }
  })

  it('localises invalid_entry in all 13 languages', () => {
    expect(CODE_KEYS.invalid_entry).toBe('invalidEntry')
    expect(Object.keys(errorsCopy)).toHaveLength(13)
    for (const [lang, copy] of Object.entries(errorsCopy)) {
      expect(copy.invalidEntry, `${lang} invalidEntry`).toBeTruthy()
      expect(copy.invalidEntry, `${lang} invalidEntry`).not.toBe('invalid_entry')
    }
  })
})
