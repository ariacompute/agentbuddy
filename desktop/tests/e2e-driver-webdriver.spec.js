// The W3C client against a fake `fetch`: no tauri-driver, no browser.
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  WebDriverError, attachSession, createWebDriver, elementId, newDesktopSession,
} from '../e2e/driver/webdriver.mjs'

function reply({ status = 200, value, text, throwsOnText = false } = {}) {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => {
      if (throwsOnText) throw new Error('stream gone')
      if (text !== undefined) return text
      return JSON.stringify({ value })
    },
  }
}

function stubFetch(impl) {
  const fn = vi.fn(impl)
  vi.stubGlobal('fetch', fn)
  return fn
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('createWebDriver', () => {
  it('strips trailing slashes and sends JSON', async () => {
    const fetchMock = stubFetch(async () => reply({ value: { ready: true } }))
    const client = createWebDriver('http://127.0.0.1:4444///', { timeoutMs: 1234 })
    expect(client.base).toBe('http://127.0.0.1:4444')
    expect(client.timeoutMs).toBe(1234)

    await expect(client.call('POST', '/session', { capabilities: {} })).resolves.toEqual({ ready: true })
    expect(fetchMock).toHaveBeenCalledWith('http://127.0.0.1:4444/session', expect.objectContaining({
      method: 'POST',
      body: JSON.stringify({ capabilities: {} }),
      headers: expect.objectContaining({ 'Content-Type': expect.stringContaining('application/json') }),
    }))
  })

  it('omits the body when none is given', async () => {
    const fetchMock = stubFetch(async () => reply({ value: {} }))
    await createWebDriver('http://d').call('GET', '/status')
    expect(fetchMock.mock.calls[0][1].body).toBeUndefined()
  })

  it('reports an unreachable driver with the path it tried', async () => {
    stubFetch(async () => { throw new Error('ECONNREFUSED') })
    const error = await createWebDriver('http://d').call('GET', '/status').catch((e) => e)
    expect(error).toBeInstanceOf(WebDriverError)
    expect(error.message).toContain('cannot reach tauri-driver at http://d/status')
    expect(error.path).toBe('/status')
  })

  it('turns a non-JSON body into a plain value', async () => {
    stubFetch(async () => reply({ text: '<html>oops</html>' }))
    await expect(createWebDriver('http://d').call('GET', '/status')).resolves.toBe('<html>oops</html>')
  })

  it('tolerates a body that cannot even be read', async () => {
    stubFetch(async () => reply({ status: 500, throwsOnText: true }))
    const error = await createWebDriver('http://d').call('GET', '/status').catch((e) => e)
    expect(error).toBeInstanceOf(WebDriverError)
    expect(error.code).toBe('500')
  })

  it('surfaces the WebDriver error code and message', async () => {
    stubFetch(async () => reply({ status: 500, value: { error: 'no such element', message: 'gone' } }))
    const error = await createWebDriver('http://d').call('POST', '/session/x/element').catch((e) => e)
    expect(error).toMatchObject({ code: 'no such element', status: 500, path: '/session/x/element' })
    expect(error.message).toContain('no such element')
    expect(error.message).toContain('gone')
  })

  it('falls back to the status when the body carries no error code', async () => {
    stubFetch(async () => reply({ status: 404, text: '' }))
    const error = await createWebDriver('http://d').call('GET', '/status').catch((e) => e)
    expect(error.code).toBe('404')
  })

  it('keeps the raw body in the message when it is not JSON', async () => {
    stubFetch(async () => reply({ status: 502, text: 'bad gateway' }))
    const error = await createWebDriver('http://d').call('GET', '/status').catch((e) => e)
    expect(error.message).toContain('bad gateway')
  })
})

describe('elementId', () => {
  it('accepts a bare id, the W3C key, or any single value', () => {
    expect(elementId(null)).toBeNull()
    expect(elementId('abc')).toBe('abc')
    expect(elementId({ 'element-6066-11e4-a52e-4f735466cecf': 'w3c' })).toBe('w3c')
    expect(elementId({ legacy: 'v' })).toBe('v')
    expect(elementId({})).toBeNull()
  })
})

describe('attachSession', () => {
  it('exposes the whole command surface on the session root', async () => {
    const seen = []
    stubFetch(async (url, init) => {
      seen.push(`${init.method} ${url.replace('http://d', '')}`)
      if (url.endsWith('/element') && init.method === 'POST') return reply({ value: { 'element-6066-11e4-a52e-4f735466cecf': 'el-1' } })
      if (url.endsWith('/elements')) return reply({ value: [{ 'element-6066-11e4-a52e-4f735466cecf': 'el-1' }] })
      return reply({ value: null })
    })
    const wd = attachSession('http://d', 's-1')
    expect(wd.sessionId).toBe('s-1')
    expect(wd.raw).toBe(wd.client.call)

    await wd.delete()
    await wd.status()
    await wd.url()
    await wd.title()
    await wd.source()
    await wd.navigate('http://x')
    await wd.refresh()
    await wd.back()
    await wd.setTimeouts({ implicit: 0 })
    await wd.execute('return 1')
    await wd.executeAsync('done()')
    await wd.screenshot()
    await wd.windowHandle()
    await wd.windowHandles()
    await wd.switchToWindow('w-1')
    await wd.setWindowRect({ width: 800 })
    await wd.alertText()
    await wd.acceptAlert()
    await wd.dismissAlert()
    expect(await wd.find('css selector', '#app')).toBe('el-1')
    expect(await wd.findAll('css selector', '.row')).toEqual(['el-1'])
    await wd.click('el-1')
    await wd.type('el-1', 'hello')
    await wd.clear('el-1')
    await wd.text('el-1')
    await wd.attribute('el-1', 'aria-label')
    await wd.property('el-1', 'value')
    await wd.css('el-1', 'color')
    await wd.displayed('el-1')
    await wd.selected('el-1')

    expect(seen).toContain('DELETE /session/s-1')
    expect(seen).toContain('GET /session/s-1/url')
    expect(seen).toContain('POST /session/s-1/url')
    expect(seen).toContain('GET /session/s-1/element/el-1/text')
    expect(seen).toContain('GET /session/s-1/element/el-1/attribute/aria-label')
    expect(seen).toContain('GET /session/s-1/element/el-1/css/color')
  })

  it('returns null and an empty list for an empty element answer', async () => {
    stubFetch(async (url) => (url.endsWith('/elements') ? reply({ value: null }) : reply({ value: null })))
    const wd = attachSession('http://d', 's-2')
    expect(await wd.find('css selector', '#nope')).toBeNull()
    expect(await wd.findAll('css selector', '#nope')).toEqual([])
  })
})

describe('newDesktopSession', () => {
  it('creates a wry session and applies timeouts', async () => {
    const seen = []
    stubFetch(async (url, init) => {
      seen.push({ url, body: init.body })
      if (url.endsWith('/session')) return reply({ value: { sessionId: 'new-1' } })
      return reply({ value: null })
    })
    const wd = await newDesktopSession('http://d', '/bin/agentbuddy', { timeoutMs: 5000 })
    expect(wd.sessionId).toBe('new-1')
    expect(JSON.parse(seen[0].body).capabilities.alwaysMatch).toMatchObject({
      browserName: 'wry',
      'tauri:options': { application: '/bin/agentbuddy' },
    })
    expect(seen.some((s) => s.url.endsWith('/session/new-1/timeouts'))).toBe(true)
  })

  it('accepts the sessionId on the capabilities object', async () => {
    stubFetch(async () => reply({ value: { capabilities: { sessionId: 'new-2' } } }))
    expect((await newDesktopSession('http://d', '/bin/x')).sessionId).toBe('new-2')
  })

  it('fails when the driver returns no session id at all', async () => {
    stubFetch(async () => reply({ value: {} }))
    await expect(newDesktopSession('http://d', '/bin/x')).rejects.toThrow('newSession did not return a sessionId')
  })

  it('keeps the session when the timeout command is refused', async () => {
    stubFetch(async (url) => {
      if (url.endsWith('/session')) return reply({ value: { sessionId: 'new-3' } })
      return reply({ status: 500, value: { error: 'unsupported operation', message: 'no' } })
    })
    const wd = await newDesktopSession('http://d', '/bin/x')
    expect(wd.sessionId).toBe('new-3')
  })
})
