// Locators come from the workbench's own copy tables, so these cases pin the
// quoting rules that keep one selector valid in all 13 languages.
import { describe, expect, it } from 'vitest'
import {
  NAV, ariaSelector, byLabel, containsTextXPath, cssAttr, enumLabel, errorMessage,
  resolve, t, te, textXPath, xpathLiteral,
} from '../e2e/driver/selectors.mjs'

describe('copy resolution', () => {
  it('merges the requested language over English and falls back to English', () => {
    const table = { en: { a: 'A', b: 'B' }, zh: { b: '乙' } }
    expect(resolve(table, 'zh')).toEqual({ a: 'A', b: '乙' })
    expect(resolve(table, 'xx')).toEqual({ a: 'A', b: 'B' })
    expect(resolve(undefined, 'en')).toEqual({})
  })

  it('reads a key from a namespace and reports whether it is non-empty', () => {
    expect(t('shell', 'navWorkspace')).toBeTruthy()
    expect(te('shell', 'navWorkspace')).toBe(true)
    expect(te('shell', 'notAKey')).toBe(false)
    expect(t('shell', 'notAKey')).toBeUndefined()
  })

  it('localises an enum value and keeps the raw identifier when it has no label', () => {
    expect(enumLabel('kind', 'agent', 'zh')).toBe('智能体')
    expect(enumLabel('kind', 'not-a-kind')).toBe('not-a-kind')
    expect(enumLabel('no-such-group', 'whatever')).toBe('whatever')
  })

  it('maps a machine code to its localised message', () => {
    expect(errorMessage('unauthenticated')).toMatch(/sign in|log in|session/i)
    expect(errorMessage('resource_not_found', 'zh')).not.toBe('resource_not_found')
  })

  it('shows an unknown code verbatim instead of an empty string', () => {
    expect(errorMessage('brand_new_code')).toBe('brand_new_code')
    expect(errorMessage(42)).toBe('42')
  })
})

describe('xpath quoting', () => {
  it('uses single quotes when the text has none', () => {
    expect(xpathLiteral('Sign in')).toBe("'Sign in'")
  })

  it('switches to double quotes when the text contains an apostrophe', () => {
    expect(xpathLiteral("Don't")).toBe('"Don\'t"')
  })

  it('concatenates both quote kinds', () => {
    expect(xpathLiteral(`it's "quoted"`)).toBe(`concat('it', "'", 's "quoted"')`)
  })

  it('builds exact and contains locators with an optional tag', () => {
    expect(textXPath('Save')).toBe(`//*[normalize-space(.)='Save']`)
    expect(textXPath('Save', 'button')).toBe(`//button[normalize-space(.)='Save']`)
    expect(containsTextXPath('3 tasks')).toBe(`//*[contains(normalize-space(.),'3 tasks')]`)
    expect(containsTextXPath('3 tasks', 'span')).toBe(`//span[contains(normalize-space(.),'3 tasks')]`)
  })
})

describe('css attribute quoting', () => {
  it('escapes backslashes and double quotes', () => {
    expect(cssAttr('plain')).toBe('plain')
    expect(cssAttr('a"b')).toBe('a\\"b')
    expect(cssAttr('a\\b')).toBe('a\\\\b')
    expect(ariaSelector('Say "hi"')).toBe('[aria-label="Say \\"hi\\""]')
  })

  it('resolves a copy key into a button selector', () => {
    expect(byLabel('shell', 'navWorkspace')).toMatch(/^button\[aria-label=".+"\]$/)
    expect(byLabel('shell', 'navWorkspace', 'en', 'a')).toMatch(/^a\[aria-label=".+"\]$/)
  })
})

describe('navigation table', () => {
  it('names one route per menu entry, all with a copy key', () => {
    expect(NAV).toHaveLength(13)
    for (const [namespace, key, path] of NAV) {
      expect(te(namespace, key)).toBe(true)
      expect(path.startsWith('/')).toBe(true)
    }
    expect(new Set(NAV.map(([, , path]) => path)).size).toBe(NAV.length)
  })
})
