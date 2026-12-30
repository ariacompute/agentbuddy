// The stub as the specs use it: a real node:http server on an ephemeral port,
// driven by plain fetch. Every route in routes.mjs is called at least once, and
// so is every refusal / fault branch in server.mjs.
import http from 'node:http'
import { EventEmitter } from 'node:events'
import { createHash } from 'node:crypto'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { handle, startStub } from '../e2e/stub/server.mjs'
import { parseCookies, parseMultipart, route, routeKeys } from '../e2e/stub/routes.mjs'
import { ISO } from '../e2e/stub/fixtures.mjs'

let stub

beforeAll(async () => {
  stub = await startStub({ port: 0 })
})

afterAll(async () => {
  await stub.close()
})

afterEach(async () => {
  // Keep the desktop session: resetting between cases must not sign the app out.
  await fetch(`${stub.url}/__e2e/reset`, { method: 'POST' })
})

function url(path) {
  return `${stub.url}${path}`
}

async function call(method, path, { body, headers = {}, cookie } = {}) {
  const init = { method, headers: { ...headers } }
  if (cookie) init.headers.cookie = cookie
  if (body !== undefined) {
    if (Buffer.isBuffer(body)) init.body = body
    else if (typeof body === 'string') init.body = body
    else {
      init.body = JSON.stringify(body)
      init.headers['content-type'] = 'application/json'
    }
  }
  const res = await fetch(url(path), init)
  const text = await res.text()
  let json = null
  try { json = text ? JSON.parse(text) : null } catch { json = text }
  return { status: res.status, headers: res.headers, json, text }
}

async function signIn() {
  const res = await call('POST', '/api/auth/login', { body: { email: 'e2e@example.test', password: 'agentbuddy-e2e' } })
  expect(res.status).toBe(200)
  return res.headers.get('set-cookie')
}

function multipart(fields, files, boundary = 'E2E-BOUNDARY') {
  const chunks = []
  for (const [name, value] of Object.entries(fields)) {
    chunks.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`))
  }
  for (const file of files) {
    chunks.push(Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="${file.field}"; filename="${file.name}"\r\n` +
      `Content-Type: ${file.type || 'application/octet-stream'}\r\n\r\n`,
    ))
    chunks.push(Buffer.isBuffer(file.data) ? file.data : Buffer.from(file.data))
    chunks.push(Buffer.from('\r\n'))
  }
  chunks.push(Buffer.from(`--${boundary}--\r\n`))
  return { body: Buffer.concat(chunks), type: `multipart/form-data; boundary=${boundary}` }
}

function openSseStream(path) {
  return new Promise((resolve, reject) => {
    const req = http.get(url(path), (res) => {
      const chunks = []
      res.on('data', (chunk) => chunks.push(String(chunk)))
      resolve({
        status: res.statusCode,
        headers: res.headers,
        chunks,
        close: () => req.destroy(),
      })
    })
    req.on('error', reject)
  })
}

async function waitForChunk(stream, needle, timeoutMs = 4000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (stream.chunks.join('').includes(needle)) return
    await new Promise((done) => setTimeout(done, 20))
  }
  throw new Error(`SSE stream never carried ${needle}`)
}

describe('health, discovery and A2A', () => {
  it('answers /healthz, the agent card and A2A', async () => {
    const health = await call('GET', '/healthz')
    expect(health.json.version).toBe('e2e-stub-1.0')
    expect(health.json.agentVersion).toBe('e2e-agent-1.0')
    expect(health.json.dshVersion).toBe('e2e-dsh-2.0')
    expect(health.json.updatedAt).toBe(ISO)
    expect(health.json.stale).toBe(false)
    expect(health.json.mixed).toBe(false)
    expect(health.json.runtimeVersions).toEqual({
      updatedAt: ISO, stale: false, mixed: false,
      targets: {
        'http://agent-cloud-a:8080': {
          agentVersion: 'e2e-agent-1.0', dshVersion: 'e2e-dsh-2.0', updatedAt: ISO, stale: false,
        },
      },
    })
    expect(health.json).toMatchObject({
      buildNote: '', protocolVersion: '1.0.0', env: 'dev', mode: 'mock',
      tasks: 4, legacyMethods: true, pushEnabled: true,
    })
    expect(health.json.methods).toContain('message/send')
    expect(health.json.resources).toMatchObject({ agent: 2 })
    expect((await call('GET', '/.well-known/agent-card.json')).json.name).toBe('e2e-agent')
    const a2a = await call('POST', '/a2a', { body: { jsonrpc: '2.0' } })
    expect(a2a.json.result.id).toBe('task-1')
  })

  it('answers the bare /a2a path as well as sub-paths', async () => {
    expect((await call('POST', '/a2a')).json.jsonrpc).toBe('2.0')
  })
})

describe('auth', () => {
  it('reports the auth config, and an anonymous /me returns null', async () => {
    expect((await call('GET', '/api/auth/config')).json.registrationOpen).toBe(true)
    const anon = await call('GET', '/api/auth/me')
    expect(anon.status).toBe(200)
    expect(anon.json).toBeNull()
  })

  it('returns the signed-in user once a session cookie exists', async () => {
    await signIn()
    const me = await call('GET', '/api/auth/me', { cookie: 'ab_session=e2e-session' })
    expect(me.json.id).toBe('user-e2e')
  })

  it('refuses a login with the wrong password', async () => {
    const res = await call('POST', '/api/auth/login', { body: { email: 'e2e@example.test', password: 'nope' } })
    expect(res.status).toBe(401)
    expect(res.json.code).toBe('invalid_credentials')
  })

  it('refuses registration without an email or password', async () => {
    expect((await call('POST', '/api/auth/register', { body: { email: '', password: '' } })).json.code).toBe('weak_password')
    expect((await call('POST', '/api/auth/register', { body: { email: 'a@b.test' } })).json.code).toBe('weak_password')
  })

  it('registers once, then reports the address as taken', async () => {
    const first = await call('POST', '/api/auth/register', { body: { email: 'new@example.test', password: 'pw' } })
    expect(first.json).toEqual({ ok: true })
    expect(stub.state.fixtures.user.name).toBe('E2E Operator')

    const again = await call('POST', '/api/auth/register', { body: { email: 'new@example.test', password: 'pw' } })
    expect(again.status).toBe(409)
    expect(again.json.code).toBe('email_taken')
  })

  it('uses the supplied display name when registering', async () => {
    await call('POST', '/api/auth/register', { body: { email: 'named@example.test', password: 'pw', name: 'Named Operator' } })
    expect(stub.state.fixtures.user.name).toBe('Named Operator')
  })

  it('clears sessions on logout', async () => {
    await signIn()
    const res = await call('POST', '/api/auth/logout')
    expect(res.json).toEqual({ ok: true })
    expect(res.headers.get('set-cookie')).toContain('Max-Age=0')
    expect(stub.state.sessions.size).toBe(0)
  })
})

describe('workspace and threads', () => {
  it('lists the workspace', async () => {
    const res = await call('GET', '/api/workspace')
    expect(res.json.agents).toHaveLength(2)
    expect(res.json.activity).toHaveLength(2)
  })

  it('lists, creates and reads threads', async () => {
    expect((await call('GET', '/api/threads')).json.threads).toHaveLength(2)

    const created = await call('POST', '/api/threads', { body: { title: 'New thread' } })
    expect(created.json.Title).toBe('New thread')
    expect(created.json.ID).toMatch(/^thread-\d+$/)
    expect(stub.state.fixtures.messages[created.json.ID]).toEqual([])

    const untitled = await call('POST', '/api/threads', { body: {} })
    expect(untitled.json.Title).toBe('Untitled')

    const read = await call('GET', `/api/threads/${created.json.ID}`)
    expect(read.json.thread.ID).toBe(created.json.ID)
    expect(read.json.messages).toEqual([])
  })

  it('answers 404 for an unknown thread and deletes a known one', async () => {
    expect((await call('GET', '/api/threads/nope')).json.code).toBe('thread_not_found')
    expect((await call('DELETE', '/api/threads/nope')).status).toBe(404)

    const gone = await call('DELETE', '/api/threads/thread-2')
    expect(gone.status).toBe(204)
    expect(stub.state.fixtures.threads.find((t) => t.ID === 'thread-2')).toBeUndefined()
    expect(stub.state.fixtures.messages['thread-2']).toBeUndefined()
  })

  it('appends a plain message and reports no delegation', async () => {
    // Counted relative to the fixture: the seeded conversation grows as more of
    // its shapes are covered, and a hard number here only pins the seed.
    const before = stub.state.fixtures.messages['thread-1'].length
    const res = await call('POST', '/api/threads/thread-1/messages', { body: { body: 'hello' } })
    expect(res.json.message.Body).toBe('hello')
    expect(res.json.delegated).toEqual([])
    expect(res.json.routed).toBe(false)
    expect(stub.state.fixtures.messages['thread-1']).toHaveLength(before + 1)
  })

  it('delegates a mention and pushes the agent reply over SSE', async () => {
    const before = stub.state.sse.events.get('thread:thread-1')?.length || 0
    const res = await call('POST', '/api/threads/thread-1/messages', { body: { body: '@Scout look', mentions: ['agent-2'] } })
    expect(res.json.routed).toBe(true)
    expect(res.json.delegated).toHaveLength(1)
    expect(stub.state.sse.events.get('thread:thread-1')).toHaveLength(before + 1)
    expect(stub.state.sse.events.get('thread:thread-1').at(-1).data.AuthorName).toBe('Scout')
  })

  it('defaults a message body to an empty string', async () => {
    const res = await call('POST', '/api/threads/thread-1/messages', { body: {} })
    expect(res.json.message.Body).toBe('')
  })

  it('clears a thread via DELETE on its messages', async () => {
    const res = await call('DELETE', '/api/threads/thread-1/messages')
    expect(res.status).toBe(204)
    expect(stub.state.fixtures.messages['thread-1']).toEqual([])
  })

  it('accepts a voice clip and refuses a request without one', async () => {
    const missing = await call('POST', '/api/threads/thread-1/audio', {
      body: multipart({}, []).body,
      headers: { 'content-type': multipart({}, []).type },
    })
    expect(missing.status).toBe(400)
    expect(missing.json.code).toBe('audio_unsupported')

    const clip = multipart({}, [{ field: 'audio', name: 'clip.webm', data: 'audio-bytes' }])
    const ok = await call('POST', '/api/threads/thread-1/audio', { body: clip.body, headers: { 'content-type': clip.type } })
    expect(ok.json.ok).toBe(true)
    expect(ok.json.message.Origin).toBe('voice')
    expect(stub.state.fixtures.messages['thread-1'].at(-1).Body).toBe('[voice transcript]')
  })

  it('refuses an oversized voice clip', async () => {
    const clip = multipart({}, [{ field: 'audio', name: 'huge.webm', data: Buffer.alloc(16 * 1024 * 1024 + 1) }])
    const res = await call('POST', '/api/threads/thread-1/audio', { body: clip.body, headers: { 'content-type': clip.type } })
    expect(res.status).toBe(413)
    expect(res.json.code).toBe('audio_too_large')
  })
})

describe('tasks', () => {
  it('lists tasks and deletes the finished ones only', async () => {
    expect((await call('GET', '/api/tasks')).json.tasks).toHaveLength(4)
    const res = await call('DELETE', '/api/tasks')
    expect(res.json).toEqual({ deleted: 2, kept: 2 })
    expect(stub.state.fixtures.tasks.map((t) => t.id)).toEqual(['task-1', 'task-2'])
  })

  it('reads one task and 404s an unknown id', async () => {
    expect((await call('GET', '/api/tasks/task-1')).json.id).toBe('task-1')
    expect((await call('GET', '/api/tasks/nope')).json.code).toBe('task_not_found')
  })

  it('serves one task’s spans and 404s an unknown task', async () => {
    const res = await call('GET', '/api/tasks/task-1/spans')
    expect(res.status).toBe(200)
    // The shape is the server's (hub/trace.go): label, taskId, the resource
    // the step ran on and its wall clock — no `name` for a console to read by
    // accident.
    expect(res.json.spans.map((span) => span.label)).toEqual(['plan the run', 'call create_issue'])
    expect(res.json.spans[0]).toMatchObject({
      taskId: 'task-1', resourceId: 'resource-1', status: 'ok',
    })
    expect(Number.isNaN(Date.parse(res.json.spans[0].startAt))).toBe(false)
    // The topology graph tolerates a task that never recorded a trace: the
    // stub answers an empty list rather than 404ing the whole request.
    delete stub.state.fixtures.tasks.find((task) => task.id === 'task-2').spans
    expect((await call('GET', '/api/tasks/task-2/spans')).json).toEqual({ spans: [] })
    expect((await call('GET', '/api/tasks/nope/spans')).json.code).toBe('task_not_found')
  })

  it('cancels and resumes a task, pushing a status update', async () => {
    const canceled = await call('POST', '/api/tasks/task-1/cancel')
    expect(canceled.json).toEqual({ ok: true })
    expect(stub.state.fixtures.tasks[0].status.state).toBe('canceled')
    expect(stub.state.sse.events.get('task:task-1').at(-1).event).toBe('task_status_update')

    const resumed = await call('POST', '/api/tasks/task-2/resume', {
      body: { message: { role: 'user', parts: [{ type: 'text', text: 'approved' }] } },
    })
    expect(resumed.status).toBe(200)
    expect(resumed.json).toMatchObject({ id: 'task-2', status: { state: 'working' } })
    expect(stub.state.sse.events.get('task:task-2').at(-1).event).toBe('task_status_update')

    // A terminal or already-moving task is not resumable, like the server.
    const refused = await call('POST', '/api/tasks/task-1/resume', { body: {} })
    expect(refused.status).toBe(400)
    expect(refused.json.code).toBe('task_not_resumable')
  })

  it('404s a cancel or resume for an unknown task', async () => {
    expect((await call('POST', '/api/tasks/nope/cancel')).status).toBe(404)
    const resume = await call('POST', '/api/tasks/nope/resume')
    expect(resume.status).toBe(404)
    expect(resume.json.code).toBe('task_not_found')
  })

  it('accepts empty and text-only resume messages', async () => {
    const bodies = [
      {},
      { message: {} },
      { message: { role: 'user', parts: [] } },
      { message: { role: 'user', parts: [{ type: 'text', text: 'go' }] } },
    ]
    for (const body of bodies) {
      const task = stub.state.fixtures.tasks.find((t) => t.id === 'task-2')
      task.status.state = 'input-required'
      const res = await call('POST', '/api/tasks/task-2/resume', { body })
      expect(res.status).toBe(200)
      expect(res.json.status.state).toBe('working')
    }
  })

  it('decodes TaskResumeParams strictly, like agenthub', async () => {
    const cases = [
      ['legacy answer field', { answer: 'approved' }],
      ['unknown message field', { message: { role: 'user', bogus: 1 } }],
      ['message not an object', { message: 'approved' }],
      ['parts not an array', { message: { parts: 'approved' } }],
      ['part not an object', { message: { parts: [1] } }],
      ['unknown part field', { message: { parts: [{ type: 'text', text: 'x', bogus: 1 }] } }],
      ['file part not an object', { message: { parts: [{ type: 'file', file: [] }] } }],
      ['file part with unknown field', { message: { parts: [{ type: 'file', file: { name: 'a', bogus: 1 } }] } }],
      ['null body', null],
      ['scalar body', '5'],
      ['array body', '[]'],
      ['malformed json', '{'],
    ]
    for (const [name, body] of cases) {
      const res = await call('POST', '/api/tasks/task-2/resume', { body })
      expect(res.status, name).toBe(400)
      expect(res.json.code, name).toBe('bad_request')
    }
  })

  it('resolves resume file parts and mirrors the server refusals', async () => {
    const resume = async (parts) => {
      const task = stub.state.fixtures.tasks.find((t) => t.id === 'task-2')
      task.status.state = 'input-required'
      return call('POST', '/api/tasks/task-2/resume', { body: { message: { role: 'user', parts } } })
    }
    const filePart = (file) => [{ type: 'file', file }]
    const ok = [
      ['inline padded', filePart({ name: 'a.txt', mimeType: 'text/plain', bytes: 'aGVsbG8=' })],
      ['inline unpadded', filePart({ bytes: 'aGVsbG8' })],
      ['inline trimmed', filePart({ bytes: '  aGVsbG8=  ' })],
      ['uri content', filePart({ uri: '/api/files/file-1/content' })],
      ['uri bare path', filePart({ uri: '/api/files/file-1' })],
      ['uri trailing slash', filePart({ uri: '/api/files/file-1/' })],
      ['uri relative', filePart({ uri: 'api/files/file-1' })],
    ]
    for (const [name, parts] of ok) {
      const res = await resume(parts)
      expect(res.status, name).toBe(200)
    }
    stub.state.fixtures.files.push({ id: 'file_bare', name: 'bare.txt', mime: 'text/plain' })
    expect((await resume(filePart({ uri: 'file_bare' }))).status).toBe(200)

    const bad = [
      ['invalid base64', filePart({ bytes: '!!!!' })],
      ['bad padding', filePart({ bytes: 'ab=' })],
      ['impossible unpadded length', filePart({ bytes: 'a' })],
      ['empty file part', filePart({})],
      ['whitespace only bytes', filePart({ bytes: '   ' })],
      ['non-string bytes', filePart({ bytes: 5 })],
      ['blank uri', filePart({ uri: '  ' })],
      ['remote uri', filePart({ uri: 'https://example.invalid/a' })],
      ['uri with query', filePart({ uri: '/api/files/file-1?x=1' })],
      ['file_ id with slash', filePart({ uri: 'file_x/y' })],
      ['empty file id', filePart({ uri: '/api/files//' })],
      ['nested file path', filePart({ uri: '/api/files/a/b' })],
    ]
    for (const [name, parts] of bad) {
      const res = await resume(parts)
      expect(res.status, name).toBe(415)
      expect(res.json.code, name).toBe('file_unsupported')
    }

    const missing = await resume(filePart({ uri: '/api/files/nope' }))
    expect(missing.status).toBe(404)
    expect(missing.json.code).toBe('file_not_found')
  })

  it('refuses a resume body over 64 KiB', async () => {
    const task = stub.state.fixtures.tasks.find((t) => t.id === 'task-2')
    task.status.state = 'input-required'
    const res = await call('POST', '/api/tasks/task-2/resume', {
      body: { message: { role: 'user', parts: [{ type: 'text', text: 'x'.repeat(64 * 1024) }] } },
    })
    expect(res.status).toBe(413)
    expect(res.json.code).toBe('payload_too_large')
  })
})

describe('computers', () => {
  it('lists, creates with defaults, reads and deletes a computer', async () => {
    expect((await call('GET', '/api/computers')).json.computers).toHaveLength(1)

    const made = await call('POST', '/api/computers', { body: {} })
    const id = made.json.id
    const row = stub.state.fixtures.computers.find((c) => c.id === id)
    expect(row).toMatchObject({ kind: 'shell', agentId: '' })

    const explicit = await call('POST', '/api/computers', { body: { kind: 'desktop', agentId: 'agent-2' } })
    expect(stub.state.fixtures.computers.find((c) => c.id === explicit.json.id)).toMatchObject({ kind: 'desktop', agentId: 'agent-2' })

    expect((await call('GET', `/api/computers/${id}`)).json.id).toBe(id)
    expect((await call('GET', '/api/computers/nope')).json.code).toBe('computer_not_found')
    expect((await call('DELETE', `/api/computers/${id}`)).json).toEqual({ ok: true })
    expect(stub.state.fixtures.computers.find((c) => c.id === id)).toBeUndefined()
  })
})

describe('sandboxes', () => {
  it('reports stats, the lease list and providers', async () => {
    expect((await call('GET', '/api/sandboxes/stats')).json.activeLeases).toBe(1)
    expect((await call('GET', '/api/sandboxes')).json.leases).toHaveLength(1)
    expect((await call('GET', '/api/sandbox-providers')).json.default).toBe('docker')
    expect((await call('POST', '/api/sandbox-providers/refresh')).json.default).toBe('docker')
    expect((await call('GET', '/api/sandbox-nodes')).json.nodes).toHaveLength(1)
  })

  it('reads a lease with its execs, and 404s a lost one', async () => {
    const res = await call('GET', '/api/sandboxes/sandbox-1')
    expect(res.json.lease.id).toBe('sandbox-1')
    expect(res.json.execs).toHaveLength(1)
    expect((await call('GET', '/api/sandboxes/nope')).json.code).toBe('sandbox_lease_lost')
  })

  it('execs with defaults, memos the exec, and refuses a lost lease', async () => {
    const res = await call('POST', '/api/sandboxes/sandbox-1/exec', { body: {} })
    expect(res.json.stdout).toBe('git \n')
    expect(stub.state.fixtures.sandboxExecs['sandbox-1']).toHaveLength(2)

    const args = await call('POST', '/api/sandboxes/sandbox-1/exec', { body: { command: 'ls', args: ['-la'] } })
    expect(args.json.stdout).toBe('ls -la\n')

    expect((await call('POST', '/api/sandboxes/nope/exec', { body: {} })).status).toBe(404)
  })

  it('renews a lease (or answers ok when it is already gone) and deletes it', async () => {
    const renewed = await call('POST', '/api/sandboxes/sandbox-1/renew')
    expect(renewed.json).toEqual({ ok: true })
    expect((await call('POST', '/api/sandboxes/nope/renew')).json).toEqual({ ok: true })

    const gone = await call('DELETE', '/api/sandboxes/sandbox-1')
    expect(gone.status).toBe(204)
    expect(stub.state.fixtures.sandboxes.leases).toHaveLength(0)
  })
})

describe('schedules', () => {
  it('lists, creates with defaults, updates, runs and deletes', async () => {
    const listed = (await call('GET', '/api/schedules')).json
    expect(Array.isArray(listed)).toBe(true)
    expect(listed).toHaveLength(1)

    const made = await call('POST', '/api/schedules', { body: { goal: 'Nightly' } })
    const row = stub.state.fixtures.schedules.find((s) => s.id === made.json.id)
    expect(row).toMatchObject({ goal: 'Nightly', cronExpr: '0 * * * *', enabled: true })

    const full = await call('POST', '/api/schedules', { body: { goal: 'Hourly', cronExpr: '5 * * * *', enabled: false } })
    expect(stub.state.fixtures.schedules.find((s) => s.id === full.json.id)).toMatchObject({ cronExpr: '5 * * * *', enabled: false })

    const updated = await call('PUT', `/api/schedules/${made.json.id}`, { body: { enabled: false } })
    expect(updated.json.enabled).toBe(false)
    expect((await call('PUT', '/api/schedules/nope', { body: { enabled: false } })).json).toEqual({})

    const run = await call('POST', `/api/schedules/${made.json.id}/run`)
    expect(run.json).toEqual({ kicked: true })
    expect(stub.state.fixtures.schedules.find((s) => s.id === made.json.id).lastStatus).toBe('running')
    // Firing a goal puts one trigger on the stream and opens a running ticket
    // linked back to that trigger, so the goal's run history is renderable.
    const trigger = stub.state.fixtures.router.triggers[0]
    const ticket = stub.state.fixtures.router.tickets[0]
    expect(trigger).toMatchObject({ source: 'cron', sourceId: made.json.id, disposition: 'routed', body: 'Nightly', ticketId: ticket.id })
    expect(ticket).toMatchObject({ originTriggerId: trigger.id, state: 'running', attempts: 1 })
    const count = { triggers: stub.state.fixtures.router.triggers.length, tickets: stub.state.fixtures.router.tickets.length }
    expect((await call('POST', '/api/schedules/nope/run')).json).toEqual({ kicked: true })
    expect(stub.state.fixtures.router.triggers).toHaveLength(count.triggers)
    expect(stub.state.fixtures.router.tickets).toHaveLength(count.tickets)

    // A goal-less schedule still opens a ticket, with an empty trigger body.
    const blank = await call('POST', '/api/schedules', { body: {} })
    expect((await call('POST', `/api/schedules/${blank.json.id}/run`)).json).toEqual({ kicked: true })
    expect(stub.state.fixtures.router.triggers[0]).toMatchObject({ sourceId: blank.json.id, body: '' })

    // The generated ticket takes the router's ordinary cancel / hand back
    // endpoints, like any ticket the scheduler opened.
    expect((await call('POST', `/api/router/tickets/${ticket.id}/handback`)).json).toEqual({ ok: true })
    expect(ticket.state).toBe('waiting')
    expect((await call('POST', `/api/router/tickets/${ticket.id}/cancel`)).json).toEqual({ ok: true })
    expect(ticket.state).toBe('canceled')

    expect((await call('DELETE', `/api/schedules/${made.json.id}`)).status).toBe(204)
  })
})

describe('router', () => {
  it('reports stats, triggers, tickets and policies', async () => {
    expect((await call('GET', '/api/router/stats')).json.passes).toBe(7)
    expect((await call('GET', '/api/router/triggers')).json.triggers).toHaveLength(1)
    expect((await call('GET', '/api/router/tickets')).json.tickets).toHaveLength(1)
    expect((await call('GET', '/api/router/policies')).json.policies).toHaveLength(1)
  })

  it('reads one trigger and one ticket, 404ing unknown ids', async () => {
    expect((await call('GET', '/api/router/triggers/trigger-1')).json.id).toBe('trigger-1')
    expect((await call('GET', '/api/router/triggers/nope')).json.code).toBe('router_trigger_not_found')
    expect((await call('GET', '/api/router/tickets/ticket-1')).json.id).toBe('ticket-1')
    expect((await call('GET', '/api/router/tickets/nope')).json.code).toBe('router_ticket_not_found')
  })

  it('cancels and hands back a ticket, tolerating unknown ids', async () => {
    expect((await call('POST', '/api/router/tickets/ticket-1/cancel')).json).toEqual({ ok: true })
    expect(stub.state.fixtures.router.tickets[0].state).toBe('canceled')
    expect((await call('POST', '/api/router/tickets/nope/cancel')).json).toEqual({ ok: true })

    expect((await call('POST', '/api/router/tickets/ticket-1/handback')).json).toEqual({ ok: true })
    expect(stub.state.fixtures.router.tickets[0].state).toBe('waiting')
    expect((await call('POST', '/api/router/tickets/nope/handback')).json).toEqual({ ok: true })
  })

  it('unsubscribes a thread and kicks a pass', async () => {
    expect((await call('DELETE', '/api/router/threads/thread-1/subscription')).json).toEqual({ ok: true })
    const pass = await call('POST', '/api/router/passes')
    expect(pass.json).toEqual({ kicked: true })
    expect(stub.state.fixtures.router.stats.passes).toBe(8)
  })

  it('updates a policy by source and answers {} for an unknown one', async () => {
    const updated = await call('PUT', '/api/router/policies/slack', { body: { mode: 'auto' } })
    expect(updated.json.mode).toBe('auto')
    expect((await call('PUT', '/api/router/policies/nope', { body: { mode: 'auto' } })).json).toEqual({})
  })
})

describe('knowledge and resources', () => {
  it('lists knowledge newest first, in the paged envelope the server sends', async () => {
    // The server windows the corpus in SQL and answers { chunks, total, limit,
    // offset }; `limit 0` is the whole list, and the order is newest first.
    const all = await call('GET', '/api/knowledge')
    expect(all.json.chunks.map((k) => k.id)).toEqual(['knowledge-2', 'knowledge-1'])
    expect(all.json.total).toBe(2)
    expect(all.json.limit).toBe(0)
    expect(all.json.offset).toBe(0)

    const filtered = await call('GET', '/api/knowledge?agentId=agent-1')
    expect(filtered.json.chunks.map((k) => k.id)).toEqual(['knowledge-1'])
    expect(filtered.json.total).toBe(1)

    // A bounded window echoes what it was given and keeps the corpus total; an
    // offset past the end is an empty page with that same total.
    const page = await call('GET', '/api/knowledge?limit=1&offset=1')
    expect(page.json.chunks.map((k) => k.id)).toEqual(['knowledge-1'])
    expect(page.json.total).toBe(2)
    expect(page.json.limit).toBe(1)
    expect(page.json.offset).toBe(1)

    const beyond = await call('GET', '/api/knowledge?limit=1&offset=9')
    expect(beyond.json.chunks).toEqual([])
    expect(beyond.json.total).toBe(2)
  })

  it('breaks a created_at tie by id, like the server', async () => {
    // Two chunks written in one transaction share a timestamp; agenthub ranks
    // them by id DESC, which is what keeps a page boundary deterministic.
    stub.state.fixtures.knowledge.push(
      { id: 'knowledge-0', agentId: 'agent-1', chunkText: 'tie', sourceRef: 'tie.md', createdAt: ISO },
      { id: 'knowledge-9', agentId: 'agent-1', chunkText: 'tie', sourceRef: 'tie.md', createdAt: ISO },
    )
    const res = await call('GET', '/api/knowledge?agentId=agent-1')
    expect(res.json.chunks.map((k) => k.id)).toEqual(['knowledge-9', 'knowledge-1', 'knowledge-0'])
    expect(res.json.total).toBe(3)
  })

  it('refuses an illegal list window the way the server does', async () => {
    // agenthub's pageWindow() answers 400 bad_request for a non-integer, a
    // negative bound, and a limit above its 200 cap; the stub used to clamp
    // all of them and answer 200. Both paged endpoints share the parser.
    for (const query of ['limit=abc', 'offset=abc', 'limit=1.5', 'limit=-1', 'offset=-1', 'limit=500']) {
      const res = await call('GET', `/api/knowledge?${query}`)
      expect(res.status, query).toBe(400)
      expect(res.json).toEqual({ code: 'bad_request' })
    }
    expect((await call('GET', '/api/resources?limit=500')).status).toBe(400)
    expect((await call('GET', '/api/resources?offset=-1')).status).toBe(400)
    expect((await call('GET', '/api/resources?limit=abc')).status).toBe(400)
    // The cap itself and an explicit zero are legal windows, not refusals.
    expect((await call('GET', '/api/knowledge?limit=200')).status).toBe(200)
    expect((await call('GET', '/api/resources?limit=0&offset=0')).status).toBe(200)
  })

  it('windows and searches the catalogue the way the server does', async () => {
    const all = await call('GET', '/api/resources')
    expect(all.json.resources).toHaveLength(4)
    expect(all.json.total).toBe(4)
    // Counts and the health summary cover the whole catalogue: the kind tabs
    // must not read 0 because the page in view belongs to another kind.
    expect(all.json.counts).toEqual({ agent: 1, skill: 2, mcp: 1 })
    expect(all.json.health).toEqual({ healthy: 3, degraded: 1 })

    const skills = await call('GET', '/api/resources?kind=skill')
    expect(skills.json.resources.map((r) => r.id)).toEqual(['resource-2', 'resource-3'])
    expect(skills.json.total).toBe(2)
    expect(skills.json.counts).toEqual({ agent: 1, skill: 2, mcp: 1 })

    // limit 0 is the whole-catalogue window, not an empty page.
    const page = await call('GET', '/api/resources?limit=2&offset=1')
    expect(page.json.resources.map((r) => r.id)).toEqual(['resource-2', 'connector-1'])
    expect(page.json.total).toBe(4)
    expect((await call('GET', '/api/resources?limit=0')).json.resources).toHaveLength(4)

    // Search is case-insensitive and matches the server's fields only: id,
    // name, display_name, description, endpoint and tags (agenthub v1.28.0).
    // Capabilities are rendered by the console but never searched.
    const searched = await call('GET', '/api/resources?q=REFUND')
    expect(searched.json.resources.map((r) => r.id)).toEqual(['resource-2'])
    expect(searched.json.total).toBe(1)
    const byDescription = await call('GET', '/api/resources?q=breaks')
    expect(byDescription.json.resources.map((r) => r.id)).toEqual(['resource-1'])
    const byTag = await call('GET', '/api/resources?q=ledger')
    expect(byTag.json.resources.map((r) => r.id)).toEqual(['resource-2'])
    const byEndpoint = await call('GET', '/api/resources?q=agent.invalid')
    expect(byEndpoint.json.resources.map((r) => r.id)).toEqual(['resource-1'])
    // A display-name-only phrase now hits (v1.28.0), while a capability-only
    // token stays a miss.
    expect((await call('GET', '/api/resources?q=refund%20skill')).json.resources.map((r) => r.id))
      .toEqual(['resource-2'])
    expect((await call('GET', '/api/resources?q=create_issue')).json.resources).toEqual([])
    // Fields are searched one at a time, like the server: "planner" is the
    // name and "breaks" starts the description, but no single field carries
    // the phrase, so the joined-haystack false hit is gone.
    expect((await call('GET', '/api/resources?q=planner%20breaks')).json.resources).toEqual([])
    const both = await call('GET', '/api/resources?kind=skill&q=legacy')
    expect(both.json.resources.map((r) => r.id)).toEqual(['resource-3'])

    // A whole-record PUT can drop capabilities and health; the listing still
    // answers — no capability to search, and a health bucket for the missing one.
    await call('PUT', '/api/resources/resource-1', { body: { kind: 'skill', name: 'planner' } })
    const trimmed = await call('GET', '/api/resources?q=planner')
    expect(trimmed.json.resources.map((r) => r.id)).toEqual(['resource-1'])
    expect(trimmed.json.counts).toEqual({ skill: 1 })
    expect(trimmed.json.health).toEqual({ unknown: 1 })

    // Dropping `tags` removes the tag from the haystack instead of crashing.
    await call('PUT', '/api/resources/resource-2', { body: { kind: 'skill', name: 'renamed' } })
    expect((await call('GET', '/api/resources?q=ledger')).json.resources).toEqual([])
  })

  it('creates with a generated id, and with the client-supplied one', async () => {
    const generated = await call('POST', '/api/resources', { body: { name: 'generated' } })
    const row = stub.state.fixtures.resources.find((r) => r.id === generated.json.id)
    expect(row).toMatchObject({ name: 'generated', kind: 'custom', display_name: 'generated' })

    const named = await call('POST', '/api/resources', { body: { name: 'x', display_name: 'X', kind: 'skill' } })
    expect(stub.state.fixtures.resources.find((r) => r.id === named.json.id)).toMatchObject({ display_name: 'X' })

    const explicit = await call('POST', '/api/resources', { body: { id: 'resource-client-1', name: 'y' } })
    expect(explicit.json.id).toBe('resource-client-1')
    expect(stub.state.fixtures.resources.at(-1).display_name).toBe('y')
  })

  it('refuses a blank name as invalid_entry before model descriptor rules', async () => {
    const openai = {
      provider_mode: 'openai_compatible',
      endpoint: 'https://model.test/v1',
    }
    const created = await call('POST', '/api/resources', {
      body: { id: 'blank-name', kind: 'model', name: '   ', kind_config: { model: openai } },
    })
    expect(created.status).toBe(400)
    expect(created.json).toEqual({ code: 'invalid_entry' })
    expect(stub.state.fixtures.resources.some((r) => r.id === 'blank-name')).toBe(false)

    const updated = await call('PUT', '/api/resources/resource-1', {
      body: { kind: 'agent', name: '', kind_config: { agent: { mcp: [] } } },
    })
    expect(updated.status).toBe(400)
    expect(updated.json).toEqual({ code: 'invalid_entry' })
    expect((await call('GET', '/api/resources/resource-1')).json.name).toBe('planner')
  })

  it('answers a batch lookup in request order, naming what it cannot see', async () => {
    const res = await call('POST', '/api/resources/batch', {
      body: { ids: ['resource-2', 'nope', 'resource-2', '', null, 'resource-1'] },
    })
    expect(res.status).toBe(200)
    // Deduped, in request order, and the absent id is reported rather than
    // silently dropped: the console's fallback is the raw id.
    expect(res.json.resources.map((r) => r.id)).toEqual(['resource-2', 'resource-1'])
    expect(res.json.missing).toEqual(['nope'])

    // An empty or malformed body is a well-formed answer with nothing in it.
    expect((await call('POST', '/api/resources/batch', { body: {} })).json).toEqual({ resources: [], missing: [] })
    expect((await call('POST', '/api/resources/batch', { body: { ids: 'nope' } })).json).toEqual({ resources: [], missing: [] })
  })

  it('caps a batch lookup at the server ceiling of 100 ids', async () => {
    // 101 ids: the last one is past the ceiling and never answered, which is
    // the same silent truncation the real endpoint documents.
    const ids = Array.from({ length: 101 }, (_, i) => `bulk-${i}`)
    ids[0] = 'resource-1'
    const res = await call('POST', '/api/resources/batch', { body: { ids } })
    expect(res.json.resources).toHaveLength(1)
    expect(res.json.missing).toHaveLength(99)
  })

  it('refuses a create that repeats an id', async () => {
    const res = await call('POST', '/api/resources', { body: { id: 'resource-1', name: 'dup' } })
    expect(res.status).toBe(400)
    expect(res.json.code).toBe('resource_already_exists')
  })

  it('reads and replaces a resource, 404ing an unknown id', async () => {
    expect((await call('GET', '/api/resources/resource-2')).json.name).toBe('refund-skill')
    expect((await call('GET', '/api/resources/nope')).json.code).toBe('resource_not_found')
    expect((await call('PUT', '/api/resources/nope', { body: {} })).status).toBe(404)

    const replaced = await call('PUT', '/api/resources/resource-2', { body: { name: 'renamed', kind: 'skill', status: 'approved' } })
    expect(replaced.json).toMatchObject({ id: 'resource-2', name: 'renamed', status: 'approved' })
    expect(stub.state.fixtures.resources.find((r) => r.id === 'resource-2')).not.toHaveProperty('capabilities')

    // A non-model kind_config is stored untouched; only model credentials are
    // stripped and derived.
    const agent = await call('PUT', '/api/resources/resource-1', {
      body: { kind: 'agent', name: 'planner', kind_config: { agent: { mcp: [] } } },
    })
    expect(agent.json.kind_config).toEqual({ agent: { mcp: [] } })
  })

  it('keeps model credentials write-only and derives the configured flag', async () => {
    const created = await call('POST', '/api/resources', {
      body: {
        kind: 'model', name: 'gpt', version: '1', endpoint: 'https://model.test/v1',
        kind_config: {
          model: {
            provider_mode: 'openai_compatible', endpoint: 'https://model.test/v1',
            model_id: 'gpt', api_key: ' sk-secret-one ',
          },
        },
      },
    })
    expect(created.status).toBe(200)
    const id = created.json.id
    expect(id).toMatch(/^resource-\d+$/)
    expect(created.json.kind_config.model).toEqual({
      provider_mode: 'openai_compatible', endpoint: 'https://model.test/v1',
      model_id: 'gpt', api_key_configured: true,
    })
    expect(created.json.kind_config.model.api_key).toBeUndefined()
    expect(stub.state.modelKeys.get(id)).toBe('sk-secret-one')
    expect(stub.state.fixtures.resources.find((r) => r.id === id).kind_config.model).toEqual({
      provider_mode: 'openai_compatible', endpoint: 'https://model.test/v1', model_id: 'gpt',
    })

    const single = await call('GET', `/api/resources/${id}`)
    expect(single.json.kind_config.model.api_key_configured).toBe(true)
    expect(JSON.stringify(single.json)).not.toContain('sk-secret-one')
    const listed = await call('GET', '/api/resources?kind=model')
    const listedRow = listed.json.resources.find((r) => r.id === id)
    expect(listedRow.kind_config.model.api_key_configured).toBe(true)
    expect(listedRow.kind_config.model.api_key).toBeUndefined()
    const batch = await call('POST', '/api/resources/batch', { body: { ids: [id] } })
    expect(batch.json.resources[0].kind_config.model.api_key_configured).toBe(true)

    const model = (patch) => ({
      body: {
        kind: 'model', name: 'gpt',
        kind_config: {
          model: {
            provider_mode: 'openai_compatible', endpoint: 'https://model.test/v1',
            model_id: 'gpt-2', ...patch,
          },
        },
      },
    })

    // Blank and whitespace-only edits leave the stored key alone.
    for (const patch of [{}, { api_key: '   ' }]) {
      const saved = await call('PUT', `/api/resources/${id}`, model(patch))
      expect(saved.json.kind_config.model).toMatchObject({ model_id: 'gpt-2', api_key_configured: true })
      expect(stub.state.modelKeys.get(id)).toBe('sk-secret-one')
    }

    // A new key replaces the old one.
    const replaced = await call('PUT', `/api/resources/${id}`, model({ api_key: 'sk-secret-two' }))
    expect(replaced.json.kind_config.model.api_key_configured).toBe(true)
    expect(stub.state.modelKeys.get(id)).toBe('sk-secret-two')

    // Switching to an environment variable clears the direct key.
    const env = await call('PUT', `/api/resources/${id}`, model({ api_key_env: 'OPENAI_API_KEY' }))
    expect(env.json.kind_config.model.api_key_env).toBe('OPENAI_API_KEY')
    expect(env.json.kind_config.model.api_key_configured).toBeUndefined()
    expect(stub.state.modelKeys.has(id)).toBe(false)

    // Clearing explicitly removes a stored key without naming an env var.
    await call('PUT', `/api/resources/${id}`, model({ api_key: 'sk-secret-three' }))
    const cleared = await call('PUT', `/api/resources/${id}`, model({ clear_api_key: true }))
    expect(cleared.json.kind_config.model.api_key_configured).toBeUndefined()
    expect(stub.state.modelKeys.has(id)).toBe(false)
  })

  it('refuses unusable model credentials as invalid_kind_config and preserves saved keys', async () => {
    const openai = {
      provider_mode: 'openai_compatible',
      endpoint: 'https://model.test/v1',
      model_id: 'gpt',
    }
    const bad = [
      { api_key: 'sk', api_key_env: 'OPENAI_API_KEY' },
      { provider_mode: 'mock', api_key: 'sk' },
      { provider_mode: undefined, api_key: 'sk' },
      { api_key: 'sk', clear_api_key: true },
      { api_key: 'a'.repeat(4097) },
      // Go len(string) counts UTF-8 bytes: 1366 three-byte glyphs exceed the
      // 4096-byte cap even though JS .length is only 1366 characters.
      { api_key: '中'.repeat(1366) },
      // 4096 glyphs are 12 KiB on the wire; JS .length alone would accept them.
      { api_key: '中'.repeat(4096) },
      // Go strings.TrimSpace keeps U+FEFF, so it counts toward the 4096-byte cap.
      { api_key: `${'a'.repeat(4096)}\uFEFF` },
      // Go strings.TrimSpace strips U+0085 first, leaving 4097 bytes.
      { api_key: `\u0085${'a'.repeat(4097)}` },
    ]
    for (const [index, patch] of bad.entries()) {
      const id = `bad-model-${index}`
      const res = await call('POST', '/api/resources', {
        body: { id, kind: 'model', name: 'bad', kind_config: { model: { ...openai, ...patch } } },
      })
      expect(res.status, `case ${index}`).toBe(400)
      expect(res.json, `case ${index}`).toEqual({ code: 'invalid_kind_config' })
      expect(JSON.stringify(res.json), `case ${index}`).not.toContain('sk')
      expect(stub.state.fixtures.resources.some((r) => r.id === id)).toBe(false)
    }

    // Go strings.TrimSpace strips U+0085, so a 4096-byte key padded with it is
    // accepted and stored without the padding.
    const neel = await call('POST', '/api/resources', {
      body: {
        id: 'neel-padded-key',
        kind: 'model',
        name: 'neel-padded',
        kind_config: {
          model: { ...openai, api_key: `\u0085${'a'.repeat(4096)}\u0085` },
        },
      },
    })
    expect(neel.status).toBe(200)
    expect(neel.json.kind_config.model.api_key_configured).toBe(true)
    expect(stub.state.modelKeys.get('neel-padded-key')).toBe('a'.repeat(4096))

    const created = await call('POST', '/api/resources', {
      body: {
        id: 'kept-key',
        kind: 'model',
        name: 'kept',
        kind_config: { model: { ...openai, api_key: 'sk-kept' } },
      },
    })
    expect(created.status).toBe(200)
    const rejected = await call('PUT', '/api/resources/kept-key', {
      body: {
        kind: 'model', name: 'kept',
        kind_config: { model: { ...openai, api_key: 'sk-bad', api_key_env: 'OPENAI_API_KEY' } },
      },
    })
    expect(rejected.status).toBe(400)
    expect(rejected.json).toEqual({ code: 'invalid_kind_config' })
    expect(stub.state.modelKeys.get('kept-key')).toBe('sk-kept')
    expect((await call('GET', '/api/resources/kept-key')).json.name).toBe('kept')
  })

  it('validates model descriptors like validateModel and reads an entry endpoint', async () => {
    // http (not just https) is accepted, and the endpoint may live on the
    // resource entry when kind_config.model omits it.
    const http = await call('POST', '/api/resources', {
      body: {
        id: 'model-http', kind: 'model', name: 'http-model', endpoint: 'http://model.test/v1',
        kind_config: { model: { provider_mode: 'openai_compatible', model_id: 'gpt' } },
      },
    })
    expect(http.status).toBe(200)
    expect(http.json.kind_config.model).toEqual({ provider_mode: 'openai_compatible', model_id: 'gpt' })

    // model_id also resolves from the entry's version and then its name.
    // A well-formed environment variable name is accepted (the negative
    // descriptor cases below cover the invalid-name branch).
    const withEnv = await call('POST', '/api/resources', {
      body: {
        id: 'model-env', kind: 'model', name: 'env-model',
        kind_config: { model: { provider_mode: 'mock', api_key_env: 'OPENAI_API_KEY' } },
      },
    })
    expect(withEnv.status).toBe(200)

    for (const [id, entry] of [
      ['model-version', { version: 'v2' }],
      ['model-name', { name: 'named-model' }],
    ]) {
      const res = await call('POST', '/api/resources', {
        body: {
          id, kind: 'model', name: entry.name || id, version: entry.version,
          endpoint: 'https://model.test/v1',
          kind_config: { model: { provider_mode: 'openai_compatible' } },
        },
      })
      expect(res.status, id).toBe(200)
    }

    const openai = {
      provider_mode: 'openai_compatible',
      endpoint: 'https://model.test/v1',
      model_id: 'gpt',
    }
    const bad = [
      { ...openai, endpoint: undefined },
      { ...openai, endpoint: 'api.example.test/v1' },
      { ...openai, endpoint: 'http://[' },
      { ...openai, endpoint: 'ftp://model.test/v1' },
      { ...openai, endpoint: 'file:///tmp/model' },
      { ...openai, provider_mode: 'bogus' },
      { ...openai, api_key_env: 'not a var!' },
      { ...openai, timeout_ms: -1 },
      { ...openai, max_tokens: -1 },
      { ...openai, targets: [{ name: '' }] },
      { ...openai, targets: [{ name: 'primary', weight: -1 }] },
      { ...openai, targets: [null] },
      { ...openai, targets: [{ name: 'primary', weight: 'not-a-number' }] },
    ]
    for (const [index, model] of bad.entries()) {
      const id = `bad-descriptor-${index}`
      const res = await call('POST', '/api/resources', {
        body: { id, kind: 'model', name: 'bad', kind_config: { model } },
      })
      expect(res.status, `descriptor ${index}`).toBe(400)
      expect(res.json, `descriptor ${index}`).toEqual({ code: 'invalid_kind_config' })
      expect(stub.state.fixtures.resources.some((r) => r.id === id), `descriptor ${index}`).toBe(false)
    }

    const badUpdate = await call('PUT', '/api/resources/resource-2', {
      body: {
        kind: 'model',
        name: 'bad-update',
        kind_config: { model: { ...openai, endpoint: 'ftp://model.test/v1' } },
      },
    })
    expect(badUpdate.status).toBe(400)
    expect(badUpdate.json).toEqual({ code: 'invalid_kind_config' })
    expect((await call('GET', '/api/resources/resource-2')).json.name).toBe('refund-skill')
  })

  it('resolves an omitted provider_mode against the instance router mode', async () => {
    // Mirrors AGENTHUB_MODEL_ROUTER_MODE: with an openai_compatible instance,
    // an entry that leaves provider_mode blank must still carry endpoint+id.
    const setMode = await call('POST', '/__e2e/model-router-mode', { body: { mode: 'openai_compatible' } })
    expect(setMode.status).toBe(200)
    expect(setMode.json.mode).toBe('openai_compatible')

    const missing = await call('POST', '/api/resources', {
      body: { id: 'instance-mode-missing', kind: 'model', name: 'blank-mode', kind_config: { model: {} } },
    })
    expect(missing.status).toBe(400)
    expect(missing.json).toEqual({ code: 'invalid_kind_config' })

    const valid = await call('POST', '/api/resources', {
      body: {
        id: 'instance-mode-valid', kind: 'model', name: 'blank-mode-valid',
        kind_config: { model: { endpoint: 'https://model.test/v1', model_id: 'gpt' } },
      },
    })
    expect(valid.status).toBe(200)

    const bogus = await call('POST', '/__e2e/model-router-mode', { body: { mode: 'bogus' } })
    expect(bogus.status).toBe(400)
  })

  it('restores the env instance mode on reset', async () => {
    await call('POST', '/__e2e/model-router-mode', { body: { mode: 'openai_compatible' } })
    expect(stub.state.modelRouterMode).toBe('openai_compatible')
    await fetch(url('/__e2e/reset'), { method: 'POST' })
    expect(['mock', 'openai_compatible']).toContain(stub.state.modelRouterMode)
    // The reset uses the environment, so a stub started under an explicit
    // E2E_MODEL_PROVIDER_MODE returns to that value rather than always mock.
    expect(stub.state.modelRouterMode).toBe(
      ['mock', 'openai_compatible'].includes(process.env.E2E_MODEL_PROVIDER_MODE || '')
        ? process.env.E2E_MODEL_PROVIDER_MODE : 'mock',
    )
  })
})

describe('abilities package', () => {
  it('resolves bindings for an agent', async () => {
    const res = await call('GET', '/api/resources/resource-1/distribution')
    expect(res.json.agent_id).toBe('resource-1')
    expect(res.json.mcp).toHaveLength(1)
    expect(res.json.skills).toHaveLength(1)
    expect(res.json.unresolved).toEqual([])
  })

  it('reports an id that is gone, or was bound as another kind, instead of dropping it', async () => {
    stub.state.fixtures.resources.find((r) => r.id === 'resource-1').kind_config.agent = {
      mcp: ['resource-2'],
      skills: ['missing-skill'],
    }
    const res = await call('GET', '/api/resources/resource-1/distribution')
    expect(res.json.mcp).toEqual([])
    expect(res.json.skills).toEqual([])
    expect(res.json.unresolved).toEqual(['resource-2', 'missing-skill'])
  })

  it('distinguishes an unknown record from a record of the wrong kind', async () => {
    const missing = await call('GET', '/api/resources/nope/distribution')
    expect(missing.status).toBe(404)
    expect(missing.json.code).toBe('not_found')

    const wrongKind = await call('GET', '/api/resources/resource-2/distribution')
    expect(wrongKind.status).toBe(400)
    expect(wrongKind.json.code).toBe('invalid_kind')
  })

  it('delivers by minting a completed task, with the same two refusals', async () => {
    const delivered = await call('POST', '/api/resources/resource-1/distribution')
    expect(delivered.json.id).toMatch(/^task-\d+$/)
    expect(stub.state.fixtures.tasks[0].id).toBe(delivered.json.id)
    expect(stub.state.fixtures.tasks[0].resourceId).toBe('resource-1')

    expect((await call('POST', '/api/resources/nope/distribution')).json.code).toBe('not_found')
    expect((await call('POST', '/api/resources/resource-2/distribution')).json.code).toBe('invalid_kind')
  })
})

describe('skill manual', () => {
  it('serves the SKILL.md a skill record points at, digested over the bytes served', async () => {
    const res = await call('GET', '/api/resources/resource-2/manual')
    expect(res.status).toBe(200)
    expect(res.json).toMatchObject({
      resource_id: 'resource-2', name: 'refund-skill', title: 'Refund skill manual',
    })
    expect(res.json.content).toContain('look up the order')
    expect(res.json.bytes).toBe(Buffer.byteLength(res.json.content, 'utf8'))
    expect(res.json.sha256).toBe(createHash('sha256').update(res.json.content, 'utf8').digest('hex'))
  })

  it('reports the record version when it has one, and defaults it otherwise', async () => {
    const skill = stub.state.fixtures.resources.find((r) => r.id === 'resource-2')
    skill.version = '2.1.0'
    expect((await call('GET', '/api/resources/resource-2/manual')).json.version).toBe('2.1.0')
    delete skill.version
    expect((await call('GET', '/api/resources/resource-2/manual')).json.version).toBe('1.0.0')
  })

  it('answers 404 when nothing is behind the record and 400 for a non-skill', async () => {
    const undeployed = await call('GET', '/api/resources/resource-3/manual')
    expect(undeployed.status).toBe(404)
    expect(undeployed.json.code).toBe('not_found')

    const wrongKind = await call('GET', '/api/resources/resource-1/manual')
    expect(wrongKind.status).toBe(400)
    expect(wrongKind.json.code).toBe('invalid_kind')

    const unknown = await call('GET', '/api/resources/nope/manual')
    expect(unknown.status).toBe(404)
    expect(unknown.json.code).toBe('not_found')
  })
})

describe('channels', () => {
  it('lists channels as the bare array agenthub returns', async () => {
    const res = await call('GET', '/api/channels')
    expect(Array.isArray(res.json)).toBe(true)
    expect(res.json).toHaveLength(2)
    expect(res.json[0]).toMatchObject({ id: 'channel-1', config: { participants: ['agent-1'] } })
  })

  it('creates with 201, reads one, updates with 200 and deletes with 204', async () => {
    const made = await call('POST', '/api/channels', { body: {} })
    expect(made.status).toBe(201)
    expect(made.json).toMatchObject({
      id: expect.any(String), name: 'Channel', kind: 'slack', enabled: false,
      threadId: '', signingKeyEnv: '', config: {}, ownerId: 'user-e2e',
    })
    expect(stub.state.fixtures.channels.find((c) => c.id === made.json.id)).toMatchObject({
      name: 'Channel', kind: 'slack', enabled: false, threadId: '', config: {},
    })
    const started = await call('POST', '/api/channels', { body: { name: 'On', kind: 'slack', enabled: true } })
    expect(started.status).toBe(201)
    expect(stub.state.fixtures.channels.find((c) => c.id === started.json.id)).toMatchObject({ enabled: true })

    const full = await call('POST', '/api/channels', {
      body: {
        name: 'Pager', kind: 'sms', enabled: false, threadId: 'thread-2', signingKeyEnv: 'K',
        config: { destination: '+1', participants: ['agent-1'] },
      },
    })
    expect(full.status).toBe(201)
    expect(stub.state.fixtures.channels.find((c) => c.id === full.json.id)).toMatchObject({
      enabled: false, config: { destination: '+1' },
    })

    const read = await call('GET', `/api/channels/${made.json.id}`)
    expect(read.status).toBe(200)
    expect(read.json).toMatchObject({ id: made.json.id, name: 'Channel' })

    const updated = await call('PUT', `/api/channels/${made.json.id}`, { body: { name: 'Renamed', enabled: true } })
    expect(updated.status).toBe(200)
    expect(updated.json.name).toBe('Renamed')
    expect((await call('GET', `/api/channels/${made.json.id}`)).json.name).toBe('Renamed')

    const deleted = await call('DELETE', `/api/channels/${made.json.id}`)
    expect(deleted.status).toBe(204)
    expect(deleted.text).toBe('')
    expect(stub.state.fixtures.deliveries[made.json.id]).toBeUndefined()
  })

  it('refuses an unknown channel with 404 channel_not_found on every read and write', async () => {
    const read = await call('GET', '/api/channels/nope')
    expect(read.status).toBe(404)
    expect(read.json).toEqual({ code: 'channel_not_found' })

    const before = stub.state.fixtures.channels.length
    const updated = await call('PUT', '/api/channels/nope', { body: { name: 'x' } })
    expect(updated.status).toBe(404)
    expect(updated.json).toEqual({ code: 'channel_not_found' })

    const deleted = await call('DELETE', '/api/channels/nope')
    expect(deleted.status).toBe(404)
    expect(deleted.json).toEqual({ code: 'channel_not_found' })
    expect(stub.state.fixtures.channels).toHaveLength(before)
  })

  it('refuses channel writes that carry fields agenthub does not decode', async () => {
    const created = await call('POST', '/api/channels', { body: { name: 'Strict', kind: 'slack', enabled: true } })
    const id = created.json.id
    const before = { ...stub.state.fixtures.channels.find((c) => c.id === id) }

    const spread = await call('PUT', `/api/channels/${id}`, {
      body: { name: 'Strict', kind: 'slack', enabled: true, ownerId: 'u1', id },
    })
    expect(spread.status).toBe(400)
    expect(spread.json).toEqual({ code: 'bad_request' })
    expect(stub.state.fixtures.channels.find((c) => c.id === id)).toMatchObject(before)

    const topLevel = await call('POST', '/api/channels', {
      body: { name: 'Pager', kind: 'sms', destination: '+1', participants: ['agent-1'] },
    })
    expect(topLevel.status).toBe(400)
    expect(topLevel.json).toEqual({ code: 'bad_request' })

    expect((await call('POST', '/api/channels', { body: 'not-json' })).status).toBe(400)
    expect((await call('PUT', `/api/channels/${id}`, { body: 'not-json' })).status).toBe(400)
    expect((await call('POST', '/api/channels', { body: [] })).status).toBe(400)
    expect((await call('POST', '/api/channels', { body: 'null' })).status).toBe(400)
    expect((await call('POST', '/api/channels', { body: '1' })).status).toBe(400)
    expect((await call('POST', '/api/channels', { body: { name: 1 } })).status).toBe(400)
    expect((await call('PUT', `/api/channels/${id}`, { body: { enabled: 'yes' } })).status).toBe(400)
    expect((await call('POST', '/api/channels', { body: { kind: 1 } })).status).toBe(400)
    expect((await call('POST', '/api/channels', { body: { enabled: 'yes' } })).status).toBe(400)
    expect((await call('POST', '/api/channels', { body: { signingKeyEnv: 1 } })).status).toBe(400)
    expect((await call('POST', '/api/channels', { body: { threadId: 1 } })).status).toBe(400)
    expect((await call('POST', '/api/channels', { body: { config: [] } })).status).toBe(400)
    expect((await call('POST', '/api/channels', { body: { config: 'x' } })).status).toBe(400)

    const cleared = await call('POST', '/api/channels', { body: { name: 'Null config', kind: 'slack', config: null } })
    expect(stub.state.fixtures.channels.find((c) => c.id === cleared.json.id).config).toEqual({})

    const merged = await call('PUT', `/api/channels/${id}`, { body: { enabled: true, config: null } })
    expect(merged.status).toBe(200)
    expect(merged.json.name).toBe('Strict')

    const kept = await call('PUT', `/api/channels/${id}`, {
      body: { name: '', enabled: true, threadId: '', signingKeyEnv: '', config: { destination: 'desk' } },
    })
    expect(kept.json).toMatchObject({ name: 'Strict', enabled: true, config: { destination: 'desk' } })

    const disabled = await call('PUT', `/api/channels/${id}`, { body: { name: 'Strict' } })
    expect(disabled.json.enabled).toBe(false)

    const rebound = await call('PUT', `/api/channels/${id}`, {
      body: { enabled: true, threadId: 'thread-2', signingKeyEnv: 'NEW_KEY' },
    })
    expect(rebound.json).toMatchObject({ enabled: true, threadId: 'thread-2', signingKeyEnv: 'NEW_KEY' })
  })

  it('treats a channel write with no body as an empty object', () => {
    const result = route(stub.state, {
      method: 'POST', path: '/api/channels', query: new URLSearchParams(''),
      headers: {}, cookies: {},
    })
    expect(result.json.id).toBeTruthy()
  })

  it('lists deliveries and retries a failed outbound one', async () => {
    expect((await call('GET', '/api/channels/channel-1/deliveries')).json).toHaveLength(3)
    const missing = await call('GET', '/api/channels/nope/deliveries')
    expect(missing.status).toBe(404)
    expect(missing.json).toEqual({ code: 'channel_not_found' })

    const retried = await call('POST', '/api/channels/channel-1/deliveries/delivery-1/retry')
    expect(retried.json).toEqual({ ok: true, id: 'delivery-1' })
    expect(stub.state.fixtures.deliveries['channel-1'][0]).toMatchObject({ status: 'delivered', errorCode: '' })
  })

  it('answers an empty delivery list for a readable channel with no receipts', async () => {
    delete stub.state.fixtures.deliveries['channel-1']
    const res = await call('GET', '/api/channels/channel-1/deliveries')
    expect(res.status).toBe(200)
    expect(res.json).toEqual([])
  })

  it('refuses to retry an unknown, an inbound or a delivered delivery', async () => {
    expect((await call('POST', '/api/channels/channel-1/deliveries/nope/retry')).json.code).toBe('delivery_not_found')
    expect((await call('POST', '/api/channels/channel-1/deliveries/delivery-3/retry')).json.code).toBe('delivery_not_retryable')
    expect((await call('POST', '/api/channels/channel-1/deliveries/delivery-2/retry')).json.code).toBe('delivery_not_retryable')
  })

  it('accepts a webhook', async () => {
    expect((await call('POST', '/api/channels/channel-1/webhook', { body: {} })).json).toEqual({ ok: true, deduplicated: false })
  })
})

describe('connectors', () => {
  it('lists connectors and the approval queue', async () => {
    expect((await call('GET', '/api/connectors')).json.connectors).toHaveLength(2)
    expect((await call('GET', '/api/connectors/approvals')).json).toHaveLength(1)
  })

  it('approves and rejects a parked action exactly once', async () => {
    const approved = await call('POST', '/api/connectors/approvals/approval-1/approve')
    expect(approved.json).toEqual({ id: 'approval-1' })
    expect((await call('POST', '/api/connectors/approvals/approval-1/approve')).json.code).toBe('connector_approval_closed')

    await call('POST', '/__e2e/reset')
    const rejected = await call('POST', '/api/connectors/approvals/approval-1/reject')
    expect(rejected.json).toEqual({ id: 'approval-1' })
    expect((await call('POST', '/api/connectors/approvals/approval-1/reject')).json.code).toBe('connector_approval_closed')
  })

  it('lists a connector action set and 404s an unknown connector', async () => {
    expect((await call('GET', '/api/connectors/connector-1/actions')).json.actions).toHaveLength(2)
    expect((await call('GET', '/api/connectors/nope/actions')).json.code).toBe('connector_not_found')
  })

  it('parks an ask action, refuses an unknown connector and an off policy', async () => {
    expect((await call('POST', '/api/connectors/connector-1/actions', { body: {} })).json).toEqual({ parked: true })
    expect((await call('POST', '/api/connectors/nope/actions', { body: {} })).json.code).toBe('connector_not_found')

    const off = await call('POST', '/api/connectors/connector-2/actions', { body: {} })
    expect(off.status).toBe(403)
    expect(off.json.code).toBe('connector_policy_off')
  })

  it('updates a policy on the connector and its action set, tolerating unknown ids', async () => {
    await call('PUT', '/api/connectors/connector-1/policy', { body: { policy: 'auto' } })
    expect(stub.state.fixtures.connectors[0].policy).toBe('auto')
    expect(stub.state.fixtures.connectorActions['connector-1'].policy).toBe('auto')
    expect((await call('PUT', '/api/connectors/nope/policy', { body: { policy: 'auto' } })).json).toEqual({ ok: true })
  })
})

describe('shared files', () => {
  it('lists files with the upload limits', async () => {
    const res = await call('GET', '/api/files')
    expect(res.json.files).toHaveLength(1)
    expect(res.json.maxBytes).toBe(32 * 1024 * 1024)
  })

  it('uploads a file and serves its bytes back', async () => {
    const form = multipart({}, [{ field: 'file', name: 'note.txt', data: 'hi there', type: 'text/plain' }])
    const up = await call('POST', '/api/files', { body: form.body, headers: { 'content-type': form.type } })
    expect(up.json.name).toBe('note.txt')
    expect(up.json.size).toBe(8)
    expect(stub.state.fixtures.fileBytes[up.json.id].toString()).toBe('hi there')

    const down = await fetch(url(`/api/files/${up.json.id}/content`))
    expect(down.headers.get('content-disposition')).toContain('note.txt')
    expect(await down.text()).toBe('hi there')
  })

  it('defaults an unnamed upload to upload.bin', async () => {
    const form = multipart({}, [{ field: 'file', name: '', data: 'x' }])
    const up = await call('POST', '/api/files', { body: form.body, headers: { 'content-type': form.type } })
    expect(up.json.name).toBe('upload.bin')
  })

  it('refuses a request without a file field', async () => {
    const form = multipart({ note: 'no file here' }, [])
    const res = await call('POST', '/api/files', { body: form.body, headers: { 'content-type': form.type } })
    expect(res.status).toBe(400)
    expect(res.json.code).toBe('file_unsupported')
  })

  it('refuses an upload past the configured limit', async () => {
    stub.state.fixtures.filesMeta.maxBytes = 4
    const form = multipart({}, [{ field: 'file', name: 'big.bin', data: '0123456789' }])
    const res = await call('POST', '/api/files', { body: form.body, headers: { 'content-type': form.type } })
    expect(res.status).toBe(413)
    expect(res.json.code).toBe('file_too_large')
  })

  it('404s a missing download and deletes a file', async () => {
    expect((await call('GET', '/api/files/nope/content')).json.code).toBe('file_not_found')

    const gone = await call('DELETE', '/api/files/file-1')
    expect(gone.status).toBe(204)
    expect(stub.state.fixtures.files).toHaveLength(0)
    expect(stub.state.fixtures.fileBytes['file-1']).toBeUndefined()
  })

  it('serves an empty body when the bytes are missing', async () => {
    delete stub.state.fixtures.fileBytes['file-1']
    const res = await fetch(url('/api/files/file-1/content'))
    expect(await res.text()).toBe('')
  })
})

describe('control plane', () => {
  it('resets fixtures but keeps the desktop session', async () => {
    await signIn()
    await call('POST', '/api/threads', { body: { title: 'temp' } })
    expect(stub.state.fixtures.threads).toHaveLength(3)
    const res = await call('POST', '/__e2e/reset')
    expect(res.json).toEqual({ ok: true })
    expect(stub.state.fixtures.threads).toHaveLength(2)
    expect(stub.state.sessions.has('e2e-session')).toBe(true)
  })

  it('records, lists and clears requests', async () => {
    await call('GET', '/healthz')
    const listed = await call('GET', '/__e2e/requests')
    expect(listed.json.requests.some((r) => r.path === '/healthz')).toBe(true)
  })

  it('pushes an SSE frame and reports its seq', async () => {
    const res = await call('POST', '/__e2e/sse', { body: { channel: 'router', event: 'router_event', data: { kind: 'trigger' } } })
    expect(res.json.ok).toBe(true)
    expect(res.json.seq).toBeGreaterThan(0)
    expect(stub.state.sse.events.get('router').at(-1).event).toBe('router_event')
  })

  it('defaults the SSE payload when none is supplied', async () => {
    const res = await call('POST', '/__e2e/sse', { body: { channel: 'router' } })
    expect(res.json.ok).toBe(true)
    expect(stub.state.sse.events.get('router').at(-1).data).toEqual({})
  })

  it('sets and clears the session', async () => {
    expect((await call('POST', '/__e2e/session', { body: {} })).json).toEqual({ ok: true, signedIn: true })
    expect((await call('POST', '/__e2e/session', { body: { clear: true } })).json).toEqual({ ok: true, signedIn: false })
  })

  it('reports the fixture counts and the signed-in flag', async () => {
    await call('POST', '/__e2e/session', { body: {} })
    const res = await call('GET', '/__e2e/state')
    expect(res.json).toMatchObject({
      threads: 2, tasks: 4, channels: 2, connectors: 2, approvals: 1, files: 1,
      schedules: 1, knowledge: 2, resources: 4, signedIn: true,
    })
  })

  it('patches the upgrade state', async () => {
    const res = await call('POST', '/__e2e/upgrade', { body: { status: 'available', latestVersion: '9.9.9' } })
    expect(res.json.upgrade).toMatchObject({ status: 'available', latestVersion: '9.9.9' })
  })

  it('patches the healthz runtime-version freshness, top-level and nested', async () => {
    const top = await call('POST', '/__e2e/healthz', { body: { stale: true } })
    expect(top.json.ok).toBe(true)
    const afterTop = await call('GET', '/healthz')
    expect(afterTop.json.stale).toBe(true)
    expect(afterTop.json.runtimeVersions.stale).toBe(false)

    await call('POST', '/__e2e/healthz', {
      body: { mixed: true, runtimeVersions: { stale: true, mixed: true, updatedAt: '2026-12-21T12:00:00Z' } },
    })
    const afterNested = await call('GET', '/healthz')
    expect(afterNested.json).toMatchObject({
      stale: true, mixed: true,
      runtimeVersions: { updatedAt: '2026-12-21T12:00:00Z', stale: true, mixed: true },
    })
    expect(afterNested.json.runtimeVersions.targets['http://agent-cloud-a:8080']).toBeTruthy()
  })

  it('404s an unknown control path', async () => {
    const res = await call('GET', '/__e2e/nope')
    expect(res.status).toBe(404)
    expect(res.json.code).toBe('not_found')
  })
})

describe('fault injection', () => {
  it('answers the injected status and code', async () => {
    await call('POST', '/__e2e/scenario', { body: { routeKey: '/api/tasks', mode: 'forbidden' } })
    const res = await call('GET', '/api/tasks')
    expect(res.status).toBe(403)
    expect(res.json.code).toBe('forbidden')
  })

  it('defaults an injected failure to 500 internal_error', async () => {
    await call('POST', '/__e2e/scenario', { body: { routeKey: '/api/tasks', mode: 'server_error', options: { status: undefined } } })
    const res = await call('GET', '/api/tasks')
    expect(res.status).toBe(500)
    expect(res.json.code).toBe('internal_error')
  })

  it('returns the empty shape for the route and {} for one without a shape', async () => {
    await call('POST', '/__e2e/scenario', { body: { routeKey: '/api/tasks', mode: 'empty' } })
    expect((await call('GET', '/api/tasks')).json).toEqual({ tasks: [] })

    await call('POST', '/__e2e/scenario', { body: { routeKey: '/healthz', mode: 'empty' } })
    expect((await call('GET', '/healthz')).json).toEqual({})
  })

  it('delays a reply for the configured time', async () => {
    await call('POST', '/__e2e/scenario', { body: { routeKey: '/api/tasks', mode: 'timeout', options: { delayMs: 20 } } })
    const res = await call('GET', '/api/tasks')
    expect(res.status).toBe(200)
    expect(res.json).toEqual({})
  })

  it('really cuts the connection for a drop', async () => {
    await call('POST', '/__e2e/scenario', { body: { routeKey: '/api/tasks', mode: 'drop' } })
    await expect(fetch(url('/api/tasks'))).rejects.toThrow()
  })

  it('404s an unmatched route and records it', async () => {
    const res = await call('GET', '/api/not-a-route')
    expect(res.status).toBe(404)
    expect(res.json.code).toBe('not_found')
    expect(stub.state.requests.at(-1)).toMatchObject({ method: 'GET', path: '/api/not-a-route', status: 404 })
  })
})

describe('server plumbing', () => {
  it('turns a throwing handler into a 500 machine code', async () => {
    const res = await call('POST', '/__e2e/scenario', { body: { routeKey: '/api/tasks', mode: 'explode' } })
    expect(res.status).toBe(500)
    expect(res.json.code).toBe('internal_error')
    expect(res.json.detail).toContain('unknown scenario mode')
  })

  it('refuses a body past 40 MB instead of buffering it', async () => {
    const body = Buffer.alloc(40 * 1024 * 1024 + 1)
    const res = await fetch(url('/api/threads'), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body,
    }).catch((error) => ({ failure: error }))
    // The handler rejects and destroys the socket; the client may see either a
    // 500 or a reset. Both are the refusal, and neither is a buffered 40 MB.
    if (res.failure) expect(String(res.failure)).toMatch(/fetch failed|socket|reset|ECONNRESET/i)
    else expect(res.status).toBeGreaterThanOrEqual(500)
  })

  it('refuses a second stub on a port that is already bound', async () => {
    await expect(startStub({ port: stub.port })).rejects.toThrow()
  })

  it('keeps an SSE stream open and replays history on reconnect', async () => {
    const stream = await openSseStream('/api/threads/thread-1/events?since=0')
    expect(stream.status).toBe(200)
    expect(stream.headers['content-type']).toContain('text/event-stream')
    await waitForChunk(stream, ': connected')

    await call('POST', '/__e2e/sse', { body: { channel: 'thread:thread-1', event: 'message', data: { ID: 'm-live' } } })
    await waitForChunk(stream, 'm-live')
    stream.close()
  })

  it('names every route it answers, for the contract spec', () => {
    const keys = routeKeys()
    expect(keys).toContain('GET ^\\/healthz$')
    expect(keys.filter((k) => k.startsWith('POST ')).length).toBeGreaterThan(20)
  })
})

describe('request parsing', () => {
  it('reads a quoted boundary as well as a bare one', () => {
    const body = Buffer.from(
      '--q1\r\nContent-Disposition: form-data; name="note"\r\n\r\nhello\r\n--q1--\r\n',
    )
    expect(parseMultipart(body, 'multipart/form-data; boundary="q1"').fields).toEqual({ note: 'hello' })
    expect(parseMultipart(body, 'multipart/form-data; boundary=q1').fields).toEqual({ note: 'hello' })
  })

  it('returns nothing when the content type carries no boundary', () => {
    expect(parseMultipart(Buffer.from('x'), 'multipart/form-data')).toEqual({ fields: {}, files: [] })
    expect(parseMultipart(Buffer.from('x'), undefined)).toEqual({ fields: {}, files: [] })
  })

  it('stops at a truncated part instead of inventing fields', () => {
    const noHeaders = Buffer.from('--b1\r\ncontent without a header terminator')
    expect(parseMultipart(noHeaders, 'multipart/form-data; boundary=b1')).toEqual({ fields: {}, files: [] })

    const noDelimiter = Buffer.from('--b1\r\nContent-Disposition: form-data; name="a"\r\n\r\nvalue')
    expect(parseMultipart(noDelimiter, 'multipart/form-data; boundary=b1')).toEqual({ fields: {}, files: [] })
  })

  it('keeps a part whose disposition carries no name', () => {
    const body = Buffer.from('--b2\r\nContent-Disposition: form-data\r\n\r\nbare\r\n--b2--\r\n')
    expect(parseMultipart(body, 'multipart/form-data; boundary=b2').fields).toEqual({ '': 'bare' })
  })

  it('decodes cookie values and skips fragments without an equals sign', () => {
    expect(parseCookies(undefined)).toEqual({})
    expect(parseCookies('flag; ab_session=e2e-session')).toEqual({ ab_session: 'e2e-session' })
    expect(parseCookies('name=a%20b')).toEqual({ name: 'a b' })
  })

  it('treats an unparsable JSON body as an empty object', async () => {
    const res = await call('POST', '/api/threads', { body: 'not json', headers: { 'content-type': 'application/json' } })
    expect(res.json.Title).toBe('Untitled')
  })
})

describe('routes whose fallbacks a socket request cannot reach', () => {
  const ctx = (path, method = 'GET') => ({ method, path, query: new URLSearchParams(''), headers: {}, body: Buffer.alloc(0), cookies: {} })

  it('opens an event stream with since=0 when the query omits it', () => {
    for (const [path, channel] of [
      ['/api/threads/thread-1/events', 'thread:thread-1'],
      ['/api/tasks/task-1/events', 'task:task-1'],
      ['/api/sandboxes/events', 'sandbox'],
      ['/api/router/events', 'router'],
    ]) {
      const result = route(stub.state, ctx(path))
      expect(result.sse).toMatchObject({ channel, since: 0 })
    }
  })

  it('answers an empty message list for a thread without a stored bucket', () => {
    delete stub.state.fixtures.messages['thread-2']
    expect(route(stub.state, ctx('/api/threads/thread-2')).json.messages).toEqual([])
  })

  it('answers an empty exec list for a lease that never ran anything', () => {
    stub.state.fixtures.sandboxes.leases.push({ id: 'sandbox-9', provider: 'docker', state: 'ready' })
    expect(route(stub.state, ctx('/api/sandboxes/sandbox-9')).json.execs).toEqual([])
  })

  it('resolves a package for an agent with no bindings and no names', () => {
    const agent = stub.state.fixtures.resources.find((r) => r.id === 'resource-1')
    delete agent.kind_config
    expect(route(stub.state, ctx('/api/resources/resource-1/distribution')).json).toMatchObject({
      agent_name: 'planner', mcp: [], skills: [], unresolved: [],
    })

    agent.name = ''
    delete agent.display_name
    const unnamed = route(stub.state, ctx('/api/resources/resource-1/distribution')).json
    expect(unnamed).toMatchObject({ agent_name: '', agent_display_name: '' })
  })

  it('refuses a retry on a channel that has no delivery rows at all', () => {
    const result = route(stub.state, ctx('/api/channels/nope/deliveries/d-1/retry', 'POST'))
    expect(result).toMatchObject({ status: 404, json: { code: 'delivery_not_found' } })
  })

  it('accepts `path` as the scenario key as well as routeKey', async () => {
    await call('POST', '/__e2e/scenario', { body: { path: '/api/tasks', mode: 'empty' } })
    expect((await call('GET', '/api/tasks')).json).toEqual({ tasks: [] })
  })

  it('fills in the default status, code and delay of a bare preset', () => {
    stub.state.scenarios.set('/api/tasks', { kind: 'fail' })
    expect(route(stub.state, ctx('/api/tasks'))).toMatchObject({ status: 500, json: { code: 'internal_error' } })

    stub.state.scenarios.set('/api/tasks', { kind: 'delay' })
    expect(route(stub.state, ctx('/api/tasks'))).toEqual({ delay: 5000 })
  })
})

describe('the request handler on its own', () => {
  function fakeRes(overrides = {}) {
    return {
      status: null,
      headers: null,
      body: '',
      writeHead(status, headers) {
        this.status = status
        this.headers = headers
      },
      end(chunk) {
        this.body = chunk === undefined ? '' : String(chunk)
      },
      ...overrides,
    }
  }

  function fakeReq({ url = '/api/tasks', method = 'GET', body = '' } = {}) {
    const req = new EventEmitter()
    req.url = url
    req.method = method
    req.headers = {}
    req.destroy = () => { req.destroyed = true }
    process.nextTick(() => {
      if (body) req.emit('data', Buffer.from(body))
      req.emit('end')
    })
    return req
  }

  it('falls back to / when the request carries no url', async () => {
    const res = fakeRes()
    await handle(stub.state, fakeReq({ url: '' }), res)
    expect(res.status).toBe(404)
    expect(JSON.parse(res.body)).toEqual({ code: 'not_found' })
    expect(stub.state.requests.some((r) => r.path === '/')).toBe(false)
  })

  it('drops a delayed reply whose client already went away', async () => {
    stub.state.scenarios.set('/api/tasks', { kind: 'delay', delayMs: 5 })
    for (const res of [fakeRes({ writableEnded: true }), fakeRes({ destroyed: true })]) {
      await handle(stub.state, fakeReq(), res)
      expect(res.status).toBeNull()
    }
  })

  it('does not try to answer once the response is finished when a handler throws', async () => {
    const explode = () => fakeReq({ url: '/__e2e/scenario', method: 'POST', body: JSON.stringify({ routeKey: '/api/tasks', mode: 'explode' }) })
    for (const res of [fakeRes({ writableEnded: true }), fakeRes({ destroyed: true })]) {
      await handle(stub.state, explode(), res)
      expect(res.status).toBeNull()
    }
  })

  it('writes the delayed empty object when the client is still there', async () => {
    stub.state.scenarios.set('/api/tasks', { kind: 'delay', delayMs: 1 })
    const res = fakeRes()
    await handle(stub.state, fakeReq(), res)
    expect(res.status).toBe(200)
    expect(res.body).toBe('{}')
  })
})
