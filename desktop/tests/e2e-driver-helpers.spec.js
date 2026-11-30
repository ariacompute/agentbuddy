// The user-visible action layer, against a fake WebDriver session. Reporting is
// mocked here: its own file-writing behaviour is covered in e2e-harness-report.
import { describe, expect, it, vi, beforeEach } from 'vitest'
import { appendEvent, saveFailureScreenshot } from '../e2e/harness/report.mjs'
import {
  CSS, XPATH, cancelDialog, click, clickContaining, clickCopy, clickNav, clickText, clickWithAlert,
  confirmDialog, hash, navigateHash, pageFetch, pageText, remount, rootState, scrollToTop,
  selectLanguage, setHash, step, toggleTheme, tryFind, type, waitForElement, waitForGone,
  waitForNoText, waitForSelectorText, waitForText,
} from '../e2e/driver/helpers.mjs'

vi.mock('../e2e/harness/report.mjs', () => ({
  appendEvent: vi.fn(),
  saveFailureScreenshot: vi.fn(() => '/tmp/failure.png'),
}))

const wdError = (code, message = code) => Object.assign(new Error(message), { code })

function fakeWd(overrides = {}) {
  return {
    execute: vi.fn(async () => ''),
    find: vi.fn(async () => 'el-1'),
    findAll: vi.fn(async () => []),
    click: vi.fn(async () => {}),
    type: vi.fn(async () => {}),
    clear: vi.fn(async () => {}),
    text: vi.fn(async () => ''),
    screenshot: vi.fn(async () => 'BASE64'),
    acceptAlert: vi.fn(async () => {}),
    dismissAlert: vi.fn(async () => {}),
    ...overrides,
  }
}

const state = {
  theme: 'light', lang: 'en', dir: 'ltr', hash: '#/', href: 'http://127.0.0.1:1/#/',
  title: 'agentbuddy', langStored: 'en', themeStored: 'light',
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('finding elements', () => {
  it('returns the id when the element exists', async () => {
    expect(await tryFind(fakeWd(), CSS, '#app')).toBe('el-1')
  })

  it('treats a missing or stale element as "not yet"', async () => {
    for (const code of ['no such element', 'stale element reference', 'element not interactable', 'element click intercepted']) {
      const wd = fakeWd({ find: vi.fn(async () => { throw wdError(code) }) })
      expect(await tryFind(wd, CSS, '#app')).toBeNull()
    }
  })

  it('lets any other WebDriver failure through', async () => {
    const wd = fakeWd({ find: vi.fn(async () => { throw wdError('invalid selector') }) })
    await expect(tryFind(wd, CSS, '##')).rejects.toThrow('invalid selector')
  })

  it('polls until the element appears, and again until it is gone', async () => {
    let calls = 0
    const wd = fakeWd({
      find: vi.fn(async () => {
        calls += 1
        if (calls === 1) throw wdError('no such element')
        return 'el-1'
      }),
    })
    expect(await waitForElement(wd, CSS, '#app', 500)).toBe('el-1')

    const removable = fakeWd({ find: vi.fn(async () => null) })
    expect(await waitForGone(removable, CSS, '#toast', 500)).toBe(true)
  })

  it('times out with the selector in the message', async () => {
    const wd = fakeWd({ find: vi.fn(async () => null) })
    await expect(waitForElement(wd, CSS, '#never', 10)).rejects.toThrow(/timed out waiting for element #never/)
  })
})

describe('clicking', () => {
  it('clicks the first match', async () => {
    const wd = fakeWd()
    await expect(click(wd, CSS, '#save', 200)).resolves.toBe(true)
    expect(wd.click).toHaveBeenCalledWith('el-1')
  })

  it('retries a click the driver refused as not-yet-interactable', async () => {
    let attempts = 0
    const wd = fakeWd({
      click: vi.fn(async () => {
        attempts += 1
        if (attempts === 1) throw wdError('element not interactable')
      }),
    })
    await expect(click(wd, CSS, '#save', 500)).resolves.toBe(true)
    expect(attempts).toBe(2)
  })

  it('rethrows a click failure that will never fix itself', async () => {
    const wd = fakeWd({ click: vi.fn(async () => { throw wdError('invalid argument') }) })
    await expect(click(wd, CSS, '#save', 500)).rejects.toThrow('invalid argument')
  })

  it('times out when the element never shows up to click', async () => {
    const wd = fakeWd({ find: vi.fn(async () => null) })
    await expect(click(wd, CSS, '#never', 10)).rejects.toThrow(/timed out waiting for click #never/)
  })

  it('clicks by exact and by containing text', async () => {
    const wd = fakeWd()
    await clickText(wd, 'Save', { tag: 'button', timeoutMs: 200 })
    await clickContaining(wd, '3 tasks', { timeoutMs: 200 })
    expect(wd.find).toHaveBeenCalledWith(XPATH, "//button[normalize-space(.)='Save']")
    expect(wd.find).toHaveBeenCalledWith(XPATH, "//*[contains(normalize-space(.),'3 tasks')]")
  })
})

describe('typing', () => {
  it('clears first by default, and can skip that', async () => {
    const wd = fakeWd()
    await type(wd, CSS, '#email', 'a@b.test', { timeoutMs: 200 })
    expect(wd.clear).toHaveBeenCalledWith('el-1')
    expect(wd.type).toHaveBeenCalledWith('el-1', 'a@b.test')

    const second = fakeWd()
    await type(second, CSS, '#email', 'x', { clear: false, timeoutMs: 200 })
    expect(second.clear).not.toHaveBeenCalled()
  })

  it('still types when the field refuses to clear', async () => {
    const wd = fakeWd({ clear: vi.fn(async () => { throw wdError('invalid element state') }) })
    await type(wd, CSS, '#email', 'x', { timeoutMs: 200 })
    expect(wd.type).toHaveBeenCalled()
  })
})

describe('dialogs', () => {
  it('accepts a native confirm that made the click fail', async () => {
    const wd = fakeWd({ click: vi.fn(async () => { throw wdError('unexpected alert open') }) })
    await clickWithAlert(wd, CSS, '#delete', { timeoutMs: 200 })
    expect(wd.acceptAlert).toHaveBeenCalled()
  })

  it('dismisses on request and tolerates a driver that already closed it', async () => {
    const wd = fakeWd({ dismissAlert: vi.fn(async () => { throw new Error('no alert') }) })
    await clickWithAlert(wd, CSS, '#delete', { accept: false, timeoutMs: 200 })
    expect(wd.dismissAlert).toHaveBeenCalled()
  })

  it('tolerates an alert failure reported without a machine code', async () => {
    const wd = fakeWd({ click: vi.fn(async () => { throw new Error('unexpected alert open') }) })
    await clickWithAlert(wd, CSS, '#delete', { timeoutMs: 200 })
    expect(wd.acceptAlert).toHaveBeenCalled()
  })

  it('rethrows a click failure that is not about a dialog', async () => {
    const wd = fakeWd({ click: vi.fn(async () => { throw wdError('no such element') }) })
    await expect(clickWithAlert(wd, CSS, '#delete', { timeoutMs: 200 })).rejects.toThrow('no such element')
  })

  it('clicks the dialog footer buttons by class, not by label', async () => {
    const wd = fakeWd()
    await confirmDialog(wd, { timeoutMs: 200 })
    await confirmDialog(wd, { danger: false, timeoutMs: 200 })
    await cancelDialog(wd, 200)
    const selectors = wd.find.mock.calls.map(([, value]) => value)
    expect(selectors).toEqual(['.dialog-foot .btn.btn-danger', '.dialog-foot .btn.btn-primary', '.dialog-foot .btn.btn-ghost'])
  })
})

describe('copy-key clicks', () => {
  it('resolves the label in the current language', async () => {
    const wd = fakeWd()
    await clickCopy(wd, 'shell', 'navWorkspace', 'zh', { timeoutMs: 200 })
    expect(wd.find).toHaveBeenCalledWith(XPATH, expect.stringContaining('工作台'))
  })

  it('refuses a key that has no copy instead of clicking nothing', async () => {
    await expect(clickCopy(fakeWd(), 'shell', 'noSuchKey')).rejects.toThrow('missing copy key shell.noSuchKey')
  })
})

describe('reading the page', () => {
  it('reads body text and waits for text to appear or disappear', async () => {
    let body = 'Loading'
    const wd = fakeWd({ execute: vi.fn(async () => body) })
    expect(await pageText(wd)).toBe('Loading')
    expect(await waitForText(wd, 'Loading', 200)).toBe(true)

    body = 'Ready'
    expect(await waitForNoText(wd, 'Loading', 200)).toBe(true)
  })

  it('falls back to an empty string when the document has no body', async () => {
    const wd = fakeWd({ execute: vi.fn(async () => null) })
    expect(await pageText(wd)).toBe('')
  })

  it('waits for an element to say something specific', async () => {
    const wd = fakeWd({ text: vi.fn(async () => '3 tasks') })
    expect(await waitForSelectorText(wd, CSS, '.count', '3', 200)).toBe('3 tasks')
  })

  it('keeps polling while the element says something else', async () => {
    let attempts = 0
    const wd = fakeWd({
      text: vi.fn(async () => {
        attempts += 1
        return attempts === 1 ? '0 tasks' : '3 tasks'
      }),
    })
    expect(await waitForSelectorText(wd, CSS, '.count', '3', 500)).toBe('3 tasks')
  })

  it('times out when the element never appears', async () => {
    const wd = fakeWd({ find: vi.fn(async () => null) })
    await expect(waitForSelectorText(wd, CSS, '.count', '3', 10)).rejects.toThrow(/timed out waiting for .count to say/)
  })

  it('treats unreadable element text as empty text', async () => {
    let attempts = 0
    const wd = fakeWd({
      text: vi.fn(async () => {
        attempts += 1
        if (attempts === 1) throw new Error('stale')
        return '3 tasks'
      }),
    })
    expect(await waitForSelectorText(wd, CSS, '.count', '3', 500)).toBe('3 tasks')
  })

  it('reads the document state in one call', async () => {
    const wd = fakeWd({ execute: vi.fn(async () => state) })
    expect(await rootState(wd)).toEqual(state)
  })

  it('reads and sets the hash', async () => {
    const wd = fakeWd({ execute: vi.fn(async () => '#/tasks') })
    expect(await hash(wd)).toBe('#/tasks')

    expect(await setHash(wd, '/threads')).toBe('#/threads')
    expect(await setHash(wd, '#/threads')).toBe('#/threads')
    expect(wd.execute).toHaveBeenCalledWith(expect.stringContaining('window.location.hash = "#/threads"'))
  })

  it('scrolls the content pane back to the top', async () => {
    const wd = fakeWd()
    await scrollToTop(wd)
    expect(wd.execute).toHaveBeenCalledWith(expect.stringContaining(".content"))
  })

  it('reads a missing hash as an empty string', async () => {
    const wd = fakeWd({ execute: vi.fn(async () => null) })
    expect(await hash(wd)).toBe('')
  })
})

describe('navigation', () => {
  it('navigates and waits for the router to land', async () => {
    const wd = fakeWd({
      execute: vi.fn(async (script) => {
        if (script.includes('window.location.hash =')) return true
        if (script === 'return window.location.hash') return '#/tasks'
        return true
      }),
    })
    expect(await navigateHash(wd, '/tasks', 200)).toBe('#/tasks')
  })

  it('navigates even when the scroll call fails', async () => {
    let calls = 0
    const wd = fakeWd({
      execute: vi.fn(async (script) => {
        if (script.includes('window.scrollTo')) {
          calls += 1
          throw new Error('pane gone')
        }
        if (script === 'return window.location.hash') return '#/tasks'
        return true
      }),
    })
    expect(await navigateHash(wd, '/tasks', 200)).toBe('#/tasks')
    expect(calls).toBe(1)
  })

  it('remounts by leaving the route and coming back', async () => {
    const seen = []
    const wd = fakeWd({
      execute: vi.fn(async (script) => {
        if (script.includes('window.location.hash = "')) {
          seen.push(script.match(/"([^"]+)"/)[1])
          return true
        }
        if (script === 'return window.location.hash') return seen.at(-1)
        return true
      }),
    })
    await remount(wd, '/tasks', 200)
    expect(seen).toEqual(['#/', '#/tasks'])
  })

  it('clicks a menu entry and waits for its route', async () => {
    const wd = fakeWd({
      execute: vi.fn(async (script) => (script === 'return window.location.hash' ? '#/tasks' : true)),
    })
    await clickNav(wd, 'Tasks', '/tasks')
    expect(wd.find).toHaveBeenCalledWith(XPATH, "//a[contains(normalize-space(.),'Tasks')]")
  })
})

describe('language and theme', () => {
  it('changes the language through the real select', async () => {
    const wd = fakeWd({
      execute: vi.fn(async (script) => (script.includes('dataset.theme') ? { ...state, lang: 'zh' } : true)),
    })
    expect((await selectLanguage(wd, 'zh', 200)).lang).toBe('zh')
  })

  it('fails loudly when the language selector is missing', async () => {
    const wd = fakeWd({ execute: vi.fn(async () => false) })
    await expect(selectLanguage(wd, 'zh', 200)).rejects.toThrow('language selector not found')
  })

  it('toggles the theme and waits for <html data-theme> to flip', async () => {
    let theme = 'light'
    const wd = fakeWd({
      execute: vi.fn(async (script) => {
        if (script.includes('dataset.theme')) return { ...state, theme }
        if (script === 'return window.location.hash') return '#/'
        return true
      }),
      click: vi.fn(async () => { theme = 'dark' }),
    })
    expect((await toggleTheme(wd, 200)).theme).toBe('dark')
  })
})

describe('in-page fetch', () => {
  it('waits for the page-side fetch to settle, then returns its result', async () => {
    const result = { status: 200, ok: true, body: { ok: true } }
    const wd = fakeWd({
      execute: vi.fn(async (script) => {
        if (script.includes('__E2E_FETCH_DONE === true')) return true
        if (script.includes('__E2E_FETCH_RESULT')) return result
        return true
      }),
    })
    expect(await pageFetch(wd, '/__shell/config')).toBe(result)
  })

  it('serialises the body and the extra headers into the page script', async () => {
    const wd = fakeWd({
      execute: vi.fn(async (script) => {
        if (script.includes('__E2E_FETCH_DONE === true')) return true
        if (script.includes('__E2E_FETCH_RESULT')) return { status: 201 }
        return true
      }),
    })
    await pageFetch(wd, '/__shell/notify', { method: 'POST', body: { title: 'T' }, headers: { 'x-a': '1' } })
    const args = wd.execute.mock.calls[0][1][0]
    expect(args).toEqual(['/__shell/notify', 'POST', '{"title":"T"}', { 'x-a': '1' }])
  })
})

describe('step wrapper', () => {
  it('records a green step', async () => {
    const value = await step(fakeWd(), 'open workbench', async () => 7)
    expect(value).toBe(7)
    expect(appendEvent).toHaveBeenCalledWith({ event: 'step', name: 'open workbench', ok: true })
  })

  it('records a red step, keeps a screenshot and rethrows', async () => {
    const wd = fakeWd()
    await expect(step(wd, 'save', async () => { throw new Error('boom') })).rejects.toThrow('boom')
    expect(appendEvent).toHaveBeenCalledWith(expect.objectContaining({ ok: false, error: 'boom' }))
    expect(saveFailureScreenshot).toHaveBeenCalledWith('BASE64', 'save')
  })

  it('rethrows even when the session is too dead to screenshot', async () => {
    const wd = fakeWd({ screenshot: vi.fn(async () => { throw new Error('session gone') }) })
    await expect(step(wd, 'save', async () => { throw new Error('boom') })).rejects.toThrow('boom')
    expect(saveFailureScreenshot).not.toHaveBeenCalled()
  })

  it('skips the screenshot when the driver returns none', async () => {
    const wd = fakeWd({ screenshot: vi.fn(async () => null) })
    await expect(step(wd, 'save', async () => { throw new Error('boom') })).rejects.toThrow('boom')
  })
})
