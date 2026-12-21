// The two observation channels: pageFetch inside the WebView, and a bare Node
// fetch for the refusal paths. Both are faked here.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ pageFetch: vi.fn() }))
vi.mock('../e2e/driver/helpers.mjs', () => ({ pageFetch: mocks.pageFetch }))

const { createProxyClient } = await import('../e2e/harness/proxy-client.mjs')

function rawReply(status, text, headers = {}) {
  return {
    status,
    ok: status >= 200 && status < 300,
    text: async () => text,
    headers: new Headers(headers),
  }
}

function jsonReply(status, body, headers = {}) {
  return {
    status,
    ok: status >= 200 && status < 300,
    text: async () => (body === undefined ? '' : JSON.stringify(body)),
    headers: new Headers(headers),
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.pageFetch.mockResolvedValue({ status: 200, body: { ok: true } })
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('mode', () => {
  it('is a stub client only when the backend is stub and a stub url exists', () => {
    expect(createProxyClient({ wd: {}, proxyOrigin: 'http://p', stubUrl: 'http://s', backend: 'stub' }).isStub).toBe(true)
    expect(createProxyClient({ wd: {}, proxyOrigin: 'http://p', stubUrl: 'http://s', backend: 'live' }).isStub).toBe(false)
    expect(createProxyClient({ wd: {}, proxyOrigin: 'http://p', stubUrl: '', backend: 'stub' }).isStub).toBe(false)
  })
})

describe('page channel', () => {
  it('sends /__shell/* through the WebView with the ambient timeout', async () => {
    const client = createProxyClient({ wd: { sessionId: 's' }, proxyOrigin: 'http://p', backend: 'live', timeoutMs: 4321 })
    await client.config()
    expect(mocks.pageFetch).toHaveBeenCalledWith({ sessionId: 's' }, '/__shell/config', {}, 4321)

    await client.saveConfig({ lang: 'zh' })
    expect(mocks.pageFetch).toHaveBeenLastCalledWith({ sessionId: 's' }, '/__shell/config', { method: 'POST', body: { lang: 'zh' } }, 4321)
  })

  it('defaults the page timeout to 15s', async () => {
    const client = createProxyClient({ wd: {}, proxyOrigin: 'http://p', backend: 'live' })
    await client.forward('/api/tasks?limit=5', { method: 'GET' })
    expect(mocks.pageFetch).toHaveBeenLastCalledWith({}, '/api/tasks?limit=5', { method: 'GET' }, 15_000)
  })

  it('maps every shell convenience call to its endpoint', async () => {
    const client = createProxyClient({ wd: {}, proxyOrigin: 'http://p', backend: 'live' })
    await client.executor()
    await client.saveExecutor({ enabled: true })
    await client.hide()
    await client.notify({ title: 'T', body: 'B' })
    await client.badge(3)
    await client.upgrade()
    await client.checkUpgrade()
    await client.installUpgrade()
    await client.testConnection({ serverUrl: 'http://x' })
    await client.connectPage()
    await client.aboutPage()
    await client.spaFallback()

    const calls = mocks.pageFetch.mock.calls.map(([, path, options]) => [path, options])
    expect(calls).toEqual(expect.arrayContaining([
      ['/__shell/executor', {}],
      ['/__shell/executor', { method: 'POST', body: { enabled: true } }],
      ['/__shell/hide', { method: 'POST', body: {} }],
      ['/__shell/notify', { method: 'POST', body: { title: 'T', body: 'B' } }],
      ['/__shell/badge', { method: 'POST', body: { count: 3 } }],
      ['/__shell/upgrade', {}],
      ['/__shell/upgrade/check', { method: 'POST', body: {} }],
      ['/__shell/upgrade/install', { method: 'POST', body: {} }],
      ['/__shell/test', { method: 'POST', body: { serverUrl: 'http://x' } }],
      ['/__shell/connect', {}],
      ['/__shell/about', {}],
      ['/a-page-that-does-not-exist', {}],
    ]))
  })
})

describe('direct channel', () => {
  it('sends a bare fetch and parses a JSON body', async () => {
    const fetchMock = vi.fn(async () => jsonReply(403, { code: 'proxy_origin_refused' }, { 'x-test': '1' }))
    vi.stubGlobal('fetch', fetchMock)

    const client = createProxyClient({ wd: {}, proxyOrigin: 'http://127.0.0.1:5555', backend: 'live', timeoutMs: 900 })
    const res = await client.direct('/api/tasks', { method: 'POST', headers: { Origin: 'http://evil' }, body: { a: 1 } })

    expect(fetchMock).toHaveBeenCalledWith('http://127.0.0.1:5555/api/tasks', expect.objectContaining({
      method: 'POST',
      headers: { Origin: 'http://evil' },
      body: JSON.stringify({ a: 1 }),
      redirect: 'manual',
    }))
    expect(res).toMatchObject({ status: 403, ok: false, body: { code: 'proxy_origin_refused' } })
    expect(res.headers['x-test']).toBe('1')
  })

  it('leaves the body undefined, and returns text or null for non-JSON answers', async () => {
    const fetchMock = vi.fn(async () => rawReply(200, 'plain text'))
    vi.stubGlobal('fetch', fetchMock)
    const client = createProxyClient({ wd: {}, proxyOrigin: 'http://p', backend: 'live' })

    expect((await client.direct('/')).body).toBe('plain text')
    expect(fetchMock.mock.calls[0][1].body).toBeUndefined()

    vi.stubGlobal('fetch', async () => rawReply(204, ''))
    expect((await client.direct('/')).body).toBeNull()
  })
})

describe('control plane', () => {
  const stubClient = () => createProxyClient({ wd: {}, proxyOrigin: 'http://p', stubUrl: 'http://127.0.0.1:4321', backend: 'stub', timeoutMs: 700 })

  it('refuses to talk to a control plane that does not exist', async () => {
    const client = createProxyClient({ wd: {}, proxyOrigin: 'http://p', backend: 'live' })
    await expect(client.reset()).rejects.toThrow('/__e2e/reset is unavailable in live mode')
  })

  it('uses GET for a read and POST for a patch', async () => {
    const fetchMock = vi.fn(async () => jsonReply(200, { requests: [{ path: '/api/tasks' }] }))
    vi.stubGlobal('fetch', fetchMock)
    const client = stubClient()

    expect(await client.state()).toEqual({ requests: [{ path: '/api/tasks' }] })
    expect(fetchMock.mock.calls[0]).toEqual(['http://127.0.0.1:4321/__e2e/state', expect.objectContaining({
      method: 'GET', headers: {}, body: undefined,
    })])

    await client.scenario('/api/tasks', 'empty')
    expect(fetchMock.mock.calls[1][1]).toMatchObject({
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ routeKey: '/api/tasks', mode: 'empty', options: {} }),
    })
  })

  it('maps the control helpers, including the request-list fallback', async () => {
    const replies = {
      reset: { ok: true },
      requests: undefined,
      sse: { ok: true, seq: 4 },
      session: { ok: true, signedIn: true },
      upgrade: { ok: true },
      healthz: { ok: true },
    }
    vi.stubGlobal('fetch', vi.fn(async (url) => {
      const name = url.split('/').pop()
      return jsonReply(200, replies[name])
    }))
    const client = stubClient()

    await client.reset()
    expect(await client.requests()).toEqual([])
    expect(await client.pushSse('router', 'router_event', { a: 1 })).toEqual({ ok: true, seq: 4 })
    await client.setSession(true)
    await client.setUpgradeState({ status: 'available' })
    expect(await client.setHealthzState({ stale: true })).toEqual({ ok: true })
  })

  it('passes a real request list through and reads text or an empty control body', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url) => {
      if (url.endsWith('/requests')) return jsonReply(200, { requests: [{ path: '/api/tasks' }] })
      if (url.endsWith('/state')) return rawReply(200, 'not json')
      return rawReply(204, '')
    }))
    const client = stubClient()
    expect(await client.requests()).toEqual([{ path: '/api/tasks' }])
    expect(await client.state()).toBe('not json')
    expect(await client.pushSse('router')).toBeNull()
  })
})
