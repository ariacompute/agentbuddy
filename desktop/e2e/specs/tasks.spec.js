// F4 — task list, state filters, server-side clear, trace view and HITL resume.
import { beforeEach, describe, expect, it } from 'vitest'
import { e2eContext } from '../harness/context.mjs'
import {
  CSS, cancelDialog, click, clickContaining, confirmDialog, navigateHash, pageFetch, pageText, remount, rootState,
  step, waitForElement, waitForGone, waitForSelectorText, waitForText, waitFor, tryFind, type,
} from '../driver/helpers.mjs'
import { errorMessage, t } from '../driver/selectors.mjs'

const { info, wd, proxy, reset, requests, fixtures } = e2eContext()

/** A live server starts with an empty hub task store (and an earlier clear
 * removes finished runs), while the list screen's controls only exist with at
 * least one row. Drive one real A2A turn on the seeded demo agent when the
 * store is empty so every journey above has a real record to act on. */
async function ensureLiveTask() {
  if (fixtures) return
  const listed = await pageFetch(wd, '/api/tasks')
  const tasks = Array.isArray(listed.body) ? listed.body : (listed.body?.tasks || [])
  if (tasks.length > 0) return
  const sent = await pageFetch(wd, '/a2a', {
    method: 'POST',
    body: {
      jsonrpc: '2.0',
      id: 1,
      method: 'message/send',
      params: {
        message: { role: 'user', parts: [{ type: 'text', text: 'e2e live task' }] },
        metadata: { resourceId: 'demo-agent' },
      },
    },
  })
  if (!sent.ok || sent.body?.error) {
    throw new Error(`could not seed a live task: ${sent.status} ${JSON.stringify(sent.body).slice(0, 200)}`)
  }
}

/** A fresh mount is what makes the "GET before clear, GET after clear"
 * assertion meaningful: re-setting the same hash fires no hashchange. */
async function openList() {
  await ensureLiveTask()
  await remount(wd, '/tasks', info.timeoutMs)
  if (proxy.isStub) {
    await waitFor(async () => (await requests()).some((r) => r.method === 'GET' && r.path === '/api/tasks'), 'task list fetch', info.timeoutMs)
  }
  await waitForElement(wd, CSS, '.grid.grid-2, .empty', info.timeoutMs)
}

describe.skipIf(info.skipped)('F4 · tasks and traces', () => {
  beforeEach(async () => {
    await reset()
    await openList()
  })

  it('lists tasks across the whole state machine and filters completed ones', async () => {
    await step(wd, 'task-filters', async () => {
      const before = (await wd.findAll(CSS, '.grid.grid-2 > .card')).length
      if (info.backend === 'stub') expect(before).toBe(4)
      for (const label of [t('task', 'filterAll'), t('task', 'filterActive'), t('task', 'filterWaiting'), t('task', 'filterDone')]) {
        await waitForText(wd, label, info.timeoutMs)
      }
      await click(wd, CSS, '.row.row-wrap > button.btn.btn-sm:nth-of-type(4)')
      // The done filter is a client-side computed list: it can only narrow the
      // list and every remaining card must be a terminal state. Assert on the
      // visible state dots instead of the stub's fixed two finished tasks —
      // a live server has a different number on every run. Polling also waits
      // for Vue's re-render after the click.
      const states = await waitFor(async () => {
        const found = await wd.execute(`
          return Array.from(document.querySelectorAll('.grid.grid-2 > .card .state-dot'))
            .map((el) => el.getAttribute('data-state'));
        `)
        if (found.length > before) return null
        return found.every((state) => ['completed', 'failed', 'canceled'].includes(state)) ? found : null
      }, 'the done filter to show only terminal states', info.timeoutMs)
      if (info.backend === 'stub') expect(states.length).toBe(2)
    })
  })

  it('clears finished tasks and reports how many in-flight records were kept', async () => {
    await step(wd, 'clear-tasks', async () => {
      if (!info.allowDestructive) return
      await click(wd, CSS, '.task-clear')
      await waitForElement(wd, CSS, '[role="dialog"]')
      await confirmDialog(wd)
      // Wait for the effect first: the kept banner only renders after the DELETE
      // answered and the list re-read. The dialog close is a consequence, not
      // the thing to race under load.
      if (info.backend === 'stub') {
        await waitFor(async () => (await pageText(wd)).includes(t('task', 'clearAllKept').replace('{count}', '2')), 'kept banner', info.timeoutMs)
        const seen = await requests()
        expect(seen.some((r) => r.method === 'DELETE' && r.path === '/api/tasks')).toBe(true)
        expect(seen.filter((r) => r.method === 'GET' && r.path === '/api/tasks').length).toBeGreaterThan(1)
      }
      await waitForGone(wd, CSS, '[role="dialog"]', info.timeoutMs)
    })
  })

  it('cancelling clear-all sends no delete request', async () => {
    await step(wd, 'cancel-clear-tasks', async () => {
      await click(wd, CSS, '.task-clear')
      await waitForElement(wd, CSS, '[role="dialog"]')
      await cancelDialog(wd)
      await waitForGone(wd, CSS, '[role="dialog"]', info.timeoutMs)
      if (info.backend === 'stub') {
        const seen = await requests()
        expect(seen.some((r) => r.method === 'DELETE' && r.path === '/api/tasks')).toBe(false)
      }
    })
  })

  it('an old server without DELETE /api/tasks degrades to a localised feature message', async () => {
    await step(wd, 'clear-tasks-405', async () => {
      if (!proxy.isStub) return
      await proxy.scenario('DELETE /api/tasks', 'unavailable')
      await click(wd, CSS, '.task-clear')
      await waitForElement(wd, CSS, '[role="dialog"]')
      await confirmDialog(wd)
      await waitForSelectorText(wd, CSS, '[data-test="clear-error"]', errorMessage('feature_unavailable'), info.timeoutMs)
      expect(await tryFind(wd, CSS, '[role="dialog"]')).toBeTruthy()
      await proxy.scenario('DELETE /api/tasks', 'ok')
    })
  })

  it.skipIf(!fixtures)('the trace view shows timeline, spans and artifacts, and cancels a live task', async () => {
    await step(wd, 'task-trace-cancel', async () => {
      await navigateHash(wd, '/tasks/task-1', info.timeoutMs)
      await waitForElement(wd, CSS, '.timeline', info.timeoutMs)
      expect((await wd.findAll(CSS, '.timeline .step')).length).toBeGreaterThan(1)
      expect((await wd.findAll(CSS, '.spans .span-row')).length).toBeGreaterThan(0)
      // The span column reads the server's `label` (WebKit's element-text
      // endpoint answers empty for these rows, so read the page text), and each
      // dot carries the span's own outcome: task-1's two steps ended with `ok`.
      await waitForText(wd, 'plan the run', info.timeoutMs)
      await waitForText(wd, 'call create_issue', info.timeoutMs)
      const dots = await wd.findAll(CSS, '.spans .span-row .state-dot')
      expect(await wd.attribute(dots[0], 'data-state')).toBe('completed')
      await click(wd, CSS, '.btn.btn-sm.btn-danger')
      if (info.backend === 'stub') {
        await waitFor(async () => (await requests()).some((r) => r.path === '/api/tasks/task-1/cancel'), 'cancel request')
      }
    })
  })

  it.skipIf(!fixtures)('an input-required task can be resumed with an answer', async () => {
    await step(wd, 'task-resume', async () => {
      await navigateHash(wd, '/tasks/task-2', info.timeoutMs)
      await waitForElement(wd, CSS, 'textarea', info.timeoutMs)
      await type(wd, CSS, 'textarea', 'approved by E2E')
      await click(wd, CSS, '.btn.btn-primary.btn-sm')
      if (info.backend === 'stub') {
        await waitFor(async () => (await requests()).some((r) => r.path === '/api/tasks/task-2/resume'), 'resume request')
      }
    })
  })

  it.skipIf(!fixtures)('an input-required task can be resumed with a shared-file attachment', async () => {
    await step(wd, 'task-resume-attachment', async () => {
      await navigateHash(wd, '/tasks/task-2', info.timeoutMs)
      await waitForElement(wd, CSS, '.attachments input[type="file"]', info.timeoutMs)
      await wd.execute(`
        const input = document.querySelector('.attachments input[type="file"]');
        const file = new File(['hello e2e'], 'notes.txt', { type: 'text/plain' });
        let assigned = false;
        try { const dt = new DataTransfer(); dt.items.add(file); input.files = dt.files; assigned = input.files.length === 1 } catch (e) { assigned = false }
        if (!assigned) Object.defineProperty(input, 'files', { value: [file], configurable: true });
        input.dispatchEvent(new Event('change', { bubbles: true }));
      `)
      await waitForElement(wd, CSS, '.attachment-item', info.timeoutMs)
      await clickContaining(wd, t('files', 'attachmentUpload'), { tag: 'button' })
      if (info.backend === 'stub') {
        await waitFor(async () => (await requests()).some((r) => r.method === 'POST' && r.path === '/api/files'), 'attachment upload', info.timeoutMs)
      }
      await waitForElement(wd, CSS, '.attachment-item .chip', info.timeoutMs)
      await type(wd, CSS, 'textarea', 'use the attached note')
      await click(wd, CSS, '.btn.btn-primary.btn-sm')
      if (info.backend === 'stub') {
        await waitFor(
          async () => (await requests()).some((r) => r.method === 'POST' && r.path === '/api/tasks/task-2/resume' && r.status === 200),
          'resume request with attachment',
          info.timeoutMs,
        )
      }
      // A 200 resume reloads the task, which is no longer waiting for input.
      await waitForGone(wd, CSS, '.attachments', info.timeoutMs)
    })
  })

  it('the back link is always visible, including for a missing task', async () => {
    await step(wd, 'task-back-link', async () => {
      await navigateHash(wd, '/tasks/does-not-exist', info.timeoutMs)
      await waitForElement(wd, CSS, '.task-back', info.timeoutMs)
      await waitForText(wd, t('task', 'notFound'), info.timeoutMs).catch(async () => {
        expect(await tryFind(wd, CSS, '.task-back')).toBeTruthy()
      })
      await click(wd, CSS, '.task-back')
      await waitFor(async () => (await rootState(wd)).hash === '#/tasks', 'tasks list')
    })
  })

  it('a failed tasks request shows a banner instead of an empty-looking success', async () => {
    await step(wd, 'tasks-server-error', async () => {
      if (!proxy.isStub) return
      await proxy.scenario('/api/tasks', 'server_error')
      await wd.execute('window.location.reload()')
      await waitFor(async () => (await tryFind(wd, CSS, '.banner')) !== null, 'error banner')
      await proxy.scenario('/api/tasks', 'ok')
    })
  })
})
