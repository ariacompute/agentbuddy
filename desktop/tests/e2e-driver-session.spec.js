// The desktop lifecycle steps the orchestrator depends on: connect, sign in,
// sign out. A fake session stands in for the WebView.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { attachSession, newDesktopSession } from '../e2e/driver/webdriver.mjs'
import {
  attachFromSessionInfo, connectServer, openDesktopSession, proxyOriginFrom, signIn, signOut,
} from '../e2e/driver/session.mjs'

vi.mock('../e2e/driver/webdriver.mjs', () => ({
  attachSession: vi.fn(() => ({ sessionId: 'attached' })),
  newDesktopSession: vi.fn(async () => ({ sessionId: 'fresh', execute: vi.fn(async () => '') })),
}))

const state = { theme: 'light', lang: 'en', dir: 'ltr', hash: '#/', href: 'http://127.0.0.1:1/#/', title: '', langStored: '', themeStored: '' }

let configDir

beforeAll(() => {
  configDir = fs.mkdtempSync(path.join(os.tmpdir(), 'agentbuddy-e2e-session-'))
  fs.writeFileSync(path.join(configDir, 'instance.json'), JSON.stringify({ pid: 1, port: 1, token: 't' }))
})

afterAll(() => {
  fs.rmSync(configDir, { recursive: true, force: true })
})

function fakeWd(overrides = {}) {
  return {
    execute: vi.fn(async () => ''),
    find: vi.fn(async () => null),
    clear: vi.fn(async () => {}),
    type: vi.fn(async () => {}),
    click: vi.fn(async () => {}),
    url: vi.fn(async () => 'http://127.0.0.1:5555/#/'),
    ...overrides,
  }
}

function connectFormWd() {
  let hash = '#/login'
  let connected = false
  return fakeWd({
    execute: vi.fn(async (script) => {
      if (script.includes('window.__SHELL__')) return 'connect'
      if (script.includes('__E2E_FETCH_DONE === true')) return true
      if (script.includes('__E2E_FETCH_RESULT')) return { status: 200, ok: true, body: { serverUrl: 'http://hub.test' } }
      if (script.includes('dataset.theme')) return { ...state, hash }
      if (script === 'return window.location.hash') return hash
      return true
    }),
    find: vi.fn(async (using, value) => {
      if (value === '#connect') return connected ? null : 'connect'
      if (value === '#server' || value === '#app') return value.slice(1)
      if (value.includes('.shell')) return 'shell'
      if (value.includes('normalize-space')) return 'toggle'
      if (value.includes('input[type="email"]') || value.includes('input[type="password"]')) return 'field'
      if (value.includes('button.btn.btn-primary[type="submit"]')) return 'submit'
      return null
    }),
    click: vi.fn(async (id) => {
      if (id === 'connect') connected = true
      if (id === 'submit') hash = '#/'
    }),
  })
}

describe('attaching', () => {
  it('re-attaches to the session the orchestrator published', () => {
    attachFromSessionInfo({ driverUrl: 'http://127.0.0.1:4444', sessionId: 's-1', timeoutMs: 999 })
    expect(attachSession).toHaveBeenCalledWith('http://127.0.0.1:4444', 's-1', { timeoutMs: 999 })
  })

  it('extracts the proxy origin and tolerates an unparsable url', () => {
    expect(proxyOriginFrom('http://127.0.0.1:5555/#/')).toBe('http://127.0.0.1:5555')
    expect(proxyOriginFrom('not a url')).toBe('')
  })
})

describe('connect page', () => {
  it('fills the form, waits for the workbench and confirms the saved address', async () => {
    const wd = connectFormWd()
    const result = await connectServer(wd, 'http://hub.test', { timeoutMs: 300 })
    expect(result).toMatchObject({ connected: true, reused: false })
    expect(result.config.serverUrl).toBe('http://hub.test')
    expect(wd.clear).toHaveBeenCalledWith('server')
    expect(wd.type).toHaveBeenCalledWith('server', 'http://hub.test')
    expect(wd.click).toHaveBeenCalledWith('connect')
  })

  it('skips the form when the app is already configured', async () => {
    const wd = fakeWd({ execute: vi.fn(async () => 'workbench') })
    const result = await connectServer(wd, 'http://hub.test', { timeoutMs: 300 })
    expect(result).toEqual({ connected: true, reused: true, boot: 'workbench' })
    expect(wd.type).not.toHaveBeenCalled()
  })

  it('keeps polling while the workbench has not replaced the form yet', async () => {
    let clicked = false
    let appPolls = 0
    const wd = fakeWd({
      execute: vi.fn(async (script) => {
        if (script.includes('window.__SHELL__')) return 'connect'
        return true
      }),
      find: vi.fn(async (using, value) => {
        if (value === '#connect') return clicked ? null : 'connect'
        if (value === '#app') {
          if (!clicked) return null
          appPolls += 1
          return appPolls > 1 ? 'app' : null
        }
        if (value === '#server') return 'server'
        return null
      }),
      click: vi.fn(async (id) => {
        if (id === 'connect') clicked = true
      }),
    })
    const result = await connectServer(wd, 'http://hub.test', { timeoutMs: 500 })
    expect(result.reused).toBe(false)
    expect(appPolls).toBeGreaterThan(1)
  })
})

describe('sign in', () => {
  it('skips the form when the route is already past /login', async () => {
    const wd = fakeWd({ execute: vi.fn(async () => ({ ...state, hash: '#/tasks' })) })
    expect(await signIn(wd, { email: 'a', password: 'b' }, { timeoutMs: 200 })).toEqual({ signedIn: true, reused: true })
  })

  it('flips back from sign-up mode, then signs in through the form', async () => {
    const wd = connectFormWd()
    const result = await signIn(wd, { email: 'e2e@example.test', password: 'pw' }, { timeoutMs: 400 })
    expect(result).toEqual({ signedIn: true, reused: false })
    expect(wd.clear).toHaveBeenCalledWith('field')
    expect(wd.type).toHaveBeenCalledWith('field', 'e2e@example.test')
    expect(wd.type).toHaveBeenCalledWith('field', 'pw')
  })

  it('signs in without touching the toggle when it is absent', async () => {
    let hash = '#/login'
    const wd = connectFormWd()
    wd.find = vi.fn(async (using, value) => {
      if (value.includes('normalize-space')) throw Object.assign(new Error('no such element'), { code: 'no such element' })
      if (value.includes('input[type="email"]') || value.includes('input[type="password"]')) return 'field'
      if (value.includes('button.btn.btn-primary[type="submit"]')) return 'submit'
      return null
    })
    expect((await signIn(wd, { email: 'a', password: 'b' }, { timeoutMs: 400 })).signedIn).toBe(true)
  })

  it('clicks back to sign-in mode when the form is still showing sign-up', async () => {
    const wd = connectFormWd()
    const result = await signIn(wd, { email: 'a', password: 'b' }, { timeoutMs: 400 })
    expect(result.reused).toBe(false)
    expect(wd.click).toHaveBeenCalledWith('toggle')
  })

  it('waits for the guard to actually leave /login', async () => {
    let hash = '#/login'
    let reads = 0
    const wd = connectFormWd()
    const formExecute = wd.execute
    wd.execute = vi.fn(async (script) => {
      if (script.includes('dataset.theme')) {
        reads += 1
        if (reads > 2) hash = '#/tasks'
        return { ...state, hash }
      }
      return formExecute(script)
    })
    expect((await signIn(wd, { email: 'a', password: 'b' }, { timeoutMs: 600 })).signedIn).toBe(true)
    expect(reads).toBeGreaterThan(2)
  })
})

describe('sign out', () => {
  it('clicks the topbar control in the UI language and waits for the guard', async () => {
    let hash = '#/tasks'
    const wd = fakeWd({
      execute: vi.fn(async () => ({ ...state, lang: 'zh', hash })),
      find: vi.fn(async () => 'signout'),
      click: vi.fn(async () => { hash = '#/login' }),
    })
    await signOut(wd, 300)
    expect(wd.click).toHaveBeenCalledWith('signout')
  })

  it('falls back to English when the document has no lang', async () => {
    let hash = '#/tasks'
    const wd = fakeWd({
      execute: vi.fn(async () => ({ ...state, lang: '', hash })),
      find: vi.fn(async () => 'signout'),
      click: vi.fn(async () => { hash = '#/login' }),
    })
    await signOut(wd, 300)
    expect(wd.find).toHaveBeenCalledWith('css selector', expect.stringContaining('aria-label='))
  })
})

describe('openDesktopSession', () => {
  it('creates the session, waits for the proxy origin, connects and signs in', async () => {
    newDesktopSession.mockResolvedValueOnce(connectFormWd())
    const cfg = {
      driverUrl: 'http://127.0.0.1:4444',
      appBinary: '/bin/agentbuddy',
      configDir,
      startupMs: 400,
      credentials: { email: 'e2e@example.test', password: 'pw' },
    }
    const opened = await openDesktopSession(cfg, 'http://hub.test')
    expect(opened.proxyOrigin).toBe('http://127.0.0.1:5555')
    expect(opened.connection.connected).toBe(true)
    expect(newDesktopSession).toHaveBeenCalledWith('http://127.0.0.1:4444', '/bin/agentbuddy', { timeoutMs: 400 })
  })

  it('skips the isolation check when no config dir is configured', async () => {
    newDesktopSession.mockResolvedValueOnce(connectFormWd())
    const opened = await openDesktopSession({
      driverUrl: 'http://d', appBinary: '/bin/x', configDir: '', startupMs: 400, credentials: { email: 'a', password: 'b' },
    }, 'http://hub.test')
    expect(opened.wd).toBeTruthy()
  })

  it('waits for a parsable proxy origin', async () => {
    const wd = connectFormWd()
    let reads = 0
    wd.url = vi.fn(async () => {
      reads += 1
      return reads === 1 ? 'not-a-url' : 'http://127.0.0.1:5555/#/'
    })
    newDesktopSession.mockResolvedValueOnce(wd)
    const opened = await openDesktopSession({
      driverUrl: 'http://d', appBinary: '/bin/x', configDir: '', startupMs: 500, credentials: { email: 'a', password: 'b' },
    }, 'http://hub.test')
    expect(opened.proxyOrigin).toBe('http://127.0.0.1:5555')
    expect(reads).toBeGreaterThan(1)
  })
})
