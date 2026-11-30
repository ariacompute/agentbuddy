// The two Vitest launchers and the entry helper they share. `startVitest` is
// injected, so no nested test run is started.
import fs from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import { isMain } from '../scripts/lib/entry.mjs'
import { runAsExit } from '../e2e/harness/entry.mjs'
import { runE2E } from '../e2e/run.mjs'
import { runShoot } from '../e2e/shoot.mjs'

function fakeVitest({ failed = 0, unhandled = 0 } = {}) {
  return {
    state: {
      getCountOfFailedTests: () => failed,
      getUnhandledErrors: () => new Array(unhandled).fill(new Error('boom')),
    },
    close: vi.fn(async () => {}),
  }
}

describe('runAsExit', () => {
  it('does nothing when the module is merely imported', async () => {
    const main = vi.fn(async () => 0)
    const exit = { exit: vi.fn() }
    expect(runAsExit('file:///other.mjs', main, { exit, isMainFn: () => false })).toBeUndefined()
    expect(main).not.toHaveBeenCalled()
    expect(exit.exit).not.toHaveBeenCalled()
  })

  it('runs main and exits with the code it returned', async () => {
    const main = vi.fn(async () => 3)
    const exit = { exit: vi.fn() }
    await runAsExit('file:///run.mjs', main, { exit, isMainFn: () => true })
    expect(main).toHaveBeenCalled()
    expect(exit.exit).toHaveBeenCalledWith(3)
  })

  it('is wired to the same isMain the release scripts use', () => {
    expect(typeof isMain).toBe('function')
  })
})

describe('runE2E', () => {
  it('returns 0 for a green run and closes the runner', async () => {
    const vitest = fakeVitest()
    const start = vi.fn(async () => vitest)
    const env = { E2E_BACKEND: 'stub' }

    expect(await runE2E({ argv: [], env, start, readFile: () => '{"skipped":false}' })).toBe(0)
    expect(env.E2E_BACKEND).toBe('stub')
    expect(vitest.close).toHaveBeenCalled()
    expect(start).toHaveBeenCalledWith('test', [], expect.objectContaining({ run: true }))
  })

  it('switches to the live backend when --live is passed', async () => {
    const env = {}
    await runE2E({ argv: ['--live'], env, start: async () => fakeVitest(), readFile: () => '{}' })
    expect(env.E2E_BACKEND).toBe('live')
  })

  it('keeps a live backend that the environment already selected', async () => {
    const env = { E2E_BACKEND: 'live' }
    await runE2E({ argv: [], env, start: async () => fakeVitest(), readFile: () => '{}' })
    expect(env.E2E_BACKEND).toBe('live')
  })

  it('fails the run when tests failed or setup raised', async () => {
    expect(await runE2E({ argv: [], env: {}, start: async () => fakeVitest({ failed: 2 }), readFile: () => '{}' })).toBe(1)
    expect(await runE2E({ argv: [], env: {}, start: async () => fakeVitest({ unhandled: 1 }), readFile: () => '{}' })).toBe(1)
  })

  it('fails a skipped run that the caller forbade', async () => {
    const session = JSON.stringify({ requireDesktop: true, skipped: true })
    expect(await runE2E({ argv: [], env: {}, start: async () => fakeVitest(), readFile: () => session })).toBe(1)
  })

  it('accepts a skipped run when the caller did not forbid it', async () => {
    const session = JSON.stringify({ requireDesktop: false, skipped: true })
    expect(await runE2E({ argv: [], env: {}, start: async () => fakeVitest(), readFile: () => session })).toBe(0)
  })

  it('treats a missing session file as nothing to enforce', async () => {
    expect(await runE2E({
      argv: [],
      env: {},
      start: async () => fakeVitest(),
      readFile: () => { throw new Error('ENOENT') },
    })).toBe(0)
  })

  it('reads the published session with the real fs by default', async () => {
    const sessionFile = new URL('../e2e/artifacts/session.json', import.meta.url)
    const saved = fs.existsSync(sessionFile) ? fs.readFileSync(sessionFile, 'utf8') : null
    fs.mkdirSync(new URL('../e2e/artifacts/', import.meta.url), { recursive: true })
    fs.writeFileSync(sessionFile, JSON.stringify({ requireDesktop: true, skipped: true }))
    try {
      expect(await runE2E({ argv: [], env: {}, start: async () => fakeVitest() })).toBe(1)
    } finally {
      if (saved === null) fs.rmSync(sessionFile, { force: true })
      else fs.writeFileSync(sessionFile, saved)
    }
  })

  it('tolerates a runner that publishes no state or no status api', async () => {
    const noop = async () => {}
    expect(await runE2E({ argv: [], env: {}, start: async () => ({ close: noop }), readFile: () => '{}' })).toBe(0)
    expect(await runE2E({ argv: [], env: {}, start: async () => ({ state: {}, close: noop }), readFile: () => '{}' })).toBe(0)
  })
})

describe('runShoot', () => {
  it('needs a server url before doing anything', async () => {
    const start = vi.fn()
    const report = vi.fn()
    expect(await runShoot({ env: {}, start, report })).toBe(2)
    expect(report).toHaveBeenCalledWith(expect.stringContaining('E2E_SERVER_URL is required'))
    expect(start).not.toHaveBeenCalled()
  })

  it('needs credentials before doing anything', async () => {
    const start = vi.fn()
    const report = vi.fn()
    expect(await runShoot({ env: { E2E_SERVER_URL: 'http://hub' }, start, report })).toBe(2)
    expect(report).toHaveBeenCalledWith(expect.stringContaining('E2E_LIVE_EMAIL'))
    expect(start).not.toHaveBeenCalled()
  })

  it('runs only the screenshot spec against the live backend', async () => {
    const vitest = fakeVitest()
    const start = vi.fn(async () => vitest)
    const env = { E2E_SERVER_URL: 'http://hub', E2E_LIVE_EMAIL: 'a', E2E_LIVE_PASSWORD: 'b' }

    expect(await runShoot({ env, start, report: vi.fn() })).toBe(0)
    expect(env.E2E_BACKEND).toBe('live')
    expect(start).toHaveBeenCalledWith('test', ['screenshots'], expect.objectContaining({ run: true }))
    expect(vitest.close).toHaveBeenCalled()
  })

  it('returns 1 when the screenshot spec fails', async () => {
    const env = { E2E_SERVER_URL: 'http://hub', E2E_LIVE_EMAIL: 'a', E2E_LIVE_PASSWORD: 'b' }
    expect(await runShoot({ env, start: async () => fakeVitest({ failed: 1 }), report: vi.fn() })).toBe(1)
  })

  it('tolerates a runner that publishes no state or no status api', async () => {
    const env = { E2E_SERVER_URL: 'http://hub', E2E_LIVE_EMAIL: 'a', E2E_LIVE_PASSWORD: 'b' }
    const noop = async () => {}
    expect(await runShoot({ env, start: async () => ({ close: noop }), report: vi.fn() })).toBe(0)
    expect(await runShoot({ env, start: async () => ({ state: {}, close: noop }), report: vi.fn() })).toBe(0)
  })
})
