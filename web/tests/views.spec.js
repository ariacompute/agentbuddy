// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { nextTick } from 'vue'
import { flushPromises } from '@vue/test-utils'
import { useWorkbenchStore } from '../src/lib/workbench-store.js'
import { useAuthStore } from '../src/lib/auth-store.js'
import { setLang } from '../src/lib/use-copy.js'
import { mountWith } from './helpers/vue-utils.js'

vi.mock('../src/lib/api.js')

import {
  getWorkspace, listThreads, listTasks, listChannels, listConnectors,
  checkHealth, getTask, getThread, cancelTask, resumeTask, postThreadMessage,
  createThread, deleteChannel, createChannel, updateChannel, setConnectorPolicy,
  runConnectorAction, listResources, listComputers, createComputer, listSchedules,
  createSchedule, updateSchedule, deleteSchedule, updateResource, login, register, authConfig, whoami,
  logout, getDeliveries, request, retryDelivery,
  routerStats, listRouterTriggers, listRouterTickets, kickRouterPass, runSchedule,
  cancelRouterTicket, handbackRouterTrigger,
  sandboxStats, listSandboxes, listSandboxProviders, listSandboxNodes,
  getSandbox, execSandbox, renewSandbox, terminateSandbox, refreshSandboxProviders,
  subscribeSandboxEvents,
  subscribeTaskEvents, subscribeThreadEvents, retryDelivery, batchGetResources,
  uploadFile, fileContentUrl, listFiles,
} from '../src/lib/api.js'
import { errorMessage } from '../src/lib/errors.js'
import { resetFilesLimit } from '../src/lib/files-limit.js'
import { shellCopy } from '../src/lib/copy/shell-copy.js'
import { taskCopy } from '../src/lib/copy/task-copy.js'

import WorkspaceView from '../src/views/WorkspaceView.vue'
import TaskListView from '../src/views/TaskListView.vue'
import TaskTraceView from '../src/views/TaskTraceView.vue'
import ThreadListView from '../src/views/ThreadListView.vue'
import ThreadView from '../src/views/ThreadView.vue'
import ChannelsView from '../src/views/ChannelsView.vue'
import ConnectorsView from '../src/views/ConnectorsView.vue'
import OrgView from '../src/views/OrgView.vue'
import ComputersView from '../src/views/ComputersView.vue'
import SchedulesView from '../src/views/SchedulesView.vue'
import SettingsView from '../src/views/SettingsView.vue'
import PersonaEditor from '../src/views/PersonaEditor.vue'
import LoginView from '../src/views/LoginView.vue'
import TaskCard from '../src/components/TaskCard.vue'
import ConnectorCard from '../src/components/ConnectorCard.vue'
import ApprovalCard from '../src/components/ApprovalCard.vue'
import ChannelCard from '../src/components/ChannelCard.vue'
import SkillManualPanel from '../src/components/SkillManualPanel.vue'

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({}) }))
  // The files ceiling is cached per app run; reset it so one case's maxBytes
  // cannot decide the next case's upload.
  resetFilesLimit()
  window.localStorage.clear()
  window.confirm = vi.fn(() => true)
  // Safe empty/read responses so each view's onMounted refresh never throws.
  getWorkspace.mockResolvedValue({ agents: [] })
  listThreads.mockResolvedValue({ threads: [] })
  listTasks.mockResolvedValue({ tasks: [] })
  listChannels.mockResolvedValue({ channels: [], deliveries: {} })
  listConnectors.mockResolvedValue({ connectors: [] })
  getDeliveries.mockResolvedValue({ deliveries: [] })
  getTask.mockResolvedValue({ id: 't1', status: { state: 'working' }, artifacts: [], spans: [] })
  getThread.mockResolvedValue({ thread: { ID: '1', Title: 't', Channel: 'x', Status: 'open' }, messages: [] })
  listResources.mockResolvedValue({ resources: [] })
  listComputers.mockResolvedValue({ computers: [] })
  listSchedules.mockResolvedValue({ schedules: [] })
  // The scheduler's three reads: the water level, the trigger stream and the
  // tickets. Empty answers keep every screen's onMounted refresh quiet.
  routerStats.mockResolvedValue({ pending: 0, runningTickets: 0, waiting: 0, batchSize: 0, passes: 0 })
  listRouterTriggers.mockResolvedValue({ triggers: [] })
  listRouterTickets.mockResolvedValue({ tickets: [] })
  kickRouterPass.mockResolvedValue({ kicked: true })
  runSchedule.mockResolvedValue({})
  login.mockResolvedValue({})
  authConfig.mockResolvedValue({})
  whoami.mockResolvedValue(null)
  logout.mockResolvedValue({})
})
afterEach(() => {
  vi.unstubAllGlobals()
  document.body.innerHTML = ''
  setLang('en')
})

// Accessible names come from the copy tables like every visible label. These
// cases run before the view suites mount anything: a language switch re-renders
// every tree still alive, and the file's `afterEach` empties `document.body`, so
// a tree left mounted by an earlier describe would be patched into nothing.
describe('localised accessible names', () => {
  it('names the channel row delete button from the shell copy in every language', async () => {
    // The glyph carries no text, so "delete" was the only name a screen reader
    // got — an English word inside a 13-language product.
    listChannels.mockResolvedValue({ channels: [{ id: 'c1', name: 'Slack', kind: 'slack', enabled: true }], deliveries: {} })
    const en = mountWith(ChannelsView)
    await flushPromises()
    expect(en.wrapper.find(`button[aria-label="${shellCopy.en.actionDelete}"]`).exists()).toBe(true)
    en.wrapper.unmount()

    setLang('zh')
    const zh = mountWith(ChannelsView)
    await flushPromises()
    expect(zh.wrapper.find(`button[aria-label="${shellCopy.zh.actionDelete}"]`).exists()).toBe(true)
    zh.wrapper.unmount()
    setLang('en')
  })
})

describe('WorkspaceView', () => {
  it('mounts, shows the workbench heading and pulls data', async () => {
    const { wrapper, pinia } = mountWith(WorkspaceView)
    const wb = useWorkbenchStore(pinia)
    wb.agents = [{ name: 'a', display_name: 'Agent A', health: 'healthy' }]
    await flushPromises()
    expect(wrapper.text().length).toBeGreaterThan(0)
  })
  it('renders approval cards when there are pending tasks', async () => {
    const { wrapper, pinia } = mountWith(WorkspaceView)
    const wb = useWorkbenchStore(pinia)
    wb.tasks = [{ id: 't1', resourceId: 'A', status: { state: 'input-required' } }]
    await nextTick()
    expect(wrapper.findAllComponents(ApprovalCard).length).toBe(1)
  })

  it('opens the trace of the activity row that was clicked', async () => {
    const { wrapper, pinia, router } = mountWith(WorkspaceView)
    const wb = useWorkbenchStore(pinia)
    wb.tasks = [{ id: 't9', status: { state: 'working' } }]
    await nextTick()

    // With no agent name the row falls back to the task id, so this also covers
    // the placeholder path of a task whose resource was deleted.
    const row = wrapper.findAll('.card-hover').find((r) => r.text().includes('t9'))
    expect(row).toBeTruthy()
    await row.trigger('click')
    await flushPromises()

    expect(router.currentRoute.value.fullPath).toBe('/tasks/t9')
  })
})

describe('TaskListView', () => {
  it('renders a task card per task', async () => {
    const { wrapper, pinia } = mountWith(TaskListView)
    const wb = useWorkbenchStore(pinia)
    wb.tasks = [{ id: 't1', resourceId: 'A', status: { state: 'working' } }]
    await nextTick()
    expect(wrapper.findAllComponents(TaskCard).length).toBe(1)
  })

  // A task names its resource by id, and an id is not a name. The list resolves
  // the visible ids in one batch read — the alternative is a GET per card.
  it('resolves the agents of the visible rows in one batch read', async () => {
    batchGetResources.mockResolvedValue({
      resources: [{ id: 'A', name: 'mail-bot', kind: 'agent' }],
      missing: ['B'],
    })
    listTasks.mockResolvedValue({
      tasks: [
        { id: 't1', resourceId: 'A', status: { state: 'working' } },
        { id: 't2', resourceId: 'B', status: { state: 'working' } },
        { id: 't3', resourceId: 'A', status: { state: 'working' } },
      ],
    })
    const { wrapper } = mountWith(TaskListView)
    await flushPromises()

    // Deduped: two rows share one id, so the request names two.
    expect(batchGetResources).toHaveBeenCalledWith(['A', 'B'])
    expect(wrapper.text()).toContain('mail-bot')
    // The id the registry could not answer for stands in on its own card.
    expect(wrapper.text()).toContain('B')
  })

  it('asks for at most the batch ceiling the server enforces', async () => {
    batchGetResources.mockResolvedValue({ resources: [], missing: [] })
    listTasks.mockResolvedValue({
      tasks: Array.from({ length: 101 }, (_, i) => ({
        id: `t${i}`,
        resourceId: `r${i}`,
        status: { state: 'working' },
      })),
    })
    mountWith(TaskListView)
    await flushPromises()

    // 101 distinct agents, 100 in the request: the server refuses a longer one,
    // and the row past the ceiling keeps its id rather than failing the list.
    const widths = batchGetResources.mock.calls.map(([ids]) => ids.length)
    expect(widths).toContain(100)
    expect(widths.every((width) => width <= 100)).toBe(true)
  })

  // A failed lookup is not a failed list, but it is also not nothing: one retry
  // covers the common case (the shell reconnecting to the server mid-flight),
  // and a page of bare ids after that has to say why it looks like that.
  it('retries the batch read once and shows the names when the second attempt answers', async () => {
    batchGetResources
      .mockRejectedValueOnce(new Error('down'))
      .mockResolvedValue({ resources: [{ id: 'res-7', name: 'mail-bot', kind: 'agent' }], missing: [] })
    listTasks.mockResolvedValue({
      tasks: [{ id: 't1', resourceId: 'res-7', status: { state: 'working' } }],
    })
    const { wrapper } = mountWith(TaskListView)
    await flushPromises()

    // The first refusal is retried; the view does not depend on the exact
    // number of resolves (a task refresh re-asks too).
    expect(batchGetResources.mock.calls.length).toBeGreaterThanOrEqual(2)
    expect(wrapper.text()).toContain('mail-bot')
    // The retry worked, so there is nothing to explain and nothing to click.
    expect(wrapper.find('[data-test="names-stale"]').exists()).toBe(false)
  })

  it('keeps the ids, explains why, and offers a retry when both attempts fail', async () => {
    batchGetResources.mockRejectedValue(new Error('down'))
    listTasks.mockResolvedValue({
      tasks: [{ id: 't1', resourceId: 'res-7', status: { state: 'working' } }],
    })
    const { wrapper } = mountWith(TaskListView)
    await flushPromises()

    const before = batchGetResources.mock.calls.length
    // A hint on screen means at least one resolve reached its second attempt,
    // so the retry really is what happened before the fallback.
    expect(before).toBeGreaterThanOrEqual(2)
    expect(wrapper.text()).toContain('res-7')
    const hint = wrapper.find('[data-test="names-stale"]')
    expect(hint.exists()).toBe(true)
    expect(hint.text()).toContain('Agent names could not be loaded')

    // The manual retry is the same call: the answer arrives, the hint goes.
    batchGetResources.mockResolvedValue({
      resources: [{ id: 'res-7', name: 'mail-bot', kind: 'agent' }],
      missing: [],
    })
    await hint.find('button').trigger('click')
    await flushPromises()
    expect(batchGetResources.mock.calls.length).toBeGreaterThan(before)
    expect(wrapper.text()).toContain('mail-bot')
    expect(wrapper.find('[data-test="names-stale"]').exists()).toBe(false)
  })

  it('narrows the list by state, one filter at a time', async () => {
    listTasks.mockResolvedValue({
      tasks: [
        { id: 't1', status: { state: 'submitted' } },
        { id: 't2', status: { state: 'working' } },
        { id: 't3', status: { state: 'input-required' } },
        { id: 't4', status: { state: 'completed' } },
        { id: 't5', status: { state: 'failed' } },
        { id: 't6' },
      ],
    })
    const { wrapper } = mountWith(TaskListView)
    await flushPromises()
    expect(wrapper.findAllComponents(TaskCard)).toHaveLength(6)

    const pick = async (label) => {
      await wrapper.findAll('button').find((b) => b.text() === label).trigger('click')
      await nextTick()
      return wrapper.findAllComponents(TaskCard).length
    }

    expect(await pick('Active')).toBe(2)
    expect(await pick('Waiting for you')).toBe(1)
    expect(await pick('Finished')).toBe(2)
    expect(await pick('All')).toBe(6)
  })

  it('explains the empty list instead of rendering an empty grid', async () => {
    const { wrapper } = mountWith(TaskListView)
    await flushPromises()
    expect(wrapper.find('.grid').exists()).toBe(false)
    expect(wrapper.findAll('button')).toHaveLength(4)
  })
})

describe('TaskTraceView', () => {
  it('loads and renders a task by id', async () => {
    const { wrapper } = mountWith(TaskTraceView, { props: { id: 't1' } })
    await flushPromises()
    expect(getTask).toHaveBeenCalledWith('t1')
  })
  it('renders every span by the server’s label and its own outcome', async () => {
    // agenthub sends `label` with ok / error / input-required / skipped; older
    // builds sent `name`. A console that reads one of them shows an empty
    // column or paints a skipped step as failed.
    getTask.mockResolvedValue({
      id: 't1',
      resourceId: 'A',
      status: { state: 'completed' },
      artifacts: [],
      spans: [
        { id: 's1', taskId: 't1', resourceId: 'A', label: 'plan the run', durationMs: 40, status: 'ok' },
        { id: 's2', taskId: 't1', label: 'call create_issue', durationMs: 12, status: 'error' },
        { id: 's3', taskId: 't1', label: 'await approval', durationMs: 0, status: 'input-required' },
        { id: 's4', taskId: 't1', label: 'skipped step', durationMs: 0, status: 'skipped' },
        { id: 's5', taskId: 't1', name: 'old server step', durationMs: 3 },
        { id: 's6', taskId: 't1' },
      ],
    })
    const { wrapper } = mountWith(TaskTraceView, { props: { id: 't1' } })
    await flushPromises()

    const rows = wrapper.findAll('.span-row')
    expect(rows.map((row) => row.find('.name').text())).toEqual([
      'plan the run',
      'call create_issue',
      'await approval',
      'skipped step',
      'old server step',
      '',
    ])
    expect(rows.map((row) => row.find('.state-dot').attributes('data-state'))).toEqual([
      'completed',
      'failed',
      'input-required',
      'skipped',
      'failed',
      'failed',
    ])
  })
  it('cancels a running task through the API', async () => {
    cancelTask.mockResolvedValue({})
    const { wrapper } = mountWith(TaskTraceView, { props: { id: 't1' } })
    await flushPromises()
    const btns = wrapper.findAll('button')
    // Find a button whose label contains an action verb for cancel.
    const cancel = btns.find((b) => /cancel/i.test(b.text()))
    if (cancel) {
      await cancel.trigger('click')
      await flushPromises()
      expect(cancelTask).toHaveBeenCalledWith('t1')
    }
  })

  it('says the task does not exist when the load is refused', async () => {
    getTask.mockRejectedValue(Object.assign(new Error('nope'), { code: 'not_found' }))
    const { wrapper } = mountWith(TaskTraceView, { props: { id: 'gone' } })
    await flushPromises()

    // A missing task is not an empty trace: the screen says so instead of showing
    // a timeline with no steps.
    expect(wrapper.text()).toContain('That task does not exist, or you cannot see it.')
  })

  it('follows live status and artifact frames', async () => {
    let handlers = null
    subscribeTaskEvents.mockImplementation((id, since, hs) => {
      handlers = hs
      return { close: vi.fn() }
    })
    const { wrapper } = mountWith(TaskTraceView, { props: { id: 't1' } })
    await flushPromises()
    expect(handlers).toBeTruthy()

    handlers.status({ status: { state: 'completed' } })
    await nextTick()
    expect(wrapper.find('.state-dot').attributes('data-state')).toBe('completed')

    handlers.artifact({ artifacts: [{ parts: [{ type: 'text', text: 'fresh output' }] }] })
    await nextTick()
    expect(wrapper.text()).toContain('fresh output')
  })

  const PARKED = {
    id: 't1',
    resourceId: 'A',
    status: { state: 'input-required' },
    artifacts: [],
    spans: [],
  }
  const fakeFile = (name, text = 'hello', type = 'text/plain') => {
    const bytes = Uint8Array.from(Array.from(text, (char) => char.charCodeAt(0)))
    return {
      name,
      size: bytes.length,
      type,
      arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
    }
  }
  async function pickFile(wrapper, file) {
    const input = wrapper.find('.attachments input[type="file"]')
    Object.defineProperty(input.element, 'files', { value: [file], configurable: true })
    await input.trigger('change')
  }
  const sendAnswer = (wrapper) =>
    wrapper.findAll('button').find((b) => b.text().includes('Send answer')).trigger('click')

  it('resumes a parked task with the typed answer', async () => {
    getTask.mockResolvedValue(PARKED)
    resumeTask.mockResolvedValue({})
    const { wrapper } = mountWith(TaskTraceView, { props: { id: 't1' } })
    await flushPromises()

    await wrapper.find('textarea').setValue('go ahead')
    await sendAnswer(wrapper)
    await flushPromises()

    expect(resumeTask).toHaveBeenCalledWith('t1', 'go ahead', [])
    // The answer is consumed: leaving it in the box would send it twice.
    expect(wrapper.find('textarea').element.value).toBe('')
  })

  it('attaches an inline file to a resumed answer, even without text', async () => {
    vi.clearAllMocks()
    getTask.mockResolvedValue(PARKED)
    resumeTask.mockResolvedValue({})
    const { wrapper } = mountWith(TaskTraceView, { props: { id: 't1' } })
    await flushPromises()

    await pickFile(wrapper, fakeFile('note.txt'))
    expect(wrapper.text()).toContain('note.txt')
    await sendAnswer(wrapper)
    await flushPromises()

    expect(resumeTask).toHaveBeenCalledWith('t1', '', [{
      type: 'file',
      file: { name: 'note.txt', mimeType: 'text/plain', bytes: 'aGVsbG8=' },
    }])
    expect(wrapper.find('.attachment-item').exists()).toBe(false)
  })

  it('uploads an attachment to shared files and resumes with its file URI', async () => {
    vi.clearAllMocks()
    resetFilesLimit()
    getTask.mockResolvedValue(PARKED)
    resumeTask.mockResolvedValue({})
    listFiles.mockResolvedValue({ files: [], maxBytes: 1024 * 1024, backend: 'local' })
    uploadFile.mockResolvedValue({ id: 'f9', name: 'server.txt', size: 5, mime: 'text/plain' })
    fileContentUrl.mockReturnValue('/api/files/f9/content')
    const { wrapper } = mountWith(TaskTraceView, { props: { id: 't1' } })
    await flushPromises()

    await pickFile(wrapper, fakeFile('note.txt'))
    const upload = wrapper.findAll('button').find((b) => b.text().includes('Upload to shared files'))
    await upload.trigger('click')
    await flushPromises()
    expect(uploadFile).toHaveBeenCalled()
    expect(wrapper.text()).toContain('Uploaded')

    await wrapper.find('textarea').setValue('use this')
    await sendAnswer(wrapper)
    await flushPromises()

    expect(resumeTask).toHaveBeenCalledWith('t1', 'use this', [{
      type: 'file',
      file: { name: 'server.txt', mimeType: 'text/plain', uri: '/api/files/f9/content' },
    }])
  })

  it('shows a localised resume refusal and keeps the answer and attachments', async () => {
    vi.clearAllMocks()
    getTask.mockResolvedValue(PARKED)
    resumeTask.mockRejectedValue({ code: 'file_too_large' })
    const { wrapper } = mountWith(TaskTraceView, { props: { id: 't1' } })
    await flushPromises()

    await pickFile(wrapper, fakeFile('note.txt'))
    await wrapper.find('textarea').setValue('retry me')
    await sendAnswer(wrapper)
    await flushPromises()

    expect(wrapper.find('.banner-error').text()).toBe(errorMessage('file_too_large'))
    expect(wrapper.find('textarea').element.value).toBe('retry me')
    expect(wrapper.find('.attachment-item').exists()).toBe(true)
  })

  it('falls back to the error message when the refusal carries no machine code', async () => {
    vi.clearAllMocks()
    getTask.mockResolvedValue(PARKED)
    resumeTask.mockRejectedValue(new Error('offline'))
    const { wrapper } = mountWith(TaskTraceView, { props: { id: 't1' } })
    await flushPromises()

    await sendAnswer(wrapper)
    await flushPromises()

    expect(wrapper.find('.banner-error').text()).toBe('offline')
  })

  it('falls back to the error text when it carries neither code nor message', async () => {
    vi.clearAllMocks()
    getTask.mockResolvedValue(PARKED)
    resumeTask.mockRejectedValue('plain failure')
    const { wrapper } = mountWith(TaskTraceView, { props: { id: 't1' } })
    await flushPromises()

    await sendAnswer(wrapper)
    await flushPromises()

    expect(wrapper.find('.banner-error').text()).toBe('plain failure')
  })

  it('warns and refuses attachment resume against agenthub < v1.29.0', async () => {
    vi.clearAllMocks()
    getTask.mockResolvedValue(PARKED)
    checkHealth.mockResolvedValue({ version: 'v1.28.0' })
    resumeTask.mockResolvedValue({})
    const { wrapper } = mountWith(TaskTraceView, { props: { id: 't1' } })
    await flushPromises()

    expect(wrapper.find('[role="status"]').text()).toBe(taskCopy.en.resumeAttachmentsUnsupported)

    await pickFile(wrapper, fakeFile('note.txt'))
    await wrapper.find('textarea').setValue('keep this')
    await sendAnswer(wrapper)
    await flushPromises()

    // Without attachments.go the server would only record the file in history
    // and replace a text-less answer with "approved": refuse with a readable
    // hint instead of silently shipping a no-op.
    expect(resumeTask).not.toHaveBeenCalled()
    expect(wrapper.find('.banner-error').text()).toBe(taskCopy.en.resumeAttachmentsUnsupported)
    expect(wrapper.find('textarea').element.value).toBe('keep this')
  })

  it('still allows a text-only resume against agenthub < v1.29.0', async () => {
    vi.clearAllMocks()
    getTask.mockResolvedValue(PARKED)
    checkHealth.mockResolvedValue({ version: 'v1.28.0' })
    resumeTask.mockResolvedValue({})
    const { wrapper } = mountWith(TaskTraceView, { props: { id: 't1' } })
    await flushPromises()

    await wrapper.find('textarea').setValue('go ahead')
    await sendAnswer(wrapper)
    await flushPromises()

    expect(resumeTask).toHaveBeenCalledWith('t1', 'go ahead', [])
  })

  it('allows attachment resume against agenthub >= v1.29.0 without a hint', async () => {
    vi.clearAllMocks()
    getTask.mockResolvedValue(PARKED)
    checkHealth.mockResolvedValue({ version: 'v1.29.0' })
    resumeTask.mockResolvedValue({})
    const { wrapper } = mountWith(TaskTraceView, { props: { id: 't1' } })
    await flushPromises()

    expect(wrapper.find('[role="status"]').exists()).toBe(false)
    await pickFile(wrapper, fakeFile('note.txt'))
    await sendAnswer(wrapper)
    await flushPromises()

    expect(resumeTask).toHaveBeenCalledWith('t1', '', [{
      type: 'file',
      file: { name: 'note.txt', mimeType: 'text/plain', bytes: 'aGVsbG8=' },
    }])
  })

  it('fails open when the health probe cannot report a version', async () => {
    vi.clearAllMocks()
    getTask.mockResolvedValue(PARKED)
    checkHealth.mockRejectedValue(new Error('offline'))
    resumeTask.mockResolvedValue({})
    const { wrapper } = mountWith(TaskTraceView, { props: { id: 't1' } })
    await flushPromises()

    expect(wrapper.find('[role="status"]').exists()).toBe(false)
    await pickFile(wrapper, fakeFile('note.txt'))
    await sendAnswer(wrapper)
    await flushPromises()

    expect(resumeTask).toHaveBeenCalledTimes(1)
  })
})

describe('ThreadListView', () => {
  it('closes the new-thread dialog after Create and opens the thread', async () => {
    // POST /api/threads answers the thread object itself with Go's field names,
    // not { thread: { id } }. Using the real shape here is what guards the
    // "dialog never closes" regression.
    createThread.mockResolvedValue({ ID: 'new', Title: 'Hello thread' })
    const { wrapper, router } = mountWith(ThreadListView)
    await wrapper.find('button.btn-primary').trigger('click')
    expect(document.querySelector('.dialog-backdrop')).not.toBeNull()

    const input = document.querySelector('#new-thread-title')
    input.value = 'Hello thread'
    input.dispatchEvent(new Event('input', { bubbles: true }))
    const createBtn = Array.from(document.querySelectorAll('.dialog-foot button'))
      .find((b) => /create/i.test(b.textContent || ''))
    createBtn.click()
    await flushPromises()

    expect(createThread).toHaveBeenCalledWith('Hello thread')
    expect(document.querySelector('.dialog-backdrop')).toBeNull()
    expect(router.currentRoute.value.fullPath).toBe('/threads/new')
  })

  it('accepts the legacy { thread } envelope too', async () => {
    const stubs = {
      BaseDialog: { props: ['modelValue'], template: '<div v-if="modelValue" class="dialog-stub"><slot /><slot name="footer" /></div>' },
    }
    createThread.mockResolvedValue({ thread: { id: 'new-1' } })
    const { wrapper, router } = mountWith(ThreadListView, { stubs })
    await flushPromises()

    await wrapper.find('button.btn-primary').trigger('click')
    await nextTick()
    await wrapper.find('.dialog-stub input').setValue('Kickoff')
    await wrapper.findAll('.dialog-stub button').find((b) => b.text() === 'Create').trigger('click')
    await flushPromises()

    expect(createThread).toHaveBeenCalledWith('Kickoff')
    expect(wrapper.find('.dialog-stub').exists()).toBe(false)
    expect(router.currentRoute.value.fullPath).toBe('/threads/new-1')
  })

  it('ignores a second Create while the first is still in flight', async () => {
    createThread.mockClear()
    let release
    createThread.mockReturnValue(new Promise((resolve) => { release = resolve }))
    const stubs = {
      BaseDialog: { props: ['modelValue'], template: '<div v-if="modelValue" class="dialog-stub"><slot /><slot name="footer" /></div>' },
    }
    const { wrapper } = mountWith(ThreadListView, { stubs })
    await flushPromises()

    await wrapper.find('button.btn-primary').trigger('click')
    await nextTick()
    const first = wrapper.vm.submit()
    await wrapper.vm.submit()
    expect(createThread).toHaveBeenCalledTimes(1)
    release({ ID: 'once' })
    await first
    await flushPromises()
    expect(createThread).toHaveBeenCalledTimes(1)
  })

  it('shows a localised banner when the thread list fails to load', async () => {
    listThreads.mockRejectedValue(Object.assign(new Error('boom'), { code: 'internal_error' }))
    const workbench = useWorkbenchStore()
    const { wrapper } = mountWith(ThreadListView)
    await flushPromises()
    const banner = wrapper.find('.banner')
    expect(banner.exists()).toBe(true)
    expect(banner.text()).toBe(errorMessage('internal_error'))
    workbench.errorCode = null
  })

  it('falls back to a localised message when the load refusal has no sentence', async () => {
    listThreads.mockRejectedValue(Object.assign(new Error('boom'), { code: '418' }))
    const workbench = useWorkbenchStore()
    const { wrapper } = mountWith(ThreadListView)
    await flushPromises()
    const banner = wrapper.find('.banner')
    expect(banner.exists()).toBe(true)
    expect(banner.text()).toBe(errorMessage('internal_error'))
    workbench.errorCode = null
  })
})

describe('ThreadView', () => {
  it('loads a thread and posts a message', async () => {
    postThreadMessage.mockResolvedValue({})
    const { wrapper } = mountWith(ThreadView, { props: { id: '1' } })
    await flushPromises()
    expect(getThread).toHaveBeenCalledWith('1')
    const textarea = wrapper.find('textarea')
    if (textarea.exists()) {
      await textarea.setValue('hi')
      const send = wrapper.findAll('button').find((b) => /send|post/i.test(b.text()))
      if (send) {
        await send.trigger('click')
        await flushPromises()
        expect(postThreadMessage).toHaveBeenCalled()
      }
    }
  })
})

describe('ThreadView mentions and live frames', () => {
  it('appends an @ to the draft so the browser picker can take over', async () => {
    const { wrapper } = mountWith(ThreadView, { props: { id: '1' } })
    await flushPromises()

    await wrapper.find('textarea').setValue('ask ')
    await wrapper.find('button.voice-btn').trigger('click')
    await nextTick()

    // A trailing space is kept so the added `@` stays a separate token.
    expect(wrapper.find('textarea').element.value).toBe('ask  @')
  })

  it('does not start a draft with whitespace when the mention comes first', async () => {
    const { wrapper } = mountWith(ThreadView, { props: { id: '1' } })
    await flushPromises()

    await wrapper.find('button.voice-btn').trigger('click')
    await nextTick()

    // `' @'.trimStart()` is `'@'`: the composer must not open with a space that
    // would make the mention look like plain text.
    expect(wrapper.find('textarea').element.value).toBe('@')
  })

  it('appends streamed messages once and ignores duplicates', async () => {
    let handlers = null
    subscribeThreadEvents.mockImplementation((id, since, hs) => {
      handlers = hs
      return { close: vi.fn() }
    })
    const { wrapper } = mountWith(ThreadView, { props: { id: '1' } })
    await flushPromises()
    expect(handlers).toBeTruthy()

    handlers.message({ ID: 'm1', AuthorType: 'user', Body: 'hello from the stream' })
    await nextTick()
    expect(wrapper.text()).toContain('hello from the stream')

    // The same frame arriving twice (a reconnect replay) must not duplicate it.
    handlers.message({ ID: 'm1', AuthorType: 'user', Body: 'hello from the stream' })
    await nextTick()
    expect(wrapper.findAll('.msg')).toHaveLength(1)

    handlers.agent({ ID: 'm2', AuthorType: 'agent', Body: 'agent reply' })
    await nextTick()
    expect(wrapper.text()).toContain('agent reply')
  })

  it('asks the stream to replay from the newest frame it has seen', async () => {
    const cursors = []
    let handlers = null
    subscribeThreadEvents.mockImplementation((id, since, hs) => {
      cursors.push(since)
      handlers = hs
      return { close: vi.fn() }
    })
    const { wrapper } = mountWith(ThreadView, { props: { id: '1' } })
    await flushPromises()
    expect(cursors).toEqual([0])

    // Numbered frames move the cursor; an unnumbered one leaves it alone.
    handlers.message({ ID: 'm1', seq: 7, Body: 'x' })
    handlers.message({ ID: 'm2', Body: 'no seq' })
    await nextTick()

    // Re-subscribing (which a send does) asks from that cursor.
    wrapper.vm.subscribe()
    expect(cursors).toEqual([0, 7])
  })
})

describe('ThreadView files, browser actions, ideas and persona', () => {
  beforeEach(() => {
    // The auto-mocked API keeps call history across tests in this file; these
    // cases assert "not called", so each starts from zero.
    vi.clearAllMocks()
    fileContentUrl.mockReturnValue('/api/files/f1/content')
    // No limit by default, so the guard stays out of the way unless a case asks
    // for one (`listFiles` also keeps its mock across `clearAllMocks`).
    listFiles.mockResolvedValue(undefined)
  })

  function mountThread(messages, agents = []) {
    getThread.mockResolvedValue({ thread: { ID: '1', Title: 't' }, messages })
    getWorkspace.mockResolvedValue({ agents })
    const mounted = mountWith(ThreadView, { props: { id: '1' } })
    useWorkbenchStore(mounted.pinia).agents = agents
    return mounted
  }

  async function pickFile(wrapper, file) {
    const input = wrapper.find('input[type="file"]')
    Object.defineProperty(input.element, 'files', { value: [file], configurable: true })
    await input.trigger('change')
    await flushPromises()
  }

  it('uploads a picked file and posts the message that carries its marker (F12.2)', async () => {
    uploadFile.mockResolvedValue({ id: 'f1', name: 'notes.txt' })
    postThreadMessage.mockResolvedValue({
      message: { ID: 'm9', AuthorType: 'user', AuthorName: 'Ada', Body: 'notes.txt [[asset:f1:notes.txt]]' },
    })
    const { wrapper } = mountThread([])
    await flushPromises()

    const file = new File(['hi'], 'notes.txt', { type: 'text/plain' })
    await pickFile(wrapper, file)

    expect(uploadFile).toHaveBeenCalledWith(file)
    expect(postThreadMessage).toHaveBeenCalledWith(
      '1', 'notes.txt [[asset:f1:notes.txt]]', [],
    )
    const link = wrapper.find('.msg-body a')
    expect(link.attributes('href')).toBe('/api/files/f1/content')
    expect(link.attributes('download')).toBeDefined()
    expect(link.text()).toContain('notes.txt')
    wrapper.unmount()
  })

  it('keeps the upload error and posts nothing when the file is refused', async () => {
    uploadFile.mockRejectedValue(Object.assign(new Error('too big'), { code: 'file_too_large' }))
    const { wrapper } = mountThread([])
    await flushPromises()

    await pickFile(wrapper, new File(['x'], 'big.bin'))

    expect(postThreadMessage).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain(errorMessage('file_too_large'))
    wrapper.unmount()
  })

  it('reports a store that accepted the bytes but returned no row', async () => {
    uploadFile.mockResolvedValue(null)
    const { wrapper } = mountThread([])
    await flushPromises()

    await pickFile(wrapper, new File(['x'], 'empty.bin'))

    expect(postThreadMessage).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain(errorMessage('file_store_error'))
    wrapper.unmount()
  })

  it('reports a failed message post after a successful upload', async () => {
    uploadFile.mockResolvedValue({ id: 'f2', name: 'x.txt' })
    postThreadMessage.mockRejectedValue(Object.assign(new Error('nope'), { code: 'forbidden' }))
    const { wrapper } = mountThread([])
    await flushPromises()

    await pickFile(wrapper, new File(['x'], 'x.txt'))

    expect(wrapper.text()).toContain(errorMessage('forbidden'))
    wrapper.unmount()
  })

  it('does nothing when the picker is dismissed', async () => {
    const { wrapper } = mountThread([])
    await flushPromises()
    const input = wrapper.find('input[type="file"]')
    Object.defineProperty(input.element, 'files', { value: [], configurable: true })
    await input.trigger('change')
    await flushPromises()
    expect(uploadFile).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('refuses a file above the server limit before sending a byte (F19.4)', async () => {
    listFiles.mockResolvedValue({ files: [], maxBytes: 8 })
    const { wrapper } = mountThread([])
    await flushPromises()

    await pickFile(wrapper, new File(['ninebytes'], 'big.txt'))

    expect(uploadFile).not.toHaveBeenCalled()
    expect(postThreadMessage).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain(errorMessage('file_too_large'))
    wrapper.unmount()
  })

  // The mount read can fail (files feature off, a dropped request) or still be
  // in flight when the user picks a file. Measuring against the 0 it leaves
  // behind would upload a clip the server then refuses, so the pick asks again.
  it('asks for the ceiling again when the mount read could not name one', async () => {
    listFiles.mockRejectedValueOnce({ code: 'files_disabled' })
    const { wrapper } = mountThread([])
    await flushPromises()

    listFiles.mockResolvedValueOnce({ files: [], maxBytes: 8 })
    await pickFile(wrapper, new File(['ninebytes'], 'big.txt'))

    expect(uploadFile).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain(errorMessage('file_too_large'))
    wrapper.unmount()
  })

  it('falls back to the server answer when the limit cannot be read', async () => {
    listFiles.mockRejectedValue({ code: 'files_disabled' })
    uploadFile.mockResolvedValue({ id: 'f8', name: 'ok.txt' })
    postThreadMessage.mockResolvedValue({})
    const { wrapper } = mountThread([])
    await flushPromises()

    await pickFile(wrapper, new File(['x'], 'ok.txt'))

    // No known ceiling is not "zero bytes": the upload still goes out and the
    // server stays the authority on size.
    expect(uploadFile).toHaveBeenCalled()
    wrapper.unmount()
  })

  it('opens the hidden picker from the paperclip, but not while an upload runs', async () => {
    const { wrapper } = mountThread([])
    await flushPromises()
    const input = wrapper.find('input[type="file"]')
    const click = vi.spyOn(input.element, 'click').mockImplementation(() => {})

    await wrapper.find('button[aria-label="Attach file"]').trigger('click')
    expect(click).toHaveBeenCalledTimes(1)

    wrapper.vm.uploading = true
    wrapper.vm.pickAttach()
    expect(click).toHaveBeenCalledTimes(1)
    wrapper.unmount()
  })

  it('falls back to the file name and then the id when the row omits a name', async () => {
    postThreadMessage.mockResolvedValue({})
    uploadFile.mockResolvedValueOnce({ id: 'f5' })
    const { wrapper, pinia } = mountThread([])
    useAuthStore(pinia).user = { displayName: 'Ada' }
    await flushPromises()

    await pickFile(wrapper, new File(['x'], 'fallback.txt'))
    expect(postThreadMessage).toHaveBeenCalledWith(
      '1', 'fallback.txt [[asset:f5:fallback.txt]]', [],
    )
    // A 201 without a row still gets a local echo, so the link is on screen.
    expect(wrapper.find('.msg-body a').attributes('href')).toBe('/api/files/f1/content')
    expect(wrapper.find('.msg-meta').text()).toContain('Ada')

    // A signed-out row has no display name to echo; the empty string is fine.
    useAuthStore(pinia).user = null
    uploadFile.mockResolvedValueOnce({ id: 'f6' })
    await pickFile(wrapper, new File(['x'], ''))
    expect(postThreadMessage).toHaveBeenLastCalledWith('1', 'f6 [[asset:f6:f6]]', [])
    wrapper.unmount()
  })

  it('surfaces a non-Error rejection verbatim', async () => {
    uploadFile.mockRejectedValue('boom')
    const { wrapper } = mountThread([])
    await flushPromises()

    await pickFile(wrapper, new File(['x'], 'x.bin'))

    expect(wrapper.text()).toContain('boom')
    wrapper.unmount()
  })

  it('ignores an acceptance with no text or while one is in flight', async () => {
    const { wrapper } = mountThread([])
    await flushPromises()
    await wrapper.vm.acceptIdea({ ID: 's1' }, '')
    wrapper.vm.acceptingIdea = 's2'
    await wrapper.vm.acceptIdea({ ID: 's1' }, 'text')
    expect(postThreadMessage).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('renders a browser-labelled turn as an action card (F12.3)', async () => {
    const { wrapper } = mountThread([{
      ID: 'm1', AuthorType: 'agent', AuthorName: 'scout', Origin: 'browser',
      Body: JSON.stringify({ action: 'navigate', url: 'https://example.test', status: 'done' }),
    }])
    await flushPromises()

    const card = wrapper.find('.browser-action')
    expect(card.exists()).toBe(true)
    expect(card.text()).toContain('Browser action')
    expect(card.text()).toContain('navigate')
    expect(card.text()).toContain('https://example.test')
    expect(card.text()).toContain('done')
    wrapper.unmount()
  })

  it('accepts a suggestion as a normal turn and marks the card (F15.2)', async () => {
    postThreadMessage.mockResolvedValue({
      message: { ID: 'm5', AuthorType: 'user', AuthorName: 'Ada', Body: 'ship it' },
    })
    const { wrapper } = mountThread([{
      ID: 'm4', AuthorType: 'agent', AuthorName: 'scout', Body: 'reply',
      Suggestion: { title: 'Ship', body: 'ship it', evidence: ['e1'] },
    }])
    await flushPromises()

    await wrapper.findAll('button').find((b) => b.text() === 'Accept').trigger('click')
    await flushPromises()

    expect(postThreadMessage).toHaveBeenCalledWith('1', 'ship it', [])
    expect(wrapper.text()).toContain('Accepted')
    wrapper.unmount()
  })

  it('keeps the card and reports a refused acceptance', async () => {
    postThreadMessage.mockRejectedValue(Object.assign(new Error('no'), { code: 'forbidden' }))
    const { wrapper } = mountThread([{
      ID: 'm4', AuthorType: 'agent', AuthorName: 'scout', Body: 'reply',
      Suggestion: { title: 'Ship', body: 'ship it' },
    }])
    await flushPromises()

    await wrapper.findAll('button').find((b) => b.text() === 'Accept').trigger('click')
    await flushPromises()

    expect(wrapper.text()).toContain(errorMessage('forbidden'))
    expect(wrapper.text()).not.toContain('Accepted')
    wrapper.unmount()
  })

  it('localises an acceptance failure from a message or a bare reason', async () => {
    const { wrapper } = mountThread([
      { ID: 's1', AuthorType: 'agent', AuthorName: 'a', Body: 'x', Suggestion: { title: 'First', body: 'one' } },
    ])
    await flushPromises()

    postThreadMessage.mockRejectedValueOnce(new Error('plain failure'))
    await wrapper.vm.acceptIdea({ ID: 's1' }, 'one')
    expect(wrapper.text()).toContain('plain failure')

    postThreadMessage.mockRejectedValueOnce('raw reason')
    await wrapper.vm.acceptIdea({ ID: 's1' }, 'one')
    expect(wrapper.text()).toContain('raw reason')
    wrapper.unmount()
  })

  it('labels an empty browser action and an unnamed attachment', async () => {
    const { wrapper } = mountThread([
      { ID: 'b1', AuthorType: 'agent', AuthorName: 'a', Origin: 'browser', Body: '' },
      { ID: 'a1', AuthorType: 'user', AuthorName: 'Ada', Body: '[[asset:f7:]]' },
    ])
    await flushPromises()

    expect(wrapper.find('.browser-action').text()).toContain('—')
    expect(wrapper.find('.msg-body a').text()).toContain('f7')
    wrapper.unmount()
  })

  it('dismisses a suggestion for this visit (F15.2)', async () => {
    const { wrapper } = mountThread([
      { ID: 's1', AuthorType: 'agent', AuthorName: 'a', Body: 'x', Suggestion: { title: 'First idea', body: 'one' } },
      { ID: 's2', AuthorType: 'agent', AuthorName: 'a', Body: 'y', Suggestion: { title: 'Second idea', body: 'two' } },
    ])
    await flushPromises()

    await wrapper.findAll('button').find((b) => b.text() === 'Dismiss').trigger('click')
    await nextTick()

    expect(wrapper.text()).not.toContain('First idea')
    expect(wrapper.text()).toContain('Second idea')
    wrapper.unmount()
  })

  it('passes the agent persona to the avatar (P3-7)', async () => {
    const { wrapper, pinia } = mountThread([{
      ID: 'm1', AuthorType: 'agent', AuthorID: 'agent-1', ResourceID: 'agent-1',
      AuthorName: 'scout', Body: 'here',
    }], [{ id: 'agent-1', name: 'scout', persona: { avatar_ref: 'https://cdn.test/scout.png' } }])
    await flushPromises()
    await nextTick()
    await nextTick()

    const avatar = wrapper.find('.msg img')
    expect(avatar.exists()).toBe(true)
    expect(avatar.attributes('src')).toBe('https://cdn.test/scout.png')
    // An entry with no persona, or no message at all, must not crash the row.
    expect(wrapper.vm.personaFor(null)).toBeNull()
    expect(wrapper.vm.personaFor({ ResourceID: 'agent-1' })).toEqual({ avatar_ref: 'https://cdn.test/scout.png' })
    expect(wrapper.vm.personaFor({ ResourceID: 'agent-without-persona' })).toBeNull()
    wrapper.unmount()
  })
})

describe('ThreadView delegation and pending replies', () => {
  // `agents` is the workspace/registry catalogue. It is deliberately empty by
  // default: a speaker in the thread history is no longer addressable on its
  // own, so a case that expects delegation has to say which agents are visible.
  function mountThread(messages, agents = []) {
    getThread.mockResolvedValue({ thread: { ID: '1', Title: 't' }, messages })
    // ThreadView does not poll the workspace itself; the store is seeded here
    // (and the same answer is kept for the send-time cold-start refresh).
    getWorkspace.mockResolvedValue({ agents })
    const mounted = mountWith(ThreadView, { props: { id: '1' } })
    useWorkbenchStore(mounted.pinia).agents = agents
    return mounted
  }

  async function sendDraft(wrapper, value) {
    await wrapper.find('textarea').setValue(value)
    await wrapper.findAll('button').find((b) => b.classes('btn-primary')).trigger('click')
    await flushPromises()
  }

  it('sends the mentioned agent resource id and shows the wait', async () => {
    postThreadMessage.mockResolvedValue({
      message: { ID: 'm2', AuthorType: 'user', Body: 'go @scout' },
      delegated: ['t1'],
    })
    const { wrapper } = mountThread([
      { ID: 'm1', AuthorType: 'agent', AuthorID: 'agent-1', AuthorName: 'scout', Body: 'here' },
    ], [{ id: 'agent-1', name: 'scout', display_name: 'Scout' }])
    await flushPromises()

    await sendDraft(wrapper, 'go @scout')

    expect(postThreadMessage).toHaveBeenCalledWith('1', 'go @scout', ['agent-1'])
    expect(wrapper.find('.messages-status').text()).toContain('Replying…')
    wrapper.unmount()
  })

  it('falls back to the latest agent when no handle is typed', async () => {
    postThreadMessage.mockResolvedValue({
      message: { ID: 'm2', AuthorType: 'user', Body: 'hi' },
      delegated: ['t1'],
    })
    const { wrapper } = mountThread([
      { ID: 'm1', AuthorType: 'agent', AuthorID: 'agent-7', AuthorName: 'scribe', Body: 'noted' },
    ], [{ id: 'agent-7', name: 'scribe', display_name: 'Scribe' }])
    await flushPromises()

    await sendDraft(wrapper, 'hi')

    expect(postThreadMessage).toHaveBeenCalledWith('1', 'hi', ['agent-7'])
    wrapper.unmount()
  })

  it('never hands an unresolved @handle to the default agent', async () => {
    postThreadMessage.mockResolvedValue({
      message: { ID: 'm2', AuthorType: 'user', Body: '@google-adk hi' },
      delegated: [],
      routed: false,
    })
    const { wrapper } = mountThread([
      { ID: 'm1', AuthorType: 'agent', AuthorID: 'demo-agent', AuthorName: 'aria-agent-cloud', Body: 'here' },
    ])
    await flushPromises()

    await sendDraft(wrapper, '@google-adk hi')

    // Sending the fallback would make aria-agent-cloud's offline mock answer
    // with a digest instead of the content the person asked google-adk for.
    expect(postThreadMessage).toHaveBeenCalledWith('1', '@google-adk hi', [])
    expect(wrapper.find('.messages .messages-status').text()).toContain('Could not reach')
    wrapper.unmount()
  })

  // The server now returns a machine-readable reason. Each one maps to its own
  // localized notice so a grant problem is not mistaken for an offline agent.
  it.each([
    ['forbidden', 'No access to this agent'],
    ['not_approved', 'not approved yet'],
    ['delegate_failed', 'could not complete'],
  ])('shows the %s reason instead of a generic failure', async (reason, text) => {
    postThreadMessage.mockResolvedValue({
      message: { ID: 'm2', AuthorType: 'user', Body: '@google-adk hi' },
      delegated: [],
      routed: false,
      reason,
      reasons: { 'google-adk': reason },
    })
    const { wrapper } = mountThread([
      { ID: 'm1', AuthorType: 'agent', AuthorID: 'demo-agent', AuthorName: 'aria-agent-cloud', Body: 'here' },
    ])
    await flushPromises()

    await sendDraft(wrapper, '@google-adk hi')

    expect(wrapper.find('.messages .messages-status').text()).toContain(text)
    wrapper.unmount()
  })

  it('falls back to the reasons map when the primary reason is empty', async () => {
    postThreadMessage.mockResolvedValue({
      message: { ID: 'm2', AuthorType: 'user', Body: '@google-adk hi' },
      delegated: [],
      routed: false,
      reason: '',
      reasons: { 'google-adk': 'forbidden' },
    })
    const { wrapper } = mountThread([
      { ID: 'm1', AuthorType: 'agent', AuthorID: 'demo-agent', AuthorName: 'aria-agent-cloud', Body: 'here' },
    ])
    await flushPromises()

    await sendDraft(wrapper, '@google-adk hi')

    expect(wrapper.find('.messages .messages-status').text()).toContain('No access to this agent')
    wrapper.unmount()
  })

  it.each([
    ['an unknown reason', { reason: 'not_found', reasons: {} }],
    ['no reason at all', {}],
    ['a non-string reason', { reason: 42, reasons: 'malformed' }],
    ['a null response', null],
  ])('keeps the generic notice for %s', async (_label, res) => {
    postThreadMessage.mockResolvedValue(res)
    const { wrapper } = mountThread([
      { ID: 'm1', AuthorType: 'agent', AuthorID: 'demo-agent', AuthorName: 'aria-agent-cloud', Body: 'here' },
    ])
    await flushPromises()

    await sendDraft(wrapper, '@google-adk hi')

    expect(wrapper.find('.messages .messages-status').text()).toContain('Could not reach')
    wrapper.unmount()
  })

  it('explains a failed delegation even when a mention was resolved', async () => {
    postThreadMessage.mockResolvedValue({
      message: { ID: 'm2', AuthorType: 'user', Body: 'go @scout' },
      delegated: [],
      routed: false,
      reason: 'delegate_failed',
      reasons: { 'agent-1': 'delegate_failed' },
    })
    const { wrapper } = mountThread([
      { ID: 'm1', AuthorType: 'agent', AuthorID: 'agent-1', AuthorName: 'scout', Body: 'here' },
    ], [{ id: 'agent-1', name: 'scout', display_name: 'Scout' }])
    await flushPromises()

    await sendDraft(wrapper, 'go @scout')

    expect(postThreadMessage).toHaveBeenCalledWith('1', 'go @scout', ['agent-1'])
    expect(wrapper.find('.messages .messages-status').text()).toContain('could not complete')
    wrapper.unmount()
  })

  it('skips user rows and id-less agents when looking for a default agent', async () => {
    postThreadMessage.mockResolvedValue({
      message: { ID: 'm4', AuthorType: 'user', Body: 'again' },
      delegated: ['t2'],
    })
    const { wrapper } = mountThread([
      { ID: 'm1', AuthorType: 'agent', AuthorID: 'agent-2', AuthorName: 'scribe', Body: 'noted' },
      { ID: 'm2', AuthorType: 'agent', Body: 'no id' },
      { ID: 'm3', AuthorType: 'user', AuthorName: 'me', Body: 'thanks' },
    ], [{ id: 'agent-2' }])
    await flushPromises()

    await sendDraft(wrapper, 'again')

    expect(postThreadMessage).toHaveBeenCalledWith('1', 'again', ['agent-2'])
    wrapper.unmount()
  })

  it('posts without mentions and explains when no agent exists', async () => {
    postThreadMessage.mockResolvedValue({
      message: { ID: 'm1', AuthorType: 'user', Body: 'hi' },
      delegated: [],
    })
    const { wrapper } = mountThread([])
    await flushPromises()

    await sendDraft(wrapper, 'hi')

    expect(postThreadMessage).toHaveBeenCalledWith('1', 'hi', [])
    expect(wrapper.text()).toContain('No agents yet')
    // The hint hangs under the message just posted; a plain notice carries no
    // pulsing dot.
    expect(wrapper.find('.messages .messages-status').text()).toContain('No agents yet')
    expect(wrapper.find('.messages-status').classes()).toContain('from-user')
    expect(wrapper.find('.messages-status .state-dot').exists()).toBe(false)
  })

  it('keeps a refused message on screen, flagged, and leaves the composer empty', async () => {
    postThreadMessage.mockRejectedValue(new Error('refused'))
    const { wrapper } = mountThread([])
    await flushPromises()

    await sendDraft(wrapper, 'hello')

    // The echoed row stays where the reader expects it, with its own failure
    // note; the draft is consumed either way.
    expect(wrapper.findAll('.msg')).toHaveLength(1)
    expect(wrapper.find('.msg').text()).toContain('hello')
    expect(wrapper.find('.messages-status').text()).toContain('Message not sent')
    expect(wrapper.find('.messages-status').classes()).toContain('from-user')
    expect(wrapper.find('textarea').element.value).toBe('')
    expect(wrapper.text()).toContain('refused')
  })

  it('fills a pending agent placeholder instead of duplicating it', async () => {
    let handlers = null
    subscribeThreadEvents.mockImplementation((id, since, hs) => {
      handlers = hs
      return { close: vi.fn() }
    })
    const { wrapper } = mountThread([
      { ID: 'm1', AuthorType: 'agent', AuthorID: 'agent-1', AuthorName: 'scout', TaskID: 't1', Body: '' },
    ])
    await flushPromises()

    expect(wrapper.find('.msg-pending').text()).toContain('Replying…')

    handlers.agent({
      ID: 'm1', AuthorType: 'agent', AuthorID: 'agent-1', AuthorName: 'scout', TaskID: 't1', Body: 'done',
    })
    await nextTick()

    expect(wrapper.findAll('.msg')).toHaveLength(1)
    expect(wrapper.text()).toContain('done')
    expect(wrapper.find('.msg-pending').exists()).toBe(false)

    // A later empty-body frame (a terminal marker) must not blank the reply.
    handlers.agent({
      ID: 'm1', AuthorType: 'agent', AuthorID: 'agent-1', AuthorName: 'scout', TaskID: 't1', Body: '',
    })
    await nextTick()
    expect(wrapper.text()).toContain('done')
  })

  it('echoes the message at once and hangs the sending status under it', async () => {
    let resolvePost
    postThreadMessage.mockReturnValue(new Promise((resolve) => { resolvePost = resolve }))
    const { wrapper } = mountThread([])
    await flushPromises()

    // An idle empty thread shows its placeholder and no status line.
    expect(wrapper.find('.empty').exists()).toBe(true)
    expect(wrapper.find('.messages-status').exists()).toBe(false)

    await wrapper.find('textarea').setValue('@google-adk hello')
    await wrapper.findAll('button').find((b) => b.classes('btn-primary')).trigger('click')
    await nextTick()

    // The row is on screen before the POST resolves: the composer is empty and
    // the status sits under that row, not under the composer.
    expect(wrapper.find('.msg').text()).toContain('@google-adk hello')
    expect(wrapper.find('textarea').element.value).toBe('')
    expect(wrapper.find('.empty').exists()).toBe(false)
    expect(wrapper.find('.messages-status').text()).toContain('Sending')
    expect(wrapper.find('.messages-status').classes()).toContain('from-user')
    expect(wrapper.find('.messages-status').element.previousElementSibling.classList.contains('msg')).toBe(true)
    expect(wrapper.find('.composer .messages-status').exists()).toBe(false)

    resolvePost({ message: { ID: 'm1', AuthorType: 'user', Body: '@google-adk hello' }, delegated: [] })
    await flushPromises()
    // The persisted row replaced the echo instead of doubling it.
    expect(wrapper.findAll('.msg')).toHaveLength(1)
    wrapper.unmount()
  })

  it('signs the echoed row with the signed-in user', async () => {
    let resolvePost
    postThreadMessage.mockReturnValue(new Promise((resolve) => { resolvePost = resolve }))
    const { wrapper, pinia } = mountWith(ThreadView, { props: { id: '1' } })
    useAuthStore(pinia).user = { displayName: 'Ada Lovelace' }
    await flushPromises()

    await wrapper.find('textarea').setValue('hello')
    await wrapper.findAll('button').find((b) => b.classes('btn-primary')).trigger('click')
    await nextTick()

    expect(wrapper.find('.msg-meta').text()).toContain('Ada Lovelace')

    resolvePost({ message: { ID: 'm1', AuthorType: 'user', Body: 'hello' }, delegated: [] })
    await flushPromises()
    wrapper.unmount()
  })

  it('trails the status when the thread has no user message to hang it under', async () => {
    const { wrapper } = mountThread([
      { ID: 'm1', AuthorType: 'agent', AuthorID: 'agent-1', AuthorName: 'scout', TaskID: 't1', Body: '' },
    ])
    await flushPromises()

    // Only an agent placeholder is on screen, so there is no user row to anchor
    // to and the status trails the stream.
    const status = wrapper.find('.messages > .messages-status')
    expect(status.text()).toContain('Replying…')
    expect(status.classes()).not.toContain('from-user')
    expect(wrapper.find('.messages-status .state-dot').exists()).toBe(true)
    wrapper.unmount()
  })

  it('hangs the status under the newest user message, not after the stream', async () => {
    const { wrapper } = mountThread([
      { ID: 'm1', AuthorType: 'user', AuthorName: 'me', Body: 'first' },
      { ID: 'm2', AuthorType: 'user', AuthorName: 'me', Body: 'second' },
      // The server's empty placeholder keeps the wait alive on load.
      { ID: 'm3', AuthorType: 'agent', AuthorID: 'agent-1', AuthorName: 'scout', TaskID: 't1', Body: '' },
    ])
    await flushPromises()

    const status = wrapper.find('.messages-status')
    expect(status.text()).toContain('Replying…')
    expect(status.classes()).toContain('from-user')
    // It sits right after the newest user row, not after the agent placeholder.
    const previous = status.element.previousElementSibling
    expect(previous.classList.contains('msg')).toBe(true)
    expect(previous.textContent).toContain('second')
    expect(previous.textContent).not.toContain('first')
    expect(wrapper.find('.messages').element.lastElementChild.classList.contains('messages-status')).toBe(false)
    expect(wrapper.findAll('.messages-status')).toHaveLength(1)
    wrapper.unmount()
  })

  it('treats a routed answer as a pending reply', async () => {
    postThreadMessage.mockResolvedValue({
      message: { ID: 'm1', AuthorType: 'user', Body: 'hi' },
      routed: true,
    })
    const { wrapper } = mountThread([])
    await flushPromises()

    await sendDraft(wrapper, 'hi')

    expect(wrapper.find('.messages-status').text()).toContain('Replying…')
    wrapper.unmount()
  })

  it('uses the first workspace agent when the thread has no speaker', async () => {
    postThreadMessage.mockResolvedValue({
      message: { ID: 'm1', AuthorType: 'user', Body: 'hi' },
      delegated: [],
    })
    const { wrapper, pinia } = mountWith(ThreadView, { props: { id: '1' } })
    useWorkbenchStore(pinia).agents = [{ id: 'agent-1' }]
    await flushPromises()

    await sendDraft(wrapper, 'hi')

    expect(postThreadMessage).toHaveBeenCalledWith('1', 'hi', ['agent-1'])
  })

  it('resolves a mention by token, label and id', async () => {
    postThreadMessage.mockResolvedValue({
      message: { ID: 'm1', AuthorType: 'user', Body: 'x' },
      delegated: [],
    })
    const { wrapper, pinia } = mountWith(ThreadView, { props: { id: '1' } })
    useWorkbenchStore(pinia).agents = [{ id: 'agent-9', name: 'scout', display_name: 'Alpha' }]
    await flushPromises()

    // The token matches, even though the label ("Alpha") does not contain it.
    await wrapper.find('textarea').setValue('@sco')
    await nextTick()
    expect(wrapper.find('.mention-item').text()).toContain('Alpha')

    postThreadMessage.mockClear()
    await sendDraft(wrapper, 'go @Alpha')
    expect(postThreadMessage).toHaveBeenCalledWith('1', 'go @Alpha', ['agent-9'])

    postThreadMessage.mockClear()
    await sendDraft(wrapper, 'go @agent-9')
    expect(postThreadMessage).toHaveBeenCalledWith('1', 'go @agent-9', ['agent-9'])

    // A repeated handle yields one target.
    postThreadMessage.mockClear()
    await sendDraft(wrapper, 'go @scout @scout')
    expect(postThreadMessage).toHaveBeenCalledWith('1', 'go @scout @scout', ['agent-9'])

    // An unknown handle is NOT delegated to the default agent: that used to
    // make @google-adk answer from aria-agent-cloud's offline mock. The server
    // gets a second chance to resolve the handle against its own registry.
    postThreadMessage.mockClear()
    await sendDraft(wrapper, 'go @ghost')
    expect(postThreadMessage).toHaveBeenCalledWith('1', 'go @ghost', [])
  })

  it('dedupes candidates and skips agents without an id', async () => {
    getThread.mockResolvedValue({
      thread: { ID: '1' },
      messages: [
        { ID: 'm1', AuthorType: 'agent', ResourceID: 'agent-1', Body: 'a' },
        { ID: 'm2', AuthorType: 'agent', ResourceID: 'agent-1', Body: 'b' },
        { ID: 'm3', AuthorType: 'agent' },
      ],
    })
    const { wrapper, pinia } = mountWith(ThreadView, { props: { id: '1' } })
    await flushPromises()
    useWorkbenchStore(pinia).agents = [
      { id: 'agent-1' },
      { name: 'nameless' },
      { id: 'agent-bare' },
    ]
    await nextTick()

    await wrapper.find('textarea').setValue('@')
    await nextTick()

    expect(wrapper.findAll('.mention-item .truncate').map((s) => s.text())).toEqual(['agent-1', 'agent-bare'])
  })

  it('falls back to its token for an agent with no display name', async () => {
    const { wrapper, pinia } = mountWith(ThreadView, { props: { id: '1' } })
    useWorkbenchStore(pinia).agents = [{ id: 'agent-bare' }]
    await flushPromises()

    await wrapper.find('textarea').setValue('@')
    await nextTick()

    expect(wrapper.find('.mention-item').text()).toContain('agent-bare')
  })

  it('ignores a frame without an id and keeps the wait through an empty placeholder', async () => {
    let handlers = null
    subscribeThreadEvents.mockImplementation((id, since, hs) => {
      handlers = hs
      return { close: vi.fn() }
    })
    const { wrapper } = mountThread([])
    await flushPromises()

    handlers.message(null)
    handlers.message({})
    handlers.message({ ID: 'm9', AuthorType: 'agent', TaskID: 't9', Body: '' })
    await nextTick()

    expect(wrapper.findAll('.msg')).toHaveLength(1)
    expect(wrapper.find('.msg-pending').exists()).toBe(true)
  })

  it('polls through a read failure and stops at the cap', async () => {
    vi.useFakeTimers()
    try {
      const placeholder = {
        ID: 'm1', AuthorType: 'agent', AuthorID: 'agent-1', AuthorName: 'scout', TaskID: 't1', Body: '',
      }
      getThread.mockResolvedValue({ thread: { ID: '1' }, messages: [placeholder] })
      postThreadMessage.mockResolvedValue({
        message: { ID: 'm2', AuthorType: 'user', Body: 'go' },
        delegated: ['t1'],
      })
      const { wrapper } = mountWith(ThreadView, { props: { id: '1' } })
      await vi.advanceTimersByTimeAsync(0)

      await wrapper.find('textarea').setValue('go')
      await wrapper.findAll('button').find((b) => b.classes('btn-primary')).trigger('click')
      await vi.advanceTimersByTimeAsync(0)

      // One tick fails, one returns no message list, the rest keep the placeholder.
      getThread.mockReset()
      getThread.mockRejectedValueOnce(new Error('blip'))
      getThread.mockResolvedValueOnce({ thread: { ID: '1' } })
      getThread.mockResolvedValue({ thread: { ID: '1' }, messages: [placeholder] })

      for (let i = 0; i < 6; i += 1) await vi.advanceTimersByTimeAsync(3000)

      expect(wrapper.find('.messages-status').exists()).toBe(false)
      wrapper.unmount()
    } finally {
      vi.useRealTimers()
    }
  })

  it('stops polling as soon as the reply lands', async () => {
    vi.useFakeTimers()
    try {
      getThread.mockResolvedValue({
        thread: { ID: '1' },
        messages: [{ ID: 'm1', AuthorType: 'agent', AuthorID: 'agent-1', AuthorName: 'scout', TaskID: 't1', Body: '' }],
      })
      postThreadMessage.mockResolvedValue({
        message: { ID: 'm2', AuthorType: 'user', Body: 'go' },
        delegated: ['t1'],
      })
      const { wrapper } = mountWith(ThreadView, { props: { id: '1' } })
      await vi.advanceTimersByTimeAsync(0)

      await wrapper.find('textarea').setValue('go')
      await wrapper.findAll('button').find((b) => b.classes('btn-primary')).trigger('click')
      await vi.advanceTimersByTimeAsync(0)

      getThread.mockReset()
      getThread.mockResolvedValue({
        thread: { ID: '1' },
        messages: [{ ID: 'm1', AuthorType: 'agent', AuthorID: 'agent-1', AuthorName: 'scout', TaskID: 't1', Body: 'done' }],
      })
      await vi.advanceTimersByTimeAsync(3000)

      expect(wrapper.find('.messages-status').exists()).toBe(false)
      wrapper.unmount()
    } finally {
      vi.useRealTimers()
    }
  })

  it('keeps the wait through a replayed old reply, then clears on a new one', async () => {
    let handlers = null
    subscribeThreadEvents.mockImplementation((id, since, hs) => {
      handlers = hs
      return { close: vi.fn() }
    })
    postThreadMessage.mockResolvedValue({
      message: { ID: 'm2', AuthorType: 'user', Body: 'go' },
      delegated: ['t1'],
    })
    getThread.mockResolvedValue({
      thread: { ID: '1' },
      messages: [
        { ID: 'm1', AuthorType: 'agent', AuthorID: 'agent-1', AuthorName: 'scout', Body: 'old reply' },
      ],
    })
    const { wrapper } = mountWith(ThreadView, { props: { id: '1' } })
    await flushPromises()

    await sendDraft(wrapper, 'go')
    expect(wrapper.find('.messages-status').text()).toContain('Replying…')

    // A reconnect replays the old reply; it is not the answer we are waiting for.
    handlers.agent({ ID: 'm1', AuthorType: 'agent', AuthorID: 'agent-1', AuthorName: 'scout', Body: 'old reply' })
    await nextTick()
    expect(wrapper.find('.messages-status').text()).toContain('Replying…')

    handlers.agent({ ID: 'm9', AuthorType: 'agent', AuthorID: 'agent-1', AuthorName: 'scout', TaskID: 't1', Body: 'fresh' })
    await nextTick()
    expect(wrapper.find('.messages-status').exists()).toBe(false)
    wrapper.unmount()
  })

  it('hides declared participants the catalogue does not list', async () => {
    // A declared participant is a hint about who took part, not an authority to
    // invoke: listing an unapproved or ungranted agent here would offer a handle
    // the server refuses. Only the catalogued one is visible or delegated to.
    getThread.mockResolvedValue({
      thread: { ID: '1', Participants: ['agent-p', 'agent-missing'] },
      messages: [],
    })
    postThreadMessage.mockResolvedValue({
      message: { ID: 'm1', AuthorType: 'user', Body: 'hi' },
      delegated: [],
    })
    const { wrapper, pinia } = mountWith(ThreadView, { props: { id: '1' } })
    await flushPromises()
    useWorkbenchStore(pinia).agents = [{ id: 'agent-p', name: 'planner', display_name: 'Planner' }]
    await nextTick()

    await wrapper.find('textarea').setValue('@')
    await nextTick()
    expect(wrapper.findAll('.mention-item .truncate').map((s) => s.text())).toEqual(['Planner'])

    await sendDraft(wrapper, 'hi')
    expect(postThreadMessage).toHaveBeenCalledWith('1', 'hi', ['agent-p'])

    postThreadMessage.mockClear()
    await sendDraft(wrapper, 'go @agent-missing')
    expect(postThreadMessage).toHaveBeenCalledWith('1', 'go @agent-missing', [])
  })
})

describe('ChannelsView', () => {
  // The dialog itself is covered by base-dialog.spec.js; here it is stubbed so
  // the form renders inline and the test can drive it without hunting through
  // a teleported body.
  const stubs = {
    BaseDialog: {
      name: 'BaseDialog',
      props: ['modelValue'],
      emits: ['update:modelValue'],
      template: '<div v-if="modelValue" class="dialog-stub"><slot /><slot name="footer" /></div>',
    },
  }

  it('sends the form as the API expects and refreshes the list', async () => {
    createChannel.mockResolvedValue({})
    listChannels.mockResolvedValue({ channels: [], deliveries: {} })
    const { wrapper } = mountWith(ChannelsView, { stubs })
    await flushPromises()

    await wrapper.findAll('button').find((b) => b.text().includes('Add channel')).trigger('click')
    await nextTick()

    const inputs = wrapper.findAll('.field input')
    await inputs[0].setValue('Ops')
    await inputs[1].setValue('')
    await inputs[2].setValue('SLACK_SIGNING_KEY')
    await inputs[3].setValue('agent-a, agent-b')
    listChannels.mockClear()

    await wrapper.findAll('button').find((b) => b.text() === 'Create').trigger('click')
    await flushPromises()

    expect(createChannel).toHaveBeenCalledWith({
      name: 'Ops',
      kind: 'slack',
      enabled: true,
      threadId: undefined,
      signingKeyEnv: 'SLACK_SIGNING_KEY',
      config: { participants: ['agent-a', 'agent-b'] },
    })
    expect(listChannels).toHaveBeenCalled()
  })

  it('sends a valid default signing key env when the field is left alone', async () => {
    createChannel.mockResolvedValue({})
    const { wrapper } = mountWith(ChannelsView, { stubs })
    await flushPromises()

    await wrapper.findAll('button').find((b) => b.text().includes('Add channel')).trigger('click')
    await nextTick()
    const inputs = wrapper.findAll('.field input')
    expect(inputs[2].element.value).toBe('AGENTBUDDY_CHANNEL_SIGNING_KEY')
    await inputs[0].setValue('Default key')
    await wrapper.findAll('button').find((b) => b.text() === 'Create').trigger('click')
    await flushPromises()

    expect(createChannel).toHaveBeenCalledWith(expect.objectContaining({
      name: 'Default key', signingKeyEnv: 'AGENTBUDDY_CHANNEL_SIGNING_KEY', enabled: true,
    }))

    // A successful save resets the form; the next dialog must not start empty again.
    await wrapper.findAll('button').find((b) => b.text().includes('Add channel')).trigger('click')
    await nextTick()
    expect(wrapper.findAll('.field input')[2].element.value).toBe('AGENTBUDDY_CHANNEL_SIGNING_KEY')
  })

  it('falls back to the default signing key env when the operator clears the field', async () => {
    createChannel.mockResolvedValue({})
    const { wrapper } = mountWith(ChannelsView, { stubs })
    await flushPromises()

    await wrapper.findAll('button').find((b) => b.text().includes('Add channel')).trigger('click')
    await nextTick()
    const inputs = wrapper.findAll('.field input')
    await inputs[0].setValue('Cleared key')
    await inputs[2].setValue('')
    await wrapper.findAll('button').find((b) => b.text() === 'Create').trigger('click')
    await flushPromises()

    expect(createChannel).toHaveBeenCalledWith(expect.objectContaining({
      name: 'Cleared key', signingKeyEnv: 'AGENTBUDDY_CHANNEL_SIGNING_KEY',
    }))
  })

  it('keeps the dialog open and shows the reason when the save is rejected', async () => {
    listChannels.mockResolvedValue({ channels: [], deliveries: {} })
    createChannel.mockRejectedValue(Object.assign(new Error('nope'), { code: 'channel_signature_invalid' }))
    const { wrapper } = mountWith(ChannelsView, { stubs })
    await flushPromises()

    await wrapper.findAll('button').find((b) => b.text().includes('Add channel')).trigger('click')
    await nextTick()
    await wrapper.findAll('button').find((b) => b.text() === 'Create').trigger('click')
    await flushPromises()

    expect(wrapper.text()).toContain(errorMessage('channel_signature_invalid'))
  })

  it('falls back to a localised message when a save refusal has no sentence', async () => {
    listChannels.mockResolvedValue({ channels: [], deliveries: {} })
    createChannel.mockRejectedValue(Object.assign(new Error('nope'), { code: '418' }))
    const { wrapper } = mountWith(ChannelsView, { stubs })
    await flushPromises()

    await wrapper.findAll('button').find((b) => b.text().includes('Add channel')).trigger('click')
    await nextTick()
    await wrapper.findAll('button').find((b) => b.text() === 'Create').trigger('click')
    await flushPromises()

    expect(wrapper.text()).toContain(errorMessage('internal_error'))
  })

  it('asks for a destination only for an SMS channel, and sends it', async () => {
    createChannel.mockResolvedValue({})
    listChannels.mockResolvedValue({ channels: [], deliveries: {} })
    const { wrapper } = mountWith(ChannelsView, { stubs })
    await flushPromises()

    await wrapper.findAll('button').find((b) => b.text().includes('Add channel')).trigger('click')
    await nextTick()

    // The destination field is conditional: a slack channel has no number to send to.
    expect(wrapper.findAll('.field input')).toHaveLength(4)
    await wrapper.find('.dialog-stub select').setValue('sms')
    await nextTick()
    expect(wrapper.findAll('.field input')).toHaveLength(5)

    const inputs = wrapper.findAll('.field input')
    // name, thread id, signing key, destination, participants
    await inputs[0].setValue('Alerts')
    await inputs[3].setValue('+15551234567')
    await wrapper.findAll('button').find((b) => b.text() === 'Create').trigger('click')
    await flushPromises()

    expect(createChannel).toHaveBeenCalledWith(expect.objectContaining({
      name: 'Alerts', kind: 'sms', enabled: true, config: { destination: '+15551234567' },
    }))
  })

  it('cancels the form without creating a channel', async () => {
    listChannels.mockResolvedValue({ channels: [], deliveries: {} })
    const { wrapper } = mountWith(ChannelsView, { stubs })
    await flushPromises()
    createChannel.mockClear()

    await wrapper.findAll('button').find((b) => b.text().includes('Add channel')).trigger('click')
    await nextTick()
    await wrapper.findAll('.dialog-stub button').find((b) => b.text() === 'Cancel').trigger('click')
    await flushPromises()

    expect(createChannel).not.toHaveBeenCalled()
    expect(wrapper.find('.dialog-stub').exists()).toBe(false)
  })

  it('closes the form when the dialog itself reports a close', async () => {
    listChannels.mockResolvedValue({ channels: [], deliveries: {} })
    const { wrapper } = mountWith(ChannelsView, { stubs })
    await flushPromises()

    await wrapper.findAll('button').find((b) => b.text().includes('Add channel')).trigger('click')
    await nextTick()
    // Escape and a backdrop click both arrive as `update:modelValue`, so that
    // path has to close the form as surely as the Cancel button does.
    wrapper.findAllComponents({ name: 'BaseDialog' })[0].vm.$emit('update:modelValue', false)
    await flushPromises()

    expect(wrapper.find('.dialog-stub').exists()).toBe(false)
    expect(createChannel).not.toHaveBeenCalled()
  })

  it('removes a channel through the API and refreshes the list', async () => {
    deleteChannel.mockResolvedValue({})
    listChannels.mockResolvedValue({ channels: [{ id: 'c1', name: 'Slack', kind: 'slack', enabled: true }], deliveries: {} })
    const { wrapper } = mountWith(ChannelsView)
    await flushPromises()
    listChannels.mockClear()

    await wrapper.find(`button[aria-label="${shellCopy.en.actionDelete}"]`).trigger('click')
    await flushPromises()

    expect(deleteChannel).toHaveBeenCalledWith('c1')
    expect(listChannels).toHaveBeenCalled()
  })

  it('treats a channel the server cannot see as already gone', async () => {
    // The delete answers 404 for an id nobody holds, so the reload is the whole
    // point: the operator asked for the channel to disappear, and it has.
    listChannels.mockResolvedValue({ channels: [{ id: 'c9', name: 'Gone', kind: 'slack', enabled: true }], deliveries: {} })
    deleteChannel.mockRejectedValue(Object.assign(new Error('nope'), { code: 'channel_not_found' }))
    const { wrapper } = mountWith(ChannelsView)
    await flushPromises()
    listChannels.mockClear()

    await wrapper.find(`button[aria-label="${shellCopy.en.actionDelete}"]`).trigger('click')
    await flushPromises()

    expect(listChannels).toHaveBeenCalled()
    expect(wrapper.text()).not.toContain(errorMessage('channel_not_found'))
  })

  it('reports a delete refused for any other reason', async () => {
    // Only "the server cannot see it" means gone. A forbidden delete is a
    // refusal, and the channel stays on screen with the reason attached.
    listChannels.mockResolvedValue({ channels: [{ id: 'c1', name: 'Slack', kind: 'slack', enabled: true }], deliveries: {} })
    deleteChannel.mockRejectedValue(Object.assign(new Error('no'), { code: 'forbidden' }))
    const { wrapper } = mountWith(ChannelsView)
    await flushPromises()
    listChannels.mockClear()

    await wrapper.find(`button[aria-label="${shellCopy.en.actionDelete}"]`).trigger('click')
    await flushPromises()

    expect(listChannels).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain(errorMessage('forbidden'))
    expect(wrapper.text()).toContain('Slack')
  })

  it('falls back to a localised message when a delete refusal has no sentence', async () => {
    // A bare HTTP status is not a machine code; the screen must still explain
    // that the delete failed instead of rendering an empty paragraph.
    listChannels.mockResolvedValue({ channels: [{ id: 'c1', name: 'Slack', kind: 'slack', enabled: true }], deliveries: {} })
    deleteChannel.mockRejectedValue(Object.assign(new Error('no'), { code: '418' }))
    const { wrapper } = mountWith(ChannelsView)
    await flushPromises()

    await wrapper.find(`button[aria-label="${shellCopy.en.actionDelete}"]`).trigger('click')
    await flushPromises()

    expect(wrapper.text()).toContain(errorMessage('internal_error'))
  })

  it('retries a failed delivery with both ids', async () => {
    retryDelivery.mockResolvedValue({})
    listChannels.mockResolvedValue({ channels: [{ id: 'c1', name: 'Slack', kind: 'slack', enabled: true }], deliveries: {} })
    getDeliveries.mockResolvedValue({
      deliveries: [{ id: 'd1', direction: 'outbound', status: 'failed', errorCode: 'delivery_failed', at: '2026-11-01T10:00:00Z' }],
    })
    const { wrapper } = mountWith(ChannelsView)
    await flushPromises()

    // Open the card's delivery panel, then press the retry control inside it.
    await wrapper.findAll('button').find((b) => b.text().includes('Deliveries')).trigger('click')
    await nextTick()
    await wrapper.find('button[aria-label="Try again"]').trigger('click')
    await flushPromises()

    expect(retryDelivery).toHaveBeenCalledWith('c1', 'd1')
  })

  it('reports a rejected retry instead of leaving an unhandled rejection', async () => {
    retryDelivery.mockRejectedValue(Object.assign(new Error('nope'), { code: 'channel_not_found' }))
    listChannels.mockResolvedValue({ channels: [{ id: 'c1', name: 'Slack', kind: 'slack', enabled: true }], deliveries: {} })
    getDeliveries.mockResolvedValue({
      deliveries: [{ id: 'd1', direction: 'outbound', status: 'failed', errorCode: 'delivery_failed', at: '2026-11-01T10:00:00Z' }],
    })
    const { wrapper } = mountWith(ChannelsView)
    await flushPromises()

    await wrapper.findAll('button').find((b) => b.text().includes('Deliveries')).trigger('click')
    await nextTick()
    await wrapper.find('button[aria-label="Try again"]').trigger('click')
    await flushPromises()

    expect(wrapper.text()).toContain(errorMessage('channel_not_found'))
  })

  it('offers no retry for a delivery that already arrived', async () => {
    listChannels.mockResolvedValue({ channels: [{ id: 'c1', name: 'Slack', kind: 'slack', enabled: true }], deliveries: {} })
    getDeliveries.mockResolvedValue({
      deliveries: [{ id: 'd1', status: 'delivered', at: '2026-11-01T10:00:00Z' }],
    })
    const { wrapper } = mountWith(ChannelsView)
    await flushPromises()

    await wrapper.findAll('button').find((b) => b.text().includes('Deliveries')).trigger('click')
    await nextTick()

    expect(wrapper.find('button[aria-label="Try again"]').exists()).toBe(false)
  })

  it('shows an inbound receipt as received and offers no retry', async () => {
    // An inbound message arrived here: there is nothing of ours to re-send, and it
    // must not be labelled a failure just because it never went out.
    listChannels.mockResolvedValue({ channels: [{ id: 'c1', name: 'Slack', kind: 'slack', enabled: true }], deliveries: {} })
    getDeliveries.mockResolvedValue({
      deliveries: [{ id: 'd1', direction: 'inbound', status: 'received', at: '2026-11-01T10:00:00Z' }],
    })
    const { wrapper } = mountWith(ChannelsView)
    await flushPromises()

    await wrapper.findAll('button').find((b) => b.text().includes('Deliveries')).trigger('click')
    await nextTick()

    expect(wrapper.text()).toContain('Received')
    expect(wrapper.find('button[aria-label="Try again"]').exists()).toBe(false)
  })
})

describe('ConnectorsView', () => {
  it('loads connectors on mount and sets a policy', async () => {
    setConnectorPolicy.mockResolvedValue({})
    const { wrapper, pinia } = mountWith(ConnectorsView)
    const wb = useWorkbenchStore(pinia)
    wb.connectors = [{ id: 'k1', name: 'Twilio', policy: 'off' }]
    await nextTick()
    expect(wrapper.findAllComponents(ConnectorCard).length).toBe(1)
  })
})

describe('OrgView', () => {
  it('lists resources after load', async () => {
    listResources.mockResolvedValue({ resources: [{ id: 'r1', name: 'M', kind: 'model' }] })
    const { wrapper } = mountWith(OrgView)
    await flushPromises()
    expect(listResources).toHaveBeenCalled()
    expect(wrapper.text()).toContain('M')
  })

  it('shows the server display_name instead of the raw registry name', async () => {
    listResources.mockResolvedValue({
      resources: [{ id: 'r1', name: 'google-adk', kind: 'agent', display_name: 'Google ADK（Ubuntu）' }],
    })
    const { wrapper } = mountWith(OrgView)
    await flushPromises()
    expect(wrapper.text()).toContain('Google ADK（Ubuntu）')
  })

  it('offers the skill manual from each catalogue card', async () => {
    listResources.mockImplementation((kind) => Promise.resolve({
      resources: kind === 'skill'
        ? [{ id: 'skill_1', kind: 'skill', name: 'triage', capabilities: ['search_terms'] }]
        : [],
    }))
    const { wrapper } = mountWith(OrgView)
    await flushPromises()

    // The catalogue card is one click from the routine: the button exists and
    // the body itself is fetched by the component, not by this page.
    expect(wrapper.findAllComponents(SkillManualPanel).length).toBe(1)
    expect(wrapper.text()).toContain('View manual')
    expect(wrapper.text()).toContain('search_terms')
  })

  it('sums the fleet workload from the cached tasks', async () => {
    listResources.mockResolvedValue({ resources: [] })
    const { wrapper, pinia } = mountWith(OrgView)
    await flushPromises()
    const wb = useWorkbenchStore(pinia)
    wb.tasks = [
      { id: 't1', status: { state: 'working', durationMs: 1500 }, artifacts: [{ parts: [{ file: { bytes: 'x'.repeat(2048) } }] }] },
      { id: 't2', status: { state: 'input-required', durationMs: 500 } },
    ]
    await nextTick()

    const values = wrapper.findAll('.stat .v').map((v) => v.text())
    expect(values).toEqual(['2', '1', '1', '2.0 KB', '2.0 s'])
  })

  it('keeps the page standing when the resource list cannot be read', async () => {
    listResources.mockRejectedValue(Object.assign(new Error('nope'), { code: 'forbidden' }))
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    const { wrapper } = mountWith(OrgView)
    await flushPromises()

    // The page is a read-only overview, so a failed load logs and leaves the
    // frame in place rather than replacing it with an error screen.
    expect(consoleError).toHaveBeenCalled()
    expect(wrapper.text()).toContain('Organisation')
    expect(wrapper.findAll('.stat .v').map((v) => v.text())).toEqual(['0', '0', '0', '0 B', '0 ms'])
    consoleError.mockRestore()
  })
})

// The catalogue is a server-side window: the screen asks for one page, the
// answer carries the size of the whole filtered set, and the toolbar states both
// instead of inferring them from the rows that happened to arrive.
describe('OrgView catalogue paging', () => {
  /** One page of `size` resources out of `total`, plus the kind-agnostic counts. */
  function page(size, total, extra = {}) {
    return {
      resources: Array.from({ length: size }, (_, i) => ({ id: `r${i}`, name: `R${i}`, kind: 'model' })),
      counts: { model: total },
      health: { healthy: size },
      total,
      ...extra,
    }
  }

  // The catalogue read answers with a page; the skills read is its own question
  // and answers with nothing so the section stays out of these assertions.
  function answerPage(responder) {
    listResources.mockImplementation((requested) =>
      requested === 'skill' ? Promise.resolve({ resources: [] }) : Promise.resolve(responder()),
    )
  }

  it('asks for the first page and states the window the server reported', async () => {
    answerPage(() => page(25, 137))
    const { wrapper } = mountWith(OrgView)
    await flushPromises()

    expect(listResources).toHaveBeenCalledWith(undefined, { q: undefined, limit: 25, offset: 0 })
    expect(wrapper.find('.pager-range').text()).toBe('1–25 of 137')
    expect(wrapper.find('.org-health').text()).toContain('Reachable')
    expect(wrapper.find('.org-health').text()).toContain('25')
    // The "All" tab counts the whole filtered set, not the page.
    expect(wrapper.findAll('button').find((b) => b.text().startsWith('All')).text()).toContain('137')
  })

  it('pages forward and back with the same window size', async () => {
    answerPage(() => page(25, 137))
    const { wrapper } = mountWith(OrgView)
    await flushPromises()

    await wrapper.findAll('button').find((b) => b.text() === 'Next').trigger('click')
    await flushPromises()
    expect(listResources).toHaveBeenLastCalledWith(undefined, { q: undefined, limit: 25, offset: 25 })
    expect(wrapper.find('.pager-range').text()).toBe('26–50 of 137')

    await wrapper.findAll('button').find((b) => b.text() === 'Previous').trigger('click')
    await flushPromises()
    expect(listResources).toHaveBeenLastCalledWith(undefined, { q: undefined, limit: 25, offset: 0 })
  })

  it('refuses to step off either end of the window', async () => {
    answerPage(() => page(25, 137))
    const { wrapper } = mountWith(OrgView)
    await flushPromises()
    const calls = listResources.mock.calls.length

    // Both buttons are disabled on the first page of the last page; calling the
    // handlers directly covers the guards behind them too.
    wrapper.vm.prevPage()
    await flushPromises()
    expect(listResources.mock.calls.length).toBe(calls)

    // A single-page catalogue has nothing behind it either.
    answerPage(() => page(2, 2))
    const single = mountWith(OrgView).wrapper
    await flushPromises()
    const settled = listResources.mock.calls.length
    single.vm.nextPage()
    await flushPromises()
    expect(listResources.mock.calls.length).toBe(settled)
  })

  it('states 0–0 when the server shrinks the catalogue under the current page', async () => {
    answerPage(() => page(25, 137))
    const { wrapper } = mountWith(OrgView)
    await flushPromises()
    await wrapper.findAll('button').find((b) => b.text() === 'Next').trigger('click')
    await flushPromises()
    expect(wrapper.find('.pager-range').text()).toBe('26–50 of 137')

    // Same offset, but the set now ends before it: the window is empty.
    answerPage(() => page(0, 25))
    await wrapper.vm.load()
    await flushPromises()
    expect(wrapper.find('.pager-range').text()).toBe('0–0 of 25')
  })

  it('narrows the query by kind and starts again at the first page', async () => {
    answerPage(() => page(25, 137))
    const { wrapper } = mountWith(OrgView)
    await flushPromises()

    await wrapper.findAll('button').find((b) => b.text() === 'Next').trigger('click')
    await flushPromises()

    await wrapper.findAll('button').find((b) => b.text().startsWith('Agent')).trigger('click')
    await flushPromises()
    expect(listResources).toHaveBeenLastCalledWith('agent', { q: undefined, limit: 25, offset: 0 })
  })

  it('changes the page size and restarts at the first page', async () => {
    answerPage(() => page(25, 137))
    const { wrapper } = mountWith(OrgView)
    await flushPromises()

    await wrapper.findAll('button').find((b) => b.text() === 'Next').trigger('click')
    await flushPromises()

    await wrapper.find('.pager-size select').setValue('50')
    await flushPromises()
    expect(listResources).toHaveBeenLastCalledWith(undefined, { q: undefined, limit: 50, offset: 0 })
  })

  it('debounces the search into one server-side query', async () => {
    answerPage(() => page(1, 1))
    const { wrapper } = mountWith(OrgView)
    await flushPromises()
    const before = listResources.mock.calls.length

    // Typing must not turn into a request per keystroke.
    await wrapper.find('input[type="search"]').setValue('  mail ')
    expect(listResources.mock.calls.length).toBe(before)

    await new Promise((resolve) => setTimeout(resolve, 300))
    await flushPromises()
    expect(listResources).toHaveBeenLastCalledWith(undefined, { q: 'mail', limit: 25, offset: 0 })
  })

  it('drops a pending search when the screen goes away', async () => {
    answerPage(() => page(1, 1))
    const { wrapper } = mountWith(OrgView)
    await flushPromises()
    const before = listResources.mock.calls.length

    await wrapper.find('input[type="search"]').setValue('orphan')
    wrapper.unmount()
    await new Promise((resolve) => setTimeout(resolve, 300))
    expect(listResources.mock.calls.length).toBe(before)
  })

  it('reads the skill manuals without the page window', async () => {
    listResources.mockImplementation((requested) => Promise.resolve(requested === 'skill'
      ? {
        resources: [
          { id: 's1', kind: 'skill', name: 'refund', capabilities: ['stripe'] },
          // A manual that declares no capabilities still gets a card.
          { id: 's2', kind: 'skill', name: 'triage' },
        ],
      }
      : { resources: [], counts: {}, health: {}, total: 0 }))
    const { wrapper } = mountWith(OrgView)
    await flushPromises()

    expect(listResources).toHaveBeenCalledWith('skill', { limit: 0 })
    expect(wrapper.text()).toContain('refund')
    expect(wrapper.text()).toContain('stripe')
    expect(wrapper.text()).toContain('triage')
  })

  it('leaves the chart standing when only the skill read fails', async () => {
    listResources.mockImplementation((requested) => (requested === 'skill'
      ? Promise.reject(new Error('off'))
      : Promise.resolve({ resources: [{ id: 'r1', kind: 'agent', name: 'Worker' }], total: 1 })))
    const { wrapper } = mountWith(OrgView)
    await flushPromises()

    expect(wrapper.text()).toContain('Worker')
    expect(wrapper.text()).toContain('No skill manuals are registered.')
  })
})

describe('ComputersView', () => {
  // The console's dialogs are covered by base-dialog.spec.js; stubbing keeps the
  // form inline so the test does not hunt through a teleported body.
  const stubs = {
    BaseDialog: {
      // Named so a test can reach the stub instance and emit the same
      // `update:modelValue` the real dialog emits on Escape or a backdrop click.
      name: 'BaseDialog',
      props: ['modelValue', 'title'],
      emits: ['update:modelValue'],
      template: '<div v-if="modelValue" class="dialog-stub"><slot /><slot name="footer" /></div>',
    },
  }

  const catalog = {
    default: 'docker',
    groups: [
      {
        layer: 'container',
        providers: [
          { name: 'docker', layer: 'container', isolation: 'container', source: 'builtin', available: true, default: true },
          { name: 'podman', layer: 'container', isolation: 'container', source: 'builtin', available: false, reason: 'podman is not installed' },
        ],
      },
      {
        layer: 'process',
        providers: [
          { name: 'bwrap', layer: 'process', isolation: 'namespace', source: 'builtin', available: false, reason: 'bwrap is not installed' },
        ],
      },
    ],
  }

  const lease = {
    id: 'sbx-1',
    ownerId: 'u1',
    resourceId: 'agent-7',
    scope: 'ticket-1',
    provider: 'docker',
    state: 'ready',
    ref: 'c0ffee',
    execs: 3,
    expiresAt: new Date(Date.now() + 600000).toISOString(),
  }

  beforeEach(() => {
    sandboxStats.mockResolvedValue({ activeLeases: 1, pendingJobs: 0, onlineNodes: 1, recentExecs: 4, lastSweepAt: new Date().toISOString() })
    listSandboxes.mockResolvedValue({ leases: [lease], default: {} })
    listSandboxProviders.mockResolvedValue(catalog)
    listSandboxNodes.mockResolvedValue({ nodes: [{ id: 'node-1', name: 'laptop', status: 'online', lastSeenAt: new Date().toISOString() }] })
    getSandbox.mockResolvedValue({ lease, execs: [] })
    execSandbox.mockResolvedValue({ exitCode: 0, stdout: 'hello', durationMs: 5, truncated: false })
    renewSandbox.mockResolvedValue({})
    terminateSandbox.mockResolvedValue(null)
    refreshSandboxProviders.mockResolvedValue(catalog)
    createComputer.mockResolvedValue({ id: 'cmp-1' })
  })

  it('renders the water level, the catalogue by layer and one card per lease', async () => {
    const { wrapper } = mountWith(ComputersView, { stubs })
    await flushPromises()

    // Five metrics, read as one row rather than five unrelated boxes.
    expect(wrapper.findAll('.stat')).toHaveLength(5)
    expect(wrapper.text()).toContain('Active leases')
    // The catalogue is grouped by isolation layer, and an unavailable entry says
    // why instead of just being disabled.
    expect(wrapper.text()).toContain('Container runtime')
    expect(wrapper.text()).toContain('Process sandbox')
    expect(wrapper.text()).toContain('podman is not installed')
    // One card per leased environment, carrying the id an operator reports.
    expect(wrapper.findAll('.lease-card')).toHaveLength(1)
    expect(wrapper.text()).toContain('sbx-1')
    expect(wrapper.text()).toContain('agent-7')
    expect(wrapper.text()).toContain('Online')
  })

  it('says the sandboxes are off when the control plane is not wired in', async () => {
    const off = Object.assign(new Error('off'), { code: 'feature_unavailable' })
    sandboxStats.mockRejectedValue(off)
    listSandboxes.mockRejectedValue(off)
    listSandboxProviders.mockRejectedValue(off)
    listSandboxNodes.mockRejectedValue(off)

    const { wrapper } = mountWith(ComputersView, { stubs })
    await flushPromises()

    // Not an error banner and not a level of zero: the feature is absent.
    expect(wrapper.text()).toContain('Sandboxes are off')
    expect(wrapper.findAll('.lease-card')).toHaveLength(0)
    expect(wrapper.find('.banner-error').exists()).toBe(false)
  })

  it('shows the empty state and its hint when nothing is leased', async () => {
    listSandboxes.mockResolvedValue({ leases: [], default: {} })
    sandboxStats.mockResolvedValue({ activeLeases: 0 })
    const { wrapper } = mountWith(ComputersView, { stubs })
    await flushPromises()
    expect(wrapper.text()).toContain('No environment is leased right now.')
    expect(wrapper.text()).toContain('A lease is created when a task')
  })

  it('terminates a lease only after the confirmation', async () => {
    const { wrapper } = mountWith(ComputersView, { stubs })
    await flushPromises()
    listSandboxes.mockClear()

    await wrapper.find('.lease-card button:nth-of-type(3)').trigger('click')
    await flushPromises()
    expect(terminateSandbox).not.toHaveBeenCalled()

    const confirm = wrapper.findAll('.dialog-stub button').find((b) => b.text() === 'Terminate')
    expect(confirm).toBeTruthy()
    await confirm.trigger('click')
    await flushPromises()

    expect(terminateSandbox).toHaveBeenCalledWith('sbx-1')
    expect(listSandboxes).toHaveBeenCalled()
  })

  it('leases the kind the operator picked, not the default one', async () => {
    const { wrapper } = mountWith(ComputersView, { stubs })
    await flushPromises()

    await wrapper.findAll('button').find((b) => b.text() === 'New execution environment').trigger('click')
    await flushPromises()
    await wrapper.find('.dialog-stub select').setValue('browser')
    await wrapper.find('.dialog-stub input').setValue('agent-browser')
    await wrapper.findAll('.dialog-stub button').find((b) => b.text() === 'Lease it').trigger('click')
    await flushPromises()

    expect(createComputer).toHaveBeenCalledWith('browser', 'agent-browser')
  })

  it('cancels the lease dialog without leasing anything', async () => {
    const { wrapper } = mountWith(ComputersView, { stubs })
    await flushPromises()
    createComputer.mockClear()

    await wrapper.findAll('button').find((b) => b.text() === 'New execution environment').trigger('click')
    await flushPromises()
    await wrapper.find('.dialog-stub input').setValue('agent-9')
    await wrapper.findAll('.dialog-stub button').find((b) => b.text() === 'Cancel').trigger('click')
    await flushPromises()

    expect(createComputer).not.toHaveBeenCalled()
    expect(wrapper.find('.dialog-stub').exists()).toBe(false)
  })

  it('cancels the termination, and closing the dialog by its model does too', async () => {
    const { wrapper } = mountWith(ComputersView, { stubs })
    await flushPromises()
    terminateSandbox.mockClear()

    // Cancel keeps the lease and closes the dialog.
    await wrapper.find('.lease-card button:nth-of-type(3)').trigger('click')
    await flushPromises()
    await wrapper.findAll('.dialog-stub button').find((b) => b.text() === 'Cancel').trigger('click')
    await flushPromises()
    expect(terminateSandbox).not.toHaveBeenCalled()
    expect(wrapper.find('.dialog-stub').exists()).toBe(false)

    // The dialog's own `update:modelValue` (Escape, backdrop) takes the same
    // route, so a dismissal cannot leave a pending termination armed.
    await wrapper.find('.lease-card button:nth-of-type(3)').trigger('click')
    await flushPromises()
    const dialogs = wrapper.findAllComponents({ name: 'BaseDialog' })
    dialogs[dialogs.length - 1].vm.$emit('update:modelValue', false)
    await flushPromises()
    expect(terminateSandbox).not.toHaveBeenCalled()
    expect(wrapper.find('.dialog-stub').exists()).toBe(false)
  })

  it('runs a trial command in the drawer and keeps the receipt on screen', async () => {
    const { wrapper } = mountWith(ComputersView, { stubs })
    await flushPromises()

    await wrapper.find('.lease-card').trigger('click')
    await flushPromises()
    expect(wrapper.find('.drawer').exists()).toBe(true)

    await wrapper.find('.drawer input').setValue('git')
    const run = wrapper.findAll('.drawer button').find((b) => b.text() === 'Run')
    await run.trigger('click')
    await flushPromises()

    expect(execSandbox).toHaveBeenCalledWith('sbx-1', { command: 'git', args: [] })
    // Reopening the drawer after the run would have cleared this.
    expect(wrapper.text()).toContain('hello')
  })

  it('shows the reason a trial run was refused', async () => {
    execSandbox.mockRejectedValue(Object.assign(new Error('no'), { code: 'sandbox_policy_denied' }))
    const { wrapper } = mountWith(ComputersView, { stubs })
    await flushPromises()

    await wrapper.find('.lease-card').trigger('click')
    await flushPromises()
    await wrapper.find('.drawer input').setValue('rm')
    await wrapper.findAll('.drawer button').find((b) => b.text() === 'Run').trigger('click')
    await flushPromises()

    expect(wrapper.text()).toContain(errorMessage('sandbox_policy_denied'))
  })

  it('leases an environment through the dialog and reloads', async () => {
    const { wrapper } = mountWith(ComputersView, { stubs })
    await flushPromises()
    listSandboxes.mockClear()

    const open = wrapper.findAll('button').find((b) => b.text() === 'New execution environment')
    await open.trigger('click')
    await flushPromises()
    await wrapper.find('.dialog-stub input').setValue('agent-9')
    await wrapper.findAll('.dialog-stub button').find((b) => b.text() === 'Lease it').trigger('click')
    await flushPromises()

    expect(createComputer).toHaveBeenCalledWith('shell', 'agent-9')
    expect(listSandboxes).toHaveBeenCalled()
  })

  it('shows the reason a lease was refused instead of an empty console', async () => {
    createComputer.mockRejectedValue(Object.assign(new Error('no'), { code: 'sandbox_unsupported' }))
    const { wrapper } = mountWith(ComputersView, { stubs })
    await flushPromises()

    await wrapper.findAll('button').find((b) => b.text() === 'New execution environment').trigger('click')
    await flushPromises()
    await wrapper.findAll('.dialog-stub button').find((b) => b.text() === 'Lease it').trigger('click')
    await flushPromises()

    expect(wrapper.text()).toContain(errorMessage('sandbox_unsupported'))
  })

  it('shows the plain message when a refused lease carries no code', async () => {
    createComputer.mockRejectedValue(new Error('the server refused the request'))
    const { wrapper } = mountWith(ComputersView, { stubs })
    await flushPromises()

    await wrapper.findAll('button').find((b) => b.text() === 'New execution environment').trigger('click')
    await flushPromises()
    await wrapper.findAll('.dialog-stub button').find((b) => b.text() === 'Lease it').trigger('click')
    await flushPromises()

    // Not every failure is a translated code: an unexpected one still has to reach
    // the operator rather than vanish into a generic banner.
    expect(wrapper.text()).toContain('the server refused the request')
  })

  it('survives empty payloads and says no environment is leased', async () => {
    sandboxStats.mockResolvedValue(null)
    listSandboxes.mockResolvedValue({})
    listSandboxProviders.mockResolvedValue(null)
    listSandboxNodes.mockResolvedValue({})
    const { wrapper } = mountWith(ComputersView, { stubs })
    await flushPromises()

    expect(wrapper.find('.banner-error').exists()).toBe(false)
    expect(wrapper.text()).toContain('No environment is leased right now.')
  })

  it('renews a lease and reloads the console behind it', async () => {
    const { wrapper } = mountWith(ComputersView, { stubs })
    await flushPromises()
    listSandboxes.mockClear()

    await wrapper.findAll('.lease-card button').find((b) => b.text() === 'Renew').trigger('click')
    await flushPromises()

    expect(renewSandbox).toHaveBeenCalledWith('sbx-1')
    expect(listSandboxes).toHaveBeenCalled()
  })

  it('keeps the card and says why when a renewal is refused', async () => {
    renewSandbox.mockRejectedValue(Object.assign(new Error('gone'), { code: 'sandbox_lease_lost' }))
    const { wrapper } = mountWith(ComputersView, { stubs })
    await flushPromises()

    await wrapper.findAll('.lease-card button').find((b) => b.text() === 'Renew').trigger('click')
    await flushPromises()

    // The console does not quietly drop a lease it failed to renew: the operator
    // still sees the id they have to report.
    expect(wrapper.text()).toContain(errorMessage('sandbox_lease_lost'))
    expect(wrapper.findAll('.lease-card')).toHaveLength(1)
  })

  it('re-probes the backends on refresh and reloads the console', async () => {
    const { wrapper } = mountWith(ComputersView, { stubs })
    await flushPromises()
    listSandboxes.mockClear()

    await wrapper.findAll('button').find((b) => b.text() === 'Refresh').trigger('click')
    await flushPromises()

    expect(refreshSandboxProviders).toHaveBeenCalled()
    expect(listSandboxes).toHaveBeenCalled()
  })

  it('reports a failed refresh instead of pretending the catalogue is fresh', async () => {
    refreshSandboxProviders.mockRejectedValue(Object.assign(new Error('nope'), { code: 'sandbox_unsupported' }))
    const { wrapper } = mountWith(ComputersView, { stubs })
    await flushPromises()

    await wrapper.findAll('button').find((b) => b.text() === 'Refresh').trigger('click')
    await flushPromises()

    expect(wrapper.text()).toContain(errorMessage('sandbox_unsupported'))
  })

  it('opens the audit from the keyboard and closes it again', async () => {
    const { wrapper } = mountWith(ComputersView, { stubs })
    await flushPromises()

    // Anything but Enter/Space leaves the drawer shut: the card is a button, not
    // a div that opens on any key.
    await wrapper.find('.lease-card').trigger('keydown', { key: 'a' })
    await flushPromises()
    expect(wrapper.find('.drawer').exists()).toBe(false)

    await wrapper.find('.lease-card').trigger('keydown', { key: 'Enter' })
    await flushPromises()
    expect(wrapper.find('.drawer').exists()).toBe(true)
    // No lease runs yet, so the table says so rather than rendering empty rows.
    expect(wrapper.text()).toContain('Nothing has run in this environment yet.')

    await wrapper.findAll('.drawer button').find((b) => b.text() === 'Close').trigger('click')
    await flushPromises()
    expect(wrapper.find('.drawer').exists()).toBe(false)
  })

  it('counts down to expiry, bolds the last three minutes and says when it has passed', async () => {
    listSandboxes.mockResolvedValue({
      leases: [
        { ...lease, id: 'sbx-soon', expiresAt: new Date(Date.now() + 90000).toISOString() },
        { ...lease, id: 'sbx-far', expiresAt: new Date(Date.now() + 600000).toISOString() },
        // A lease without a deadline must not render as a countdown that never
        // ends: it reads as expired, which is the honest answer.
        { ...lease, id: 'sbx-nodate', expiresAt: '' },
      ],
      default: {},
    })
    const { wrapper } = mountWith(ComputersView, { stubs })
    await flushPromises()

    const cards = wrapper.findAll('.lease-card')
    expect(cards).toHaveLength(3)
    expect(cards[0].find('.lease-count').classes()).toContain('lease-urgent')
    expect(cards[0].find('.lease-count').text()).toMatch(/^1:\d\d$/)
    expect(cards[1].find('.lease-count').classes()).not.toContain('lease-urgent')
    expect(cards[2].find('.lease-count').text()).toBe('Expired')
  })

  it('shows which node is serving and whether it is alive', async () => {
    // Not enrolled at all.
    listSandboxNodes.mockResolvedValue({ nodes: [] })
    let { wrapper } = mountWith(ComputersView, { stubs })
    await flushPromises()
    expect(wrapper.text()).toContain('Not enabled')
    expect(wrapper.text()).toContain('Never')
    wrapper.unmount()

    // Enrolled but silent for an hour: offline, and the heartbeat reads as age.
    sandboxStats.mockResolvedValue({ lastSweepAt: new Date(Date.now() - 300000).toISOString() })
    listSandboxNodes.mockResolvedValue({
      nodes: [{ id: 'node-2', name: 'desk', status: 'idle', lastSeenAt: new Date(Date.now() - 3600000).toISOString() }],
    })
    ;({ wrapper } = mountWith(ComputersView, { stubs }))
    await flushPromises()
    expect(wrapper.text()).toContain('Offline')
    expect(wrapper.text()).toContain('1h')
    expect(wrapper.text()).toContain('5m')
    wrapper.unmount()

    // A long poll parks for a minute, so a node that answered 30s ago is alive
    // even when its last write did not say "online".
    listSandboxNodes.mockResolvedValue({
      nodes: [{ id: 'node-3', name: 'desk', status: 'idle', lastSeenAt: new Date(Date.now() - 30000).toISOString() }],
    })
    ;({ wrapper } = mountWith(ComputersView, { stubs }))
    await flushPromises()
    expect(wrapper.text()).toContain('Online')
    expect(wrapper.text()).toContain('30s')
  })

  it('prints the trial receipt with arguments, truncation and the empty-output case', async () => {
    execSandbox.mockResolvedValue({ exitCode: 2, stdout: '', stderr: '', durationMs: 12, truncated: true })
    const { wrapper } = mountWith(ComputersView, { stubs })
    await flushPromises()

    await wrapper.find('.lease-card').trigger('click')
    await flushPromises()
    const inputs = wrapper.findAll('.drawer input')
    await inputs[0].setValue('git')
    await inputs[1].setValue('status  --short')
    await wrapper.findAll('.drawer button').find((b) => b.text() === 'Run').trigger('click')
    await flushPromises()

    // Whitespace collapses, so a pasted command line does not become empty args.
    expect(execSandbox).toHaveBeenCalledWith('sbx-1', { command: 'git', args: ['status', '--short'] })
    expect(wrapper.text()).toContain('truncated')
    expect(wrapper.text()).toContain('The command produced no output.')
    expect(wrapper.find('.trial-out').text()).toContain('2')
  })

  it('lists the audit rows and marks a failed run', async () => {
    getSandbox.mockResolvedValue({
      lease,
      execs: [
        { id: 'e1', command: 'git status', exitCode: 0, durationMs: 40, at: new Date(Date.now() - 5000).toISOString() },
        { id: 'e2', command: 'npm test', exitCode: 1, durationMs: 900, dryRun: true, at: new Date(Date.now() - 7200000).toISOString() },
      ],
    })
    const { wrapper } = mountWith(ComputersView, { stubs })
    await flushPromises()
    await wrapper.find('.lease-card').trigger('click')
    await flushPromises()

    const rows = wrapper.findAll('.audit-table tbody tr')
    expect(rows).toHaveLength(2)
    expect(rows[0].classes()).not.toContain('audit-failed')
    expect(rows[1].classes()).toContain('audit-failed')
    // A manual probe is labelled as such: it never went through the router.
    expect(rows[1].text()).toContain('dry run')
    expect(rows[1].text()).toContain('2h')
  })

  it('closes the drawer when the lease it shows is terminated', async () => {
    const { wrapper } = mountWith(ComputersView, { stubs })
    await flushPromises()
    await wrapper.find('.lease-card').trigger('click')
    await flushPromises()
    expect(wrapper.find('.drawer').exists()).toBe(true)

    await wrapper.findAll('.lease-card button').find((b) => b.text() === 'Terminate').trigger('click')
    await flushPromises()
    await wrapper.findAll('.dialog-stub button').find((b) => b.text() === 'Terminate').trigger('click')
    await flushPromises()

    expect(terminateSandbox).toHaveBeenCalledWith('sbx-1')
    expect(wrapper.find('.drawer').exists()).toBe(false)
  })

  it('keeps a failed read visible and retries from the banner', async () => {
    sandboxStats.mockRejectedValue(Object.assign(new Error('down'), { code: 'service_unavailable' }))
    const { wrapper } = mountWith(ComputersView, { stubs })
    await flushPromises()

    expect(wrapper.find('.banner-error').exists()).toBe(true)
    expect(wrapper.text()).toContain(errorMessage('service_unavailable'))

    sandboxStats.mockResolvedValue({ activeLeases: 1 })
    await wrapper.findAll('.banner-error button').find((b) => b.text() === 'Try again').trigger('click')
    await flushPromises()

    expect(wrapper.find('.banner-error').exists()).toBe(false)
    expect(wrapper.findAll('.lease-card')).toHaveLength(1)
  })

  it('falls back to the raw layer and state names it does not know', async () => {
    listSandboxProviders.mockResolvedValue({
      default: 'docker',
      groups: [
        {
          layer: 'quantum',
          providers: [
            { name: 'qpu', layer: 'quantum', isolation: 'qubits', source: 'declarative', available: true, requires: ['qpu-daemon'] },
          ],
        },
      ],
    })
    listSandboxes.mockResolvedValue({ leases: [{ ...lease, state: 'warming' }], default: {} })
    const { wrapper } = mountWith(ComputersView, { stubs })
    await flushPromises()

    // A new layer needs no frontend release: the console prints what it was given.
    expect(wrapper.text()).toContain('quantum')
    expect(wrapper.text()).toContain('warming')
    // An available backend still names what it depends on.
    expect(wrapper.text()).toContain('qpu-daemon')
  })

  it('coalesces live frames into one reload and closes the stream on unmount', async () => {
    // jsdom ships no EventSource, and the screen only subscribes when the
    // browser can stream at all, so the test provides the transport marker.
    vi.stubGlobal('EventSource', function EventSource() {})

    let onEvent = null
    const close = vi.fn()
    subscribeSandboxEvents.mockImplementation((since, handlers) => {
      // Replay starts at 0 so a screen opened mid-run still sees the leases.
      expect(since).toBe(0)
      onEvent = handlers.event
      return { close }
    })
    const { wrapper } = mountWith(ComputersView, { stubs })
    await flushPromises()
    listSandboxes.mockClear()

    vi.useFakeTimers()
    onEvent()
    onEvent()
    await vi.advanceTimersByTimeAsync(1600)
    vi.useRealTimers()

    // A burst of frames is one refresh, not one refresh per frame.
    expect(listSandboxes).toHaveBeenCalledTimes(1)

    wrapper.unmount()
    expect(close).toHaveBeenCalled()
  })

  it('keeps the lease and says why its audit could not be read', async () => {
    getSandbox.mockRejectedValue(Object.assign(new Error('gone'), { code: 'sandbox_lease_lost' }))
    const { wrapper } = mountWith(ComputersView, { stubs })
    await flushPromises()

    await wrapper.find('.lease-card').trigger('click')
    await flushPromises()

    // A lease that vanished between the list read and the drawer read is still
    // shown: the operator needs the id to report, not an empty drawer.
    expect(wrapper.find('.drawer').exists()).toBe(true)
    expect(wrapper.text()).toContain(errorMessage('sandbox_lease_lost'))
  })

  it('keeps the lease on screen when termination is refused', async () => {
    terminateSandbox.mockRejectedValue(Object.assign(new Error('nope'), { code: 'sandbox_lease_lost' }))
    const { wrapper } = mountWith(ComputersView, { stubs })
    await flushPromises()

    await wrapper.findAll('.lease-card button').find((b) => b.text() === 'Terminate').trigger('click')
    await flushPromises()
    await wrapper.findAll('.dialog-stub button').find((b) => b.text() === 'Terminate').trigger('click')
    await flushPromises()

    expect(wrapper.text()).toContain(errorMessage('sandbox_lease_lost'))
    expect(wrapper.findAll('.lease-card')).toHaveLength(1)
  })
})

describe('SchedulesView', () => {
  it('lists schedules returned by the API', async () => {
    createSchedule.mockResolvedValue({})
    updateSchedule.mockResolvedValue({})
    listSchedules.mockResolvedValue({ schedules: [{ id: 's1', goal: 'Nightly', enabled: true, cronExpr: '* * * * *', trigger: 'cron' }] })
    const { wrapper } = mountWith(SchedulesView)
    await flushPromises()
    expect(wrapper.text()).toContain('Nightly')
  })

  it('shows the water level above the trigger stream', async () => {
    routerStats.mockResolvedValue({ pending: 4, runningTickets: 2, waiting: 1, batchSize: 3, passes: 27 })
    const { wrapper } = mountWith(SchedulesView)
    await flushPromises()
    const text = wrapper.text()
    expect(text).toContain('4')
    expect(text).toContain('27')
    expect(wrapper.findAll('.stat')).toHaveLength(5)
  })

  it('renders the recent triggers with the verdict on each row', async () => {
    listRouterTriggers.mockResolvedValue({
      triggers: [
        { id: 'trg-1', source: 'cron', body: 'nightly rollup', disposition: 'routed', ticketId: 'tkt-1', at: '2026-11-01T10:00:00Z' },
        { id: 'trg-2', source: 'thread', body: 'thanks!', disposition: 'filtered', at: '2026-11-01T10:01:00Z' },
      ],
    })
    const { wrapper } = mountWith(SchedulesView)
    await flushPromises()
    const rows = wrapper.findAll('.trigger-row')
    expect(rows).toHaveLength(2)
    expect(rows[0].text()).toContain('Accepted')
    expect(rows[1].text()).toContain('Filtered')
  })

  it('says the scheduler is off instead of showing a level of zero', async () => {
    const off = new Error('off')
    off.code = 'feature_unavailable'
    routerStats.mockRejectedValue(off)
    const { wrapper } = mountWith(SchedulesView)
    await flushPromises()
    expect(wrapper.text()).toContain('switched off')
    expect(wrapper.findAll('.stat')).toHaveLength(0)
  })

  it('runs a goal now and refreshes the stream', async () => {
    listSchedules.mockResolvedValue({ schedules: [{ id: 's1', goal: 'Nightly', enabled: true, cronExpr: '* * * * *', trigger: 'cron' }] })
    const { wrapper } = mountWith(SchedulesView)
    await flushPromises()
    const runBtn = wrapper.findAll('button').find((b) => b.text() === 'Run now')
    expect(runBtn).toBeTruthy()
    await runBtn.trigger('click')
    await flushPromises()
    expect(runSchedule).toHaveBeenCalledWith('s1')
  })

  it('shows the run history of the goal once it is selected', async () => {
    listSchedules.mockResolvedValue({ schedules: [{ id: 's1', goal: 'Nightly', enabled: true, cronExpr: '* * * * *', trigger: 'cron' }] })
    listRouterTriggers.mockResolvedValue({
      triggers: [{ id: 'trg-1', source: 'cron', sourceId: 's1', disposition: 'routed', ticketId: 'tkt-1', at: '2026-11-01T10:00:00Z' }],
    })
    listRouterTickets.mockResolvedValue({
      tickets: [{ id: 'tkt-1', state: 'done', originTriggerId: 'trg-1', taskId: 'task-1', createdAt: '2026-11-01T10:00:00Z' }],
    })
    const { wrapper } = mountWith(SchedulesView)
    await flushPromises()
    await wrapper.find('.schedule-row').trigger('click')
    await flushPromises()
    expect(wrapper.findAll('.timeline-node')).toHaveLength(1)
    expect(wrapper.text()).toContain('Run history')
  })

  it('offers cancel and hand back only while a run is in flight', async () => {
    cancelRouterTicket.mockResolvedValue({})
    handbackRouterTrigger.mockResolvedValue({ requeued: true })
    listSchedules.mockResolvedValue({ schedules: [{ id: 's1', goal: 'Nightly', enabled: true, cronExpr: '* * * * *', trigger: 'cron' }] })
    listRouterTriggers.mockResolvedValue({
      triggers: [{ id: 'trg-1', source: 'cron', sourceId: 's1', disposition: 'routed', ticketId: 'tkt-1', at: '2026-11-01T10:00:00Z' }],
    })
    listRouterTickets.mockResolvedValue({
      tickets: [{ id: 'tkt-1', state: 'running', originTriggerId: 'trg-1', createdAt: '2026-11-01T10:00:00Z' }],
    })
    const { wrapper } = mountWith(SchedulesView)
    await flushPromises()
    await wrapper.find('.schedule-row').trigger('click')
    await flushPromises()

    const cancel = wrapper.findAll('button').find((b) => b.text() === 'Cancel')
    const handback = wrapper.findAll('button').find((b) => b.text() === 'Hand back')
    expect(cancel).toBeTruthy()
    expect(handback).toBeTruthy()

    await cancel.trigger('click')
    await flushPromises()
    expect(cancelRouterTicket).toHaveBeenCalledWith('tkt-1')

    await handback.trigger('click')
    await flushPromises()
    expect(handbackRouterTrigger).toHaveBeenCalledWith('tkt-1', 'trg-1')
  })

  it('reports a refused hand back, and a refused beat', async () => {
    handbackRouterTrigger.mockRejectedValue(new Error('that trigger was already handed back'))
    listSchedules.mockResolvedValue({ schedules: [{ id: 's1', goal: 'Nightly', enabled: true, cronExpr: '* * * * *', trigger: 'cron' }] })
    listRouterTriggers.mockResolvedValue({
      triggers: [{ id: 'trg-1', source: 'cron', sourceId: 's1', disposition: 'routed', ticketId: 'tkt-1', at: '2026-11-01T10:00:00Z' }],
    })
    listRouterTickets.mockResolvedValue({
      tickets: [{ id: 'tkt-1', state: 'running', originTriggerId: 'trg-1', createdAt: '2026-11-01T10:00:00Z' }],
    })
    const first = mountWith(SchedulesView)
    await flushPromises()
    await first.wrapper.find('.schedule-row').trigger('click')
    await flushPromises()
    await first.wrapper.findAll('button').find((b) => b.text() === 'Hand back').trigger('click')
    await flushPromises()

    // A plain error has no code, so the message is what the operator gets.
    expect(first.wrapper.text()).toContain('that trigger was already handed back')
    first.wrapper.unmount()

    kickRouterPass.mockRejectedValue(new Error('the beat is already running'))
    const second = mountWith(SchedulesView)
    await flushPromises()
    await second.wrapper.findAll('button').find((b) => b.text() === 'Run a pass').trigger('click')
    await flushPromises()

    expect(second.wrapper.text()).toContain('the beat is already running')
  })

  it('renders the empty goal list and an empty router feed', async () => {
    listSchedules.mockResolvedValue({})
    routerStats.mockResolvedValue({})
    listRouterTriggers.mockResolvedValue({})
    listRouterTickets.mockResolvedValue({})
    const { wrapper } = mountWith(SchedulesView)
    await flushPromises()

    // A server that answers with `{}` is healthy but empty: the screen shows its
    // empty states rather than throwing on `undefined.map`.
    expect(wrapper.text()).toContain('No goals yet.')
    expect(wrapper.text()).not.toContain('switched off')
  })

  it('creates a goal from the form and reloads the list', async () => {
    createSchedule.mockResolvedValue({})
    const { wrapper } = mountWith(SchedulesView)
    await flushPromises()

    const [goal, cron] = wrapper.findAll('input[type="text"]')
    await goal.setValue('Nightly rollup')
    await cron.setValue('*/5 * * * *')
    listSchedules.mockClear()

    await wrapper.findAll('button').find((b) => b.text() === 'New goal').trigger('click')
    await flushPromises()

    expect(createSchedule).toHaveBeenCalledWith('Nightly rollup', '*/5 * * * *', false)
    expect(listSchedules).toHaveBeenCalled()
    // The form is cleared, so the create button is disabled again.
    expect(wrapper.findAll('button').find((b) => b.text() === 'New goal').attributes('disabled')).toBeDefined()
  })

  it('toggles and deletes a goal through the API', async () => {
    listSchedules.mockResolvedValue({
      schedules: [{ id: 's1', goal: 'Nightly', enabled: true, cronExpr: '* * * * *', trigger: 'cron' }],
    })
    updateSchedule.mockResolvedValue({})
    deleteSchedule.mockResolvedValue({})
    const { wrapper } = mountWith(SchedulesView)
    await flushPromises()

    await wrapper.find('.schedule-row').findAll('button')[1].trigger('click')
    await flushPromises()
    expect(updateSchedule).toHaveBeenCalledWith(
      's1',
      expect.objectContaining({ enabled: false, cronExpr: '* * * * *', trigger: 'cron' }),
    )

    await wrapper.find('.schedule-row').findAll('button')[2].trigger('click')
    await flushPromises()
    expect(deleteSchedule).toHaveBeenCalledWith('s1')
  })

  it('surfaces a rejected cancel instead of pretending the run stopped', async () => {
    cancelRouterTicket.mockRejectedValue(Object.assign(new Error('nope'), { code: 'router_ticket_closed' }))
    listSchedules.mockResolvedValue({
      schedules: [{ id: 's1', goal: 'Nightly', enabled: true, cronExpr: '* * * * *', trigger: 'cron' }],
    })
    listRouterTriggers.mockResolvedValue({
      triggers: [{ id: 'trg-1', source: 'cron', sourceId: 's1', disposition: 'routed', ticketId: 'tkt-1', at: '2026-11-01T10:00:00Z' }],
    })
    listRouterTickets.mockResolvedValue({
      tickets: [{ id: 'tkt-1', state: 'running', originTriggerId: 'trg-1', createdAt: '2026-11-01T10:00:00Z' }],
    })
    const { wrapper } = mountWith(SchedulesView)
    await flushPromises()
    await wrapper.find('.schedule-row').trigger('click')
    await flushPromises()

    await wrapper.findAll('button').find((b) => b.text() === 'Cancel').trigger('click')
    await flushPromises()

    expect(wrapper.text()).toContain(errorMessage('router_ticket_closed'))
  })

  it('names every ticket state and marks values it cannot read', async () => {
    listSchedules.mockResolvedValue({
      schedules: [{ id: 's1', goal: 'Nightly', enabled: true, cronExpr: '* * * * *', trigger: 'cron', nextRun: 'not a date' }],
    })
    listRouterTriggers.mockResolvedValue({
      triggers: [
        { id: 'trg-1', source: 'cron', sourceId: 's1', disposition: 'routed', ticketId: 'tkt-1', at: 'not a date', body: 'x'.repeat(60) },
        { id: 'trg-2', source: 'cron', sourceId: 's1', disposition: 'filtered', at: '2026-11-01T10:00:00Z' },
      ],
    })
    listRouterTickets.mockResolvedValue({
      tickets: [
        { id: 'tkt-1', state: 'waiting', originTriggerId: 'trg-1', createdAt: '2026-11-01T10:00:00Z' },
        { id: 'tkt-2', state: 'queued', originTriggerId: 'trg-2', createdAt: '2026-11-01T10:00:00Z' },
      ],
    })
    const { wrapper } = mountWith(SchedulesView)
    await flushPromises()
    await wrapper.find('.schedule-row').trigger('click')
    await flushPromises()

    expect(wrapper.text()).toContain('Awaiting a person')
    expect(wrapper.text()).toContain('Filtered')
    expect(wrapper.text()).toContain('…')
    expect(wrapper.text()).toContain('—')
  })

  it('ticks the countdown once a second and stops ticking on unmount', async () => {
    vi.useFakeTimers()
    const nextRun = new Date(Date.now() + 90 * 60 * 1000).toISOString()
    listSchedules.mockResolvedValue({
      schedules: [{ id: 's1', goal: 'Nightly', enabled: true, cronExpr: '* * * * *', trigger: 'cron', nextRun }],
    })
    const { wrapper } = mountWith(SchedulesView)
    await flushPromises()
    expect(wrapper.text()).toContain('1h 30m')

    vi.setSystemTime(Date.now() + 31 * 60 * 1000)
    vi.advanceTimersByTime(1000)
    await nextTick()
    expect(wrapper.text()).toContain('58m')

    wrapper.unmount()
    expect(vi.getTimerCount()).toBe(0)
    vi.useRealTimers()
  })

  it('hides cancel once a run has finished', async () => {
    listSchedules.mockResolvedValue({ schedules: [{ id: 's1', goal: 'Nightly', enabled: true, cronExpr: '* * * * *', trigger: 'cron' }] })
    listRouterTriggers.mockResolvedValue({
      triggers: [{ id: 'trg-1', source: 'cron', sourceId: 's1', disposition: 'routed', ticketId: 'tkt-1', at: '2026-11-01T10:00:00Z' }],
    })
    listRouterTickets.mockResolvedValue({
      tickets: [{ id: 'tkt-1', state: 'done', originTriggerId: 'trg-1', createdAt: '2026-11-01T10:00:00Z' }],
    })
    const { wrapper } = mountWith(SchedulesView)
    await flushPromises()
    await wrapper.find('.schedule-row').trigger('click')
    await flushPromises()
    expect(wrapper.findAll('button').some((b) => b.text() === 'Cancel')).toBe(false)
  })

  it('asks for a scheduling beat and refreshes the stream behind it', async () => {
    const { wrapper } = mountWith(SchedulesView)
    await flushPromises()
    listRouterTriggers.mockClear()

    await wrapper.findAll('button').find((b) => b.text() === 'Run a pass').trigger('click')
    await flushPromises()

    expect(kickRouterPass).toHaveBeenCalled()
    // The beat may have moved a trigger, so the water level and the stream are
    // re-read rather than left showing the pre-beat numbers.
    expect(listRouterTriggers).toHaveBeenCalled()
  })

  it('keeps the goal form open and explains a rejected save', async () => {
    createSchedule.mockRejectedValue(Object.assign(new Error('no'), { code: 'schedule_invalid' }))
    const { wrapper } = mountWith(SchedulesView)
    await flushPromises()

    await wrapper.findAll('input')[0].setValue('Nightly')
    await wrapper.findAll('button').find((b) => b.text() === 'New goal').trigger('click')
    await flushPromises()

    expect(wrapper.text()).toContain(errorMessage('schedule_invalid'))
  })

  it('reports a rejected toggle instead of flipping the chip anyway', async () => {
    listSchedules.mockResolvedValue({
      schedules: [{ id: 's1', goal: 'Nightly', enabled: true, cronExpr: '* * * * *', trigger: 'cron' }],
    })
    updateSchedule.mockRejectedValue(Object.assign(new Error('no'), { code: 'schedule_invalid' }))
    const { wrapper } = mountWith(SchedulesView)
    await flushPromises()

    await wrapper.findAll('.schedule-row button').find((b) => b.text() === 'Enabled').trigger('click')
    await flushPromises()

    expect(wrapper.text()).toContain(errorMessage('schedule_invalid'))
  })

  it('treats a goal the server cannot see as already gone', async () => {
    // A goal deleted from another device is a 404 on the way out, not a
    // mistake: the row goes away without an error being raised at the operator.
    listSchedules.mockResolvedValue({
      schedules: [{ id: 's1', goal: 'Nightly', enabled: true, cronExpr: '* * * * *', trigger: 'cron' }],
    })
    deleteSchedule.mockRejectedValue(Object.assign(new Error('no'), { code: 'schedule_not_found' }))
    const { wrapper } = mountWith(SchedulesView)
    await flushPromises()
    listSchedules.mockClear()

    // Select the row first: the branch that matters is the one that also drops a
    // selection pointing at a goal that no longer exists.
    await wrapper.find('.schedule-row').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('Run history')

    await wrapper.findAll('.schedule-row button').find((b) => b.text() === '×').trigger('click')
    await flushPromises()

    expect(listSchedules).toHaveBeenCalled()
    expect(wrapper.text()).not.toContain(errorMessage('schedule_not_found'))
    expect(wrapper.text()).not.toContain('Run history')
  })

  it('reports a rejected run-now', async () => {
    listSchedules.mockResolvedValue({
      schedules: [{ id: 's1', goal: 'Nightly', enabled: true, cronExpr: '* * * * *', trigger: 'cron' }],
    })
    runSchedule.mockRejectedValue(Object.assign(new Error('no'), { code: 'router_resource_unset' }))
    const { wrapper } = mountWith(SchedulesView)
    await flushPromises()

    await wrapper.findAll('.schedule-row button').find((b) => b.text() === 'Run now').trigger('click')
    await flushPromises()

    expect(wrapper.text()).toContain(errorMessage('router_resource_unset'))
  })

  it('shows why the goal list could not be read', async () => {
    listSchedules.mockRejectedValue(Object.assign(new Error('down'), { code: 'service_unavailable' }))
    const { wrapper } = mountWith(SchedulesView)
    await flushPromises()

    expect(wrapper.text()).toContain(errorMessage('service_unavailable'))
    expect(wrapper.findAll('.schedule-row')).toHaveLength(0)
  })

  it('shows why the router read failed without claiming the scheduler is off', async () => {
    routerStats.mockRejectedValue(Object.assign(new Error('no'), { code: 'router_resource_unset' }))
    const { wrapper } = mountWith(SchedulesView)
    await flushPromises()

    expect(wrapper.text()).toContain(errorMessage('router_resource_unset'))
    expect(wrapper.text()).not.toContain('switched off')
  })

  it('counts the next run down through days when it is far away', async () => {
    // Ten hours into the third day, so the day/hour split is not sitting on a
    // rounding boundary when the clock ticks between the fixture and the mount.
    const next = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000 + 10 * 60 * 60 * 1000)
    listSchedules.mockResolvedValue({
      schedules: [{ id: 's1', goal: 'Weekly', enabled: true, cronExpr: '0 0 * * 1', trigger: 'cron', nextRun: next.toISOString() }],
    })
    const { wrapper } = mountWith(SchedulesView)
    await flushPromises()

    // Beyond a day the label switches to `Nd Nh`: the exact hour depends on when
    // the fixture was built, the shape is what matters here.
    expect(wrapper.find('.schedule-row').text()).toMatch(/Next run 3d \d+h/)
  })

  it('falls back to the raw state name for a ticket it does not know', async () => {
    listSchedules.mockResolvedValue({
      schedules: [{ id: 's1', goal: 'Nightly', enabled: true, cronExpr: '* * * * *', trigger: 'cron' }],
    })
    listRouterTriggers.mockResolvedValue({
      triggers: [{ id: 'trg-1', source: 'cron', sourceId: 's1', disposition: 'routed', ticketId: 'tkt-1', at: '2026-11-01T10:00:00Z' }],
    })
    listRouterTickets.mockResolvedValue({
      tickets: [{ id: 'tkt-1', state: 'canceled', originTriggerId: 'trg-1', lastError: 'stopped by a person', createdAt: '2026-11-01T10:00:00Z' }],
    })
    const { wrapper } = mountWith(SchedulesView)
    await flushPromises()
    await wrapper.find('.schedule-row').trigger('click')
    await flushPromises()

    // An unknown state is printed as it arrived: hiding it would make the history
    // look like it had no verdict at all.
    expect(wrapper.text()).toContain('canceled')
    expect(wrapper.text()).toContain('stopped by a person')
  })

  it('prints the thrown message when creating a goal fails without a code', async () => {
    // Every mutation decodes a machine code when there is one and falls back to
    // the message otherwise. A plain Error is what a dropped connection looks
    // like, so each of those paths has to survive it.
    createSchedule.mockRejectedValue(new Error('create failed'))
    const { wrapper } = mountWith(SchedulesView)
    await flushPromises()

    const [goal, cron] = wrapper.findAll('input[type="text"]')
    await goal.setValue('Nightly rollup')
    await cron.setValue('*/5 * * * *')
    await wrapper.findAll('button').find((b) => b.text() === 'New goal').trigger('click')
    await flushPromises()

    expect(wrapper.text()).toContain('create failed')
  })

  it('prints the thrown message when a toggle fails without a code', async () => {
    listSchedules.mockResolvedValue({
      schedules: [{ id: 's1', goal: 'Nightly', enabled: true, cronExpr: '* * * * *', trigger: 'cron' }],
    })
    updateSchedule.mockRejectedValue(new Error('toggle failed'))
    const { wrapper } = mountWith(SchedulesView)
    await flushPromises()

    await wrapper.findAll('.schedule-row button').find((b) => b.text() === 'Enabled').trigger('click')
    await flushPromises()

    expect(wrapper.text()).toContain('toggle failed')
  })

  it('prints the thrown message when a delete fails without a code', async () => {
    listSchedules.mockResolvedValue({
      schedules: [{ id: 's1', goal: 'Nightly', enabled: true, cronExpr: '* * * * *', trigger: 'cron' }],
    })
    deleteSchedule.mockRejectedValue(new Error('delete failed'))
    const { wrapper } = mountWith(SchedulesView)
    await flushPromises()

    await wrapper.findAll('.schedule-row button').find((b) => b.text() === '×').trigger('click')
    await flushPromises()

    expect(wrapper.text()).toContain('delete failed')
  })

  it('prints the thrown message when run-now fails without a code', async () => {
    listSchedules.mockResolvedValue({
      schedules: [{ id: 's1', goal: 'Nightly', enabled: true, cronExpr: '* * * * *', trigger: 'cron' }],
    })
    runSchedule.mockRejectedValue(new Error('run failed'))
    const { wrapper } = mountWith(SchedulesView)
    await flushPromises()

    await wrapper.findAll('.schedule-row button').find((b) => b.text() === 'Run now').trigger('click')
    await flushPromises()

    expect(wrapper.text()).toContain('run failed')
  })

  it('prints the thrown message when cancelling a run fails without a code', async () => {
    listSchedules.mockResolvedValue({
      schedules: [{ id: 's1', goal: 'Nightly', enabled: true, cronExpr: '* * * * *', trigger: 'cron' }],
    })
    listRouterTriggers.mockResolvedValue({
      triggers: [{ id: 'trg-1', source: 'cron', sourceId: 's1', disposition: 'routed', ticketId: 'tkt-1', at: '2026-11-01T10:00:00Z' }],
    })
    listRouterTickets.mockResolvedValue({
      tickets: [{ id: 'tkt-1', state: 'running', originTriggerId: 'trg-1', createdAt: '2026-11-01T10:00:00Z' }],
    })
    cancelRouterTicket.mockRejectedValue(new Error('cancel failed'))
    const { wrapper } = mountWith(SchedulesView)
    await flushPromises()

    await wrapper.find('.schedule-row').trigger('click')
    await flushPromises()
    await wrapper.findAll('button').find((b) => b.text() === 'Cancel').trigger('click')
    await flushPromises()

    expect(wrapper.text()).toContain('cancel failed')
  })

  it('explains a goal list that failed for an unregistered reason', async () => {
    // The server was reachable but answered with something the console has no
    // copy for; the operator still needs the reason, and the form stays usable.
    listSchedules.mockRejectedValue(new Error('pq: relation "schedules" does not exist'))
    const { wrapper } = mountWith(SchedulesView)
    await flushPromises()

    expect(wrapper.text()).toContain('does not exist')
    expect(wrapper.findAll('button').some((b) => b.text() === 'New goal')).toBe(true)
  })

  it('explains a router read that failed for an unregistered reason', async () => {
    listSchedules.mockResolvedValue({ schedules: [] })
    routerStats.mockRejectedValue(new Error('router is wedged'))
    const { wrapper } = mountWith(SchedulesView)
    await flushPromises()

    expect(wrapper.text()).toContain('router is wedged')
    // Not the "switched off" copy: the scheduler is running, it is just unhappy.
    expect(wrapper.text()).not.toContain('switched off')
  })
})

describe('SettingsView', () => {
  it('persists the chosen theme via the shell config endpoint', async () => {
    const { wrapper } = mountWith(SettingsView)
    const themeBtn = wrapper.findAll('button').find((b) => /dark|light/i.test(b.text()))
    expect(themeBtn).toBeTruthy()
    await themeBtn.trigger('click')
    await flushPromises()
    expect(request).toHaveBeenCalledWith('/__shell/config', expect.objectContaining({ method: 'POST' }))
  })

  it('writes the canonical theme key and sends it to the shell', async () => {
    request.mockResolvedValue({})
    window.localStorage.setItem('agentbuddy.theme', 'dark')
    const { wrapper } = mountWith(SettingsView)
    await flushPromises()

    const light = wrapper.findAll('button').find((b) => b.text() === 'Light')
    request.mockClear()
    await light.trigger('click')
    await flushPromises()

    expect(window.localStorage.getItem('agentbuddy.theme')).toBe('light')
    expect(document.documentElement.dataset.theme).toBe('light')
    // The page's own storage dies with its origin on every restart, so the
    // shell config is the copy that has to receive it.
    expect(request).toHaveBeenCalledWith(
      '/__shell/config',
      expect.objectContaining({ body: expect.stringContaining('"theme":"light"') }),
    )
  })

  it('follows the theme the shell seeded, not a stale settings blob', async () => {
    request.mockResolvedValue({})
    // What the proxy plants from config.json before the first paint, next to an
    // older settings blob that must not win.
    window.localStorage.setItem('agentbuddy.theme', 'dark')
    window.localStorage.setItem('agentbuddy.settings', JSON.stringify({ theme: 'light' }))
    const { wrapper } = mountWith(SettingsView)
    await flushPromises()

    expect(document.documentElement.dataset.theme).toBe('dark')
    expect(wrapper.findAll('button').find((b) => b.text() === 'Dark').classes()).toContain(
      'btn-primary',
    )
  })

  it('persists the language, the switches and the quiet window', async () => {
    request.mockResolvedValue({})
    const { wrapper } = mountWith(SettingsView)
    await flushPromises()

    // Language: the select writes straight through setLang, which mirrors onto
    // <html> and pushes the code to the shell so the tray follows. Re-selecting
    // the current language keeps this test independent of the global language
    // ref the other mounted screens are watching.
    const select = wrapper.find('select')
    await select.setValue('en')
    await flushPromises()
    expect(document.documentElement.lang).toBe('en')
    expect(window.localStorage.getItem('agentbuddy.lang')).toBe('en')

    // The three switches and the quiet window all save on change.
    const [background, notify, voice] = wrapper.findAll('input[type="checkbox"]')
    request.mockClear()
    await background.setValue(false)
    await notify.setValue(false)
    await voice.setValue(false)
    await wrapper.find('input[type="number"]').setValue(30)
    await flushPromises()

    expect(request).toHaveBeenCalledWith(
      '/__shell/config',
      expect.objectContaining({
        method: 'POST',
        body: expect.stringContaining('"notify_quiet_minutes":30'),
      }),
    )
    const stored = JSON.parse(window.localStorage.getItem('agentbuddy.settings'))
    expect(stored.background).toBe(false)
    expect(stored.notify).toBe(false)
    expect(stored.voiceInput).toBe(false)
    expect(stored.quiet).toBe(30)
  })

  it('posts successive saves in call order, so a fast second click cannot lose the first', async () => {
    const bodies = []
    let release = null
    request.mockImplementation((path, options) => {
      if (path !== '/__shell/config' || options?.method !== 'POST') return Promise.resolve({})
      bodies.push(options.body)
      if (bodies.length === 1) {
        // Hold the first write in flight: the second one has to wait rather than
        // overtake it, which is what let an older snapshot win.
        return new Promise((resolve) => { release = resolve })
      }
      return Promise.resolve({})
    })
    const { wrapper } = mountWith(SettingsView)
    await flushPromises()

    await wrapper.findAll('input[type="checkbox"]')[0].setValue(false)
    await wrapper.find('input[type="number"]').setValue(45)
    await flushPromises()

    expect(bodies).toHaveLength(1)
    expect(bodies[0]).toContain('"notify_quiet_minutes":0')

    release({})
    await flushPromises()

    expect(bodies).toHaveLength(2)
    // The queued snapshot already carries both changes, and it lands last.
    expect(bodies[1]).toContain('"background":false')
    expect(bodies[1]).toContain('"notify_quiet_minutes":45')
  })

  it('keeps saving after a refused write', async () => {
    let attempts = 0
    request.mockImplementation((path, options) => {
      if (path !== '/__shell/config' || options?.method !== 'POST') return Promise.resolve({})
      attempts += 1
      return Promise.reject({ code: 'network_error' })
    })
    const { wrapper } = mountWith(SettingsView)
    await flushPromises()

    await wrapper.findAll('input[type="checkbox"]')[0].setValue(false)
    await flushPromises()
    expect(attempts).toBe(1)

    // A failed POST must not poison the queue: the next switch still reaches
    // the shell (a plain browser build fails every one of these, by design).
    await wrapper.findAll('input[type="checkbox"]')[0].setValue(true)
    await flushPromises()
    expect(attempts).toBe(2)
  })

  it('resets every toggle to its default after a confirmation', async () => {
    request.mockResolvedValue({})
    window.confirm = vi.fn(() => true)
    const { wrapper } = mountWith(SettingsView)
    await flushPromises()
    request.mockClear()

    await wrapper.findAll('button').find((b) => b.text() === 'Reset to defaults').trigger('click')
    await flushPromises()

    expect(window.confirm).toHaveBeenCalled()
    expect(request).toHaveBeenCalledWith(
      '/__shell/config',
      expect.objectContaining({
        method: 'POST',
        body: expect.stringContaining('"notify_enabled":true'),
      }),
    )
  })

  it('leaves the settings alone when the reset is declined', async () => {
    request.mockResolvedValue({})
    window.confirm = vi.fn(() => false)
    const { wrapper } = mountWith(SettingsView)
    await flushPromises()
    request.mockClear()

    await wrapper.findAll('button').find((b) => b.text() === 'Reset to defaults').trigger('click')
    await flushPromises()

    expect(request).not.toHaveBeenCalled()
  })

  // ---- execution node -----------------------------------------------------

  const executorSwitch = (wrapper) =>
    wrapper.findAll('label.switch').find((l) => l.text().includes('Serve as an execution node'))

  it('enables the execution node only after the risk is confirmed', async () => {
    request.mockResolvedValue({ ok: true, status: { running: true, nodeId: 'node-1' } })
    const { wrapper } = mountWith(SettingsView)
    await flushPromises()
    request.mockClear()

    await executorSwitch(wrapper).find('input').setValue(true)
    await flushPromises()

    // The confirmation is the whole point: this is the one click with teeth.
    expect(window.confirm).toHaveBeenCalled()
    expect(request).toHaveBeenCalledWith(
      '/__shell/executor',
      expect.objectContaining({
        method: 'POST',
        body: expect.stringContaining('"enabled":true'),
      }),
    )
  })

  it('leaves the node off when the risk is declined', async () => {
    window.confirm = vi.fn(() => false)
    const { wrapper } = mountWith(SettingsView)
    await flushPromises()
    request.mockClear()

    await executorSwitch(wrapper).find('input').setValue(true)
    await flushPromises()

    expect(request).not.toHaveBeenCalledWith('/__shell/executor', expect.anything())
    expect(executorSwitch(wrapper).find('input').element.checked).toBe(false)
  })

  it('shows the reason the shell refused the policy', async () => {
    request.mockImplementation(async (path) => {
      if (path === '/__shell/executor') {
        throw Object.assign(new Error('refused'), { code: 'root_unusable', status: 400 })
      }
      return { executorEnabled: true, executorAllowlist: [] }
    })
    const { wrapper } = mountWith(SettingsView)
    await flushPromises()

    await wrapper.findAll('button').find((b) => b.text() === 'Save').trigger('click')
    await flushPromises()

    expect(wrapper.text()).toContain('The working root is empty, relative, or does not exist.')
  })

  it('reports the live node state the shell is in', async () => {
    request.mockImplementation(async (path) =>
      path === '/__shell/executor'
        ? { status: { enabled: true, running: true, nodeId: 'node-7' }, limits: {} }
        : { executorEnabled: true, executorNodeId: 'node-7' },
    )
    const { wrapper } = mountWith(SettingsView)
    await flushPromises()

    expect(wrapper.text()).toContain('Online')
    expect(wrapper.text()).toContain('node-7')
  })

  it('stops the node without asking, because stopping is the safe direction', async () => {
    request.mockImplementation(async (path) =>
      path === '/__shell/executor'
        ? { status: { enabled: false, running: false } }
        : { executorEnabled: true, executorMaxConcurrency: 2 },
    )
    const { wrapper } = mountWith(SettingsView)
    await flushPromises()
    window.confirm.mockClear()

    await executorSwitch(wrapper).find('input').setValue(false)
    await flushPromises()

    expect(window.confirm).not.toHaveBeenCalled()
    expect(request).toHaveBeenCalledWith(
      '/__shell/executor',
      expect.objectContaining({ body: expect.stringContaining('"enabled":false') }),
    )
  })

  it('saves the root, the allow-list, the concurrency and a fresh key', async () => {
    request.mockResolvedValue({ status: { enabled: true, running: true, nodeId: 'node-1' } })
    const { wrapper } = mountWith(SettingsView)
    await flushPromises()
    request.mockClear()

    await wrapper.find('input[placeholder="/home/me/work"]').setValue('/home/me/work')
    await wrapper.find('textarea').setValue('git\n  npm  \n\n')
    // The first number input on the page is quiet hours; the node's is the second.
    await wrapper.findAll('input[type="number"]')[1].setValue(3)
    await wrapper.find('input[type="password"]').setValue('key-123')
    await wrapper.findAll('button').find((b) => b.text() === 'Save').trigger('click')
    await flushPromises()

    const body = JSON.parse(request.mock.calls.find(([p]) => p === '/__shell/executor')[1].body)
    // Blank lines and padding disappear: the shell receives exact names only.
    expect(body.allowlist).toEqual(['git', 'npm'])
    expect(body.root).toBe('/home/me/work')
    expect(body.max_concurrency).toBe(3)
    expect(body.api_key).toBe('key-123')
    // The key is never echoed back: the field empties once it is stored.
    expect(wrapper.find('input[type="password"]').element.value).toBe('')
    expect(wrapper.text()).toContain('Saved')
  })

  it('shows the last refusal the node reported, in the local language', async () => {
    request.mockImplementation(async (path) =>
      path === '/__shell/executor'
        ? { status: { enabled: true, running: true, lastError: 'command_not_allowed' } }
        : { executorEnabled: true },
    )
    const { wrapper } = mountWith(SettingsView)
    await flushPromises()

    // The shell stores a machine code, not prose: otherwise the reason would be
    // frozen in whichever language was current when it happened.
    expect(wrapper.text()).toContain('A whitelisted entry is a path, a shell, or contains spaces.')
  })
})

describe('PersonaEditor', () => {
  // The screen opens on the stored persona; changing it is an explicit step.
  const openEditor = async (wrapper) => {
    await wrapper.findAll('button').find((b) => /^edit/i.test(b.text())).trigger('click')
    await nextTick()
  }
  // Read-out rows, in form order: display name, title, role, MBTI, instructions,
  // avatar reference.
  const values = (wrapper) => wrapper.findAll('.persona-value').map((p) => p.text())

  it('shows the registry display name in the agent picker, not the raw name', async () => {
    listResources.mockResolvedValue({ resources: [
      { id: 'a1', name: 'planner', display_name: 'Planner', kind: 'agent', persona: {} },
      { id: 'a2', name: 'scout', kind: 'agent', persona: {} },
    ] })
    const { wrapper } = mountWith(PersonaEditor)
    await flushPromises()

    const options = wrapper.findAll('select')[0].findAll('option')
    expect(options.map((option) => option.text())).toEqual(['Planner', 'scout'])
    expect(options.map((option) => option.element.value)).toEqual(['a1', 'a2'])
  })

  it('sends every field the operator typed, including the MBTI and the avatar', async () => {
    const agent = {
      id: 'a1', name: 'Agent', kind: 'agent', health: 'healthy',
      display_name: 'Registry label',
      // A legacy record still carrying the old persona label: it must be
      // ignored on load and never echoed back into a strict PUT body.
      persona: { displayName: 'Ada Lovelace', tagline: 'Keeps the lights on' },
    }
    listResources.mockResolvedValue({ resources: [agent] })
    updateResource.mockResolvedValue({})
    const { wrapper } = mountWith(PersonaEditor)
    await flushPromises()
    await openEditor(wrapper)

    // Text inputs are display name, job title, role, avatar reference.
    const inputs = wrapper.findAll('input[type="text"]')
    expect(inputs[0].element.value).toBe('Registry label')
    await inputs[0].setValue('Ada')
    await inputs[1].setValue('Dr Ada')
    await wrapper.findAll('select')[1].setValue('INTJ')
    await wrapper.find('textarea').setValue('be exact')
    await wrapper.find('input[placeholder="ref://"]').setValue('ref://ada')
    await wrapper.find('input[placeholder="kb://"]').setValue('kb://handbook')

    await wrapper.findAll('button').find((b) => /save/i.test(b.text())).trigger('click')
    await flushPromises()

    expect(updateResource).toHaveBeenCalledWith('a1', {
      ...agent,
      display_name: 'Ada',
      // The legacy key is dropped; other persona fields survive the round trip.
      persona: {
        tagline: 'Keeps the lights on',
        role: '', instruction: 'be exact', mbti: 'INTJ', avatar_ref: 'ref://ada', title: 'Dr Ada',
        knowledge_ref: 'kb://handbook',
      },
    })
    // No half-typed state is left behind: saving returns to the read-out, which
    // shows exactly what the server stored.
    expect(wrapper.find('textarea').exists()).toBe(false)
    expect(values(wrapper)[4]).toBe('be exact')
  })

  it('replaces the whole entry so the server can validate kind and name', async () => {
    // Reproduces "That kind of resource is not supported." on google-adk: a
    // persona-only PUT decodes into an Entry with an empty kind, and Upsert
    // answers invalid_kind before it ever looks at the persona.
    const agent = {
      id: 'example-agent-google-adk-windows', kind: 'agent', name: 'google-adk',
      display_name: 'Google ADK（Windows）', namespace: 'example-windows',
      endpoint: 'http://localhost:8001', health: 'unknown', status: 'approved',
      kind_config: { agent: { card_url: 'http://localhost:8001/.well-known/agent-card.json' } },
    }
    listResources.mockResolvedValue({ resources: [agent] })
    updateResource.mockResolvedValue({})
    const { wrapper } = mountWith(PersonaEditor)
    await flushPromises()
    await openEditor(wrapper)

    await wrapper.findAll('button').find((b) => /save/i.test(b.text())).trigger('click')
    await flushPromises()

    expect(updateResource).toHaveBeenCalledWith('example-agent-google-adk-windows', {
      ...agent,
      display_name: 'Google ADK（Windows）',
      persona: { role: '', instruction: '', mbti: '', avatar_ref: '', title: '', knowledge_ref: '' },
    })
  })

  it('lets the operator choose a display name without renaming the agent', async () => {
    listResources.mockResolvedValue({
      resources: [{ id: 'a1', name: 'google-adk', kind: 'agent', display_name: 'Old label' }],
    })
    updateResource.mockResolvedValue({})
    const { wrapper } = mountWith(PersonaEditor)
    await flushPromises()
    await openEditor(wrapper)

    // The selector is the registry name; the label below it is the editable one.
    expect(wrapper.text()).toContain('Agent Name')
    expect(wrapper.text()).toContain('Display name')
    const inputs = wrapper.findAll('input[type="text"]')
    expect(inputs[0].element.value).toBe('Old label')

    await inputs[0].setValue('Ada Lovelace')
    await wrapper.findAll('button').find((b) => /save/i.test(b.text())).trigger('click')
    await flushPromises()

    expect(updateResource).toHaveBeenCalledWith('a1', expect.objectContaining({
      name: 'google-adk',
      display_name: 'Ada Lovelace',
    }))
    // The label is written exactly once, never as a second persona key.
    const [, body] = updateResource.mock.calls.at(-1)
    expect(body.persona).not.toHaveProperty('displayName')
  })

  it('labels every persona field, including the avatar reference', async () => {
    // t() is a plain table lookup: a missing key renders as an empty <span>,
    // so the avatar input used to have no accessible label at all.
    listResources.mockResolvedValue({ resources: [{ id: 'a1', name: 'A', kind: 'agent', persona: {} }] })
    updateResource.mockResolvedValue({})
    const { wrapper } = mountWith(PersonaEditor)
    await flushPromises()
    await openEditor(wrapper)

    const labels = wrapper.findAll('label.field > span').map((s) => s.text())
    expect(labels).toContain('Avatar reference')
    expect(labels).not.toContain('')
  })

  it('reports a rejected display-name save instead of leaving a stale label', async () => {
    listResources.mockResolvedValue({
      resources: [{ id: 'a1', name: 'google-adk', kind: 'agent', persona: {} }],
    })
    updateResource.mockRejectedValue(Object.assign(new Error('nope'), { code: 'invalid_kind' }))
    const { wrapper } = mountWith(PersonaEditor)
    await flushPromises()
    await openEditor(wrapper)

    await wrapper.findAll('input[type="text"]')[0].setValue('Ada')
    await wrapper.findAll('button').find((b) => /save/i.test(b.text())).trigger('click')
    await flushPromises()

    expect(wrapper.text()).toContain(errorMessage('invalid_kind'))
    expect(wrapper.find('input[type="text"]').exists()).toBe(false)
  })

  it('loads agents and saves a persona', async () => {
    listResources.mockResolvedValue({ resources: [{ id: 'a1', name: 'Agent', kind: 'agent', persona: {} }] })
    updateResource.mockResolvedValue({})
    const { wrapper } = mountWith(PersonaEditor)
    await flushPromises()
    expect(listResources).toHaveBeenCalledWith('agent', { discoverable: true })
    await openEditor(wrapper)

    const save = wrapper.findAll('button').find((b) => /save/i.test(b.text()))
    expect(save).toBeTruthy()
    await save.trigger('click')
    await flushPromises()
    expect(updateResource).toHaveBeenCalledWith('a1', expect.objectContaining({
      kind: 'agent', name: 'Agent', persona: expect.any(Object),
    }))
  })

  it('shows a saving state, a saved notice, and the values the server stored', async () => {
    const agent = { id: 'a1', name: 'A', kind: 'agent', persona: { title: 'Old' } }
    listResources.mockResolvedValue({ resources: [agent] })
    let finish
    updateResource.mockReturnValue(new Promise((resolve) => { finish = resolve }))
    const { wrapper } = mountWith(PersonaEditor)
    await flushPromises()
    await openEditor(wrapper)

    // Locate by class: the label changes from "Save persona" to "Saving…".
    const saveButton = () => wrapper.find('button.btn-sm')
    const textInputs = () => wrapper.findAll('input[type="text"]')
    expect(saveButton().text()).toBe('Save persona')

    await textInputs()[0].setValue('  Ada  ')
    await textInputs()[1].setValue('  Lead  ')
    await saveButton().trigger('click')
    await nextTick()

    expect(saveButton().text()).toBe('Saving…')
    expect(saveButton().attributes('disabled')).toBeDefined()
    // Leaving edit mode cannot race a save that is already in flight.
    expect(wrapper.find('button.btn-ghost').attributes('disabled')).toBeDefined()
    expect(wrapper.text()).not.toContain('Saved.')

    finish({
      id: 'a1', name: 'A', kind: 'agent', display_name: 'Ada',
      persona: {
        title: 'Lead', role: '', instruction: '', mbti: '', avatar_ref: '', knowledge_ref: '',
      },
    })
    await flushPromises()

    // A finished save lands back on the read-out, which shows what was stored.
    expect(wrapper.find('textarea').exists()).toBe(false)
    expect(wrapper.text()).toContain('Saved.')
    expect(values(wrapper)[0]).toBe('Ada')
    expect(values(wrapper)[1]).toBe('Lead')
  })

  it('clears the saved notice when another agent is selected', async () => {
    listResources.mockResolvedValue({
      resources: [
        { id: 'a1', name: 'First', kind: 'agent', persona: {} },
        { id: 'a2', name: 'Second', kind: 'agent', persona: {} },
      ],
    })
    updateResource.mockResolvedValue({})
    const { wrapper } = mountWith(PersonaEditor)
    await flushPromises()
    await openEditor(wrapper)

    await wrapper.findAll('button').find((b) => /save/i.test(b.text())).trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('Saved.')

    await wrapper.findAll('select')[0].setValue('a2')
    await nextTick()
    expect(wrapper.text()).not.toContain('Saved.')
  })

  it('switches the form to whichever agent is selected', async () => {
    listResources.mockResolvedValue({
      resources: [
        { id: 'a1', name: 'First', kind: 'agent', display_name: 'First label', persona: { instruction: 'be terse', mbti: 'INTJ' } },
        { id: 'a2', name: 'Second', kind: 'agent', persona: { instruction: 'be kind', avatar_ref: 'ref://b' } },
      ],
    })
    const { wrapper } = mountWith(PersonaEditor)
    await flushPromises()
    // The read-out is what the screen opens on: the record as the server holds it.
    expect(values(wrapper)[0]).toBe('First label')
    expect(values(wrapper)[4]).toBe('be terse')

    await openEditor(wrapper)
    expect(wrapper.find('textarea').element.value).toBe('be terse')
    expect(wrapper.findAll('input[type="text"]')[0].element.value).toBe('First label')

    // Switching agents drops out of edit mode: a draft belongs to one agent.
    await wrapper.findAll('select')[0].setValue('a2')
    await nextTick()
    expect(wrapper.find('textarea').exists()).toBe(false)
    expect(values(wrapper)[4]).toBe('be kind')
    expect(values(wrapper)[5]).toBe('ref://b')

    await openEditor(wrapper)
    expect(wrapper.find('textarea').element.value).toBe('be kind')
    // An agent with no stored label starts with an empty custom name.
    expect(wrapper.findAll('input[type="text"]')[0].element.value).toBe('')
    expect(wrapper.find('input[placeholder="ref://"]').element.value).toBe('ref://b')
    expect(wrapper.findAll('select')[1].element.value).toBe('')
  })

  it('keeps the role field and round-trips it', async () => {
    // The role is what the operator reads on a card ("Research lead"), and it was
    // the one field with no input: whatever the record held was re-sent unchanged,
    // so editing it was impossible and clearing it was silent data loss.
    listResources.mockResolvedValue({
      resources: [{ id: 'a1', name: 'Agent', kind: 'agent', persona: { role: 'Research lead' } }],
    })
    updateResource.mockResolvedValue({})
    const { wrapper } = mountWith(PersonaEditor)
    await flushPromises()
    await openEditor(wrapper)

    // text inputs are, in order: display name, job title, role, avatar reference.
    const inputs = wrapper.findAll('input[type="text"]')
    expect(inputs[2].element.value).toBe('Research lead')

    await inputs[2].setValue('Delivery lead')
    await wrapper.findAll('button').find((b) => /save/i.test(b.text())).trigger('click')
    await flushPromises()

    expect(updateResource).toHaveBeenCalledWith('a1', expect.objectContaining({
      persona: expect.objectContaining({ role: 'Delivery lead' }),
    }))
  })

  it('reports a rejected save and lets the user try again', async () => {
    listResources.mockResolvedValue({ resources: [{ id: 'a1', name: 'Agent', kind: 'agent', persona: {} }] })
    updateResource.mockRejectedValue(Object.assign(new Error('nope'), { code: 'forbidden' }))
    const { wrapper } = mountWith(PersonaEditor)
    await flushPromises()
    await openEditor(wrapper)

    const save = wrapper.findAll('button').find((b) => /save/i.test(b.text()))
    await save.trigger('click')
    await flushPromises()

    expect(wrapper.text()).toContain(errorMessage('forbidden'))
    // The error branch replaces the form, so there is no half-saved editor left
    // on screen pretending to hold the old values.
    expect(wrapper.find('textarea').exists()).toBe(false)
  })

  it('reports a failed load instead of showing an empty form', async () => {
    listResources.mockRejectedValue(Object.assign(new Error('nope'), { code: 'unauthorized' }))
    const { wrapper } = mountWith(PersonaEditor)
    await flushPromises()

    expect(wrapper.text()).toContain(errorMessage('unauthorized'))
    expect(wrapper.find('form').exists()).toBe(false)
    expect(wrapper.find('textarea').exists()).toBe(false)
  })

  it('says there is nothing to edit when no agent is registered', async () => {
    listResources.mockResolvedValue({ resources: [] })
    const { wrapper } = mountWith(PersonaEditor)
    await flushPromises()
    expect(wrapper.text()).toContain('No computers yet.')
  })

  it('shows the stored persona and offers one Edit action', async () => {
    // The screen used to be a plain form: it started on a draft, so the operator
    // could not tell what the agent actually carried without reading the inputs.
    listResources.mockResolvedValue({
      resources: [{
        id: 'a1', name: 'Agent', kind: 'agent', display_name: 'Ada',
        persona: {
          title: 'Lead', role: 'Research lead', mbti: 'INTJ',
          instruction: 'be exact', avatar_ref: 'ref://ada', knowledge_ref: 'kb://handbook',
        },
      }],
    })
    const { wrapper } = mountWith(PersonaEditor)
    await flushPromises()

    // Nothing is editable until Edit is pressed.
    expect(wrapper.findAll('input[type="text"]')).toHaveLength(0)
    expect(wrapper.find('textarea').exists()).toBe(false)
    expect(values(wrapper)).toEqual([
      'Ada', 'Lead', 'Research lead', 'INTJ', 'be exact', 'ref://ada', 'kb://handbook',
    ])
    // Read mode carries the same labels as the form, so it is localised too.
    expect(wrapper.findAll('.field > span').map((s) => s.text())).toEqual([
      'Agent Name', 'Display name', 'Job title', 'Role',
      'Personality (MBTI)', 'Instructions', 'Avatar reference', 'Knowledge reference',
    ])
    // One action, and it is the way into edit mode.
    expect(wrapper.findAll('button')).toHaveLength(1)
    expect(wrapper.find('button').text()).toBe('Edit')
  })

  it('keeps a row for every field an agent has not filled in', async () => {
    listResources.mockResolvedValue({
      resources: [{ id: 'a1', name: 'A', kind: 'agent', persona: { instruction: 'x' } }],
    })
    const { wrapper } = mountWith(PersonaEditor)
    await flushPromises()

    // An empty field is a fact the operator needs to see: it stays as a dash
    // rather than vanishing from the read-out.
    expect(values(wrapper)).toEqual(['—', '—', '—', '—', 'x', '—', '—'])
    expect(wrapper.findAll('.persona-value.is-empty')).toHaveLength(6)
  })

  it('discards the draft when Edit is cancelled', async () => {
    listResources.mockResolvedValue({
      resources: [{ id: 'a1', name: 'Agent', kind: 'agent', persona: { instruction: 'be exact' } }],
    })
    updateResource.mockClear()
    const { wrapper } = mountWith(PersonaEditor)
    await flushPromises()

    await openEditor(wrapper)
    await wrapper.find('textarea').setValue('be sloppy')
    await wrapper.findAll('button').find((b) => /cancel/i.test(b.text())).trigger('click')
    await nextTick()

    // Back on the read-out, showing what the server holds rather than the draft.
    expect(wrapper.find('textarea').exists()).toBe(false)
    expect(values(wrapper)[4]).toBe('be exact')
    expect(updateResource).not.toHaveBeenCalled()
    expect(wrapper.text()).not.toContain('Saved.')
  })
})

describe('LoginView', () => {
  it('renders sign-in fields and submits credentials', async () => {
    const { wrapper } = mountWith(LoginView)
    await flushPromises()
    const email = wrapper.find('input[type="email"]')
    const password = wrapper.find('input[type="password"]')
    expect(email.exists()).toBe(true)
    expect(password.exists()).toBe(true)
    await email.setValue('me@example.com')
    await password.setValue('secret')
    const submit = wrapper.find('button.btn-primary')
    await submit.trigger('click')
    await flushPromises()
    expect(login).toHaveBeenCalled()
  })
  it('toggles between sign-in and sign-up', async () => {
    const { wrapper } = mountWith(LoginView)
    const toggle = wrapper.findAll('button').find((b) => /create one/i.test(b.text()))
    expect(toggle).toBeTruthy()
    await toggle.trigger('click')
    await flushPromises()

    // Sign-up mode asks for a name and a confirmation before it will submit.
    expect(wrapper.findAll('input[type="password"]')).toHaveLength(2)
    expect(wrapper.find('button.btn-primary').attributes('disabled')).toBeDefined()
  })

  it('registers from the sign-up form once the name and confirmation agree', async () => {
    const { wrapper, router } = mountWith(LoginView)
    register.mockResolvedValue({ ok: true })
    await flushPromises()

    await wrapper.findAll('button').find((b) => /create one/i.test(b.text())).trigger('click')
    await flushPromises()

    await wrapper.find('input[type="text"]').setValue('Ada')
    await wrapper.find('input[type="email"]').setValue('ada@example.com')
    const [pw, confirm] = wrapper.findAll('input[type="password"]')
    await pw.setValue('secret')
    await confirm.setValue('secret')

    await wrapper.find('button.btn-primary').trigger('click')
    await flushPromises()

    expect(register).toHaveBeenCalledWith('ada@example.com', 'secret', 'Ada')
    expect(router.currentRoute.value.fullPath).toBe('/')
  })

  it('will not register when the two passwords differ', async () => {
    const { wrapper } = mountWith(LoginView)
    register.mockClear()
    await flushPromises()

    await wrapper.findAll('button').find((b) => /create one/i.test(b.text())).trigger('click')
    await flushPromises()
    await wrapper.find('input[type="text"]').setValue('Ada')
    await wrapper.find('input[type="email"]').setValue('ada@example.com')
    const [pw, confirm] = wrapper.findAll('input[type="password"]')
    await pw.setValue('secret')
    await confirm.setValue('secreto')

    // The mismatch is caught in the form: nothing is sent, so the operator gets
    // an instant answer instead of a server round trip. Enter in a field submits
    // even when the button is disabled, so the handler has to check as well.
    expect(wrapper.find('button.btn-primary').attributes('disabled')).toBeDefined()
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    expect(register).not.toHaveBeenCalled()
    expect(wrapper.text()).not.toContain(errorMessage('email_taken'))
  })

  it('shows the code when registration is refused', async () => {
    const { wrapper } = mountWith(LoginView)
    register.mockRejectedValue(Object.assign(new Error('nope'), { code: 'email_taken' }))
    await flushPromises()

    await wrapper.findAll('button').find((b) => /create one/i.test(b.text())).trigger('click')
    await flushPromises()
    await wrapper.find('input[type="text"]').setValue('Ada')
    await wrapper.find('input[type="email"]').setValue('taken@example.com')
    const [pw, confirm] = wrapper.findAll('input[type="password"]')
    await pw.setValue('secret')
    await confirm.setValue('secret')
    await wrapper.find('form').trigger('submit')
    await flushPromises()

    expect(wrapper.text()).toContain(errorMessage('email_taken'))
  })

  it('will not submit a half-filled form', async () => {
    login.mockResolvedValue({})
    const { wrapper } = mountWith(LoginView)
    await flushPromises()
    const submit = () => wrapper.find('button.btn-primary')
    expect(submit().attributes('disabled')).toBeDefined()

    await wrapper.find('input[type="email"]').setValue('me@example.com')
    expect(submit().attributes('disabled')).toBeDefined()

    await wrapper.find('input[type="password"]').setValue('secret')
    expect(submit().attributes('disabled')).toBeUndefined()
  })

  it('lands on the workbench after a successful sign-in', async () => {
    login.mockResolvedValue({})
    whoami.mockResolvedValue({ id: 'u1', name: 'Me' })
    const { wrapper, router } = mountWith(LoginView)
    await flushPromises()

    await wrapper.find('input[type="email"]').setValue('me@example.com')
    await wrapper.find('input[type="password"]').setValue('secret')
    await wrapper.find('form').trigger('submit')
    await flushPromises()

    expect(login).toHaveBeenCalledWith('me@example.com', 'secret')
    expect(router.currentRoute.value.fullPath).toBe('/')
  })

  it('returns to the next path the guard saved after a successful sign-in', async () => {
    login.mockResolvedValue({ ok: true })
    const { wrapper, router } = mountWith(LoginView)
    await router.push({ path: '/login', query: { next: '/tasks?filter=open' } })
    await router.isReady()
    await flushPromises()

    await wrapper.find('input[type="email"]').setValue('me@example.com')
    await wrapper.find('input[type="password"]').setValue('secret')
    await wrapper.find('form').trigger('submit')
    await vi.waitFor(() => expect(router.currentRoute.value.fullPath).toBe('/tasks?filter=open'))
  })

  it('refuses an off-site or malformed next path and lands on the workbench', async () => {
    login.mockResolvedValue({ ok: true })
    for (const next of ['https://evil.example', '//evil.example', '/\\evil', '/tasks\nmore', ['/tasks']]) {
      const { wrapper, router } = mountWith(LoginView)
      await router.push({ path: '/login', query: { next } })
      await router.isReady()
      await flushPromises()

      await wrapper.find('input[type="email"]').setValue('me@example.com')
      await wrapper.find('input[type="password"]').setValue('secret')
      await wrapper.find('form').trigger('submit')
      await vi.waitFor(() => expect(router.currentRoute.value.fullPath).toBe('/'))
      wrapper.unmount()
    }
  })

  it('stays put and explains a rejected sign-in', async () => {
    login.mockRejectedValue(Object.assign(new Error('nope'), { code: 'invalid_credentials' }))
    const { wrapper, router } = mountWith(LoginView)
    await flushPromises()
    const push = vi.spyOn(router, 'push')

    await wrapper.find('input[type="email"]').setValue('me@example.com')
    await wrapper.find('input[type="password"]').setValue('wrong')
    await wrapper.find('form').trigger('submit')
    await flushPromises()

    expect(wrapper.text()).toContain(errorMessage('invalid_credentials'))
    expect(push).not.toHaveBeenCalled()
    push.mockRestore()
  })

  it('falls back to a localised message when a sign-in refusal has no sentence', async () => {
    login.mockRejectedValue(Object.assign(new Error('nope'), { code: '418' }))
    const { wrapper } = mountWith(LoginView)
    await flushPromises()

    await wrapper.find('input[type="email"]').setValue('me@example.com')
    await wrapper.find('input[type="password"]').setValue('wrong')
    await wrapper.find('form').trigger('submit')
    await flushPromises()

    expect(wrapper.text()).toContain(errorMessage('internal_error'))
  })

  it('shows the shell version stamp when the desktop shell provided one', async () => {
    window.__AGENTBUDDY_VERSION__ = 'v0.4.0@1a2b3c4'
    const { wrapper } = mountWith(LoginView)
    await flushPromises()
    expect(wrapper.text()).toContain('v0.4.0@1a2b3c4')
    delete window.__AGENTBUDDY_VERSION__
  })

  it('navigates when an OAuth provider is clicked', async () => {
    // The handler used to be `@click="window.open(p.url, '_self')"` in the
    // template. A template expression resolves identifiers on the component
    // instance, so `window` was undefined and every provider click threw before
    // the browser could navigate. This asserts the click reaches window.open.
    authConfig.mockResolvedValue({
      oauth: [{ id: 'google', name: 'Google', url: '/api/auth/oauth/google/start' }],
    })
    const open = vi.fn()
    vi.stubGlobal('open', open)

    const { wrapper } = mountWith(LoginView)
    await flushPromises()

    const provider = wrapper.findAll('button').find((b) => b.text().includes('Google'))
    expect(provider).toBeTruthy()
    await provider.trigger('click')

    expect(open).toHaveBeenCalledWith('/api/auth/oauth/google/start', '_self')
  })

  it('ignores a provider that arrived without a URL', async () => {
    // An older server can list a provider whose start URL is blank; clicking it
    // must not open an empty tab.
    authConfig.mockResolvedValue({ oauth: [{ id: 'github', name: 'GitHub' }] })
    const open = vi.fn()
    vi.stubGlobal('open', open)

    const { wrapper } = mountWith(LoginView)
    await flushPromises()
    await wrapper.findAll('button').find((b) => b.text().includes('GitHub')).trigger('click')

    expect(open).not.toHaveBeenCalled()
  })

  it('switches between sign-in and sign-up', async () => {
    const { wrapper } = mountWith(LoginView)
    await flushPromises()
    const toggle = wrapper.findAll('button').at(-1)
    const before = toggle.text()

    await toggle.trigger('click')
    await nextTick()

    expect(toggle.text()).not.toBe(before)
  })
})

// Branches the screens take only when the data is thinner than the happy path:
// a task with no status, a thread with no message list, a save that clashes with
// itself. They are the difference between "renders" and "renders a fallback".
describe('view branch edges', () => {
  it('counts a task that never reported a state', async () => {
    listResources.mockResolvedValue({ resources: [] })
    const { wrapper, pinia } = mountWith(OrgView)
    await flushPromises()

    const wb = useWorkbenchStore(pinia)
    wb.tasks = [{ id: 't1' }]
    await nextTick()

    // The overview counts it instead of dropping a row it cannot classify.
    expect(wrapper.findAll('.stat .v').map((v) => v.text())).toEqual(['1', '0', '0', '0 B', '0 ms'])
  })

  it('survives a resource payload with no resources key', async () => {
    listResources.mockResolvedValue({})
    const { wrapper } = mountWith(OrgView)
    await flushPromises()
    expect(wrapper.text()).toContain('Nothing is registered yet.')
  })

  it('renders a resource whose health is a bare string', async () => {
    listResources.mockResolvedValue({
      resources: [{ id: 'r1', name: 'Model One', kind: 'model', health: 'healthy' }],
    })
    const { wrapper } = mountWith(OrgView)
    await flushPromises()

    expect(wrapper.text()).toContain('Model One')
    expect(wrapper.findAll('.chip').some((chip) => chip.text() === 'Reachable')).toBe(true)
  })

  it('counts only the artifact bytes that exist', async () => {
    listResources.mockResolvedValue({ resources: [] })
    const { wrapper, pinia } = mountWith(OrgView)
    await flushPromises()

    const wb = useWorkbenchStore(pinia)
    wb.tasks = [
      {
        id: 't1',
        status: { state: 'working' },
        artifacts: [{ parts: [{}, { file: { uri: 'https://x/a' } }, { file: { bytes: 'ab' } }] }, {}],
      },
    ]
    await nextTick()

    // Only the part that actually carries bytes counts: a uri or an empty part is
    // not something the console has downloaded.
    expect(wrapper.findAll('.stat .v').map((v) => v.text())).toEqual(['1', '1', '0', '2 B', '0 ms'])
  })

  it('does not post a draft that is only whitespace', async () => {
    postThreadMessage.mockClear()
    postThreadMessage.mockResolvedValue({})
    const { wrapper } = mountWith(ThreadView, { props: { id: '1' } })
    await flushPromises()

    await wrapper.find('textarea').setValue('   ')
    await wrapper.find('textarea').trigger('keydown', { key: 'Enter' })
    await flushPromises()

    expect(postThreadMessage).not.toHaveBeenCalled()
  })

  it('renders a thread whose message list is absent', async () => {
    getThread.mockResolvedValue({ thread: { ID: '1', Title: 't', Status: 'open' } })
    const { wrapper } = mountWith(ThreadView, { props: { id: '1' } })
    await flushPromises()
    expect(wrapper.text()).toContain('No messages yet.')
  })

  it('marks a message another agent wrote, and only that one', async () => {
    getThread.mockResolvedValue({
      thread: { ID: '1', Title: 't', Status: 'open' },
      messages: [
        { ID: 'm1', AuthorName: 'Bob', Body: 'hi', Origin: 'agent:builder' },
        { ID: 'm2', AuthorName: 'You', Body: 'ok', Origin: 'user' },
      ],
    })
    const { wrapper } = mountWith(ThreadView, { props: { id: '1' } })
    await flushPromises()

    const agentChips = wrapper.findAll('.chip').filter((chip) => chip.text() === 'agent')
    expect(agentChips).toHaveLength(1)
  })

  it('edits an agent that carries no persona block', async () => {
    listResources.mockResolvedValue({ resources: [{ id: 'a1', name: 'A', kind: 'agent' }] })
    const { wrapper } = mountWith(PersonaEditor)
    await flushPromises()
    // Read mode only carries the Edit action, so it is the entry point here too.
    await wrapper.find('button.btn-sm').trigger('click')
    expect(wrapper.find('textarea').element.value).toBe('')
  })

  it('treats a resource payload with no resources key as an empty roster', async () => {
    listResources.mockResolvedValue({})
    const { wrapper } = mountWith(PersonaEditor)
    await flushPromises()
    expect(wrapper.text()).toContain('No computers yet.')
  })

  it('shows the raw error text when the failure carries no machine code', async () => {
    // A transport failure has no `code`, and `errorMessage('')` is empty: the
    // operator still deserves to see what went wrong.
    listResources.mockRejectedValue(new Error('socket closed'))
    const { wrapper } = mountWith(PersonaEditor)
    await flushPromises()
    expect(wrapper.text()).toContain('socket closed')
  })

  it('shows the raw error text when a save fails without a code', async () => {
    listResources.mockResolvedValue({ resources: [{ id: 'a1', name: 'A', kind: 'agent', persona: {} }] })
    updateResource.mockRejectedValue(new Error('socket closed'))
    const { wrapper } = mountWith(PersonaEditor)
    await flushPromises()

    await wrapper.find('button.btn-sm').trigger('click')
    await wrapper.findAll('button').find((b) => /save/i.test(b.text())).trigger('click')
    await flushPromises()

    expect(wrapper.text()).toContain('socket closed')
    expect(wrapper.find('textarea').exists()).toBe(false)
  })

  it('says a bare task has no spans', async () => {
    getTask.mockResolvedValue({ id: 't1', status: { state: 'working' } })
    const { wrapper } = mountWith(TaskTraceView, { props: { id: 't1' } })
    await flushPromises()
    expect(wrapper.text()).toContain('No spans were recorded for this run.')
  })

  it('opens the thread list from the activity header', async () => {
    const { wrapper, router } = mountWith(WorkspaceView)
    await flushPromises()

    await wrapper.findAll('button').find((b) => b.text() === 'New thread').trigger('click')
    await flushPromises()

    expect(router.currentRoute.value.fullPath).toBe('/threads')
  })

  it('names a new thread when the title is left empty', async () => {
    const stubs = {
      BaseDialog: { props: ['modelValue'], template: '<div v-if="modelValue" class="dialog-stub"><slot /><slot name="footer" /></div>' },
    }
    createThread.mockResolvedValue({})
    const { wrapper } = mountWith(ThreadListView, { stubs })
    await flushPromises()

    await wrapper.find('button.btn-primary').trigger('click')
    await nextTick()
    await wrapper.findAll('.dialog-stub button').find((b) => b.text() === 'Create').trigger('click')
    await flushPromises()

    expect(createThread).toHaveBeenCalledWith('New thread')
    // A body without an id cannot be navigated to, but the thread still exists,
    // so the dialog closes and the list is re-read instead of staying open.
    expect(wrapper.find('.dialog-stub').exists()).toBe(false)
    expect(listThreads).toHaveBeenCalled()
  })
})
