// API client for agentbuddy. Talks to agenthub through the desktop loopback
// proxy, where every path is same-origin, so a bare '' base and
// credentials:'include' are enough (the HttpOnly session cookie is sent).
//
// Two rules, inherited from agenthub:
//   1. A failed request throws an Error carrying only a machine `code`.
//      The caller localises through errors.js — never store prose here.
//   2. SSE is read with the browser EventSource (GET + text/event-stream),
//      which is how agenthub streams thread and task events.
import { errorMessage } from './errors.js'

export const BASE = ''

// One seam, used only by the end-to-end smoke test: a real HTTP server can stand
// in for the loopback proxy by setting `globalThis.__AGENTBUDDY_BASE__` before
// the first request. Production never sets it, so BASE stays '' and every path
// remains same-origin (which is what makes the cookie flow work at all).
function baseUrl() {
  const override = globalThis.__AGENTBUDDY_BASE__
  return typeof override === 'string' && override ? override : BASE
}

export class ApiError extends Error {
  constructor(code, status) {
    super(errorMessage(code) || code)
    this.code = code
    this.status = status
  }
}

async function parseError(res) {
  let code = String(res.status)
  try {
    const data = await res.json()
    if (data && data.code) code = data.code
  } catch (error) {
    console.error('agentbuddy: cannot read error body', error)
  }
  return new ApiError(code, res.status)
}

/**
 * True when an API error is an authentication / authorisation failure rather than a
 * connectivity problem. The workbench must tell these apart: a 401/403 means the
 * session expired (the server is reachable, just rejects us), whereas a network
 * error or a 502/503 from the loopback proxy means the server really is down.
 * Confusing the two makes the desktop app falsely report "cannot connect to server".
 */
export function isAuthError(err) {
  if (!err) return false
  const code = err.code
  return (
    code === 'unauthenticated' ||
    code === 'forbidden' ||
    code === 'session_expired' ||
    err.status === 401 ||
    err.status === 403
  )
}

export async function request(path, options = {}) {
  const res = await fetch(`${baseUrl()}${path}`, {
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options,
  })
  if (!res.ok) throw await parseError(res)
  if (res.status === 204) return null
  const text = await res.text()
  if (!text) return null
  try {
    return JSON.parse(text)
  } catch (error) {
    console.error('agentbuddy: cannot parse response', error)
    return null
  }
}

const get = (path) => request(path, { method: 'GET' })
const del = (path) => request(path, { method: 'DELETE' })
const post = (path, body) => request(path, {
  method: 'POST',
  body: body === undefined ? undefined : JSON.stringify(body),
})
const put = (path, body) => request(path, { method: 'PUT', body: JSON.stringify(body) })

// ---- Auth ----------------------------------------------------------------

export const authConfig = () => get('/api/auth/config')
export const register = (email, password, displayName) =>
  post('/api/auth/register', { email, password, name: displayName })
export const login = (email, password) => post('/api/auth/login', { email, password })
export const logout = () => post('/api/auth/logout')
export const whoami = () => get('/api/auth/me')

// ---- Server health -------------------------------------------------------

export const checkHealth = () => get('/healthz')

// ---- Workspace -----------------------------------------------------------

export const getWorkspace = () => get('/api/workspace')

// ---- Threads -------------------------------------------------------------

export const listThreads = () => get('/api/threads')
export const createThread = (title) => post('/api/threads', { title })
export const getThread = (id) => get(`/api/threads/${id}`)
/** Deletes one owned thread; a batch delete sends one of these per selected id. */
export const deleteThread = (id) => del(`/api/threads/${id}`)
/** Clears an owned thread's history; the thread, its participants and tasks stay. */
export const clearThreadMessages = (id) => del(`/api/threads/${id}/messages`)
export const postThreadMessage = (id, body, mentions) =>
  post(`/api/threads/${id}/messages`, { body, mentions })

// ---- Agent computers (F11) ----------------------------------------------

export const listComputers = () => get('/api/computers')
export const createComputer = (kind, agentId) =>
  post('/api/computers', { kind, agentId })
export const getComputer = (id) => get(`/api/computers/${id}`)
/** Terminates the lease behind a computer before dropping its card. */
export const deleteComputer = (id) => del(`/api/computers/${id}`)

// ---- Execution environments (sandboxes) -----------------------------------

/** The water level: leases, queued jobs, online nodes, recent runs, last sweep. */
export const sandboxStats = () => get('/api/sandboxes/stats')
export const listSandboxes = () => get('/api/sandboxes')
export const getSandbox = (id) => get(`/api/sandboxes/${id}`)
/** Runs one command in a lease. A manual probe, not a routed task. */
export const execSandbox = (id, body) => post(`/api/sandboxes/${id}/exec`, body)
export const renewSandbox = (id) => post(`/api/sandboxes/${id}/renew`)
export const terminateSandbox = (id) => del(`/api/sandboxes/${id}`)

/** The catalogue, grouped by isolation layer on the server. */
export const listSandboxProviders = () => get('/api/sandbox-providers')
/** Re-probes every backend; a POST because it spawns the runtime binaries. */
export const refreshSandboxProviders = () => post('/api/sandbox-providers/refresh')

export const listSandboxNodes = () => get('/api/sandbox-nodes')

/** Streams environment frames (replay from `since`, then live). */
export function subscribeSandboxEvents(since, handlers = {}) {
  const q = since ? `?since=${encodeURIComponent(since)}` : ''
  const source = new EventSource(`/api/sandboxes/events${q}`)
  source.addEventListener('sandbox_event', (ev) => {
    if (handlers.event) handlers.event(JSON.parse(ev.data))
  })
  source.onerror = (err) => {
    if (handlers.error) handlers.error(err)
  }
  return { close: () => source.close() }
}

// ---- Schedules (F13) ----------------------------------------------------

// `trigger` is 'cron' for periodic goals. The server derives next_run from the
// expression at save time; the router fires it when it comes due.
export const listSchedules = () => get('/api/schedules')
export const createSchedule = (goal, cronExpr, enabled) =>
  post('/api/schedules', { goal, trigger: 'cron', cronExpr, enabled })
export const updateSchedule = (id, patch) => put(`/api/schedules/${id}`, patch)
export const deleteSchedule = (id) => del(`/api/schedules/${id}`)

/** Fires a goal now, whatever its expression says. It enters the router as a trigger. */
export const runSchedule = (id) => post(`/api/schedules/${id}/run`)

// ---- Router / scheduler ---------------------------------------------------

const qs = (params) => {
  const pairs = Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== '')
  if (pairs.length === 0) return ''
  return `?${pairs.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&')}`
}

/** The water level: queue depth, tickets in hand and the last batch size. */
export const routerStats = () => get('/api/router/stats')
export const listRouterTriggers = (params = {}) =>
  get(`/api/router/triggers${qs(params)}`)
export const getRouterTrigger = (id) => get(`/api/router/triggers/${id}`)
export const listRouterTickets = (params = {}) => get(`/api/router/tickets${qs(params)}`)
export const getRouterTicket = (id) => get(`/api/router/tickets/${id}`)
export const cancelRouterTicket = (id) => post(`/api/router/tickets/${id}/cancel`)
export const handbackRouterTrigger = (ticketId, triggerId, reason) =>
  post(`/api/router/tickets/${ticketId}/handback`, { triggerId, reason })
export const dropRouterSubscription = (threadId) =>
  del(`/api/router/threads/${threadId}/subscription`)
export const listRouterPolicies = () => get('/api/router/policies')
export const saveRouterPolicy = (source, patch) =>
  put(`/api/router/policies/${source}`, patch)
/** Runs one scheduling beat now instead of waiting for the next tick. */
export const kickRouterPass = () => post('/api/router/passes')

/** Streams scheduler frames (replay from `since`, then live). */
export function subscribeRouterEvents(since, handlers = {}) {
  const q = since ? `?since=${encodeURIComponent(since)}` : ''
  const source = new EventSource(`/api/router/events${q}`)
  source.addEventListener('router_event', (ev) => {
    if (handlers.event) handlers.event(JSON.parse(ev.data))
  })
  source.onerror = (err) => {
    if (handlers.error) handlers.error(err)
  }
  return { close: () => source.close() }
}

// ---- Knowledge (F14, mock RAG) ------------------------------------------

// `limit` / `offset` are the server's page window (0..200, `limit: 0` means the
// whole corpus). agenthub windows the corpus in SQL and reports `total` for the
// whole filtered set, so a screen reads one page instead of the entire corpus.
// A server that predates the envelope answers a bare array; callers accept both.
export const listKnowledge = (agentId, options) => {
  const params = []
  if (agentId) params.push(`agentId=${encodeURIComponent(agentId)}`)
  if (options?.limit !== undefined) params.push(`limit=${encodeURIComponent(options.limit)}`)
  if (options?.offset) params.push(`offset=${encodeURIComponent(options.offset)}`)
  return get(`/api/knowledge${params.length ? `?${params.join('&')}` : ''}`)
}

/**
 * Streams thread events, replaying on a dropped connection.
 *
 * Today's agenthub answers every connect by resending the thread's whole
 * history (`handleThreadEventStream` never reads `since`), so replay itself is
 * the server's job and `ThreadView` merges the frames by message id. What the
 * client still owes is the reconnect: the browser's `EventSource` retries only
 * network failures and gives up on an HTTP error, so the retry is explicit and
 * bounded here, exactly like `subscribeTaskEvents`.
 *
 * The `seq` cursor is forward compatibility: the frames carry no `seq` yet, so it
 * stays 0 and no query string is sent. If the hub ever numbers its thread frames
 * the same way it numbers task frames, `?since=` starts working without a client
 * change (and without claiming a behaviour the server does not have).
 *
 * Both call shapes are accepted: `(id, handlers)` from the older screens and
 * `(id, since, handlers)`.
 */
export function subscribeThreadEvents(id, sinceOrHandlers, maybeHandlers = {}) {
  const legacy = typeof sinceOrHandlers === 'object' && sinceOrHandlers !== null
  const handlers = legacy ? sinceOrHandlers : maybeHandlers
  let seq = legacy ? 0 : Number.isFinite(sinceOrHandlers) ? sinceOrHandlers : 0
  let source = null
  let timer = null
  let closed = false
  let retries = 0

  // An EventSource retries a dropped network connection by itself (readyState
  // goes back to CONNECTING), so an explicit reconnect on top of it would leave
  // the previous instance alive: every drop would add one more connection that
  // keeps reconnecting and makes the server replay the whole history again.
  // Closing first stops the built-in retry and leaves exactly one live stream.
  const dropSource = () => {
    if (!source) return
    try { source.close() } catch { /* already closed */ }
  }

  const accept = (ev, fn) => {
    if (!fn) return
    let data
    try { data = JSON.parse(ev.data) } catch { data = ev.data }
    const frameSeq = Number(data?.seq ?? data?.Seq)
    if (Number.isFinite(frameSeq) && frameSeq > seq) seq = frameSeq
    fn(data)
  }

  function connect() {
    dropSource()
    const qs = seq ? `?since=${encodeURIComponent(seq)}` : ''
    source = new EventSource(`/api/threads/${id}/events${qs}`)
    source.onmessage = (ev) => accept(ev, handlers.message)
    source.addEventListener('thread.agent', (ev) => accept(ev, handlers.agent))
    source.addEventListener('thread.message', (ev) => accept(ev, handlers.message))
    source.onerror = (err) => {
      // Stop the browser's own retry before scheduling ours.
      dropSource()
      if (handlers.error) handlers.error(err)
      if (closed || retries >= 3) return
      retries += 1
      clearTimeout(timer)
      timer = setTimeout(() => { if (!closed) connect() }, 1000)
    }
  }

  connect()
  return {
    close: () => {
      closed = true
      clearTimeout(timer)
      dropSource()
    },
    get seq() { return seq },
  }
}

// ---- Tasks ---------------------------------------------------------------

export const listTasks = () => get('/api/tasks')
export const getTask = (id) => get(`/api/tasks/${id}`)
/** One task's trace spans: `{ spans }`. The topology graph draws flow edges from them. */
export const getTaskSpans = (id) => get(`/api/tasks/${id}/spans`)
export const cancelTask = (id) => post(`/api/tasks/${id}/cancel`)
// The control-plane resume handler decodes agenthub's `TaskResumeParams`
// (`{ message: { role, parts } }`) with a 64 KiB body cap and refuses unknown
// fields, so the answer travels as a user message with optional file parts —
// an empty text with no parts still parks the server's "approved" default.
// Oversized bodies are refused here for the same reason the server would:
// shipping a megabyte of base64 only to get a 413 back wastes the upload.
const MAX_RESUME_BODY = 1 << 16

export async function resumeTask(id, text, parts = []) {
  const messageParts = []
  if (text) messageParts.push({ type: 'text', text })
  messageParts.push(...parts)
  const payload = { message: { role: 'user', parts: messageParts } }
  const size = new TextEncoder().encode(JSON.stringify(payload)).length
  if (size > MAX_RESUME_BODY) throw new ApiError('payload_too_large', 413)
  return post(`/api/tasks/${encodeURIComponent(id)}/resume`, payload)
}
/**
 * Deletes the caller's finished task records on the server, with their
 * artifacts, trace and event frames. Runs still in progress are kept, and the
 * answer says how many of each: `{ deleted, kept }`.
 */
export const clearTasks = () => del('/api/tasks')

/**
 * Streams one task's events since a sequence number. `handlers` gets {event, data}.
 *
 * The server's frames carry `seq` (hub.Event). Advancing it here and reconnecting
 * from the last one is what makes a dropped stream replay instead of silently
 * losing the events that arrived during the gap.
 */
export function subscribeTaskEvents(id, since, handlers = {}) {
  let seq = Number.isFinite(since) ? since : 0
  let source = null
  let timer = null
  let closed = false
  let retries = 0

  // Same rule as the thread stream: close the instance whose error we are
  // handling, or the browser's automatic retry keeps it alive alongside ours.
  const dropSource = () => {
    if (!source) return
    try { source.close() } catch { /* already closed */ }
  }

  const accept = (ev, fn) => {
    if (!fn) return
    let data
    try { data = JSON.parse(ev.data) } catch { data = ev.data }
    const frameSeq = Number(data?.seq)
    if (Number.isFinite(frameSeq) && frameSeq > seq) seq = frameSeq
    fn(data)
  }

  function connect() {
    dropSource()
    const qs = seq ? `?since=${encodeURIComponent(seq)}` : ''
    source = new EventSource(`/api/tasks/${id}/events${qs}`)
    const handlersFor = {
      task_status_update: handlers.status,
      task_artifact_update: handlers.artifact,
      task_span_update: handlers.span,
      message: handlers.message,
    }
    source.onmessage = (ev) => accept(ev, handlers.message)
    for (const [kind, fn] of Object.entries(handlersFor)) {
      if (!fn) continue
      source.addEventListener(kind, (ev) => accept(ev, fn))
    }
    source.onerror = (err) => {
      dropSource()
      if (handlers.error) handlers.error(err)
      if (closed || retries >= 3) return
      retries += 1
      clearTimeout(timer)
      timer = setTimeout(() => { if (!closed) connect() }, 1000)
    }
  }

  connect()
  return {
    close: () => {
      closed = true
      clearTimeout(timer)
      dropSource()
    },
    get seq() { return seq },
  }
}

// ---- Resources (org + connectors) ----------------------------------------

// `discoverable` asks agenthub for its approved-only view. Consumer pickers
// never re-filter statuses locally: the playground, /api/workspace and this
// workbench then all read the same server-side gate.
//
// `limit` / `offset` are the server's page window (0..200, `limit: 0` means the
// whole catalogue) and the answer reports `total`, so a screen can say "1–25 of
// 137" without ever holding the catalogue. `q` matches id, name, display_name,
// description, endpoint and tags server-side (v1.28.0+), which is why the search
// box sends it instead of filtering what arrived.
export const listResources = (kind, options) => {
  const params = []
  if (kind) params.push(`kind=${encodeURIComponent(kind)}`)
  if (options?.discoverable) params.push('discoverable=true')
  if (options?.q) params.push(`q=${encodeURIComponent(options.q)}`)
  if (options?.namespace) params.push(`namespace=${encodeURIComponent(options.namespace)}`)
  if (options?.status) params.push(`status=${encodeURIComponent(options.status)}`)
  if (options?.limit !== undefined) params.push(`limit=${encodeURIComponent(options.limit)}`)
  if (options?.offset) params.push(`offset=${encodeURIComponent(options.offset)}`)
  return get(params.length ? `/api/resources?${params.join('&')}` : '/api/resources')
}
export const createResource = (body) => post('/api/resources', body)
export const updateResource = (id, patch) => put(`/api/resources/${id}`, patch)

/**
 * Answers "give me these records" in one round trip: `{ resources, missing }`.
 *
 * A page is a window, so a row on screen can reference an id that lives on page
 * seven (a task names its agent, a thread names a participant). The server
 * answers in request order, dedupes, and puts absent ids — including ids the
 * caller may not see — in `missing`, so the caller falls back to the raw id
 * instead of inventing a name. The ceiling is 100 ids per call.
 */
export const batchGetResources = (ids) => post('/api/resources/batch', { ids })

/**
 * One record in full, straight from the server.
 *
 * `PUT /api/resources/{id}` replaces the record instead of merging into it, so
 * anything that edits a resource has to start from the newest copy. A row cached
 * from a listing is fine to render and wrong to save: another operator may have
 * changed the persona or the endpoint since that page was fetched.
 */
export const getResource = (id) => get(`/api/resources/${id}`)

/**
 * The ability package agenthub resolves for one agent: the MCP servers and skill
 * manuals it is bound to, plus the references that did not resolve (`unresolved`
 * — no such record or wrong kind) or that the caller may not read (`missing`).
 *
 * Nothing secret travels: credentials appear only as the names of environment
 * variables the agent is expected to hold.
 */
export const getResourceDistribution = (id) => get(`/api/resources/${id}/distribution`)

/**
 * The SKILL.md a skill record points at, verbatim.
 *
 * The record carries metadata and an endpoint; the body lives at that endpoint
 * (a directory inside agenthub's container, or a URL this client cannot read).
 * The server answers `{ resource_id, name, version, title, content, bytes,
 * sha256 }`, so the screen can show the procedure an agent would follow instead
 * of a path string. A 404 means the record has no readable manual, whether the
 * body carries agenthub's JSON envelope or a proxy's plain text: callers read
 * `ApiError.status`. A server predating the route does not answer 404 at all —
 * its catch-all serves the SPA index with 200, which reads as an empty manual.
 */
export const getResourceManual = (id) => get(`/api/resources/${id}/manual`)

/**
 * Delivers the package to the agent as a task and answers with the task record.
 *
 * There is no body on purpose: the package is whatever the agent is bound to at
 * this moment, and the server is the one that resolves it. An empty package is a
 * valid delivery — it tells the agent its abilities were withdrawn.
 */
export const pushResourceDistribution = (id) => post(`/api/resources/${id}/distribution`)

// ---- Channels ------------------------------------------------------------

export const listChannels = () => get('/api/channels')
export const createChannel = (body) => post('/api/channels', body)
export const updateChannel = (id, body) => put(`/api/channels/${id}`, body)
export const deleteChannel = (id) => del(`/api/channels/${id}`)
export const getDeliveries = (id) => get(`/api/channels/${id}/deliveries`)
export const retryDelivery = (id, deliveryId) => post(`/api/channels/${id}/deliveries/${deliveryId}/retry`)

// ---- Connectors ----------------------------------------------------------

export const listConnectors = () => get('/api/connectors')
export const setConnectorPolicy = (id, policy) => put(`/api/connectors/${id}/policy`, { policy })
export const getConnectorActions = (id) => get(`/api/connectors/${id}/actions`)
export const runConnectorAction = (id, action, args) =>
  post(`/api/connectors/${id}/actions`, { action, args: args || {} })

/**
 * The approval queue: connector actions parked by the `ask_first` policy.
 *
 * It is derived from the parked A2A tasks rather than from a table of its own, so
 * there is nothing to keep in step with the state machine.
 */
export const listConnectorApprovals = () => get('/api/connectors/approvals')
/** Approving resumes the parked task, which runs the connector once. */
export const approveConnectorAction = (id) => post(`/api/connectors/approvals/${id}/approve`)
/** Rejecting cancels it: nothing runs. */
export const rejectConnectorAction = (id) => post(`/api/connectors/approvals/${id}/reject`)

// ---- Shared files --------------------------------------------------------

/**
 * The caller's files plus the two scalars the screen needs before an upload
 * starts: the size cap and which backend holds the bytes.
 */
export const listFiles = () => get('/api/files')
export const deleteFile = (id) => del(`/api/files/${id}`)

/**
 * Where the bytes are. It is a path, not a fetch: the download has to reach the
 * disk as a browser download, and reading 32 MiB through JS to hand it back to an
 * `<a download>` would double the memory for nothing.
 */
export const fileContentUrl = (id) => `/api/files/${id}/content`

/**
 * Uploads one file, reporting progress as it goes.
 *
 * `XMLHttpRequest` rather than `fetch` because only XHR exposes upload progress;
 * a 32 MiB document otherwise sits behind an indeterminate spinner. `onProgress`
 * receives a 0–100 integer.
 */
export function uploadFile(file, onProgress) {
  return new Promise((resolve, reject) => {
    const form = new FormData()
    form.append('file', file, file.name || 'upload.bin')
    const xhr = new XMLHttpRequest()
    xhr.open('POST', `${baseUrl()}/api/files`)
    xhr.withCredentials = true
    if (typeof onProgress === 'function' && xhr.upload) {
      xhr.upload.onprogress = (event) => {
        if (!event.lengthComputable || !event.total) return
        onProgress(Math.min(100, Math.round((event.loaded / event.total) * 100)))
      }
    }
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          resolve(xhr.responseText ? JSON.parse(xhr.responseText) : null)
        } catch (error) {
          console.error('agentbuddy: cannot parse the upload response', error)
          resolve(null)
        }
        return
      }
      let code = String(xhr.status)
      try {
        const body = JSON.parse(xhr.responseText || '{}')
        if (body && body.code) code = body.code
      } catch (error) {
        console.error('agentbuddy: cannot read the upload error body', error)
      }
      reject(new ApiError(code, xhr.status))
    }
    xhr.onerror = () => reject(new ApiError('network_error', 0))
    xhr.ontimeout = () => reject(new ApiError('timeout', 0))
    xhr.send(form)
  })
}

// ---- Desktop shell -------------------------------------------------------
//
// `/__shell/*` is served by the loopback proxy, not by agenthub. In a plain web
// build the paths 404 and every caller treats that as "no shell" — which is why
// these are safe to call from shared code.

/** The shell's own config: language, close behaviour and the notify preferences. */
export const getShellConfig = () => get('/__shell/config')

/**
 * Asks the shell to raise an OS notification. The shell answers
 * `{ok:false, reason}` for a disabled or impossible notification; a refusal is a
 * normal answer, not a failure, so callers ignore the body.
 */
export const notifyShell = ({ title, body, link }) =>
  post('/__shell/notify', { title, body, link })

/**
 * Mirrors the unread count onto the tray. The shell clamps it and renders "99+"
 * past that; a plain web build has no `/__shell/badge`, so callers fire and
 * forget and the refusal is dropped.
 */
export const setTrayBadge = (count) => post('/__shell/badge', { count })

// Release checks. `status` and every error are machine codes; the UI resolves
// them through the settings copy table. In a plain web build all three 404 and
// callers fall back to "updates are only available in the desktop app".
/** Current version, latest version, chosen mirror and check state. */
export const getUpgrade = () => get('/__shell/upgrade')

/** Manual check. The shell allows it even when automatic checking is off. */
export const checkUpgrade = () => post('/__shell/upgrade/check', {})

/** Verify the signature, install the matched package and restart. */
export const installUpgrade = () => post('/__shell/upgrade/install', {})

// ---- Speech --------------------------------------------------------------

/** Uploads a recorded audio blob to be transcribed, delegated and answered. */
export async function postThreadAudio(id, blob) {
  const form = new FormData()
  form.append('audio', blob, 'voice.webm')
  const res = await fetch(`${baseUrl()}/api/threads/${id}/audio`, {
    method: 'POST',
    credentials: 'include',
    body: form,
  })
  if (!res.ok) throw await parseError(res)
  const text = await res.text()
  return text ? JSON.parse(text) : null
}
