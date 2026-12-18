import { describe, it, expect, vi } from 'vitest'
import { mkdtempSync, writeFileSync, chmodSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  parseFindings,
  decideFindings,
  findChromium,
  checkFindingsFile,
  findChromiumCli,
  which,
  main,
  isFile,
  isExecutable,
  noWhich,
  noCandidates,
  fsExists,
  fsReaddir,
} from '../scripts/impeccable-gate.mjs'

const existing = (p) => p === '/bin/chrome'

describe('impeccable gate decision', () => {
  it('parses an empty findings array', () => {
    expect(parseFindings('[]')).toEqual([])
    expect(parseFindings('[{"severity":"advisory"}]')).toHaveLength(1)
    expect(parseFindings('[{"x":1}]')).toEqual([{ x: 1 }])
  })

  it('rejects invalid JSON and non-arrays', () => {
    expect(() => parseFindings('not json')).toThrow('not a JSON findings array')
    expect(() => parseFindings('{}')).toThrow('not a JSON findings array')
    expect(() => parseFindings('null')).toThrow('not a JSON findings array')
  })

  it('fails on any finding, including an advisory', () => {
    expect(decideFindings([])).toEqual({ ok: true, count: 0, message: '' })
    const advisory = decideFindings([{ severity: 'advisory', rule: 'low-contrast' }])
    expect(advisory.ok).toBe(false)
    expect(advisory.count).toBe(1)
    expect(advisory.message).toMatch(/1 finding/)
  })

  it('reads a findings file and returns an exit code, logging failures', () => {
    const dir = mkdtempSync(join(tmpdir(), 'ab-gate-'))
    const file = join(dir, 'out.json')
    writeFileSync(file, '[]')
    const out = { error: vi.fn() }
    expect(checkFindingsFile(file, out)).toBe(0)
    expect(out.error).not.toHaveBeenCalled()
    writeFileSync(file, '[{"severity":"advisory"}]')
    expect(checkFindingsFile(file, out)).toBe(1)
    expect(out.error).toHaveBeenCalledTimes(1)
    expect(checkFindingsFile(join(dir, 'missing.json'), out)).toBe(1)
    expect(out.error).toHaveBeenCalledTimes(2)
  })

  it('returns failure with a clean message when the findings file cannot be parsed', () => {
    const dir = mkdtempSync(join(tmpdir(), 'ab-gate-'))
    const file = join(dir, 'out.json')
    writeFileSync(file, '{}')
    const out = { error: vi.fn() }
    expect(checkFindingsFile(file, out)).toBe(1)
    expect(out.error).toHaveBeenCalledWith('!! Impeccable output was not a JSON findings array')
  })
})

describe('chromium fallback ladder', () => {
  const base = {
    exists: existing,
    executable: () => true,
    which: () => null,
    list: () => [],
  }

  it('prefers PUPPETEER_EXECUTABLE_PATH, then IMPECCABLE_BROWSER', () => {
    expect(findChromium({ ...base, env: { PUPPETEER_EXECUTABLE_PATH: '/bin/chrome', IMPECCABLE_BROWSER: '/bin/chrome' } }))
      .toBe('/bin/chrome')
    expect(findChromium({ ...base, env: { IMPECCABLE_BROWSER: '/bin/chrome' } })).toBe('/bin/chrome')
  })

  it('skips env paths that do not exist or are not executable', () => {
    expect(findChromium({ ...base, env: { PUPPETEER_EXECUTABLE_PATH: '/nope' } })).toBeNull()
    expect(findChromium({
      env: { IMPECCABLE_BROWSER: '/bin/chrome' },
      exists: existing,
      executable: () => false,
      which: () => null,
      list: () => [],
    })).toBeNull()
  })

  it('uses the newest Playwright cache entry before system browsers', () => {
    const opts = {
      ...base,
      exists: (p) => p.includes('chrome-linux'),
      list: () => [
        '/home/u/.cache/ms-playwright/chromium-119/chrome-linux64/chrome',
        '/home/u/.cache/ms-playwright/chromium-121/chrome-linux64/chrome',
        '/home/u/.cache/ms-playwright/other-999/chrome-linux/chrome',
      ],
      which: (name) => (name === 'chromium' ? '/bin/chrome' : null),
    }
    expect(findChromium(opts)).toBe('/home/u/.cache/ms-playwright/chromium-121/chrome-linux64/chrome')
  })

  it('uses real filesystem defaults when no helpers are injected', () => {
    const dir = mkdtempSync(join(tmpdir(), 'ab-chrome-default-'))
    const chrome = join(dir, 'chrome')
    writeFileSync(chrome, '#!/bin/sh\n')
    chmodSync(chrome, 0o755)
    // Only env+defaults: exercises the injected-free exists/executable path.
    expect(findChromium({ env: { PUPPETEER_EXECUTABLE_PATH: chrome } })).toBe(chrome)
    chmodSync(chrome, 0o644)
    expect(findChromium({ env: { PUPPETEER_EXECUTABLE_PATH: chrome } })).toBeNull()
  })

  it('falls back through the four system browser names in order', () => {
    const names = ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser']
    for (const name of names) {
      expect(findChromium({ ...base, which: (n) => (n === name ? '/bin/chrome' : null) })).toBe('/bin/chrome')
    }
    expect(findChromium(base)).toBeNull()
  })
})

describe('chromium CLI form', () => {
  const clean = {
    env: { HOME: '/none', PATH: '' },
    exists: (p) => p === '/bin/chrome',
    executable: () => true,
    readdir: () => [],
  }

  it('prints a usable browser path and exits 0 when one is configured', () => {
    const out = { log: vi.fn() }
    expect(findChromiumCli({ ...clean, env: { ...clean.env, PUPPETEER_EXECUTABLE_PATH: '/bin/chrome' }, output: out })).toBe(0)
    expect(out.log).toHaveBeenCalledWith('/bin/chrome')
  })

  it('handles a missing HOME', () => {
    const out = { log: vi.fn() }
    expect(findChromiumCli({
      env: { PATH: '' }, exists: () => false, executable: () => false,
      readdir: () => [], output: out,
    })).toBe(1)
    expect(out.log).not.toHaveBeenCalled()
  })

  it('returns 1 and prints nothing when no browser can be found', () => {
    const out = { log: vi.fn() }
    expect(findChromiumCli({ ...clean, output: out })).toBe(1)
    expect(out.log).not.toHaveBeenCalled()
  })

  it('walks a Playwright cache, skipping non-chromium and missing entries', () => {
    const cache = '/none/.cache/ms-playwright'
    const out = { log: vi.fn() }
    const exists = (p) => p === cache
      || p === `${cache}/chromium-120`
      || p === `${cache}/chromium-121`
      || p === `${cache}/chromium-121/chrome-linux64/chrome`
      || p === `${cache}/chromium-122/chrome-linux64/chrome`
    const readdir = (p) => p === cache
      ? ['README', 'chromium-120', 'chromium-121', 'chromium-122']
      : ['chrome-linux64']
    expect(findChromiumCli({ ...clean, exists, readdir, executable: () => true, output: out })).toBe(0)
    expect(out.log).toHaveBeenCalledWith(`${cache}/chromium-121/chrome-linux64/chrome`)
  })

  it('resolves system browsers through PATH, including the empty-dir form', () => {
    expect(which('chrome', { env: { PATH: '/bin:' }, exists: (p) => p === './chrome' })).toBe('./chrome')
    expect(which('chrome', { env: {}, exists: () => true })).toBeNull()
    const out = { log: vi.fn() }
    expect(findChromiumCli({
      env: { HOME: '/none', PATH: '/bin' },
      exists: (p) => p === '/bin/chromium',
      executable: () => true,
      readdir: () => [],
      output: out,
    })).toBe(0)
    expect(out.log).toHaveBeenCalledWith('/bin/chromium')
  })

  it('dispatches both CLI modes through main', () => {
    const dir = mkdtempSync(join(tmpdir(), 'ab-gate-'))
    const file = join(dir, 'out.json')
    writeFileSync(file, '[]')
    const out = { log: vi.fn(), error: vi.fn() }
    expect(main({ argv: ['node', 'gate', file], output: out })).toBe(0)
    expect(main({
      argv: ['node', 'gate', '--find-chromium'],
      output: out,
      env: { ...clean.env, PUPPETEER_EXECUTABLE_PATH: '/bin/chrome' },
      exists: clean.exists,
      executable: () => true,
      readdir: () => [],
    })).toBe(0)
    expect(out.log).toHaveBeenCalledWith('/bin/chrome')
  })
})

describe('injected-free helpers', () => {
  it('reads the real filesystem', () => {
    const dir = mkdtempSync(join(tmpdir(), 'ab-helpers-'))
    const file = join(dir, 'chrome')
    writeFileSync(file, '#!/bin/sh\n')
    chmodSync(file, 0o755)
    expect(isFile(file)).toBe(true)
    expect(isFile(dir)).toBe(false)
    expect(isFile(join(dir, 'missing'))).toBe(false)
    expect(isExecutable(file)).toBe(true)
    expect(fsExists(file)).toBe(true)
    expect(fsExists(join(dir, 'missing'))).toBe(false)
    expect(fsReaddir(dir)).toContain('chrome')
    expect(noWhich()).toBeNull()
    expect(noCandidates()).toEqual([])
  })

  it('reports a non-executable path', () => {
    const dir = mkdtempSync(join(tmpdir(), 'ab-helpers-'))
    const file = join(dir, 'chrome')
    writeFileSync(file, 'not executable\n')
    chmodSync(file, 0o644)
    expect(isExecutable(file)).toBe(false)
  })
})
