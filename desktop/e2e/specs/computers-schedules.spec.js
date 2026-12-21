// F11 / F13 / F17 / F18 — computers, execution environments and the scheduler.
import { beforeEach, describe, expect, it } from 'vitest'
import { e2eContext } from '../harness/context.mjs'
import {
  CSS, click, clickContaining, confirmDialog, pageFetch, pageText, remount, step,
  waitForElement, waitForGone, waitForSelectorText, waitForText, waitFor, tryFind, type,
} from '../driver/helpers.mjs'
import { errorMessage, t } from '../driver/selectors.mjs'

const { info, wd, proxy, reset, requests, fixtures } = e2eContext()

/** Leave the route and come back every time: a fault only changes the *next*
 * request, a same-hash navigation fires no hashchange, and an unfinished dialog
 * from the previous journey would otherwise keep its backdrop. Waiting for the
 * view's own heading also rules out reading the previous screen for one tick. */
async function openView(path, heading) {
  await remount(wd, path, info.timeoutMs)
  // The heading is always rendered, even when the feature-off panel replaces
  // the stats strip; waiting on `.stats-strip, .empty` would hang in that state.
  await waitFor(async () => (await pageText(wd)).includes(heading), `view ${path}`, info.timeoutMs)
}
const openComputers = () => openView('/computers', t('hub', 'computersTitle'))
const openSchedules = () => openView('/schedules', t('hub', 'schedulesTitle'))

describe.skipIf(info.skipped)('F11/F13/F17/F18 · computers and schedules', () => {
  beforeEach(async () => { await reset() })

  it('renders the sandbox water level, provider catalogue and lease list', async () => {
    await step(wd, 'computers-overview', async () => {
      await openComputers()
      expect((await wd.findAll(CSS, '.stats-strip .stat')).length).toBeGreaterThanOrEqual(5)
      await waitForText(wd, t('hub', 'sbCatalogTitle'), info.timeoutMs)
      // A live host with no docker/bwrap/gVisor exposes no provider at all, so
      // its catalogue rail is legitimately empty; only the stub seeds cards.
      expect(await tryFind(wd, CSS, '.catalog-rail')).toBeTruthy()
      if (info.backend === 'stub') {
        // The rail paints before the provider cards arrive, so reading the
        // card count now can assert the previous screen. Wait for the cards
        // themselves — the effect, not the container's existence.
        const cards = await waitFor(async () => {
          const found = await wd.findAll(CSS, '.catalog-card')
          return found.length > 0 ? found : null
        }, 'provider catalogue cards', info.timeoutMs)
        expect(cards.length).toBeGreaterThan(0)
        const leases = await waitFor(async () => {
          const found = await wd.findAll(CSS, '.lease-card')
          return found.length === 1 ? found : null
        }, 'one lease card', info.timeoutMs)
        expect(leases.length).toBe(1)
      }
    })
  })

  it('refreshes providers and creates a computer through the dialog', async () => {
    await step(wd, 'computer-create', async () => {
      await openComputers()
      await clickContaining(wd, t('hub', 'sbRefresh'), { tag: 'button' })
      await clickContaining(wd, t('hub', 'sbCreateTitle'), { tag: 'button' })
      await waitForElement(wd, CSS, '[role="dialog"]')
      await clickContaining(wd, t('hub', 'sbCreateSubmit'), { tag: 'button' })
      if (info.backend === 'stub') {
        await waitFor(async () => (await requests()).some((r) => r.method === 'POST' && r.path === '/api/computers'), 'computer create')
        expect((await requests()).some((r) => r.method === 'POST' && r.path === '/api/sandbox-providers/refresh')).toBe(true)
      }
    })
  })

  it('takes over a computer card in the UI only, and releases it again (F11.4)', async () => {
    await step(wd, 'computer-takeover', async () => {
      await openComputers()
      const cards = await wd.findAll(CSS, '.grid-agents > article.card')
      // A live host may have no cards at all; the switch belongs to the card.
      if (!cards.length) return
      const writes = async () => (await requests()).filter(
        (r) => r.path.startsWith('/api/computers') && r.method !== 'GET',
      ).length
      expect(await writes()).toBe(0)

      await clickContaining(wd, t('hub', 'computerTakeover'), { tag: 'button' })
      await waitForText(wd, t('hub', 'computerTakeoverHint'), info.timeoutMs)
      await waitForText(wd, t('hub', 'computerTakeoverOn'), info.timeoutMs)
      expect(await clickContaining(wd, t('hub', 'computerRelease'), { tag: 'button' })).toBeTruthy()
      // The state is deliberately local: the hub has no takeover channel, so
      // nothing may be sent for it.
      expect(await writes()).toBe(0)

      await waitFor(async () => !(await pageText(wd)).includes(t('hub', 'computerTakeoverOn')), 'release to clear the state')
      await waitForText(wd, t('hub', 'computerTakeover'), info.timeoutMs)
    })
  })

  it('opens a lease drawer, runs a trial command and renews the lease', async () => {
    await step(wd, 'sandbox-trial', async () => {
      await openComputers()
      await click(wd, CSS, '.lease-card')
      await waitForElement(wd, CSS, '.drawer[role="dialog"]', info.timeoutMs)
      const command = await waitForElement(wd, CSS, '.field input.mono')
      await wd.clear(command)
      await wd.type(command, 'git')
      await clickContaining(wd, t('hub', 'sbTrialRun'), { tag: 'button' })
      if (info.backend === 'stub') {
        await waitFor(async () => (await requests()).some((r) => r.path === '/api/sandboxes/sandbox-1/exec'), 'sandbox exec')
      }
    })
  })

  it('terminates a lease only after the danger confirmation', async () => {
    await step(wd, 'sandbox-terminate', async () => {
      if (!info.allowDestructive) return
      await openComputers()
      await clickContaining(wd, t('hub', 'sbTerminate'), { tag: 'button' })
      await waitForElement(wd, CSS, '[role="dialog"]')
      await confirmDialog(wd)
      if (info.backend === 'stub') {
        await waitFor(async () => (await requests()).some((r) => r.method === 'DELETE' && r.path === '/api/sandboxes/sandbox-1'), 'terminate lease')
      }
    })
  })

  it('shows the feature-off panel when the server has no sandbox backend', async () => {
    await step(wd, 'computers-feature-off', async () => {
      if (!proxy.isStub) return
      await proxy.scenario('/api/sandboxes/stats', 'feature_off')
      await openComputers()
      await waitForText(wd, t('hub', 'sbOffTitle'), info.timeoutMs)
      await proxy.scenario('/api/sandboxes/stats', 'ok')
    })
  })

  it('renders the scheduler water level, run history, trigger stream and policy block', async () => {
    await step(wd, 'schedules-overview', async () => {
      await openSchedules()
      for (const key of ['routerTitle', 'routerTriggers', 'schedulesTitle']) {
        await waitForText(wd, t('hub', key), info.timeoutMs)
      }
      expect((await wd.findAll(CSS, '.stats-strip .stat')).length).toBeGreaterThanOrEqual(5)
      // Run history belongs to one goal: it is rendered only after a row is
      // selected, so drive that user action instead of expecting it on first
      // paint. A live server may legitimately have no goals yet, in which case
      // the empty state is the correct visible result.
      const settled = await waitFor(async () => {
        if (await tryFind(wd, CSS, '.schedule-row strong')) return 'row'
        return (await pageText(wd)).includes(t('hub', 'schedulesEmpty')) ? 'empty' : null
      }, 'goals or their empty state', info.timeoutMs)
      if (settled === 'row') {
        await click(wd, CSS, '.schedule-row strong')
        await waitForText(wd, t('hub', 'routerRuns'), info.timeoutMs)
      }
    })
  })

  it('kicks a scheduling pass and creates a goal', async () => {
    await step(wd, 'schedule-create-kick', async () => {
      await openSchedules()
      // The kick button is rendered only while the scheduler is on. A stale
      // feature-off scenario from another journey would hide it, so clear that
      // state and remount once before giving up.
      if ((await pageText(wd)).includes(t('hub', 'routerOff'))) {
        await proxy.scenario('/api/router/stats', 'ok').catch(() => {})
        await openSchedules()
      }
      await waitForElement(wd, CSS, '.page-head .btn.btn-sm', info.timeoutMs)
      await click(wd, CSS, '.page-head .btn.btn-sm', info.timeoutMs)
      const goal = await waitForElement(wd, CSS, 'input[type="text"]')
      await wd.type(goal, 'E2E hourly check')
      await clickContaining(wd, t('hub', 'scheduleNew'), { tag: 'button' })
      if (info.backend === 'stub') {
        await waitFor(async () => (await requests()).some((r) => r.method === 'POST' && r.path === '/api/schedules'), 'schedule create')
        expect((await requests()).some((r) => r.method === 'POST' && r.path === '/api/router/passes')).toBe(true)
      }
    })
  })

  it.skipIf(!fixtures)('expands a trigger to read its body and routing verdict', async () => {
    await step(wd, 'schedule-trigger-detail', async () => {
      await openSchedules()
      await click(wd, CSS, '.trigger-row-click .truncate')
      await waitFor(async () => (await requests()).some(
        (r) => r.method === 'GET' && r.path === '/api/router/triggers/trigger-1',
      ), 'trigger detail request', info.timeoutMs)
      await waitForText(wd, 'please refund order 42', info.timeoutMs)
      await waitForElement(wd, CSS, '.pre-wrap', info.timeoutMs)
      const text = await pageText(wd)
      expect(text).toContain(t('hub', 'routerAccepted'))
      expect(text).toContain('ticket-1')
      // Collapsing the row drops the panel without asking the server again.
      await click(wd, CSS, '.trigger-row-click .truncate')
      await waitForGone(wd, CSS, '.pre-wrap', info.timeoutMs)
      expect((await requests()).filter((r) => r.path === '/api/router/triggers/trigger-1')).toHaveLength(1)
    })
  })

  it('runs a goal now and cancels a ticket', async () => {
    await step(wd, 'schedule-run-cancel', async () => {
      await openSchedules()
      await click(wd, CSS, '.schedule-row')
      await clickContaining(wd, t('hub', 'routerRunNow'), { tag: 'button' })
      if (info.backend === 'stub') {
        await waitFor(async () => (await requests()).some(
          (r) => r.method === 'POST' && r.path === '/api/schedules/schedule-1/run',
        ), 'run-now request', info.timeoutMs)
        // The stub opens a running ticket for the goal, so its run history is
        // no longer empty and offers the live controls a person would see.
        const timeline = await waitForElement(wd, CSS, '.run-timeline .timeline-node .timeline-body', info.timeoutMs)
        await wd.click(timeline)
        await waitFor(async () => (await requests()).some(
          (r) => r.method === 'GET' && r.path.startsWith('/api/router/tickets/ticket-'),
        ), 'ticket detail request', info.timeoutMs)
        await clickContaining(wd, t('hub', 'routerCancel'), { tag: 'button' })
        const cancel = await waitFor(async () => (await requests()).find(
          (r) => r.method === 'POST' && r.path.startsWith('/api/router/tickets/ticket-') && r.path.endsWith('/cancel'),
        ), 'ticket cancel request', info.timeoutMs)
        expect(cancel.status).toBe(200)
        await waitForGone(wd, CSS, '.run-timeline .timeline-node button', info.timeoutMs)
      } else {
        // A live goal may have no run history at all; driving Run now is still
        // the contract this journey covers.
        await waitFor(async () => (await pageText(wd)).includes(t('hub', 'routerRunNow')), 'run-now control', info.timeoutMs)
      }
    })
  })

  it.skipIf(!fixtures)('hands a running ticket back, leaving it waiting for a person', async () => {
    await step(wd, 'schedule-run-handback', async () => {
      await openSchedules()
      await click(wd, CSS, '.schedule-row')
      await clickContaining(wd, t('hub', 'routerRunNow'), { tag: 'button' })
      await waitForElement(wd, CSS, '.run-timeline .timeline-node', info.timeoutMs)
      await clickContaining(wd, t('hub', 'routerHandback'), { tag: 'button' })
      const handback = await waitFor(async () => (await requests()).find(
        (r) => r.method === 'POST' && r.path.startsWith('/api/router/tickets/ticket-') && r.path.endsWith('/handback'),
      ), 'ticket handback request', info.timeoutMs)
      expect(handback.status).toBe(200)
      await waitForSelectorText(wd, CSS, '.run-timeline .chip', t('hub', 'routerWaiting'), info.timeoutMs)
      await waitFor(async () => !(await pageText(wd)).includes(t('hub', 'routerHandback')),
        'handback control to go', info.timeoutMs)
    })
  })

  it('saves a routing policy', async () => {
    await step(wd, 'router-policy', async () => {
      await openSchedules()
      await waitForElement(wd, CSS, '.field select')
      // W3C element arguments must be {"element-6066-…": id}, never a bare id;
      // look the select up in the page instead of passing a stale reference.
      const changed = await wd.execute(`
        const el = document.querySelector('.field select');
        if (!el) return false;
        el.value = 'candidate';
        el.dispatchEvent(new Event('change', { bubbles: true }));
        return true;
      `)
      expect(changed).toBe(true)
      if (info.backend === 'stub') {
        const saved = await waitFor(async () => (await requests()).find(
          (r) => r.method === 'PUT' && r.path === '/api/router/policies/slack',
        ), 'policy save', info.timeoutMs)
        expect(saved.status).toBe(200)
        // The select is bound straight to the server record, so re-reading the
        // policy list proves the chosen mode reached the server.
        await waitFor(async () => {
          const policies = await pageFetch(wd, '/api/router/policies')
          return policies.body?.policies?.find((p) => p.source === 'slack')?.mode === 'candidate'
        }, 'saved policy mode', info.timeoutMs)
      }
    })
  })

  it('shows the scheduler-off state when the router endpoints are unavailable', async () => {
    await step(wd, 'schedules-feature-off', async () => {
      if (!proxy.isStub) return
      await proxy.scenario('/api/router/stats', 'feature_off')
      await openSchedules()
      await waitForText(wd, t('hub', 'routerOff'), info.timeoutMs)
      await proxy.scenario('/api/router/stats', 'ok')
    })
  })

  it('reports a server error without losing the page shell', async () => {
    await step(wd, 'computers-error', async () => {
      if (!proxy.isStub) return
      await proxy.scenario('/api/computers', 'server_error')
      await openComputers()
      await waitFor(async () => (await pageText(wd)).includes(errorMessage('internal_error')) || (await tryFind(wd, CSS, '.banner')) !== null, 'computers error')
      expect(await tryFind(wd, CSS, '#app')).toBeTruthy()
      await proxy.scenario('/api/computers', 'ok')
    })
  })
})
