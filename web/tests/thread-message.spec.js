import { describe, it, expect } from 'vitest'
import { assetMarker, messageAssets, browserActionOf } from '../src/lib/thread-message.js'

describe('assetMarker', () => {
  it('encodes the name and keeps the id addressable', () => {
    expect(assetMarker('f-1', 'Q3 report.pdf')).toBe('[[asset:f-1:Q3%20report.pdf]]')
  })

  it('omits the name when none was given', () => {
    expect(assetMarker('f-1')).toBe('[[asset:f-1:]]')
  })

  it('refuses an empty id: a marker with no file is not a link', () => {
    expect(assetMarker('', 'x')).toBe('')
    expect(assetMarker(null)).toBe('')
  })

  it('drops a name that cannot be URI-encoded but keeps the id', () => {
    expect(assetMarker('f-1', '\uD800')).toBe('[[asset:f-1:]]')
  })
})

describe('messageAssets', () => {
  it('returns plain bodies untouched, newlines included', () => {
    expect(messageAssets('one\n\ntwo')).toEqual({ text: 'one\n\ntwo', assets: [] })
    expect(messageAssets(null)).toEqual({ text: '', assets: [] })
  })

  it('pulls a file out of the readable text', () => {
    const body = `see this\n${assetMarker('f-1', 'notes.txt')}\nthanks`
    expect(messageAssets(body)).toEqual({
      text: 'see this\n\nthanks',
      assets: [{ id: 'f-1', name: 'notes.txt' }],
    })
  })

  it('keeps a marker that carries only an id', () => {
    expect(messageAssets('[[asset:f-2:]]')).toEqual({
      text: '',
      assets: [{ id: 'f-2', name: '' }],
    })
  })

  it('collects every file and collapses the gaps they leave behind', () => {
    const body = `${assetMarker('a', 'a.txt')}   ${assetMarker('b', 'b.txt')}`
    expect(messageAssets(body)).toEqual({
      text: '',
      assets: [{ id: 'a', name: 'a.txt' }, { id: 'b', name: 'b.txt' }],
    })
  })

  it('keeps a name whose percent escapes are malformed', () => {
    expect(messageAssets('[[asset:f-3:%E0%A4%A]]').assets).toEqual([
      { id: 'f-3', name: '%E0%A4%A' },
    ])
  })

  it('ignores a marker-shaped string that has no valid id', () => {
    expect(messageAssets('[[asset:bad id:x]]')).toEqual({
      text: '[[asset:bad id:x]]',
      assets: [],
    })
  })
})

describe('browserActionOf', () => {
  it('returns null for an ordinary message', () => {
    expect(browserActionOf(null)).toBeNull()
    expect(browserActionOf({ Body: 'hello', Origin: 'web' })).toBeNull()
  })

  it('reads the structured field a hub may send', () => {
    expect(browserActionOf({
      BrowserAction: { action: ' open ', url: 'https://example.test', status: 'ok' },
    })).toEqual({ action: 'open', url: 'https://example.test', status: 'ok' })
  })

  it('accepts the alternate labels and defaults the rest', () => {
    expect(browserActionOf({ BrowserAction: { tool: 'click' } })).toEqual({
      action: 'click', url: '', status: '',
    })
    expect(browserActionOf({ BrowserAction: { name: 'scroll', url: 1, status: {} } })).toEqual({
      action: 'scroll', url: '', status: '',
    })
  })

  it('refuses a structured field with no action', () => {
    expect(browserActionOf({ BrowserAction: {} })).toBeNull()
    expect(browserActionOf({ BrowserAction: [] })).toBeNull()
  })

  it('treats origin=browser as the message type and parses its JSON body', () => {
    expect(browserActionOf({
      Origin: 'browser:agent-1',
      Body: JSON.stringify({ action: 'navigate', url: 'https://example.test' }),
    })).toEqual({ action: 'navigate', url: 'https://example.test', status: '' })
  })

  it('falls back to the body text when it is not a JSON object', () => {
    expect(browserActionOf({ Origin: 'browser', Body: 'navigate to docs' })).toEqual({
      action: 'navigate to docs', url: '', status: '',
    })
    expect(browserActionOf({ Origin: 'browser', Body: '42' })).toEqual({
      action: '42', url: '', status: '',
    })
    expect(browserActionOf({ Origin: 'browser', Body: '{"url":"x"}' })).toEqual({
      action: '{"url":"x"}', url: '', status: '',
    })
  })

  it('still labels an empty browser message', () => {
    expect(browserActionOf({ Origin: 'browser' })).toEqual({ action: '', url: '', status: '' })
  })
})
