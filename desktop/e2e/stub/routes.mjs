// The stub's routing table: one entry per endpoint the workbench can call.
// Handlers return a small descriptor; server.mjs owns the socket so that a
// `drop` scenario can really cut the connection and an SSE handler can keep it.
import { createHash } from 'node:crypto'
import { ERROR_CONTRACT } from '../contract/error-contract.mjs'
import { RESOURCE_SEARCH_FIELDS } from '../contract/resource-search-contract.mjs'
import { EMPTY_SHAPES, ISO, LATER, SKILL_MANUALS, makeTask } from './fixtures.mjs'
import { nextId, recordRequest, resetState } from './state.mjs'
import { pushEvent } from './sse.mjs'
import { resolveScenario, setScenario } from './scenarios.mjs'

const routes = []
const add = (method, pattern, handler) => routes.push({ method, pattern, handler })

const json = (body, status = 200, headers = {}) => ({ status, json: body, headers })
const empty = () => ({ status: 204, body: '' })
const code = (value, status = 400) => json({ code: value }, status)

export function parseCookies(header) {
  const out = {}
  for (const part of String(header || '').split(';')) {
    const at = part.indexOf('=')
    if (at < 0) continue
    out[part.slice(0, at).trim()] = decodeURIComponent(part.slice(at + 1).trim())
  }
  return out
}

/** Minimal multipart reader: we only need field names, filenames and byte sizes. */
export function parseMultipart(buffer, contentType) {
  const match = /boundary=(?:"([^"]+)"|([^;\s]+))/i.exec(contentType || '')
  const boundary = match?.[1] || match?.[2]
  const fields = {}
  const files = []
  if (!boundary) return { fields, files }
  const delimiter = Buffer.from(`--${boundary}`)
  let start = buffer.indexOf(delimiter)
  while (start !== -1) {
    const after = start + delimiter.length
    if (buffer.subarray(after, after + 2).toString() === '--') break
    const cursor = after + 2
    const headerEnd = buffer.indexOf(Buffer.from('\r\n\r\n'), cursor)
    if (headerEnd === -1) break
    const headers = buffer.subarray(cursor, headerEnd).toString('utf8')
    const next = buffer.indexOf(delimiter, headerEnd + 4)
    if (next === -1) break
    const data = buffer.subarray(headerEnd + 4, Math.max(headerEnd + 4, next - 2))
    const name = /name="([^"]+)"/i.exec(headers)?.[1] || ''
    const filename = /filename="([^"]*)"/i.exec(headers)?.[1]
    if (filename !== undefined) files.push({ field: name, name: filename, size: data.length, data })
    else fields[name] = data.toString('utf8')
    start = next
  }
  return { fields, files }
}

function jsonBody(ctx) {
  try { return JSON.parse(ctx.body.toString('utf8') || '{}') } catch { return {} }
}

// agenthub decodes channel writes into `channelRequest` with
// `DisallowUnknownFields()`: anything outside these six keys is 400
// `bad_request`. Spreading a listed record (`ownerId`, `id`) or putting
// `destination` / `participants` at the top level used to succeed here and
// fail against the real server.
const CHANNEL_FIELDS = new Set(['kind', 'name', 'enabled', 'config', 'signingKeyEnv', 'threadId'])

function decodeChannelRequest(ctx) {
  let body
  try {
    const raw = ctx.body == null ? '' : ctx.body.toString('utf8')
    body = JSON.parse(raw || '{}')
  } catch {
    return { error: code('bad_request', 400) }
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { error: code('bad_request', 400) }
  for (const key of Object.keys(body)) {
    if (!CHANNEL_FIELDS.has(key)) return { error: code('bad_request', 400) }
  }
  if ('kind' in body && typeof body.kind !== 'string') return { error: code('bad_request', 400) }
  if ('name' in body && typeof body.name !== 'string') return { error: code('bad_request', 400) }
  if ('enabled' in body && typeof body.enabled !== 'boolean') return { error: code('bad_request', 400) }
  if ('signingKeyEnv' in body && typeof body.signingKeyEnv !== 'string') return { error: code('bad_request', 400) }
  if ('threadId' in body && typeof body.threadId !== 'string') return { error: code('bad_request', 400) }
  if ('config' in body && body.config !== null
    && (typeof body.config !== 'object' || Array.isArray(body.config))) {
    return { error: code('bad_request', 400) }
  }
  return { body }
}

function channelConfig(value) {
  // Arrays and primitives never get here: decodeChannelRequest already refused
  // them. A missing or null map becomes the empty object agenthub stores.
  if (value) return value
  return {}
}

// agenthub's resume handler decodes `TaskResumeParams` with
// `DisallowUnknownFields()` and a 64 KiB body cap, then resolves every file
// part at the HTTP boundary (`internal/handlers/attachments.go`). Sending the
// old `{ answer }` envelope, a wrong type, an unknown nested key or an empty
// file part succeeds against a permissive stub and fails against the server.
const RESUME_FIELDS = new Set(['id', 'taskId', 'message', 'metadata'])
const MESSAGE_FIELDS = new Set([
  'kind', 'role', 'parts', 'messageId', 'taskId', 'contextId', 'sessionId', 'metadata',
])
const PART_FIELDS = new Set(['type', 'text', 'file', 'data', 'metadata'])
const FILE_FIELDS = new Set(['name', 'mimeType', 'bytes', 'uri'])
const RESUME_MAX_BODY = 1 << 16

const isMap = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
const hasUnknownField = (value, allowed) => Object.keys(value).some((key) => !allowed.has(key))

function decodeResumeRequest(ctx) {
  try {
    const body = JSON.parse(ctx.body.toString('utf8') || '{}')
    if (!isMap(body) || hasUnknownField(body, RESUME_FIELDS)) return { error: code('bad_request', 400) }
    if (body.message !== undefined && !isMap(body.message)) return { error: code('bad_request', 400) }
    const message = body.message || {}
    if (hasUnknownField(message, MESSAGE_FIELDS)) return { error: code('bad_request', 400) }
    if (message.parts !== undefined && !Array.isArray(message.parts)) return { error: code('bad_request', 400) }
    const parts = message.parts || []
    for (const part of parts) {
      if (!isMap(part) || hasUnknownField(part, PART_FIELDS)) return { error: code('bad_request', 400) }
      if (part.type === 'file' && (!isMap(part.file) || hasUnknownField(part.file, FILE_FIELDS))) {
        return { error: code('bad_request', 400) }
      }
    }
    return { parts }
  } catch {
    return { error: code('bad_request', 400) }
  }
}

function validBase64(text) {
  const padded = text.endsWith('=')
  if (padded ? text.length % 4 !== 0 : text.length % 4 === 1) return false
  return /^[A-Za-z0-9+/]+={0,2}$/.test(text)
}

function resumeFileId(raw) {
  const value = raw.trim()
  if (!value) return ''
  if (value.startsWith('file_') && !/[/?#]/.test(value)) return value
  if (/[?#]/.test(value)) return ''
  const path = value.startsWith('/') ? value : `/${value}`
  const cleaned = path.replace(/\/$/, '').replace(/\/content$/, '')
  if (!cleaned.startsWith('/api/files/')) return ''
  const id = cleaned.slice('/api/files/'.length)
  return id && !id.includes('/') ? id : ''
}

function find(list, id) {
  return list.find((item) => item.id === id || item.ID === id)
}

// agenthub parses a list window with `pageWindow()`: limit and offset must be
// non-negative integers and limit is capped at maxResourcePage (200). Anything
// else is a 400 `bad_request` — not a clamped window — so the stub refuses the
// same windows instead of answering 200 with `"limit": null`.
const MAX_PAGE_SIZE = 200

function pageWindow(query) {
  const window = {}
  for (const key of ['limit', 'offset']) {
    const raw = String(query.get(key) ?? '').trim()
    // Go's strconv.Atoi accepts an optional sign and digits only; Number()
    // would also take '1.5', '0x10' and 'abc' as inputs it must reject.
    const value = raw === '' ? 0 : /^[+-]?\d+$/.test(raw) ? Number(raw) : NaN
    if (!Number.isInteger(value) || value < 0) return null
    if (key === 'limit' && value > MAX_PAGE_SIZE) return null
    window[key] = value
  }
  return window
}

function remove(list, id) {
  // Approval rows are keyed by taskId (the URL carries the task id), while the
  // other fixtures use id / ID. Without taskId an approve answered 200 but the
  // row stayed in the queue forever.
  const at = list.findIndex((item) => item.id === id || item.ID === id || item.taskId === id)
  if (at >= 0) return list.splice(at, 1)[0]
  return null
}

const SESSION_COOKIE = 'ab_session=e2e-session; Path=/; HttpOnly; SameSite=Lax'
const CLEAR_COOKIE = 'ab_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0'

// ---- Health / discovery / A2A --------------------------------------------

add('GET', /^\/healthz$/, (s) => json(s.fixtures.healthz))
add('GET', /^\/\.well-known\//, () => json({ name: 'e2e-agent', protocolVersion: '0.3.0', skills: [] }))
add('POST', /^\/a2a(?:\/|$)/, () => json({ jsonrpc: '2.0', id: 1, result: { id: 'task-1', status: { state: 'completed' } } }))

// ---- Auth ----------------------------------------------------------------

add('GET', /^\/api\/auth\/config$/, (s) => json(s.fixtures.authConfig))
add('GET', /^\/api\/auth\/me$/, (s, ctx) => json(ctx.signedIn ? s.fixtures.user : null))
add('POST', /^\/api\/auth\/register$/, (s, ctx) => {
  const { email, password, name } = jsonBody(ctx)
  if (!email || !String(password || '').length) return code('weak_password', 400)
  if (s.fixtures.registeredEmails?.has(email)) return code('email_taken', 409)
  if (!s.fixtures.registeredEmails) s.fixtures.registeredEmails = new Set()
  s.fixtures.registeredEmails.add(email)
  s.fixtures.user = { ...s.fixtures.user, name: name || s.fixtures.user.name }
  return json({ ok: true })
})
add('POST', /^\/api\/auth\/login$/, (s, ctx) => {
  const { email, password } = jsonBody(ctx)
  if (email !== 'e2e@example.test' || password !== 'agentbuddy-e2e') {
    return code('invalid_credentials', 401)
  }
  s.sessions.add('e2e-session')
  return json({ ok: true }, 200, { 'Set-Cookie': SESSION_COOKIE })
})
add('POST', /^\/api\/auth\/logout$/, (s) => {
  s.sessions.clear()
  return json({ ok: true }, 200, { 'Set-Cookie': CLEAR_COOKIE })
})

// ---- Workspace -----------------------------------------------------------

add('GET', /^\/api\/workspace$/, (s) => json({ agents: s.fixtures.agents, activity: s.fixtures.activity }))

// ---- Threads -------------------------------------------------------------

add('GET', /^\/api\/threads$/, (s) => json({ threads: s.fixtures.threads }))
add('POST', /^\/api\/threads$/, (s, ctx) => {
  const { title } = jsonBody(ctx)
  const row = { ID: nextId(s, 'thread'), Title: title || 'Untitled', Channel: 'desktop', Status: 'open', Participants: [] }
  s.fixtures.threads.unshift(row)
  s.fixtures.messages[row.ID] = []
  return json(row)
})
add('GET', /^\/api\/threads\/([^/]+)\/events$/, (s, ctx, m) => ({
  sse: { channel: `thread:${m[1]}`, since: Number(ctx.query.get('since') || 0), defaultEvent: 'message' },
}))
add('POST', /^\/api\/threads\/([^/]+)\/audio$/, (s, ctx, m) => {
  const { files } = parseMultipart(ctx.body, ctx.headers['content-type'])
  const audio = files.find((f) => f.field === 'audio')
  if (!audio) return code('audio_unsupported', 400)
  if (audio.size > 16 * 1024 * 1024) return code('audio_too_large', 413)
  const row = {
    ID: nextId(s, 'm'), AuthorType: 'user', AuthorID: 'user-e2e', AuthorName: 'E2E Operator',
    ResourceID: 'agent-1', Body: '[voice transcript]', CreatedAt: LATER, TaskID: '', Origin: 'voice', Failed: false,
  }
  ;(s.fixtures.messages[m[1]] ||= []).push(row)
  pushEvent(s, `thread:${m[1]}`, 'message', row)
  return json({ ok: true, message: row })
})
add('DELETE', /^\/api\/threads\/([^/]+)\/messages$/, (s, ctx, m) => {
  s.fixtures.messages[m[1]] = []
  return empty()
})
add('POST', /^\/api\/threads\/([^/]+)\/messages$/, (s, ctx, m) => {
  const { body, mentions = [] } = jsonBody(ctx)
  const row = {
    ID: nextId(s, 'm'), AuthorType: 'user', AuthorID: 'user-e2e', AuthorName: 'E2E Operator',
    ResourceID: '', Body: body || '', CreatedAt: LATER, TaskID: '', Origin: '', Failed: false,
  }
  ;(s.fixtures.messages[m[1]] ||= []).push(row)
  const delegated = mentions.length ? [nextId(s, 'task')] : []
  if (mentions.length) {
    const reply = { ...row, ID: nextId(s, 'm'), AuthorType: 'agent', AuthorName: 'Scout', Origin: 'agent' }
    pushEvent(s, `thread:${m[1]}`, 'message', reply)
  }
  return json({ message: row, delegated, routed: mentions.length > 0 })
})
add('GET', /^\/api\/threads\/([^/]+)$/, (s, ctx, m) => {
  const thread = find(s.fixtures.threads, m[1])
  if (!thread) return code('thread_not_found', 404)
  return json({ thread, messages: s.fixtures.messages[m[1]] || [] })
})
add('DELETE', /^\/api\/threads\/([^/]+)$/, (s, ctx, m) => {
  const gone = remove(s.fixtures.threads, m[1])
  if (!gone) return code('thread_not_found', 404)
  delete s.fixtures.messages[m[1]]
  return empty()
})

// ---- Tasks ---------------------------------------------------------------

add('GET', /^\/api\/tasks$/, (s) => json({ tasks: s.fixtures.tasks }))
add('DELETE', /^\/api\/tasks$/, (s) => {
  const finished = s.fixtures.tasks.filter((t) => ['completed', 'failed', 'canceled'].includes(t.status.state))
  const kept = s.fixtures.tasks.length - finished.length
  s.fixtures.tasks = s.fixtures.tasks.filter((t) => !finished.includes(t))
  return json({ deleted: finished.length, kept })
})
add('GET', /^\/api\/tasks\/([^/]+)\/events$/, (s, ctx, m) => ({
  sse: { channel: `task:${m[1]}`, since: Number(ctx.query.get('since') || 0), defaultEvent: 'task_status_update' },
}))
add('POST', /^\/api\/tasks\/([^/]+)\/cancel$/, (s, ctx, m) => {
  const row = find(s.fixtures.tasks, m[1])
  if (!row) return code('task_not_found', 404)
  row.status.state = 'canceled'
  pushEvent(s, `task:${m[1]}`, 'task_status_update', { status: { state: 'canceled' } })
  return json({ ok: true })
})
add('POST', /^\/api\/tasks\/([^/]+)\/resume$/, (s, ctx, m) => {
  if (ctx.body.length > RESUME_MAX_BODY) return code('payload_too_large', 413)
  const decoded = decodeResumeRequest(ctx)
  if (decoded.error) return decoded.error
  for (const part of decoded.parts) {
    if (part.type !== 'file') continue
    const file = part.file
    const inline = typeof file.bytes === 'string' ? file.bytes.trim() : ''
    if (inline) {
      if (!validBase64(inline)) return code('file_unsupported', 415)
      continue
    }
    if (typeof file.uri === 'string') {
      const id = resumeFileId(file.uri)
      if (!id) return code('file_unsupported', 415)
      if (!find(s.fixtures.files, id)) return code('file_not_found', 404)
      continue
    }
    return code('file_unsupported', 415)
  }
  const row = find(s.fixtures.tasks, m[1])
  if (!row) return code('task_not_found', 404)
  if (row.status.state !== 'input-required') return code('task_not_resumable', 400)
  row.status.state = 'working'
  pushEvent(s, `task:${m[1]}`, 'task_status_update', { status: { state: 'working' } })
  return json(row)
})
add('GET', /^\/api\/tasks\/([^/]+)\/spans$/, (s, ctx, m) => {
  const row = find(s.fixtures.tasks, m[1])
  return row ? json({ spans: row.spans ?? [] }) : code('task_not_found', 404)
})
add('GET', /^\/api\/tasks\/([^/]+)$/, (s, ctx, m) => {
  const row = find(s.fixtures.tasks, m[1])
  return row ? json(row) : code('task_not_found', 404)
})

// ---- Computers -----------------------------------------------------------

add('GET', /^\/api\/computers$/, (s) => json({ computers: s.fixtures.computers }))
add('POST', /^\/api\/computers$/, (s, ctx) => {
  const { kind, agentId } = jsonBody(ctx)
  const row = { id: nextId(s, 'computer'), kind: kind || 'shell', status: 'idle', agentId: agentId || '', lastAction: 'attached' }
  s.fixtures.computers.push(row)
  return json({ id: row.id })
})
add('GET', /^\/api\/computers\/([^/]+)$/, (s, ctx, m) => {
  const row = find(s.fixtures.computers, m[1])
  return row ? json(row) : code('computer_not_found', 404)
})
add('DELETE', /^\/api\/computers\/([^/]+)$/, (s, ctx, m) => {
  remove(s.fixtures.computers, m[1])
  return json({ ok: true })
})

// ---- Sandboxes -----------------------------------------------------------

add('GET', /^\/api\/sandboxes\/stats$/, (s) => json(s.fixtures.sandboxStats))
add('GET', /^\/api\/sandboxes\/events$/, (s, ctx) => ({
  sse: { channel: 'sandbox', since: Number(ctx.query.get('since') || 0), defaultEvent: 'sandbox_event' },
}))
add('GET', /^\/api\/sandboxes$/, (s) => json(s.fixtures.sandboxes))
add('GET', /^\/api\/sandboxes\/([^/]+)$/, (s, ctx, m) => {
  const lease = find(s.fixtures.sandboxes.leases, m[1])
  return lease ? json({ lease, execs: s.fixtures.sandboxExecs[m[1]] || [] }) : code('sandbox_lease_lost', 404)
})
add('POST', /^\/api\/sandboxes\/([^/]+)\/exec$/, (s, ctx, m) => {
  if (!find(s.fixtures.sandboxes.leases, m[1])) return code('sandbox_lease_lost', 404)
  const { command = 'git', args = [] } = jsonBody(ctx)
  ;(s.fixtures.sandboxExecs[m[1]] ||= []).push({ id: nextId(s, 'exec'), command, exitCode: 0, durationMs: 5, at: LATER, dryRun: false })
  return json({ exitCode: 0, stdout: `${command} ${args.join(' ')}\n`, stderr: '', durationMs: 5, truncated: false })
})
add('POST', /^\/api\/sandboxes\/([^/]+)\/renew$/, (s, ctx, m) => {
  const lease = find(s.fixtures.sandboxes.leases, m[1])
  if (lease) lease.expiresAt = LATER
  return json({ ok: true })
})
add('DELETE', /^\/api\/sandboxes\/([^/]+)$/, (s, ctx, m) => {
  remove(s.fixtures.sandboxes.leases, m[1])
  return empty()
})
add('GET', /^\/api\/sandbox-providers$/, (s) => json(s.fixtures.sandboxProviders))
add('POST', /^\/api\/sandbox-providers\/refresh$/, (s) => json(s.fixtures.sandboxProviders))
add('GET', /^\/api\/sandbox-nodes$/, (s) => json(s.fixtures.sandboxNodes))

// ---- Schedules -----------------------------------------------------------

add('GET', /^\/api\/schedules$/, (s) => json(s.fixtures.schedules))
add('POST', /^\/api\/schedules$/, (s, ctx) => {
  const { goal, cronExpr = '0 * * * *', enabled = true } = jsonBody(ctx)
  const row = { id: nextId(s, 'schedule'), goal, trigger: 'cron', cronExpr, enabled, nextRun: LATER, lastStatus: '' }
  s.fixtures.schedules.push(row)
  return json({ id: row.id })
})
add('PUT', /^\/api\/schedules\/([^/]+)$/, (s, ctx, m) => {
  const row = find(s.fixtures.schedules, m[1])
  if (row) Object.assign(row, jsonBody(ctx))
  return json(row || {})
})
add('DELETE', /^\/api\/schedules\/([^/]+)$/, (s, ctx, m) => {
  remove(s.fixtures.schedules, m[1])
  return empty()
})
add('POST', /^\/api\/schedules\/([^/]+)\/run$/, (s, ctx, m) => {
  const row = find(s.fixtures.schedules, m[1])
  let triggerId = m[1]
  if (row) {
    row.lastStatus = 'running'
    triggerId = nextId(s, 'trigger')
    const ticketId = nextId(s, 'ticket')
    s.fixtures.router.triggers.unshift({
      id: triggerId,
      source: 'cron',
      sourceId: row.id,
      disposition: 'routed',
      at: ISO,
      body: row.goal || '',
      ticketId,
    })
    s.fixtures.router.tickets.unshift({
      id: ticketId,
      originTriggerId: triggerId,
      state: 'running',
      createdAt: ISO,
      updatedAt: LATER,
      attempts: 1,
      lastError: '',
      taskId: '',
    })
  }
  pushEvent(s, 'router', 'router_event', { seq: s.sse.seq + 1, kind: 'trigger', id: triggerId })
  return json({ kicked: true })
})

// ---- Router / scheduler --------------------------------------------------

add('GET', /^\/api\/router\/stats$/, (s) => json(s.fixtures.router.stats))
add('GET', /^\/api\/router\/events$/, (s, ctx) => ({
  sse: { channel: 'router', since: Number(ctx.query.get('since') || 0), defaultEvent: 'router_event' },
}))
add('GET', /^\/api\/router\/triggers$/, (s) => json({ triggers: s.fixtures.router.triggers }))
add('GET', /^\/api\/router\/triggers\/([^/]+)$/, (s, ctx, m) => {
  const row = find(s.fixtures.router.triggers, m[1])
  return row ? json({ ...row, at: ISO }) : code('router_trigger_not_found', 404)
})
add('GET', /^\/api\/router\/tickets$/, (s) => json({ tickets: s.fixtures.router.tickets }))
add('GET', /^\/api\/router\/tickets\/([^/]+)$/, (s, ctx, m) => {
  const row = find(s.fixtures.router.tickets, m[1])
  return row ? json(row) : code('router_ticket_not_found', 404)
})
add('POST', /^\/api\/router\/tickets\/([^/]+)\/cancel$/, (s, ctx, m) => {
  const row = find(s.fixtures.router.tickets, m[1])
  if (row) row.state = 'canceled'
  return json({ ok: true })
})
add('POST', /^\/api\/router\/tickets\/([^/]+)\/handback$/, (s, ctx, m) => {
  const row = find(s.fixtures.router.tickets, m[1])
  if (row) row.state = 'waiting'
  return json({ ok: true })
})
add('DELETE', /^\/api\/router\/threads\/([^/]+)\/subscription$/, () => json({ ok: true }))
add('GET', /^\/api\/router\/policies$/, (s) => json({ policies: s.fixtures.router.policies }))
add('PUT', /^\/api\/router\/policies\/([^/]+)$/, (s, ctx, m) => {
  const row = s.fixtures.router.policies.find((p) => p.source === m[1])
  if (row) Object.assign(row, jsonBody(ctx))
  return json(row || {})
})
add('POST', /^\/api\/router\/passes$/, (s) => {
  s.fixtures.router.stats.passes += 1
  return json({ kicked: true })
})

// ---- Knowledge / resources ----------------------------------------------

// Model credentials mirror agenthub's write-only contract: `api_key` is consumed
// into an in-memory credential store, `clear_api_key` and `api_key_configured`
// never persist in kind_config, and reads only reveal whether a saved key exists.
// The descriptor rules mirror validateModel() so a model payload the real
// server refuses cannot silently succeed here and make the E2E journey look
// like proof that the form sends a valid record.
const MAX_MODEL_API_KEY_LEN = 4096
const PROVIDER_MODES = ['mock', 'openai_compatible']
const MODEL_ENV_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/

// agenthub trims with Go strings.TrimSpace (unicode.IsSpace), which differs
// from JS trim(): Go trims U+0085 and keeps U+FEFF, JS does the opposite.
// Mirroring Go keeps validation and the stored key identical to the server.
const MODEL_TEXT_TRIM_RE = /^[\t\n\v\f\r \u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]+|[\t\n\v\f\r \u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]+$/g

function modelText(value) {
  return String(value ?? '').replace(MODEL_TEXT_TRIM_RE, '')
}

// Instance default wins only when the entry itself omits/blank provider_mode;
// matches agenthub's EffectiveProviderModeWith (kinds.go).
function modelProviderMode(s, model) {
  return modelText(model?.provider_mode).toLowerCase() || s.modelRouterMode
}

function isHTTPURL(value) {
  try {
    const url = new URL(value)
    return url.host !== '' && (url.protocol === 'http:' || url.protocol === 'https:')
  } catch {
    return false
  }
}

function invalidModelConfig() {
  return code(ERROR_CONTRACT.invalidKindConfig.code, ERROR_CONTRACT.invalidKindConfig.status)
}

function invalidEntry() {
  return code(ERROR_CONTRACT.invalidEntry.code, ERROR_CONTRACT.invalidEntry.status)
}

function presentResource(s, row) {
  const config = row.kind_config
  const model = config && config.model
  if (!model) return row
  const shaped = { ...model }
  delete shaped.api_key
  delete shaped.clear_api_key
  delete shaped.api_key_configured
  if (s.modelKeys.has(row.id)) shaped.api_key_configured = true
  return { ...row, kind_config: { ...config, model: shaped } }
}

// validateModelCredential mirrors agenthub's TakeModelAPIKey legacy implicit
// mode before anything is mutated: a submitted direct key is mutually
// exclusive with clear_api_key/api_key_env, only allowed on
// openai_compatible, and at most 4096 UTF-8 bytes (Go len on the trimmed key).
function validateModelCredential(s, body) {
  const config = body.kind_config
  const model = config && config.model
  if (!model) return null
  const mode = modelProviderMode(s, model)
  const env = modelText(model.api_key_env)
  const key = modelText(model.api_key)
  const clear = Boolean(model.clear_api_key)
  if (key && (clear || Buffer.byteLength(key, 'utf8') > MAX_MODEL_API_KEY_LEN || env || mode !== 'openai_compatible')) {
    return invalidModelConfig()
  }
  return null
}

// agenthub's Upsert rejects a blank name as invalid_entry before it reaches
// validateModel; the console always sends a name, so the stub only produces
// this code for direct API callers (cross-repo contract).
function validateEntryName(body) {
  if (!modelText(body?.name)) return invalidEntry()
  return null
}

// validateModelDescriptor mirrors agenthub's validateModel after the name
// check: provider_mode whitelist, http(s) endpoint when OpenAI-compatible,
// valid environment variable name, and the descriptor limits (negative budgets,
// unnamed/negatively-weighted targets). The model_id fallback to the entry name
// cannot be empty once the name has passed validateEntryName.
function validateModelDescriptor(s, body) {
  const config = body.kind_config
  const model = config && config.model
  if (!model) return null
  const mode = modelProviderMode(s, model)
  if (!PROVIDER_MODES.includes(mode)) return invalidModelConfig()
  if (mode === 'openai_compatible') {
    const endpoint = modelText(model.endpoint) || modelText(body.endpoint)
    if (!endpoint || !isHTTPURL(endpoint)) return invalidModelConfig()
  }
  const env = modelText(model.api_key_env)
  if (env && !MODEL_ENV_NAME.test(env)) return invalidModelConfig()
  const numeric = (value) => (value === undefined || value === null || value === '' ? 0 : Number(value))
  if (numeric(model.timeout_ms) < 0 || !Number.isFinite(numeric(model.timeout_ms))) return invalidModelConfig()
  if (numeric(model.max_tokens) < 0 || !Number.isFinite(numeric(model.max_tokens))) return invalidModelConfig()
  for (const target of Array.isArray(model.targets) ? model.targets : []) {
    if (!target) return invalidModelConfig()
    if (!modelText(target.name)) return invalidModelConfig()
    const weight = numeric(target.weight)
    if (weight < 0) return invalidModelConfig()
    if (!Number.isFinite(weight)) return invalidModelConfig()
  }
  return null
}

function applyModelCredential(s, id, body) {
  const config = body.kind_config
  const current = config && config.model
  if (!current) return
  const model = { ...current }
  const key = modelText(model.api_key)
  const clear = Boolean(model.clear_api_key)
  const env = modelText(model.api_key_env)
  delete model.api_key
  delete model.clear_api_key
  delete model.api_key_configured
  body.kind_config = { ...config, model }
  if (key) s.modelKeys.set(id, key)
  else if (clear || env !== '') s.modelKeys.delete(id)
}

add('GET', /^\/api\/knowledge$/, (s, ctx) => {
  const window = pageWindow(ctx.query)
  if (!window) return code('bad_request', 400)
  const agentId = ctx.query.get('agentId')
  const { limit, offset } = window
  // agenthub windows the newest-first corpus in SQL and answers the page with
  // the total of the whole filtered set, so the stub sends the same envelope:
  // a screen that reads `chunks` is exercised against the shape the server
  // sends. `limit: 0` is the server's whole-list window, not an empty page.
  const rows = s.fixtures.knowledge
    .filter((k) => !agentId || k.agentId === agentId)
    // Newest first, id as the tiebreak — the order agenthub's `ORDER BY
    // created_at DESC, id DESC` gives a corpus written in one transaction.
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id))
  const page = limit > 0 ? rows.slice(offset, offset + limit) : rows.slice(offset)
  return json({ chunks: page, total: rows.length, limit, offset })
})
add('GET', /^\/api\/resources$/, (s, ctx) => {
  const window = pageWindow(ctx.query)
  if (!window) return code('bad_request', 400)
  const kind = ctx.query.get('kind')
  const q = (ctx.query.get('q') || '').trim().toLowerCase()
  const { limit, offset } = window
  // The searchable text of one row, matching agenthub's `matches()` as published
  // in v1.28.0 (`1d9b734`): id, name, display_name, description, endpoint and
  // tags. Capabilities are rendered but deliberately not searched. A whole-record
  // PUT can drop fields, so a missing value joins as nothing instead of turning
  // the page into a crash. Each field is tested on its own: joining them would
  // let a phrase match across a field boundary ("planner breaks") that the
  // server never matches.
  const fields = (row) => [
    ...RESOURCE_SEARCH_FIELDS.map((key) => row[key]), ...(row.tags || []),
  ].map((value) => (typeof value === 'string' ? value.toLowerCase() : ''))
  const matches = (row) => !q || fields(row).some((field) => field.includes(q))
  // The kind tabs and the health summary describe the searched catalogue, not
  // the current window — a tab must not read 0 because the page in view belongs
  // to another kind. They are therefore computed before `kind` narrows the set.
  const searched = s.fixtures.resources.filter(matches)
  const counts = {}
  const health = {}
  for (const row of searched) {
    counts[row.kind] = (counts[row.kind] || 0) + 1
    const state = row.health || 'unknown'
    health[state] = (health[state] || 0) + 1
  }
  const rows = kind ? searched.filter((row) => row.kind === kind) : searched
  // `limit: 0` is the server's whole-catalogue window, not an empty page.
  const page = limit > 0 ? rows.slice(offset, offset + limit) : rows.slice(offset)
  return json({
    resources: page.map((row) => presentResource(s, row)),
    total: rows.length, counts, health,
  })
})
// Named lookup for one page's referenced ids. Reading one row at a time meant a
// task list with 25 agents made 25 requests, so the console asks once and the
// server answers in request order. The real endpoint caps a call at 100 ids and
// reports the ones it cannot see under `missing`, which is what keeps the
// console from inventing a name for an id it is not allowed to read.
add('POST', /^\/api\/resources\/batch$/, (s, ctx) => {
  const { ids } = jsonBody(ctx)
  const wanted = Array.isArray(ids) ? ids.slice(0, 100) : []
  const seen = new Set()
  const resources = []
  const missing = []
  for (const id of wanted) {
    const key = String(id ?? '')
    if (!key || seen.has(key)) continue
    seen.add(key)
    const row = find(s.fixtures.resources, key)
    if (row) resources.push(presentResource(s, row))
    else missing.push(key)
  }
  return json({ resources, missing })
})
add('POST', /^\/api\/resources$/, (s, ctx) => {
  const body = jsonBody(ctx)
  // agenthub refuses a create that repeats an id; answering 201 here would let
  // the stub disagree with the real server about a refusal the console renders.
  if (body.id && find(s.fixtures.resources, body.id)) {
    return code(ERROR_CONTRACT.duplicate.code, ERROR_CONTRACT.duplicate.status)
  }
  // A client-supplied id is honoured, as agenthub's registry does; the console
  // relies on that when it pre-generates one, and the duplicate refusal below
  // is only meaningful if the row keeps the id it was given.
  const id = body.id || nextId(s, 'resource')
  const credentialError = validateModelCredential(s, body)
  if (credentialError) return credentialError
  const nameError = validateEntryName(body)
  if (nameError) return nameError
  const descriptorError = validateModelDescriptor(s, body)
  if (descriptorError) return descriptorError
  applyModelCredential(s, id, body)
  const row = {
    name: body.name,
    kind: body.kind || 'custom',
    display_name: body.display_name || body.name,
    health: 'healthy',
    capabilities: [],
    persona: {},
    ...body,
    id,
  }
  s.fixtures.resources.push(row)
  return json(presentResource(s, row))
})
add('GET', /^\/api\/resources\/([^/]+)$/, (s, ctx, m) => {
  const row = find(s.fixtures.resources, m[1])
  return row ? json(presentResource(s, row)) : code('resource_not_found', 404)
})
add('PUT', /^\/api\/resources\/([^/]+)$/, (s, ctx, m) => {
  const at = s.fixtures.resources.findIndex((r) => r.id === m[1] || r.ID === m[1])
  if (at < 0) return code('resource_not_found', 404)
  const body = jsonBody(ctx)
  const credentialError = validateModelCredential(s, body)
  if (credentialError) return credentialError
  const nameError = validateEntryName(body)
  if (nameError) return nameError
  const descriptorError = validateModelDescriptor(s, body)
  if (descriptorError) return descriptorError
  applyModelCredential(s, m[1], body)
  // Whole-record replacement, as agenthub's handler does it. Whatever the body
  // omits is gone afterwards — including `status`, which is why the workbench
  // must state it: an empty one would resolve to the namespace default and park
  // an approved agent back in review.
  s.fixtures.resources[at] = { ...body, id: m[1] }
  return json(presentResource(s, s.fixtures.resources[at]))
})

// ---- Abilities (F20): bindings, the resolved package, delivery -------------

/** Bound ids are looked up as the kind they were bound as. */
function resolvePackage(s, agent) {
  const bound = agent.kind_config?.agent || {}
  const lookup = (ids, kind) => {
    const rows = []
    const unresolved = []
    for (const id of ids || []) {
      const row = s.fixtures.resources.find((r) => (r.id === id || r.ID === id) && r.kind === kind)
      if (row) rows.push({ ...row })
      // A id that is gone (or was bound as another kind) is reported, never
      // silently dropped: the screen has to be able to show what it could not
      // render, and the operator decides whether to remove it.
      else unresolved.push(id)
    }
    return { rows, unresolved }
  }
  const mcp = lookup(bound.mcp, 'mcp')
  const skills = lookup(bound.skills, 'skill')
  return {
    agent_id: agent.id,
    agent_name: agent.name || '',
    agent_display_name: agent.display_name || agent.name || '',
    mcp: mcp.rows,
    skills: skills.rows,
    unresolved: [...mcp.unresolved, ...skills.unresolved],
    missing: [],
  }
}

add('GET', /^\/api\/resources\/([^/]+)\/manual$/, (s, ctx, m) => {
  const row = find(s.fixtures.resources, m[1])
  // The manual is exactly as visible as its record: absence and no-grant both
  // read as 404, so the stub never confirms an id the screen cannot read.
  if (!row) return code(ERROR_CONTRACT.notFound.code, ERROR_CONTRACT.notFound.status)
  if (row.kind !== 'skill') return code(ERROR_CONTRACT.invalidKind.code, ERROR_CONTRACT.invalidKind.status)
  const manual = SKILL_MANUALS[row.id]
  // A skill whose SKILL.md was never deployed is the same 404, not a blank body.
  if (!manual) return code(ERROR_CONTRACT.notFound.code, ERROR_CONTRACT.notFound.status)
  return json({
    resource_id: row.id,
    name: row.name,
    version: row.version || '1.0.0',
    title: manual.title,
    content: manual.content,
    bytes: Buffer.byteLength(manual.content, 'utf8'),
    sha256: createHash('sha256').update(manual.content, 'utf8').digest('hex'),
  })
})

add('GET', /^\/api\/resources\/([^/]+)\/distribution$/, (s, ctx, m) => {
  const row = find(s.fixtures.resources, m[1])
  if (!row) return code(ERROR_CONTRACT.notFound.code, ERROR_CONTRACT.notFound.status)
  if (row.kind !== 'agent') return code(ERROR_CONTRACT.invalidKind.code, ERROR_CONTRACT.invalidKind.status)
  return json(resolvePackage(s, row))
})
add('POST', /^\/api\/resources\/([^/]+)\/distribution$/, (s, ctx, m) => {
  const row = find(s.fixtures.resources, m[1])
  if (!row) return code(ERROR_CONTRACT.notFound.code, ERROR_CONTRACT.notFound.status)
  if (row.kind !== 'agent') return code(ERROR_CONTRACT.invalidKind.code, ERROR_CONTRACT.invalidKind.status)
  const created = makeTask(nextId(s, 'task'), 'completed', { resourceId: row.id })
  s.fixtures.tasks.unshift(created)
  return json({ id: created.id })
})

// ---- Channels ------------------------------------------------------------

// A channel the caller cannot read is a dedicated agenthub refusal
// (httputil.CodeChannelNotFound), not the generic `not_found` used by other
// endpoints. The stub used to answer 200 / {} here, which let a create or a
// delete look successful against an id that was never there.
function channelNotFound() {
  return code('channel_not_found', 404)
}

add('GET', /^\/api\/channels$/, (s) => json(s.fixtures.channels))
add('POST', /^\/api\/channels$/, (s, ctx) => {
  const decoded = decodeChannelRequest(ctx)
  if (decoded.error) return decoded.error
  const body = decoded.body
  const row = {
    id: nextId(s, 'channel'), name: body.name || 'Channel', kind: body.kind || 'slack',
    // agenthub stores the decoded bool: omitting `enabled` is false, and a
    // disabled channel then refuses webhooks. The workbench create form
    // therefore sends `enabled: true`.
    enabled: body.enabled === true,
    threadId: body.threadId || '', signingKeyEnv: body.signingKeyEnv || '',
    config: channelConfig(body.config),
    ownerId: 'user-e2e',
  }
  s.fixtures.channels.push(row)
  s.fixtures.deliveries[row.id] = []
  // agenthub's handleCreateChannel answers 201 with the whole stored record,
  // not 200 with a bare id: the console must be exercised against that shape.
  return json(row, 201)
})
add('GET', /^\/api\/channels\/([^/]+)$/, (s, ctx, m) => {
  const row = find(s.fixtures.channels, m[1])
  return row ? json(row) : channelNotFound()
})
add('PUT', /^\/api\/channels\/([^/]+)$/, (s, ctx, m) => {
  const row = find(s.fixtures.channels, m[1])
  if (!row) return channelNotFound()
  const decoded = decodeChannelRequest(ctx)
  if (decoded.error) return decoded.error
  const body = decoded.body
  // Same merge as agenthub: an empty name / thread / signing key leaves the
  // stored value, config is written only when the field is present, and
  // enabled is always taken from the request (a missing bool is false).
  if (body.name) row.name = body.name
  row.enabled = body.enabled === true
  if (body.config != null) row.config = channelConfig(body.config)
  if (body.signingKeyEnv) row.signingKeyEnv = body.signingKeyEnv
  if (body.threadId) row.threadId = body.threadId
  return json(row)
})
add('DELETE', /^\/api\/channels\/([^/]+)$/, (s, ctx, m) => {
  const gone = remove(s.fixtures.channels, m[1])
  if (!gone) return channelNotFound()
  delete s.fixtures.deliveries[m[1]]
  // agenthub answers 204 with no body after a successful delete.
  return empty()
})
add('GET', /^\/api\/channels\/([^/]+)\/deliveries$/, (s, ctx, m) => {
  if (!find(s.fixtures.channels, m[1])) return channelNotFound()
  return json(s.fixtures.deliveries[m[1]] || [])
})
add('POST', /^\/api\/channels\/([^/]+)\/deliveries\/([^/]+)\/retry$/, (s, ctx, m) => {
  const row = find(s.fixtures.deliveries[m[1]] || [], m[2])
  if (!row) return code('delivery_not_found', 404)
  if (row.direction !== 'outbound' || row.status !== 'failed' || !row.body) return code('delivery_not_retryable', 409)
  row.status = 'delivered'
  row.errorCode = ''
  return json({ ok: true, id: row.id })
})
add('POST', /^\/api\/channels\/([^/]+)\/webhook$/, () => json({ ok: true, deduplicated: false }))

// ---- Connectors ----------------------------------------------------------

add('GET', /^\/api\/connectors$/, (s) => json({ connectors: s.fixtures.connectors }))
add('GET', /^\/api\/connectors\/approvals$/, (s) => json(s.fixtures.approvals))
add('POST', /^\/api\/connectors\/approvals\/([^/]+)\/approve$/, (s, ctx, m) => {
  const row = remove(s.fixtures.approvals, m[1])
  return row ? json({ id: m[1] }) : code('connector_approval_closed', 409)
})
add('POST', /^\/api\/connectors\/approvals\/([^/]+)\/reject$/, (s, ctx, m) => {
  const row = remove(s.fixtures.approvals, m[1])
  return row ? json({ id: m[1] }) : code('connector_approval_closed', 409)
})
add('GET', /^\/api\/connectors\/([^/]+)\/actions$/, (s, ctx, m) => {
  const row = s.fixtures.connectorActions[m[1]]
  return row ? json(row) : code('connector_not_found', 404)
})
add('POST', /^\/api\/connectors\/([^/]+)\/actions$/, (s, ctx, m) => {
  const connector = find(s.fixtures.connectors, m[1])
  if (!connector) return code('connector_not_found', 404)
  if (connector.policy === 'off') return code('connector_policy_off', 403)
  return json({ parked: connector.policy === 'ask' })
})
add('PUT', /^\/api\/connectors\/([^/]+)\/policy$/, (s, ctx, m) => {
  const connector = find(s.fixtures.connectors, m[1])
  const { policy } = jsonBody(ctx)
  if (connector) connector.policy = policy
  if (s.fixtures.connectorActions[m[1]]) s.fixtures.connectorActions[m[1]].policy = policy
  return json({ ok: true })
})

// ---- Shared files --------------------------------------------------------

add('GET', /^\/api\/files$/, (s) => json({ files: s.fixtures.files, ...s.fixtures.filesMeta }))
add('POST', /^\/api\/files$/, (s, ctx) => {
  const { files } = parseMultipart(ctx.body, ctx.headers['content-type'])
  const upload = files.find((f) => f.field === 'file')
  if (!upload) return code('file_unsupported', 400)
  if (upload.size > s.fixtures.filesMeta.maxBytes) return code('file_too_large', 413)
  const row = {
    id: nextId(s, 'file'), name: upload.name || 'upload.bin', mime: 'application/octet-stream',
    size: upload.size, sha256: 'b'.repeat(64), backend: 'local', createdAt: LATER,
  }
  s.fixtures.files.unshift(row)
  s.fixtures.fileBytes[row.id] = upload.data
  return json(row)
})
add('GET', /^\/api\/files\/([^/]+)\/content$/, (s, ctx, m) => {
  const row = find(s.fixtures.files, m[1])
  if (!row) return code('file_not_found', 404)
  const data = s.fixtures.fileBytes[m[1]] || Buffer.alloc(0)
  return { status: 200, raw: data, headers: { 'Content-Type': row.mime, 'Content-Disposition': `attachment; filename="${row.name}"`, 'Content-Length': String(data.length) } }
})
add('DELETE', /^\/api\/files\/([^/]+)$/, (s, ctx, m) => {
  remove(s.fixtures.files, m[1])
  delete s.fixtures.fileBytes[m[1]]
  return empty()
})

/** Test control plane. Only bound on the stub, never routed through the proxy. */
export function control(state, ctx) {
  const path = ctx.path
  const body = jsonBody(ctx)
  if (path === '/__e2e/reset' && ctx.method === 'POST') {
    // Keep the desktop WebView signed in: resetting fixtures between journeys
    // must not invalidate the session cookie the app is still carrying.
    const sessions = new Set(state.sessions)
    resetState(state)
    state.sessions = sessions
    return json({ ok: true })
  }
  if (path === '/__e2e/scenario' && ctx.method === 'POST') {
    setScenario(state, body.routeKey || body.path, body.mode, body.options || {})
    return json({ ok: true })
  }
  if (path === '/__e2e/model-router-mode' && ctx.method === 'POST') {
    // Instance-wide provider mode for the stub, mirroring the server's
    // AGENTHUB_MODEL_ROUTER_MODE; reset to the env default by /__e2e/reset.
    if (!PROVIDER_MODES.includes(modelText(body.mode))) return code('bad_request', 400)
    state.modelRouterMode = modelText(body.mode)
    return json({ ok: true, mode: state.modelRouterMode })
  }
  if (path === '/__e2e/requests' && ctx.method === 'GET') {
    return json({ requests: state.requests.slice() })
  }
  if (path === '/__e2e/sse' && ctx.method === 'POST') {
    const item = pushEvent(state, body.channel, body.event || undefined, body.data ?? {})
    return json({ ok: true, seq: item.seq })
  }
  if (path === '/__e2e/session' && ctx.method === 'POST') {
    if (body.clear) state.sessions.clear()
    else state.sessions.add('e2e-session')
    return json({ ok: true, signedIn: state.sessions.size > 0 })
  }
  if (path === '/__e2e/state' && ctx.method === 'GET') {
    const f = state.fixtures
    return json({
      threads: f.threads.length, tasks: f.tasks.length, channels: f.channels.length,
      connectors: f.connectors.length, approvals: f.approvals.length, files: f.files.length,
      schedules: f.schedules.length, knowledge: f.knowledge.length, resources: f.resources.length,
      requests: state.requests.length, signedIn: state.sessions.size > 0,
    })
  }
  if (path === '/__e2e/upgrade' && ctx.method === 'POST') {
    Object.assign(state.upgrade, body)
    return json({ ok: true, upgrade: state.upgrade })
  }
  if (path === '/__e2e/healthz' && ctx.method === 'POST') {
    const { runtimeVersions, ...rest } = body
    Object.assign(state.fixtures.healthz, rest)
    if (runtimeVersions) {
      state.fixtures.healthz.runtimeVersions = { ...state.fixtures.healthz.runtimeVersions, ...runtimeVersions }
    }
    return json({ ok: true })
  }
  return code('not_found', 404)
}

/** Resolves one normal request, applying fault injection before the handler. */
export function route(state, ctx) {
  const override = resolveScenario(state, ctx.path, ctx.method)
  if (override) {
    if (override.kind === 'fail') return json({ code: override.code || 'internal_error' }, override.status || 500)
    if (override.kind === 'empty') return json(EMPTY_SHAPES[ctx.path] || {})
    if (override.kind === 'drop') return { drop: true }
    if (override.kind === 'delay') return { delay: override.delayMs || 5000 }
  }
  for (const entry of routes) {
    if (entry.method !== ctx.method) continue
    const match = entry.pattern.exec(ctx.path)
    if (!match) continue
    return entry.handler(state, ctx, match)
  }
  return code('not_found', 404)
}

/** Names every endpoint the stub answers, for the contract spec. */
export function routeKeys() {
  return routes.map(({ method, pattern }) => `${method} ${pattern.source}`)
}
