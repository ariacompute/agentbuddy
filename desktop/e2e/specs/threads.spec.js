// F3 — collaboration threads: create, mention, live events, batch delete,
// clear messages, back links and the failure paths.
import { beforeEach, describe, expect, it } from 'vitest'
import { e2eContext } from '../harness/context.mjs'
import {
  CSS, click, clickContaining, confirmDialog, cancelDialog, navigateHash,
  pageText, rootState, step, waitForElement, waitForGone, waitForSelectorText, waitForText, waitFor,
  tryFind, type,
} from '../driver/helpers.mjs'
import { errorMessage, t } from '../driver/selectors.mjs'

const { info, wd, proxy, reset, requests, fixtures } = e2eContext()

async function openList() {
  await navigateHash(wd, '/threads', info.timeoutMs)
  await waitForElement(wd, CSS, '.thread-card, .empty', info.timeoutMs)
}
async function openDetail(id = 'thread-1') {
  await navigateHash(wd, `/threads/${id}`, info.timeoutMs)
  await waitForElement(wd, CSS, '.composer, .empty', info.timeoutMs)
}

describe.skipIf(info.skipped)('F3 · threads', () => {
  beforeEach(async () => {
    await reset()
    await openList()
  })

  it('lists threads and creates one through the dialog', async () => {
    await step(wd, 'create-thread', async () => {
      if (info.backend === 'stub') expect((await wd.findAll(CSS, '.thread-card')).length).toBe(2)
      await clickContaining(wd, t('thread', 'newThread'), { tag: 'button' })
      await waitForElement(wd, CSS, '[role="dialog"]')
      await type(wd, CSS, '[role="dialog"] input', 'E2E journey')
      await confirmDialog(wd, { danger: false })
      await waitFor(async () => (await rootState(wd)).hash.startsWith('#/threads/'), 'new thread route')
      if (info.backend === 'stub') {
        const seen = await requests()
        expect(seen.some((r) => r.method === 'POST' && r.path === '/api/threads')).toBe(true)
      }
    })
  })

  it('cancelling the create dialog sends no request', async () => {
    await step(wd, 'cancel-create-thread', async () => {
      await clickContaining(wd, t('thread', 'newThread'), { tag: 'button' })
      await waitForElement(wd, CSS, '[role="dialog"]')
      await cancelDialog(wd)
      await waitForGone(wd, CSS, '[role="dialog"]', info.timeoutMs)
      if (info.backend === 'stub') {
        const seen = await requests()
        expect(seen.some((r) => r.method === 'POST' && r.path === '/api/threads')).toBe(false)
      }
    })
  })

  it.skipIf(!fixtures)('shows messages with their origin and streams new ones over SSE', async () => {
    await step(wd, 'thread-sse', async () => {
      await openDetail()
      expect((await wd.findAll(CSS, '.msg')).length).toBeGreaterThan(0)
      if (info.backend === 'stub') {
        const before = (await wd.findAll(CSS, '.msg')).length
        await proxy.pushSse('thread:thread-1', 'message', {
          ID: 'm-live', AuthorType: 'agent', AuthorName: 'Scout', Body: 'live frame',
          CreatedAt: '2026-11-11T09:10:00Z', Origin: 'voice', Failed: false,
        })
        await waitFor(async () => (await wd.findAll(CSS, '.msg')).length > before, 'incremental SSE message')
        await waitForText(wd, 'live frame', info.timeoutMs)
      }
    })
  })

  it.skipIf(!fixtures)('@mention opens the agent candidates and delegates on send', async () => {
    await step(wd, 'thread-mention', async () => {
      await openDetail()
      const composer = await waitForElement(wd, CSS, '.composer textarea')
      await wd.type(composer, 'please @')
      await waitFor(async () => (await tryFind(wd, CSS, '#mention-listbox')) !== null, 'mention candidates')
      const candidates = await wd.findAll(CSS, '.mention-item')
      expect(candidates.length).toBeGreaterThan(0)
      await wd.click(candidates[0])
      await clickContaining(wd, t('thread', 'send'), { tag: 'button' })
      if (info.backend === 'stub') {
        await waitFor(async () => (await requests()).some((r) => r.method === 'POST' && r.path === '/api/threads/thread-1/messages'), 'delegated message')
      }
    })
  })

  // F12.3 — a browser-labelled turn is a structured object, and has to read as
  // an action card instead of dumping JSON at the reader.
  it.skipIf(!fixtures)('renders a browser-origin turn as an action card, not as JSON', async () => {
    await step(wd, 'thread-browser-action', async () => {
      await openDetail()
      // Wait for the card to *say* something, not just to exist: WebDriver's
      // element-text endpoint answers '' until WebKit settles the first frame,
      // even though the element is laid out and innerText already has the text.
      const text = await waitForSelectorText(wd, CSS, '.browser-action', 'click', info.timeoutMs)
      expect(text).toContain('https://example.invalid/orders')
      expect(await pageText(wd)).not.toContain('{"action"')
    })
  })

  // F12.2 / P3-7 — a shared file rides in the message body as a marker and the
  // agent's persona avatar is the nested object, not the registry row.
  it.skipIf(!fixtures)('attaches a file to the conversation and keeps the link across a reload', async () => {
    await step(wd, 'thread-attach', async () => {
      await openDetail()
      await wd.execute(`
        const input = document.querySelector('.composer input[type="file"]');
        const file = new File(['hello e2e'], 'notes.txt', { type: 'text/plain' });
        let assigned = false;
        try { const dt = new DataTransfer(); dt.items.add(file); input.files = dt.files; assigned = input.files.length === 1 } catch (e) { assigned = false }
        if (!assigned) Object.defineProperty(input, 'files', { value: [file], configurable: true });
        input.dispatchEvent(new Event('change', { bubbles: true }));
      `)
      if (info.backend === 'stub') {
        await waitFor(async () => (await requests()).some((r) => r.method === 'POST' && r.path === '/api/files'), 'file upload', info.timeoutMs)
        await waitFor(async () => (await requests()).some((r) => r.method === 'POST' && r.path === '/api/threads/thread-1/messages'), 'the message carrying the marker', info.timeoutMs)
      }
      const link = await waitForElement(wd, CSS, '.msg-body a[download]', info.timeoutMs)
      expect(await wd.attribute(link, 'href')).toContain('/api/files/')
      // The marker lives in the stored body, so the link is still there after a
      // reload (that is the whole point of persisting it). Reload tears the app
      // down and boots it again, so wait for the route and the composer before
      // looking for the link: the next case's beforeEach navigates immediately,
      // and a half-booted document would swallow that navigation.
      await wd.execute('window.location.reload()')
      await waitFor(async () => (await rootState(wd)).hash === '#/threads/thread-1', 'route after reload', info.timeoutMs)
      await waitForElement(wd, CSS, '.composer', info.timeoutMs)
      await waitForElement(wd, CSS, '.msg-body a[download]', info.timeoutMs)
    })
  })

  it.skipIf(!fixtures)('renders the agent persona avatar in the conversation', async () => {
    await step(wd, 'thread-avatar', async () => {
      if (info.backend !== 'stub') return
      await openDetail()
      const img = await waitForElement(wd, CSS, '.msg .avatar img', info.timeoutMs)
      expect(await wd.attribute(img, 'src')).toContain('planner.png')
    })
  })

  // F15.2 — accept, edit and dismiss. Each case starts from the fixture, so the
  // single suggestion card is untouched by the one before it.
  it.skipIf(!fixtures)('accepts a suggestion as an ordinary turn', async () => {
    await step(wd, 'thread-suggestion-accept', async () => {
      await openDetail()
      await waitForText(wd, t('thread', 'ideaAccept'), info.timeoutMs)
      await clickContaining(wd, t('thread', 'ideaAccept'), { tag: 'button' })
      if (info.backend === 'stub') {
        await waitFor(async () => (await requests()).some((r) => r.method === 'POST' && r.path === '/api/threads/thread-1/messages'), 'the accepted idea as a turn', info.timeoutMs)
      }
      await waitForText(wd, t('thread', 'ideaAccepted'), info.timeoutMs)
    })
  })

  it.skipIf(!fixtures)('edits a suggestion in place before accepting it', async () => {
    await step(wd, 'thread-suggestion-edit', async () => {
      await openDetail()
      await waitForText(wd, t('thread', 'ideaEdit'), info.timeoutMs)
      await clickContaining(wd, t('thread', 'ideaEdit'), { tag: 'button' })
      const area = await waitForElement(wd, CSS, '.thread-side textarea', info.timeoutMs)
      await wd.clear(area)
      await wd.type(area, 'edited refund policy')
      await clickContaining(wd, t('thread', 'ideaSave'), { tag: 'button' })
      if (info.backend === 'stub') {
        await waitFor(async () => (await requests()).some((r) => r.method === 'POST' && r.path === '/api/threads/thread-1/messages'), 'the edited idea as a turn', info.timeoutMs)
      }
      await waitForText(wd, t('thread', 'ideaAccepted'), info.timeoutMs)
    })
  })

  it.skipIf(!fixtures)('dismisses a suggestion for this visit only', async () => {
    await step(wd, 'thread-suggestion-dismiss', async () => {
      await openDetail()
      await waitForText(wd, t('thread', 'ideaDismiss'), info.timeoutMs)
      await clickContaining(wd, t('thread', 'ideaDismiss'), { tag: 'button' })
      await waitFor(async () => {
        const panel = await tryFind(wd, CSS, '.thread-side')
        return panel ? !(await wd.text(panel)).includes('Refund policy') : false
      }, 'the suggestion card to go', info.timeoutMs)
      // Dismissal hides the panel entry, not the conversation: the message that
      // carried the suggestion is still there.
      await waitForText(wd, 'Try the refund policy', info.timeoutMs)
    })
  })

  it.skipIf(!fixtures)('clears all messages after a confirmation, keeping the thread', async () => {    await step(wd, 'clear-messages', async () => {
      await openDetail()
      await clickContaining(wd, t('thread', 'clearMessages'), { tag: 'button' })
      await waitForElement(wd, CSS, '[role="dialog"]')
      await confirmDialog(wd)
      await waitFor(async () => (await wd.findAll(CSS, '.msg')).length === 0, 'messages to clear')
      if (info.backend === 'stub') {
        const seen = await requests()
        expect(seen.some((r) => r.method === 'DELETE' && r.path === '/api/threads/thread-1/messages')).toBe(true)
      }
      await waitForText(wd, t('thread', 'messagesEmpty'), info.timeoutMs)
    })
  })

  it.skipIf(!fixtures)('cancelling clear-messages does not send the delete', async () => {
    await step(wd, 'cancel-clear-messages', async () => {
      await openDetail()
      await clickContaining(wd, t('thread', 'clearMessages'), { tag: 'button' })
      await waitForElement(wd, CSS, '[role="dialog"]')
      await cancelDialog(wd)
      await waitForGone(wd, CSS, '[role="dialog"]', info.timeoutMs)
      if (info.backend === 'stub') {
        const seen = await requests()
        expect(seen.some((r) => r.method === 'DELETE' && r.path === '/api/threads/thread-1/messages')).toBe(false)
      }
    })
  })

  it('select-all enters selection mode and a confirmed batch deletes every row', async () => {
    await step(wd, 'batch-delete', async () => {
      if (!info.allowDestructive) return
      expect((await wd.findAll(CSS, '.thread-check')).length).toBe(0)
      await click(wd, CSS, '.thread-checkall input[type="checkbox"]')
      const checks = await waitFor(async () => {
        const found = await wd.findAll(CSS, '.thread-check')
        return found.length > 0 ? found : null
      }, 'selection mode')
      expect(checks.length).toBeGreaterThan(0)
      await clickContaining(wd, t('thread', 'deleteSelected'), { tag: 'button' })
      await waitForElement(wd, CSS, '[role="dialog"]')
      await confirmDialog(wd)
      if (info.backend === 'stub') {
        await waitFor(async () => (await wd.findAll(CSS, '.thread-card')).length === 0, 'list to empty')
        const seen = await requests()
        expect(seen.filter((r) => r.method === 'DELETE' && r.path.startsWith('/api/threads/')).length).toBe(2)
      }
    })
  })

  it.skipIf(!fixtures)('the back link returns to the list even when the thread failed to load', async () => {
    await step(wd, 'thread-back-link', async () => {
      await openDetail()
      expect(await tryFind(wd, CSS, '.thread-back')).toBeTruthy()
      if (proxy.isStub) {
        await proxy.scenario('/api/threads/thread-1', 'unavailable')
        await wd.execute('window.location.reload()')
        await waitForElement(wd, CSS, '.thread-back', info.timeoutMs)
        await proxy.scenario('/api/threads/thread-1', 'ok')
      }
      await click(wd, CSS, '.thread-back')
      await waitFor(async () => (await rootState(wd)).hash === '#/threads', 'threads list')
    })
  })

  it.skipIf(!fixtures)('stops delegating from the conversation and removes the unsubscribe control', async () => {
    await step(wd, 'thread-unsubscribe', async () => {
      await openDetail()
      await clickContaining(wd, t('ops', 'subscriptionDrop'), { tag: 'button' })
      await waitFor(async () => (await requests()).some(
        (r) => r.method === 'DELETE' && r.path === '/api/router/threads/thread-1/subscription',
      ), 'unsubscribe request', info.timeoutMs)
      await waitFor(async () => !(await pageText(wd)).includes(t('ops', 'subscriptionDrop')),
        'the stop-delegating control to go', info.timeoutMs)
    })
  })

  it.skipIf(!fixtures)('treats a missing subscription as already unsubscribed', async () => {
    await step(wd, 'thread-unsubscribe-missing', async () => {
      await proxy.scenario('DELETE /api/router/threads/thread-1/subscription', 'server_error', {
        status: 404,
        code: 'not_found',
      })
      try {
        await openDetail()
        await clickContaining(wd, t('ops', 'subscriptionDrop'), { tag: 'button' })
        await waitFor(async () => !(await pageText(wd)).includes(t('ops', 'subscriptionDrop')),
          'the stop-delegating control to go', info.timeoutMs)
        expect(await pageText(wd)).not.toContain(errorMessage('not_found'))
      } finally {
        await proxy.scenario('DELETE /api/router/threads/thread-1/subscription', 'ok')
      }
    })
  })

  it.skipIf(!fixtures)('reports a refused unsubscribe and keeps the control', async () => {
    await step(wd, 'thread-unsubscribe-error', async () => {
      await proxy.scenario('DELETE /api/router/threads/thread-1/subscription', 'server_error')
      try {
        await openDetail()
        await clickContaining(wd, t('ops', 'subscriptionDrop'), { tag: 'button' })
        await waitFor(async () => (await pageText(wd)).includes(errorMessage('internal_error')),
          'unsubscribe error', info.timeoutMs)
        expect(await pageText(wd)).toContain(t('ops', 'subscriptionDrop'))
      } finally {
        await proxy.scenario('DELETE /api/router/threads/thread-1/subscription', 'ok')
      }
    })
  })

  it('a failed list request shows a localised banner instead of a blank screen', async () => {
    await step(wd, 'thread-list-error', async () => {
      if (!proxy.isStub) return
      await proxy.scenario('/api/threads', 'server_error')
      await wd.execute('window.location.reload()')
      await waitFor(async () => (await tryFind(wd, CSS, '.banner')) !== null, 'error banner')
      expect(await tryFind(wd, CSS, '#app')).toBeTruthy()
      await proxy.scenario('/api/threads', 'ok')
    })
  })
})
