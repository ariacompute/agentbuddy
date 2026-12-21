// F6 / F16 — organisation resources and multi-channel delivery receipts.
import { beforeEach, describe, expect, it } from 'vitest'
import { e2eContext } from '../harness/context.mjs'
import {
  CSS, XPATH, cancelDialog, click, clickCopy, confirmDialog, clickContaining, navigateHash,
  pageFetch, pageText, remount, scrollToTop, step, waitForElement, waitForGone, waitForText, waitFor, tryFind, type,
} from '../driver/helpers.mjs'
import { ariaSelector, errorMessage, t } from '../driver/selectors.mjs'

const { info, wd, proxy, reset, requests, fixtures } = e2eContext()

async function selectValue(wd, selector, value) {
  await wd.execute(`
    const [selector, value] = arguments[0];
    const el = document.querySelector(selector);
    if (!el) throw new Error('select not found: ' + selector);
    el.value = value;
    el.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  `, [[selector, value]])
}

async function openOrg() {
  // Always remount: navigating to the same hash keeps the component (and any
  // draft left by an earlier case) alive.
  await remount(wd, '/org', info.timeoutMs)
  await waitForElement(wd, CSS, '.org-grid, .empty', info.timeoutMs)
}
/** A live server starts with an empty hub task store, and the in-use graph is
 * drawn from real task activity. Drive one real A2A turn on the seeded demo
 * agent so the topology has a node to draw instead of the empty hint. */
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
        message: { role: 'user', parts: [{ type: 'text', text: 'e2e live topology task' }] },
        metadata: { resourceId: 'demo-agent' },
      },
    },
  })
  if (!sent.ok || sent.body?.error) {
    throw new Error(`could not seed a live task: ${sent.status} ${JSON.stringify(sent.body).slice(0, 200)}`)
  }
}

async function openTopology() {
  // Remount so a tab or scope picked by an earlier case cannot leak in, then
  // wait for the drawing itself: the stage card paints while the first read is
  // still in flight, so counting right after `.topo-stage` counts nothing.
  await ensureLiveTask()
  await remount(wd, '/org', info.timeoutMs)
  await waitForElement(wd, CSS, '.org-grid, .empty', info.timeoutMs)
  await clickCopy(wd, 'org', 'tabTopology')
  await waitForElement(wd, CSS, '.topo-svg', info.timeoutMs)
}
async function openChannels() {
  // Always remount: an unfinished dialog would otherwise stay open (setting the
  // same hash fires no hashchange) and its backdrop would swallow later clicks.
  await remount(wd, '/channels', info.timeoutMs)
  await waitForElement(wd, CSS, '.card-wrap, .empty', info.timeoutMs)
}

describe.skipIf(info.skipped)('F6/F16 · organisation and channels', () => {
  beforeEach(async () => { await reset() })

  it.skipIf(!fixtures)('creates a registry resource and shows the returned id', async () => {
    await step(wd, 'org-create', async () => {
      await openOrg()
      await type(wd, CSS, '.card.stack input[type="text"]', 'e2e-agent')
      await clickContaining(wd, t('ops', 'resourceCreate'), { tag: 'button' })
      await waitFor(async () => (await pageText(wd)).includes('resource-'), 'new resource id')
      if (info.backend === 'stub') {
        const seen = await requests()
        expect(seen.some((r) => r.method === 'POST' && r.path === '/api/resources')).toBe(true)
      }
    })
  })

  it('reports a resource creation failure inline', async () => {
    await step(wd, 'org-create-error', async () => {
      if (!proxy.isStub) return
      await proxy.scenario('POST /api/resources', 'server_error')
      await openOrg()
      await type(wd, CSS, '.card.stack input[type="text"]', 'e2e-agent')
      await clickContaining(wd, t('ops', 'resourceCreate'), { tag: 'button' })
      await waitFor(async () => (await pageText(wd)).includes(errorMessage('internal_error')), 'resource error')
      await proxy.scenario('POST /api/resources', 'ok')
    })
  })

  it.skipIf(!fixtures)('configures a model resource with a direct key, preserves it on edit and clears it', async () => {
    await step(wd, 'org-model-config', async () => {
      await openOrg()
      await selectValue(wd, '.card.stack select', 'model')
      await waitForElement(wd, CSS, '#resource-provider-mode', info.timeoutMs)
      await selectValue(wd, '#resource-provider-mode', 'openai_compatible')
      await selectValue(wd, '#resource-auth-mode', 'direct')
      await waitForElement(wd, CSS, '#resource-api-key', info.timeoutMs)

      // Validation stops the request and focuses the first missing input.
      await clickContaining(wd, t('ops', 'resourceCreate'), { tag: 'button' })
      await waitForText(wd, t('ops', 'resourceRequiredSummary'), info.timeoutMs)
      await waitForElement(wd, CSS, '#field-error-name', info.timeoutMs)
      await waitForElement(wd, CSS, '#field-error-model-endpoint', info.timeoutMs)
      await waitForElement(wd, CSS, '#field-error-model-api-key', info.timeoutMs)
      expect(await wd.execute('return document.activeElement ? document.activeElement.id : ""')).toBe('resource-name')
      expect((await requests()).some((r) => r.method === 'POST' && r.path === '/api/resources')).toBe(false)

      await type(wd, CSS, '#resource-name', 'e2e-model')
      await type(wd, CSS, '#resource-endpoint', 'https://model.example.test/v1')
      await type(wd, CSS, '#resource-model-id', 'gpt-e2e')
      await type(wd, CSS, '#resource-api-key', 'sk-e2e-secret')
      await clickContaining(wd, t('ops', 'resourceCreate'), { tag: 'button' })
      await waitFor(
        async () => (await requests()).some((r) => r.method === 'POST' && r.path === '/api/resources'),
        'the model create request',
        info.timeoutMs,
      )
      await waitForText(wd, t('ops', 'resourceTitle'), info.timeoutMs)
      await waitForText(wd, 'e2e-model', info.timeoutMs)

      const listed = await pageFetch(wd, '/api/resources')
      const created = listed.body.resources.find((r) => r.name === 'e2e-model')
      expect(created.kind).toBe('model')
      expect(created.kind_config.model).toMatchObject({
        provider_mode: 'openai_compatible',
        model_id: 'gpt-e2e',
        api_key_configured: true,
      })
      expect(created.kind_config.model.api_key).toBeUndefined()
      expect(created.kind_config.model.clear_api_key).toBeUndefined()

      // Editing reads the record back; a blank key preserves the stored one.
      const edit = `button${ariaSelector(`${t('shell', 'actionEdit')} e2e-model`)}`
      await click(wd, CSS, edit, info.timeoutMs)
      await waitForText(wd, t('ops', 'resourceEditTitle'), info.timeoutMs)
      await waitForElement(wd, CSS, '#resource-api-key', info.timeoutMs)
      await waitFor(async () => {
        const placeholder = await wd.execute(
          "const el = document.querySelector('#resource-api-key'); return el ? el.placeholder : ''",
        )
        return placeholder === t('ops', 'resourceApiKeySavedPlaceholder')
      }, 'the saved-key placeholder', info.timeoutMs)
      await waitForText(wd, t('ops', 'resourceApiKeyClear'), info.timeoutMs)
      await type(wd, CSS, '#resource-model-id', 'gpt-e2e-2')
      await clickContaining(wd, t('shell', 'actionSave'), { tag: 'button' })
      await waitFor(
        async () => (await requests()).filter((r) => r.method === 'PUT' && r.path === `/api/resources/${created.id}`).length === 1,
        'the model update request',
        info.timeoutMs,
      )
      await waitForText(wd, t('ops', 'resourceTitle'), info.timeoutMs)
      const preserved = await pageFetch(wd, `/api/resources/${created.id}`)
      expect(preserved.body.kind_config.model).toMatchObject({
        model_id: 'gpt-e2e-2',
        api_key_configured: true,
      })
      expect(preserved.body.kind_config.model.api_key).toBeUndefined()

      // Clearing the saved key is explicit and leaves no configured key behind.
      await click(wd, CSS, edit, info.timeoutMs)
      await waitForText(wd, t('ops', 'resourceApiKeyClear'), info.timeoutMs)
      await clickContaining(wd, t('ops', 'resourceApiKeyClear'), { tag: 'button' })
      await waitForText(wd, t('ops', 'resourceApiKeyClearPending'), info.timeoutMs)
      await clickContaining(wd, t('shell', 'actionSave'), { tag: 'button' })
      await waitFor(
        async () => (await requests()).filter((r) => r.method === 'PUT' && r.path === `/api/resources/${created.id}`).length === 2,
        'the clear update request',
        info.timeoutMs,
      )
      await waitForText(wd, t('ops', 'resourceTitle'), info.timeoutMs)
      const cleared = await pageFetch(wd, `/api/resources/${created.id}`)
      expect(cleared.body.kind_config.model.api_key_configured).toBeUndefined()
      expect(cleared.body.kind_config.model.clear_api_key).toBeUndefined()
    })
  })

  it('shows a localised model credential failure inline', async () => {
    await step(wd, 'org-model-credential-error', async () => {
      if (!proxy.isStub) return
      await proxy.scenario('POST /api/resources', 'server_error', {
        status: 503,
        code: 'credential_encryption_unavailable',
      })
      try {
        await openOrg()
        await selectValue(wd, '.card.stack select', 'model')
        await waitForElement(wd, CSS, '#resource-provider-mode', info.timeoutMs)
        await type(wd, CSS, '#resource-name', 'e2e-model-denied')
        await clickContaining(wd, t('ops', 'resourceCreate'), { tag: 'button' })
        await waitFor(
          async () => (await pageText(wd)).includes(errorMessage('credential_encryption_unavailable')),
          'the credential error copy',
          info.timeoutMs,
        )
      } finally {
        await proxy.scenario('POST /api/resources', 'ok')
      }
    })
  })

  it('shows the localised invalid_entry copy inline', async () => {
    await step(wd, 'org-invalid-entry-error', async () => {
      if (!proxy.isStub) return
      await proxy.scenario('POST /api/resources', 'server_error', {
        status: 400,
        code: 'invalid_entry',
      })
      try {
        await openOrg()
        await type(wd, CSS, '.card.stack input[type="text"]', 'e2e-agent')
        await clickContaining(wd, t('ops', 'resourceCreate'), { tag: 'button' })
        await waitFor(
          async () => (await pageText(wd)).includes(errorMessage('invalid_entry')),
          'the invalid_entry copy',
          info.timeoutMs,
        )
        expect((await pageText(wd)).includes('invalid_entry')).toBe(false)
      } finally {
        await proxy.scenario('POST /api/resources', 'ok')
      }
    })
  })

  it.skipIf(!fixtures)('searches the catalogue on the server and states the window it got', async () => {
    await step(wd, 'org-search', async () => {
      const range = (from, to, total) => t('org', 'pageRange')
        .replace('{from}', String(from))
        .replace('{to}', String(to))
        .replace('{total}', String(total))
      await openOrg()
      await type(wd, CSS, '.org-search', 'refund')
      // The search runs on the server: the request carries `q`, not a filter
      // applied to the page already in memory.
      await waitFor(
        async () => (await requests()).some((r) => r.path === '/api/resources' && (r.query || '').includes('q=refund')),
        'the server-side search',
        info.timeoutMs,
      )
      await waitForText(wd, 'Refund skill', info.timeoutMs)
      await waitForText(wd, range(1, 1, 1), info.timeoutMs)
      const searched = await pageText(wd)
      expect(searched).not.toContain('Jira MCP')
      expect(searched).not.toContain('Planner')

      // Clearing the box asks again and reports the whole catalogue's window.
      // (An empty string is not a valid element-send-keys payload, and the
      // driver's clear command fires no input event, so the word is deleted the
      // way a user would: the cursor is at its end, so Backspace runs the model.)
      const box = await waitForElement(wd, CSS, '.org-search', info.timeoutMs)
      await wd.type(box, '\uE003'.repeat(8))
      await waitForText(wd, range(1, 4, 4), info.timeoutMs)
    })
  })

  it.skipIf(!fixtures)('reads a skill manual in place, reuses it, and reports a skill with none', async () => {
    await step(wd, 'org-skill-manual', async () => {
      await openOrg()
      await waitForText(wd, 'Refund skill', info.timeoutMs)
      // The catalogue lists skills without downloading their manuals until a
      // reader asks for one.
      expect((await requests()).some((r) => r.path.endsWith('/manual'))).toBe(false)
      const manualButton = (name) => `//div[contains(@class,'card-hover')][.//strong[normalize-space()='${name}']]//div[contains(@class,'skill-manual')]//button`

      await click(wd, XPATH, manualButton('Refund skill'), info.timeoutMs)
      await waitForText(wd, 'Refund skill manual', info.timeoutMs)
      await waitForText(wd, 'look up the order', info.timeoutMs)
      await waitFor(async () => (await requests()).filter(
        (r) => r.method === 'GET' && r.path === '/api/resources/resource-2/manual',
      ).length === 1, 'refund manual read', info.timeoutMs)

      // Collapsing and reopening is a local toggle: one manual is fetched once.
      await click(wd, XPATH, manualButton('Refund skill'), info.timeoutMs)
      await waitForGone(wd, CSS, '.skill-manual pre', info.timeoutMs)
      await click(wd, XPATH, manualButton('Refund skill'), info.timeoutMs)
      await waitForText(wd, 'look up the order', info.timeoutMs)
      expect((await requests()).filter((r) => r.method === 'GET' && r.path === '/api/resources/resource-2/manual')).toHaveLength(1)

      await click(wd, XPATH, manualButton('Legacy skill'), info.timeoutMs)
      await waitForText(wd, t('skill', 'manualMissing'), info.timeoutMs)
      await waitFor(async () => (await requests()).some(
        (r) => r.method === 'GET' && r.path === '/api/resources/resource-3/manual',
      ), 'missing manual read', info.timeoutMs)
    })
  })

  it('draws the task topology behind the Org screen’s second tab', async () => {
    await step(wd, 'org-topology', async () => {
      await openTopology()
      if (!fixtures) return
      // Six fixed columns come from KINDS, so an empty lane still gets a header.
      expect((await wd.findAll(CSS, '.topo-column-title')).length).toBe(6)
      // In use: the agent the task ran on, its mcp and the skill the agent
      // binds. The fourth catalogue entry is untouched, so it is not drawn.
      const nodes = await wd.findAll(CSS, '.topo-node')
      expect(nodes.length).toBe(3)
      // The list is the same projection as the drawing, not a second read.
      expect((await wd.findAll(CSS, '.topo-row')).length).toBe(nodes.length)
      // Two spans on two resources make one flow hop; the agent's bindings add
      // one bind edge (the mcp hop merged into the flow edge).
      const flow = await wd.findAll(CSS, '.topo-edge.flow')
      expect(flow.length).toBe(1)
      expect((await wd.findAll(CSS, '.topo-edge.bind')).length).toBe(1)
      // task-4's last span ended with `error`, so the hop it shares carries it.
      expect(await wd.attribute(flow[0], 'class')).toContain('error')
    })
  })

  it('opens a node’s details and unmounts the panel with the tab', async () => {
    await step(wd, 'org-topology-detail', async () => {
      await openTopology()
      // The painted dot alone is below the 44px floor; the transparent hit disc
      // is the real target, so measure it in the actual WebView.
      const hits = await wd.execute(`
        return Array.from(document.querySelectorAll('.topo-hit'))
          .map((el) => el.getBoundingClientRect())
          .map((r) => ({ w: r.width, h: r.height }));
      `)
      expect(hits.length).toBeGreaterThan(0)
      const tooSmall = hits.filter((r) => r.w < 43 || r.h < 43)
      expect(tooSmall, `${tooSmall.length} topology hit targets are smaller than 44px`).toHaveLength(0)
      // Click the SVG hit surface itself: the list rows used to be the only
      // tested route, which left this interaction path uncovered.
      const name = await wd.execute(`
        const hit = document.querySelector('.topo-node .topo-hit');
        return hit ? hit.parentElement.getAttribute('aria-label') : '';
      `)
      await wd.click(await waitForElement(wd, CSS, '.topo-node .topo-hit', info.timeoutMs))
      await waitForElement(wd, CSS, '.topo-detail', info.timeoutMs)
      // The drawing marks the same resource, the card names it, and six facts
      // describe it.
      const selected = await waitForElement(wd, CSS, '.topo-node.selected', info.timeoutMs)
      expect(await wd.attribute(selected, 'aria-label')).toBe(name)
      expect((await wd.findAll(CSS, '.topo-facts > div')).length).toBe(6)
      await waitForText(wd, name, info.timeoutMs)
      // Back to the catalogue: the panel is unmounted, not merely hidden, so
      // its stage and its 5s poll go with it. Selecting a node scrolled the
      // page, and the sticky header swallows a click on the tab row otherwise.
      await scrollToTop(wd)
      await clickCopy(wd, 'org', 'tabCatalog')
      await waitForElement(wd, CSS, '.org-grid', info.timeoutMs)
      await waitForGone(wd, CSS, '.topo-stage', info.timeoutMs)
    })
  })

  it('switches the topology scope and round-trips through the 3D view', async () => {
    await step(wd, 'org-topology-scope', async () => {
      await openTopology()
      const inUse = (await wd.findAll(CSS, '.topo-node')).length
      // The two scopes are addressed by their group: "Catalogue" is also the
      // name of the first tab, so a text locator would click the wrong button.
      const scope = await wd.findAll(CSS, '[data-group="scope"] button')
      await wd.click(scope[1])
      // The catalogue holds one asset no task touched, so "all assets" grows.
      await waitFor(
        async () => (await wd.findAll(CSS, '.topo-node')).length > inUse,
        'the all-assets graph',
        info.timeoutMs,
      )
      await wd.click(scope[0])
      await waitFor(
        async () => (await wd.findAll(CSS, '.topo-node')).length === inUse,
        'the in-use graph',
        info.timeoutMs,
      )

      const mode = await wd.findAll(CSS, '[data-group="mode"] button')
      await wd.click(mode[1])
      // WebKitGTK may refuse WebGL outright; the panel then explains the
      // fallback and keeps the flat drawing. Either answer is the contract.
      await waitFor(
        async () => Boolean(await tryFind(wd, CSS, '.topo-canvas')) || (await pageText(wd)).includes(t('topology', 'fallback2d')),
        'the 3D canvas or its fallback note',
        info.timeoutMs,
      )
      const canvas = await tryFind(wd, CSS, '.topo-canvas')
      if (canvas) {
        await clickCopy(wd, 'topology', 'resetView')
      }
      await wd.click(mode[0])
      await waitForElement(wd, CSS, '.topo-svg', info.timeoutMs)
      // The flat drawing survives the round trip with its projection intact.
      expect((await wd.findAll(CSS, '.topo-node')).length).toBe(inUse)
    })
  })

  it('keeps the 44px hit target when the drawing comes back from 3D', async () => {
    await step(wd, 'org-topology-hit-3d', async () => {
      await openTopology()
      // Narrow the stage while the canvas owns it. At roughly 0.4 scale a
      // 30-user-unit floor is ~24 CSS px, so a flat drawing that comes back
      // without being measured is visible instead of hiding behind a wide window.
      await wd.execute(`
        const stage = document.querySelector('.topo-stage');
        stage.style.maxWidth = '520px';
        return true;
      `)
      try {
        await wd.click((await wd.findAll(CSS, '[data-group="mode"] button'))[1])
        // WebKitGTK may refuse WebGL outright; either answer is the contract.
        await waitFor(
          async () => Boolean(await tryFind(wd, CSS, '.topo-canvas')) || (await pageText(wd)).includes(t('topology', 'fallback2d')),
          'the 3D canvas or its fallback note',
          info.timeoutMs,
        )
        // A layout change made while the SVG is not in the document: the canvas
        // has nothing to measure and the old flat drawing is gone.
        await wd.click((await wd.findAll(CSS, '[data-group="scope"] button'))[1])
        await wd.click((await wd.findAll(CSS, '[data-group="mode"] button'))[0])
        await waitForElement(wd, CSS, '.topo-svg', info.timeoutMs)

        const sized = await wd.execute(`
          const svg = document.querySelector('.topo-svg');
          return svg ? svg.getBoundingClientRect().width : 0;
        `)
        // Guard the guard: a stage that never narrowed cannot show a stale scale.
        expect(sized, 'the stage did not narrow, so this case saw nothing').toBeLessThan(700)

        const hits = await wd.execute(`
          return Array.from(document.querySelectorAll('.topo-hit'))
            .map((el) => el.getBoundingClientRect())
            .map((r) => ({ w: r.width, h: r.height }));
        `)
        expect(hits.length).toBeGreaterThan(0)
        const tooSmall = hits.filter((r) => r.w < 43 || r.h < 43)
        expect(tooSmall, `${tooSmall.length}/${hits.length} hit discs fell below 44px after the 3D round trip`).toHaveLength(0)
      } finally {
        await wd.execute(`
          const stage = document.querySelector('.topo-stage');
          if (stage) stage.style.maxWidth = '';
          return true;
        `).catch(() => {})
      }
    })
  })

  it('lists channels and creates one through the form dialog', async () => {
    await step(wd, 'channel-create', async () => {
      await openChannels()
      if (info.backend === 'stub') expect((await wd.findAll(CSS, '.card-wrap')).length).toBe(2)
      await clickContaining(wd, t('channel', 'newChannel'), { tag: 'button' })
      await waitForElement(wd, CSS, '[role="dialog"]')
      // The dialog's name field is a plain <input>; there is no type="text" attribute.
      await type(wd, CSS, '[role="dialog"] input', 'E2E Slack')
      await confirmDialog(wd, { danger: false })
      if (info.backend === 'stub') {
        // A recorded POST only proves the request landed; the refreshed card
        // list is painted afterwards. Wait for the visible result, then assert
        // the request was really made.
        await waitFor(async () => (await wd.findAll(CSS, '.card-wrap')).length === 3, 'the third channel card', info.timeoutMs)
        expect((await requests()).some((r) => r.method === 'POST' && r.path === '/api/channels')).toBe(true)
      } else {
        // A live server proves the save the same way: the dialog closes only
        // after the server accepted the record and the list re-read shows it.
        await waitForGone(wd, CSS, '[role="dialog"]', info.timeoutMs)
        await waitForText(wd, 'E2E Slack', info.timeoutMs)
      }
    })
  })

  it('cancelling the channel dialog sends nothing', async () => {
    await step(wd, 'channel-create-cancel', async () => {
      await openChannels()
      await clickContaining(wd, t('channel', 'newChannel'), { tag: 'button' })
      await waitForElement(wd, CSS, '[role="dialog"]')
      await cancelDialog(wd)
      if (info.backend === 'stub') {
        expect((await requests()).some((r) => r.method === 'POST' && r.path === '/api/channels')).toBe(false)
      }
    })
  })

  it.skipIf(!fixtures)('toggles a channel on and off through the switch', async () => {
    await step(wd, 'channel-switch', async () => {
      await openChannels()
      await waitForElement(wd, CSS, '.switch input[type="checkbox"]')
      // The visible control is a 40x22 box whose `::after` knob paints over its
      // centre, so a hit-tested WebDriver click is reported as intercepted. A
      // real DOM click on the input toggles it and fires the change handler.
      await wd.execute(`const el = document.querySelectorAll('.switch input[type="checkbox"]')[0]; el.scrollIntoView({ block: 'center' }); el.click();`)
      if (info.backend === 'stub') {
        await waitFor(async () => (await requests()).some((r) => r.method === 'PUT' && r.path.startsWith('/api/channels/')), 'channel update')
      }
    })
  })

  it.skipIf(!fixtures)('expands delivery receipts and retries a failed outbound one', async () => {
    await step(wd, 'delivery-retry', async () => {
      await openChannels()
      await clickContaining(wd, t('channel', 'deliveriesTitle'), { tag: 'button' })
      await waitForElement(wd, CSS, '.span-row')
      if (info.backend === 'stub') expect((await wd.findAll(CSS, '.span-row')).length).toBeGreaterThan(0)
      const retry = await tryFind(wd, CSS, `.btn.btn-ghost.btn-sm${ariaSelector(t('channel', 'deliveryRetry'))}`)
      if (retry) {
        await wd.click(retry)
        if (info.backend === 'stub') {
          await waitFor(async () => (await requests()).some((r) => r.method === 'POST' && r.path.includes('/deliveries/') && r.path.endsWith('/retry')), 'delivery retry')
        }
      }
    })
  })

  it('a non-retryable receipt reports a localised reason instead of failing silently', async () => {
    await step(wd, 'delivery-retry-409', async () => {
      if (!proxy.isStub) return
      await proxy.scenario('POST /api/channels/channel-1/deliveries/delivery-1/retry', 'server_error', { status: 409, code: 'delivery_not_retryable' })
      await openChannels()
      await clickContaining(wd, t('channel', 'deliveriesTitle'), { tag: 'button' })
      const retry = await waitForElement(wd, CSS, `.btn.btn-ghost.btn-sm${ariaSelector(t('channel', 'deliveryRetry'))}`)
      await wd.click(retry)
      await waitFor(async () => (await pageText(wd)).includes(errorMessage('delivery_not_retryable')), 'retry rejection')
      await proxy.scenario('POST /api/channels/channel-1/deliveries/delivery-1/retry', 'ok')
    })
  })

  it('deletes a channel after the user confirms the card action', async () => {
    await step(wd, 'channel-delete', async () => {
      if (!info.allowDestructive) return
      await openChannels()
      // The delete button lives inside the card's row, not as a direct child.
      const buttons = await wd.findAll(CSS, '.card-wrap .btn-icon.btn-sm')
      expect(buttons.length).toBeGreaterThan(0)
      await wd.click(buttons[buttons.length - 1])
      if (info.backend === 'stub') {
        await waitFor(async () => (await requests()).some((r) => r.method === 'DELETE' && r.path.startsWith('/api/channels/')), 'channel delete')
      }
    })
  })

  it('a failed channels request shows an inline error', async () => {
    await step(wd, 'channels-error', async () => {
      if (!proxy.isStub) return
      await proxy.scenario('/api/channels', 'server_error')
      await openChannels()
      await waitFor(async () => (await tryFind(wd, CSS, '.banner')) !== null || (await pageText(wd)).includes(errorMessage('internal_error')), 'channels error')
      await proxy.scenario('/api/channels', 'ok')
    })
  })
})
