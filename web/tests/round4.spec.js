// @vitest-environment jsdom
// The six surfaces the round-4 review found unwired, one describe each.
//
// api.js is mocked wholesale, so these cases are about the wiring itself: does
// the screen ask for the endpoint, does it render what came back, and does it
// say something useful when the answer is an error. Each case has both paths,
// because "renders the happy answer" alone is what let the orphans hide.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { nextTick } from 'vue'
import { flushPromises } from '@vue/test-utils'
import { mountWith } from './helpers/vue-utils.js'
import { setLang } from '../src/lib/use-copy.js'
import { useWorkbenchStore } from '../src/lib/workbench-store.js'

vi.mock('../src/lib/api.js')

import {
  listKnowledge, createResource, listResources, getConnectorActions, listConnectors,
  listTasks, listComputers, getComputer, deleteComputer, saveRouterPolicy, listRouterPolicies,
  routerStats, listRouterTriggers, listRouterTickets, listSchedules,
  getRouterTrigger, getRouterTicket, dropRouterSubscription, getThread, subscribeThreadEvents,
  subscribeRouterEvents, postThreadMessage, getWorkspace,
} from '../src/lib/api.js'
import { errorMessage } from '../src/lib/errors.js'
import KnowledgeView from '../src/views/KnowledgeView.vue'
import OrgView from '../src/views/OrgView.vue'
import ConnectorsView from '../src/views/ConnectorsView.vue'
import ComputersView from '../src/views/ComputersView.vue'
import SchedulesView from '../src/views/SchedulesView.vue'
import ThreadView from '../src/views/ThreadView.vue'

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({}) }))
  window.localStorage.clear()
  listKnowledge.mockResolvedValue([])
  listResources.mockResolvedValue({ resources: [] })
  listConnectors.mockResolvedValue([])
  listTasks.mockResolvedValue({ tasks: [] })
  listComputers.mockResolvedValue([])
  listSchedules.mockResolvedValue({ schedules: [] })
  routerStats.mockResolvedValue({})
  listRouterTriggers.mockResolvedValue({ triggers: [] })
  listRouterTickets.mockResolvedValue({ tickets: [] })
  listRouterPolicies.mockResolvedValue({ policies: [] })
  getWorkspace.mockResolvedValue({ agents: [] })
  getThread.mockResolvedValue({ thread: { ID: '1', Title: 't' }, messages: [] })
  subscribeThreadEvents.mockReturnValue({ close: vi.fn() })
  subscribeRouterEvents.mockReturnValue({ close: vi.fn() })
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.clearAllMocks()
  document.body.innerHTML = ''
  setLang('en')
})

describe('KnowledgeView', () => {
  it('renders the chunks the agent can quote', async () => {
    listKnowledge.mockResolvedValue([
      { id: 'k1', agentId: 'agent-1', chunkText: 'the refund window is 30 days', sourceRef: 'policy.md' },
    ])
    const { wrapper } = mountWith(KnowledgeView)
    await flushPromises()

    expect(listKnowledge).toHaveBeenCalled()
    expect(wrapper.text()).toContain('the refund window is 30 days')
    expect(wrapper.text()).toContain('policy.md')
  })

  it('passes the agent filter through on reload', async () => {
    const { wrapper } = mountWith(KnowledgeView)
    await flushPromises()
    await wrapper.find('input[type="text"]').setValue('agent-9')
    await wrapper.findAll('button').find((b) => b.text() === 'Refresh').trigger('click')
    // The reload is dispatched by the click handler, so wait for the call
    // instead of assuming one macrotask was enough. The window travels with it.
    await vi.waitFor(() => expect(listKnowledge).toHaveBeenLastCalledWith('agent-9', { limit: 10, offset: 0 }))
  })

  it('reads one window and states the total the server reported', async () => {
    listKnowledge.mockResolvedValue({ chunks: [{ id: 'k1', chunkText: 'first page' }], total: 42, limit: 10, offset: 0 })
    const { wrapper } = mountWith(KnowledgeView)
    await flushPromises()

    // The corpus is paged server-side; the screen holds one window only.
    expect(listKnowledge).toHaveBeenCalledWith('', { limit: 10, offset: 0 })
    expect(wrapper.find('.pager-range').text()).toBe('1–1 of 42')
    // The chip counts the whole filtered set, not the page.
    expect(wrapper.findAll('.chip').at(0).text()).toBe('42')
  })

  it('pages forward and back and restarts at the first page on a bigger window', async () => {
    listKnowledge.mockResolvedValue({ chunks: [{ id: 'k1', chunkText: 'window' }], total: 42 })
    const { wrapper } = mountWith(KnowledgeView)
    await flushPromises()
    const button = (label) => wrapper.findAll('button').find((b) => b.text() === label)

    await button('Next').trigger('click')
    await flushPromises()
    expect(listKnowledge).toHaveBeenLastCalledWith('', { limit: 10, offset: 10 })
    expect(wrapper.find('.pager-range').text()).toBe('11–11 of 42')

    await button('Previous').trigger('click')
    await flushPromises()
    expect(listKnowledge).toHaveBeenLastCalledWith('', { limit: 10, offset: 0 })

    // The size change is a new window, so it starts at its first page.
    await button('Next').trigger('click')
    await flushPromises()
    await wrapper.find('.pager-size select').setValue('25')
    await flushPromises()
    expect(listKnowledge).toHaveBeenLastCalledWith('', { limit: 25, offset: 0 })
  })

  it('refuses to step off either end of the window', async () => {
    listKnowledge.mockResolvedValue({ chunks: [], total: 0 })
    const { wrapper } = mountWith(KnowledgeView)
    await flushPromises()
    const calls = listKnowledge.mock.calls.length

    // Both guards are also reachable when the buttons behind them are absent.
    wrapper.vm.prevPage()
    wrapper.vm.nextPage()
    await flushPromises()
    expect(listKnowledge.mock.calls.length).toBe(calls)
  })

  it('states 0–0 when the window is empty and keeps the pager for the corpus', async () => {
    listKnowledge.mockResolvedValue({ chunks: [], total: 3 })
    const { wrapper } = mountWith(KnowledgeView)
    await flushPromises()

    // A window past the end is an empty page, not an empty corpus.
    expect(wrapper.find('.pager-range').text()).toBe('0–0 of 3')
    expect(wrapper.text()).toContain('No knowledge chunks yet.')
  })

  it('says the feature is off instead of showing an empty list', async () => {
    listKnowledge.mockRejectedValue(Object.assign(new Error('off'), { code: 'feature_unavailable' }))
    const { wrapper } = mountWith(KnowledgeView)
    await flushPromises()
    expect(wrapper.text()).toContain('switched off')
  })

  it('shows the failure for any other error', async () => {
    listKnowledge.mockRejectedValue(new Error('boom'))
    const { wrapper } = mountWith(KnowledgeView)
    await flushPromises()
    expect(wrapper.text()).toContain('boom')
  })

  it('reloads the failed window when the retry action is pressed', async () => {
    listKnowledge
      .mockRejectedValueOnce(Object.assign(new Error('down'), { code: 'internal_error' }))
      .mockResolvedValueOnce({
        chunks: [{ id: 'k1', agentId: 'agent-1', chunkText: 'recovered chunk', sourceRef: 'policy.md' }],
        total: 1,
      })
    const { wrapper } = mountWith(KnowledgeView)
    await flushPromises()

    expect(wrapper.text()).toContain(errorMessage('internal_error'))
    expect(wrapper.findAll('article.card')).toHaveLength(0)
    const retry = wrapper.findAll('button').find((b) => b.text() === 'Try again')
    expect(retry).toBeTruthy()
    await retry.trigger('click')
    await flushPromises()

    expect(listKnowledge).toHaveBeenCalledTimes(2)
    expect(wrapper.text()).not.toContain(errorMessage('internal_error'))
    expect(wrapper.text()).toContain('recovered chunk')
    expect(wrapper.findAll('article.card')).toHaveLength(1)
  })
})

describe('OrgView resource form', () => {
  it('registers a resource and reloads the chart', async () => {
    createResource.mockResolvedValue({ id: 'res-new' })
    const { wrapper } = mountWith(OrgView)
    await flushPromises()

    // Text inputs are name / version / endpoint, in that order.
    const name = wrapper.findAll('input[type="text"]').at(0)
    await name.setValue('my-agent')
    await wrapper.findAll('button').find((b) => b.text() === 'Create').trigger('click')
    await flushPromises()

    expect(createResource).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'agent', name: 'my-agent' }),
    )
    expect(wrapper.text()).toContain('res-new')
    // The chart is re-read after a create, so the new card appears without a
    // reload. Two reads make one "load the screen": the catalogue page, then the
    // unwindowed skill manuals; mount did the same pair.
    expect(listResources).toHaveBeenCalledTimes(4)
    expect(listResources).toHaveBeenLastCalledWith('skill', { limit: 0 })
  })

  it('keeps the form open and prints why the registration failed', async () => {
    createResource.mockRejectedValue(new Error('name taken'))
    const { wrapper } = mountWith(OrgView)
    await flushPromises()

    await wrapper.findAll('input[type="text"]').at(0).setValue('dup')
    await wrapper.findAll('button').find((b) => b.text() === 'Create').trigger('click')
    await flushPromises()

    expect(wrapper.text()).toContain('name taken')
    expect(wrapper.find('input[type="text"]').element.value).toBe('dup')
  })

  it('keeps the catalogue when the skill-only read fails', async () => {
    listResources.mockImplementation((kind) => kind === 'skill'
      ? Promise.reject(new Error('skills unavailable'))
      : Promise.resolve({ resources: [{ id: 'r1', kind: 'agent', name: 'planner' }] }))
    const { wrapper } = mountWith(OrgView)
    await flushPromises()

    expect(wrapper.text()).toContain('planner')
    expect(wrapper.text()).toContain('No skill manuals are registered.')
  })

  it('drops skill rows another server returned under the wrong kind', async () => {
    listResources.mockImplementation((kind) => kind === 'skill'
      ? Promise.resolve({ resources: [{ id: 'x1', kind: 'agent', name: 'not-a-skill' }] })
      : Promise.resolve({ resources: [] }))
    const { wrapper } = mountWith(OrgView)
    await flushPromises()

    expect(listResources).toHaveBeenLastCalledWith('skill', { limit: 0 })
    expect(wrapper.text()).toContain('No skill manuals are registered.')
    expect(wrapper.text()).not.toContain('not-a-skill')
  })
})

describe('ConnectorsView actions', () => {
  // Seeded through the store's own refresh (listConnectors) rather than by
  // poking state, so the case also proves the screen reads what the store holds.
  function mountWithConnector() {
    listConnectors.mockResolvedValue([{ id: 'mcp-1', name: 'files', policy: 'ask' }])
    return mountWith(ConnectorsView)
  }

  it('lists the declared actions of one connector on demand', async () => {
    getConnectorActions.mockResolvedValue({
      id: 'mcp-1', policy: 'ask', actions: [{ name: 'invoke', description: 'Invoke the connector' }],
    })
    const { wrapper } = mountWithConnector()
    await flushPromises()

    await wrapper.findAll('button').find((b) => b.text() === 'Declared actions').trigger('click')
    await flushPromises()

    expect(getConnectorActions).toHaveBeenCalledWith('mcp-1')
    expect(wrapper.text()).toContain('invoke')
    expect(wrapper.text()).toContain('Invoke the connector')
  })

  it('prints the error rather than an empty capability list', async () => {
    getConnectorActions.mockRejectedValue(new Error('connector gone'))
    const { wrapper } = mountWithConnector()
    await flushPromises()

    await wrapper.findAll('button').find((b) => b.text() === 'Declared actions').trigger('click')
    await flushPromises()

    expect(wrapper.text()).toContain('connector gone')
  })

  it('collapses on a second click without refetching', async () => {
    getConnectorActions.mockResolvedValue({ id: 'mcp-1', actions: [{ name: 'invoke' }] })
    const { wrapper } = mountWithConnector()
    await flushPromises()

    const button = wrapper.findAll('button').find((b) => b.text() === 'Declared actions')
    await button.trigger('click')
    await flushPromises()
    expect(wrapper.find('.trigger-row').exists()).toBe(true)

    await button.trigger('click')
    await flushPromises()
    // The list is static until the resource is re-registered, so collapsing must
    // not spend another request.
    expect(getConnectorActions).toHaveBeenCalledTimes(1)
  })
})

describe('ComputersView cards', () => {
  it('lists agent computers and deletes one after re-reading it', async () => {
    listComputers.mockResolvedValue([
      { id: 'comp-1', kind: 'shell', status: 'idle', agentId: 'agent-1', lastAction: 'attached' },
    ])
    getComputer.mockResolvedValue({ id: 'comp-1', kind: 'shell', status: 'idle', agentId: 'agent-1' })
    deleteComputer.mockResolvedValue({})
    const { wrapper } = mountWith(ComputersView)
    await flushPromises()

    expect(wrapper.text()).toContain('agent-1')

    await wrapper.findAll('button').find((b) => b.text() === 'Delete computer').trigger('click')
    await flushPromises()
    expect(getComputer).toHaveBeenCalledWith('comp-1')

    // The confirm button and the card button share a label; the dialog's is last.
    const confirm = wrapper.findAll('button').filter((b) => b.text() === 'Delete computer').at(-1)
    await confirm.trigger('click')
    await flushPromises()

    expect(deleteComputer).toHaveBeenCalledWith('comp-1')
    // Deleting reloads the list, so the card disappears without a refresh.
    expect(listComputers).toHaveBeenCalledTimes(2)
  })

  it('toggles the UI-only takeover switch without calling the server (F11.4)', async () => {
    listComputers.mockResolvedValue([
      { id: 'comp-4', kind: 'browser', status: 'active', agentId: 'a4' },
    ])
    const { wrapper } = mountWith(ComputersView)
    await flushPromises()

    const takeover = () => wrapper.findAll('button').find((b) => /take over|release/i.test(b.text()))
    await takeover().trigger('click')
    expect(wrapper.text()).toContain('You have control')
    expect(wrapper.text()).toContain('UI only')
    expect(takeover().text()).toBe('Release')
    // The state lives on this screen: no endpoint is involved yet.
    expect(getComputer).not.toHaveBeenCalled()
    expect(deleteComputer).not.toHaveBeenCalled()

    await takeover().trigger('click')
    expect(wrapper.text()).not.toContain('You have control')
    expect(takeover().text()).toBe('Take over')
  })

  it('treats a computer the server cannot see as already gone', async () => {
    // The delete answers 404 for a card nobody holds, so the card goes away and
    // the operator is not told that a deletion they already achieved failed.
    listComputers
      .mockResolvedValueOnce([{ id: 'comp-3', kind: 'shell', status: 'idle', agentId: 'a3' }])
      .mockResolvedValueOnce([])
    getComputer.mockResolvedValue({ id: 'comp-3', kind: 'shell', status: 'idle', agentId: 'a3' })
    deleteComputer.mockRejectedValue(Object.assign(new Error('gone'), { code: 'computer_not_found' }))
    const { wrapper } = mountWith(ComputersView)
    await flushPromises()

    await wrapper.findAll('button').find((b) => b.text() === 'Delete computer').trigger('click')
    await flushPromises()
    const confirm = wrapper.findAll('button').filter((b) => b.text() === 'Delete computer').at(-1)
    await confirm.trigger('click')
    await flushPromises()

    expect(listComputers).toHaveBeenCalledTimes(2)
    expect(wrapper.text()).not.toContain('a3')
    expect(wrapper.text()).not.toContain(errorMessage('computer_not_found'))
  })

  it('keeps the card and reports a refused delete', async () => {
    listComputers.mockResolvedValue([{ id: 'comp-2', kind: 'shell', status: 'idle', agentId: 'a2' }])
    getComputer.mockResolvedValue({ id: 'comp-2', kind: 'shell', status: 'idle', agentId: 'a2' })
    deleteComputer.mockRejectedValue(new Error('lease stuck'))
    const { wrapper } = mountWith(ComputersView)
    await flushPromises()

    await wrapper.findAll('button').find((b) => b.text() === 'Delete computer').trigger('click')
    await flushPromises()
    const confirm = wrapper.findAll('button').filter((b) => b.text() === 'Delete computer').at(-1)
    await confirm.trigger('click')
    await flushPromises()

    expect(wrapper.text()).toContain('lease stuck')
  })

  it('says the card list is switched off rather than empty', async () => {
    listComputers.mockRejectedValue(Object.assign(new Error('off'), { code: 'feature_unavailable' }))
    const { wrapper } = mountWith(ComputersView)
    await flushPromises()
    expect(wrapper.text()).toContain('switched off')
  })

  it('reports a card list failure', async () => {
    listComputers.mockRejectedValue(new Error('cards unavailable'))
    const { wrapper } = mountWith(ComputersView)
    await flushPromises()
    expect(wrapper.text()).toContain('cards unavailable')
  })

  it('refuses to open the confirm when the card cannot be re-read', async () => {
    listComputers.mockResolvedValue([{ id: 'comp-3', kind: 'shell', status: 'idle' }])
    getComputer.mockRejectedValue(new Error('card gone'))
    const { wrapper } = mountWith(ComputersView)
    await flushPromises()

    await wrapper.findAll('button').find((b) => b.text() === 'Delete computer').trigger('click')
    await flushPromises()

    expect(wrapper.text()).toContain('card gone')
    expect(deleteComputer).not.toHaveBeenCalled()
  })
})

describe('SchedulesView intake policies', () => {
  it('saves a policy through the source-named endpoint', async () => {
    listRouterPolicies.mockResolvedValue({
      policies: [{ source: 'slack', mode: 'off', allow: ['@ops'], keywords: ['refund'], resource: 'agent-1' }],
    })
    saveRouterPolicy.mockResolvedValue({})
    const { wrapper } = mountWith(SchedulesView)
    await flushPromises()

    expect(wrapper.text()).toContain('slack')
    expect(wrapper.text()).toContain('@ops')

    await wrapper.find('select').setValue('candidate')
    await flushPromises()

    // The source travels in the path; the body carries only the editable half.
    expect(saveRouterPolicy).toHaveBeenCalledWith('slack', expect.objectContaining({ mode: 'candidate' }))
  })

  it('expands a trigger into its body and verdict', async () => {
    listRouterTriggers.mockResolvedValue({
      triggers: [{ id: 'trg-1', source: 'slack', disposition: 'routed', at: '2026-11-01T10:00:00Z' }],
    })
    getRouterTrigger.mockResolvedValue({ id: 'trg-1', body: 'please refund order 42', source: 'slack', disposition: 'routed' })
    const { wrapper } = mountWith(SchedulesView)
    await flushPromises()

    await wrapper.find('.trigger-row-click').trigger('click')
    await flushPromises()

    expect(getRouterTrigger).toHaveBeenCalledWith('trg-1')
    expect(wrapper.text()).toContain('please refund order 42')

    // Clicking the same row again folds it away instead of fetching it twice.
    await wrapper.find('.trigger-row-click').trigger('click')
    await flushPromises()
    expect(wrapper.text()).not.toContain('please refund order 42')
    expect(getRouterTrigger).toHaveBeenCalledTimes(1)
  })

  it('reports a refused policy save', async () => {
    listRouterPolicies.mockResolvedValue({ policies: [{ source: 'slack', mode: 'off' }] })
    saveRouterPolicy.mockRejectedValue(new Error('policy rejected'))
    const { wrapper } = mountWith(SchedulesView)
    await flushPromises()

    await wrapper.find('select').setValue('candidate')
    await flushPromises()

    expect(wrapper.text()).toContain('policy rejected')
  })

  it('reports a trigger whose detail cannot be read', async () => {
    listRouterTriggers.mockResolvedValue({ triggers: [{ id: 'trg-2', source: 'slack' }] })
    getRouterTrigger.mockRejectedValue(new Error('trigger evicted'))
    const { wrapper } = mountWith(SchedulesView)
    await flushPromises()

    await wrapper.find('.trigger-row-click').trigger('click')
    await flushPromises()

    expect(wrapper.text()).toContain('trigger evicted')
  })

  // A goal's run history needs the whole chain: the goal, the trigger it produced
  // and the ticket that trigger opened.
  function seedGoal() {
    listSchedules.mockResolvedValue({
      schedules: [{ id: 's1', goal: 'refund triage', cronExpr: '0 * * * *', enabled: true }],
    })
    listRouterTriggers.mockResolvedValue({ triggers: [{ id: 'trg-1', source: 'cron', sourceId: 's1' }] })
    listRouterTickets.mockResolvedValue({ tickets: [{ id: 'tk-1', originTriggerId: 'trg-1', state: 'completed' }] })
  }

  it('opens a ticket from the run history and collapses it again', async () => {
    seedGoal()
    getRouterTicket.mockResolvedValue({ id: 'tk-1', state: 'completed' })
    const { wrapper } = mountWith(SchedulesView)
    await flushPromises()

    await wrapper.find('.schedule-row').trigger('click')
    await flushPromises()
    await wrapper.find('.timeline-node').trigger('click')
    await flushPromises()
    expect(getRouterTicket).toHaveBeenCalledWith('tk-1')
    expect(wrapper.text()).toContain('tk-1')

    await wrapper.find('.timeline-node').trigger('click')
    await flushPromises()
    // Collapsing is local: the detail is dropped, not re-fetched.
    expect(getRouterTicket).toHaveBeenCalledTimes(1)
  })

  it('reports a ticket whose detail cannot be read', async () => {
    seedGoal()
    getRouterTicket.mockRejectedValue(new Error('ticket evicted'))
    const { wrapper } = mountWith(SchedulesView)
    await flushPromises()

    await wrapper.find('.schedule-row').trigger('click')
    await flushPromises()
    await wrapper.find('.timeline-node').trigger('click')
    await flushPromises()

    expect(wrapper.text()).toContain('ticket evicted')
  })

  it('reloads on a live frame instead of waiting for the next poll', async () => {
    let handler = null
    subscribeRouterEvents.mockImplementation((since, h) => {
      handler = h
      return { close: vi.fn() }
    })
    // jsdom has no EventSource; the screen only opens the stream when the browser
    // can actually carry one, so the case has to provide the constructor.
    vi.stubGlobal('EventSource', function EventSource() {})

    const { wrapper } = mountWith(SchedulesView)
    await flushPromises()
    expect(handler).not.toBeNull()

    const before = listRouterTriggers.mock.calls.length
    handler.event()
    handler.event() // one beat emits several frames; they must collapse into one reload
    await new Promise((resolve) => setTimeout(resolve, 900))
    await flushPromises()

    expect(listRouterTriggers.mock.calls.length).toBe(before + 1)
    wrapper.unmount()
  })
})

describe('ThreadView mention picker and unsubscribe', () => {
  function mountWithThread() {
    getThread.mockResolvedValue({
      thread: { ID: '1', Title: 't' },
      messages: [
        // The server stores the resource id as the author id, so a mention can be
        // turned back into the id the delegation endpoint expects.
        { ID: 'm1', AuthorType: 'agent', AuthorID: 'scout', AuthorName: 'scout', Body: 'on it' },
        { ID: 'm2', AuthorType: 'agent', AuthorID: 'scribe', AuthorName: 'scribe', Body: 'noted' },
        { ID: 'm3', AuthorType: 'user', AuthorName: 'me', Body: 'hi' },
      ],
    })
    // Both speakers are also approved, visible agents in the workspace
    // catalogue. Thread history alone no longer makes an agent addressable.
    const agents = [
      { id: 'scout', name: 'scout', display_name: 'scout' },
      { id: 'scribe', name: 'scribe', display_name: 'scribe' },
    ]
    getWorkspace.mockResolvedValue({ agents })
    const mounted = mountWith(ThreadView, { props: { id: '1' } })
    useWorkbenchStore(mounted.pinia).agents = agents
    return mounted
  }

  it('offers the names that have spoken in this thread', async () => {
    const { wrapper } = mountWithThread()
    await flushPromises()

    // "sco" rather than "sc": both scout and scribe spoke here, and the picker
    // matches on substring, so a shorter prefix would legitimately show two.
    await wrapper.find('textarea').setValue('ask @sco')
    await nextTick()

    const items = wrapper.findAll('.mention-item')
    expect(items).toHaveLength(1)
    expect(items[0].text()).toContain('scout')
  })

  it('completes the handle instead of leaving a half token', async () => {
    const { wrapper } = mountWithThread()
    await flushPromises()

    await wrapper.find('textarea').setValue('ask @sco')
    await nextTick()
    await wrapper.find('.mention-item').trigger('click')
    await nextTick()

    expect(wrapper.find('textarea').element.value).toBe('ask @scout ')
  })

  it('offers workspace agents when the thread has no speakers yet', async () => {
    const { wrapper, pinia } = mountWith(ThreadView, { props: { id: '1' } })
    useWorkbenchStore(pinia).agents = [
      { id: 'agent-1', name: 'scout', display_name: 'Scout' },
    ]
    await flushPromises()

    await wrapper.find('textarea').setValue('hey @')
    await nextTick()

    const items = wrapper.findAll('.mention-item')
    expect(items).toHaveLength(1)
    expect(items[0].text()).toContain('Scout')
  })

  it('says so only when the workspace has no agents at all', async () => {
    const { wrapper } = mountWith(ThreadView, { props: { id: '1' } })
    await flushPromises()

    await wrapper.find('textarea').setValue('hey @')
    await nextTick()

    // The empty picker now means "no agents anywhere", not "nobody spoke here".
    expect(wrapper.find('.mention-pop').text()).toContain('No agents yet')
  })

  it('arms the first agent row as soon as the token opens', async () => {
    const { wrapper } = mountWithThread()
    await flushPromises()

    const composer = wrapper.find('textarea')
    await composer.setValue('ask @s')
    await nextTick()

    const items = wrapper.findAll('.mention-item')
    expect(items.length).toBeGreaterThan(1)
    expect(items[0].classes()).toContain('is-active')
    expect(items[0].attributes('aria-selected')).toBe('true')
    expect(items[1].attributes('aria-selected')).toBe('false')
    expect(items[1].classes()).not.toContain('is-active')
    // The textarea owns the listbox, so a screen reader follows the armed row.
    expect(composer.attributes('aria-controls')).toBe('mention-listbox')
    expect(composer.attributes('aria-expanded')).toBe('true')
    expect(composer.attributes('aria-activedescendant')).toBe('mention-option-0')
  })

  it('walks the rows with the arrow keys and wraps at both ends', async () => {
    const { wrapper } = mountWithThread()
    await flushPromises()

    const composer = wrapper.find('textarea')
    await composer.setValue('ask @s')
    await nextTick()
    const armed = () => wrapper.findAll('.mention-item').find((b) => b.classes().includes('is-active'))
    const first = armed().text()

    // Two agents spoke here, so one step down lands on the second row.
    await composer.trigger('keydown', { key: 'ArrowDown' })
    await nextTick()
    expect(armed().text()).not.toBe(first)

    // Wrapping forward returns to the first row, and one step up goes back down.
    await composer.trigger('keydown', { key: 'ArrowDown' })
    await nextTick()
    expect(armed().text()).toBe(first)
    await composer.trigger('keydown', { key: 'ArrowUp' })
    await nextTick()
    expect(armed().text()).not.toBe(first)
  })

  it('completes the armed agent with Enter instead of sending the message', async () => {
    const { wrapper } = mountWithThread()
    await flushPromises()

    const composer = wrapper.find('textarea')
    await composer.setValue('ask @s')
    await nextTick()
    await composer.trigger('keydown', { key: 'ArrowDown' })
    await composer.trigger('keydown', { key: 'Enter' })
    await nextTick()

    expect(composer.element.value).toBe('ask @scribe ')
    expect(postThreadMessage).not.toHaveBeenCalled()
    // The token is complete, so the picker closes on its own.
    expect(wrapper.find('.mention-pop').exists()).toBe(false)
  })

  it('completes the armed agent with Tab as well', async () => {
    const { wrapper } = mountWithThread()
    await flushPromises()

    const composer = wrapper.find('textarea')
    await composer.setValue('ask @sco')
    await nextTick()
    await composer.trigger('keydown', { key: 'Tab' })
    await nextTick()

    expect(composer.element.value).toBe('ask @scout ')
  })

  it('dismisses the picker with Escape and keeps the draft', async () => {
    const { wrapper } = mountWithThread()
    await flushPromises()

    const composer = wrapper.find('textarea')
    await composer.setValue('ask @s')
    await nextTick()
    await composer.trigger('keydown', { key: 'Escape' })
    await nextTick()

    expect(wrapper.find('.mention-pop').exists()).toBe(false)
    expect(composer.element.value).toBe('ask @s')
    // Typing again is a new query, so the picker comes back.
    await composer.setValue('ask @sc')
    await nextTick()
    expect(wrapper.find('.mention-pop').exists()).toBe(true)
  })

  it('keeps the picker closed when no agent matches the token', async () => {
    const { wrapper, pinia } = mountWith(ThreadView, { props: { id: '1' } })
    useWorkbenchStore(pinia).agents = [{ id: 'agent-1', name: 'scout' }]
    await flushPromises()

    await wrapper.find('textarea').setValue('hey @zzz')
    await nextTick()

    expect(wrapper.find('.mention-pop').exists()).toBe(false)
    expect(wrapper.find('textarea').attributes('aria-expanded')).toBe('false')
  })

  it('leaves keys the picker does not own to the composer', async () => {
    const { wrapper } = mountWithThread()
    await flushPromises()

    const composer = wrapper.find('textarea')
    await composer.setValue('ask @s')
    await nextTick()
    await composer.trigger('keydown', { key: 'a' })
    await flushPromises()

    expect(composer.element.value).toBe('ask @s')
    expect(postThreadMessage).not.toHaveBeenCalled()
  })

  it('still sends when the popover only says the workspace has no agent', async () => {
    getWorkspace.mockResolvedValue({ agents: [] })
    const { wrapper } = mountWith(ThreadView, { props: { id: '1' } })
    await flushPromises()

    const composer = wrapper.find('textarea')
    await composer.setValue('hey @')
    await nextTick()
    // It lists nothing, so Enter cannot complete anything and must send.
    expect(wrapper.find('.mention-item').exists()).toBe(false)
    await composer.trigger('keydown', { key: 'Enter' })
    await flushPromises()

    expect(postThreadMessage).toHaveBeenCalledWith('1', 'hey @', [])
  })

  it('sends on a bare Enter once no token is being typed', async () => {
    const { wrapper } = mountWithThread()
    await flushPromises()

    const composer = wrapper.find('textarea')
    await composer.setValue('hello')
    await composer.trigger('keydown', { key: 'Enter' })
    await flushPromises()

    // No mention in the body, so the turn goes to the latest speaker here.
    expect(postThreadMessage).toHaveBeenCalledWith('1', 'hello', ['scribe'])
  })

  it('leaves Shift/Ctrl/Meta/Alt+Enter to the textarea newline', async () => {
    const { wrapper } = mountWithThread()
    await flushPromises()

    const composer = wrapper.find('textarea')
    await composer.setValue('line one')
    for (const modifier of ['shiftKey', 'ctrlKey', 'metaKey', 'altKey']) {
      await composer.trigger('keydown', { key: 'Enter', [modifier]: true })
    }
    await flushPromises()

    expect(postThreadMessage).not.toHaveBeenCalled()
    expect(composer.element.value).toBe('line one')
  })

  it('drops the armed row when the workspace shrinks under it', async () => {
    const { wrapper, pinia } = mountWith(ThreadView, { props: { id: '1' } })
    const store = useWorkbenchStore(pinia)
    store.agents = [{ id: 'agent-1', name: 'scout' }, { id: 'agent-2', name: 'scribe' }]
    await flushPromises()

    const composer = wrapper.find('textarea')
    await composer.setValue('hey @s')
    await nextTick()
    await composer.trigger('keydown', { key: 'ArrowDown' })
    await nextTick()

    // A workspace poll can replace the list mid-typing; the cursor now points past it.
    store.agents = [{ id: 'agent-1', name: 'scout' }]
    await nextTick()
    await composer.trigger('keydown', { key: 'Enter' })
    await nextTick()

    expect(composer.element.value).toBe('hey @s')
    expect(postThreadMessage).not.toHaveBeenCalled()
  })

  it('unsubscribes the thread from the router', async () => {
    dropRouterSubscription.mockResolvedValue({})
    const { wrapper } = mountWithThread()
    await flushPromises()

    await wrapper.findAll('button').find((b) => b.text() === 'Stop delegating').trigger('click')
    await flushPromises()

    expect(dropRouterSubscription).toHaveBeenCalledWith('1')
    // The button goes away once the thread is unsubscribed.
    expect(wrapper.findAll('button').find((b) => b.text() === 'Stop delegating')).toBeUndefined()
  })

  it('treats "no subscription" as done rather than as an error', async () => {
    dropRouterSubscription.mockRejectedValue(Object.assign(new Error('none'), { code: 'not_found' }))
    const { wrapper } = mountWithThread()
    await flushPromises()

    await wrapper.findAll('button').find((b) => b.text() === 'Stop delegating').trigger('click')
    await flushPromises()

    expect(wrapper.text()).not.toContain('none')
    expect(wrapper.findAll('button').find((b) => b.text() === 'Stop delegating')).toBeUndefined()
  })

  it.each(['feature_unavailable', 'ticket_not_found'])('treats %s while unsubscribing as already done', async (code) => {
    dropRouterSubscription.mockRejectedValue(Object.assign(new Error('none'), { code }))
    const { wrapper } = mountWithThread()
    await flushPromises()

    await wrapper.findAll('button').find((b) => b.text() === 'Stop delegating').trigger('click')
    await flushPromises()

    expect(wrapper.findAll('button').find((b) => b.text() === 'Stop delegating')).toBeUndefined()
    expect(wrapper.text()).not.toContain(errorMessage(code))
  })

  it('prints a real unsubscribe failure instead of pretending it worked', async () => {
    dropRouterSubscription.mockRejectedValue(new Error('router down'))
    const { wrapper } = mountWithThread()
    await flushPromises()

    await wrapper.findAll('button').find((b) => b.text() === 'Stop delegating').trigger('click')
    await flushPromises()

    expect(wrapper.text()).toContain('router down')
  })
})
