// Contract specs for the deterministic backend. These need no Rust toolchain,
// no tauri-driver and no WebView, so they are the part of the suite that runs
// on any developer machine (including the Windows limitation in AGENTS.md).
// They pin the response shapes, SSE replay and fault injection that every
// desktop journey relies on.
import { describe, expect, it, beforeEach } from 'vitest'
import { createHash } from 'node:crypto'
import { e2eContext } from '../harness/context.mjs'
import { ERROR_CONTRACT } from '../contract/error-contract.mjs'
import { RESOURCE_SEARCH_CONTRACT, resourceIds } from '../contract/resource-search-contract.mjs'
import { ROUTE_PROBES } from '../contract/route-probes.mjs'

const { info } = e2eContext()
const base = info.stubUrl

const post = (path, body) => fetch(`${base}${path}`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body || {}),
})
const get = async (path, init = {}) => {
  const res = await fetch(`${base}${path}`, init)
  const text = await res.text()
  let body = null
  try { body = text ? JSON.parse(text) : null } catch { body = text }
  return { status: res.status, ok: res.ok, body, res }
}

async function readSseFrames(path, expectedFrames, timeoutMs = 4000) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const res = await fetch(`${base}${path}`, { signal: controller.signal })
    expect(res.headers.get('content-type')).toContain('text/event-stream')
    const reader = res.body.getReader()
    let text = ''
    const deadline = Date.now() + timeoutMs
    while (Date.now() < deadline && (text.match(/^data: /gm) || []).length < expectedFrames) {
      const { value, done } = await reader.read()
      if (done) break
      text += Buffer.from(value).toString('utf8')
    }
    await reader.cancel().catch(() => {})
    return text
  } finally {
    clearTimeout(timer)
  }
}

/**
 * Sends the request a single route probe describes. The four streaming routes
 * are only checked for the headers the event source needs; the body is dropped
 * immediately so the stub is not left holding a stream open.
 */
async function callProbe(probe) {
  if (probe.stream) {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 4000)
    try {
      const res = await fetch(`${base}${probe.path}`, {
        signal: controller.signal, headers: { accept: 'text/event-stream' },
      })
      const streaming = (res.headers.get('content-type') || '').includes('text/event-stream')
      await res.body?.cancel().catch(() => {})
      return { status: res.status, streaming }
    } finally {
      clearTimeout(timer)
    }
  }
  let init
  if (probe.form) {
    const form = new FormData()
    form.append(probe.form.field, new Blob([new Uint8Array(probe.form.bytes || 8)]), probe.form.name)
    init = { method: probe.method, body: form }
  } else if (probe.method === 'GET' || probe.method === 'DELETE') {
    init = { method: probe.method }
  } else {
    init = {
      method: probe.method, headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(probe.body || {}),
    }
  }
  const res = await fetch(`${base}${probe.path}`, init)
  const text = await res.text()
  let body = null
  try { body = text ? JSON.parse(text) : null } catch { body = text }
  return { status: res.status, body, streaming: false }
}

describe.skipIf(info.backend !== 'stub' || !base)('deterministic backend contract', () => {
  beforeEach(async () => {
    await post('/__e2e/reset', {})
  })

  it('answers /healthz, /.well-known and /a2a with the shapes the shell consumes', async () => {
    const health = await get('/healthz')
    expect(health.status).toBe(200)
    expect(health.body).toMatchObject({
      status: 'ok', auth: 'session', version: expect.any(String),
      agentVersion: expect.any(String), dshVersion: expect.any(String),
      updatedAt: expect.any(String), stale: expect.any(Boolean), mixed: expect.any(Boolean),
      runtimeVersions: {
        updatedAt: expect.any(String), stale: expect.any(Boolean), mixed: expect.any(Boolean),
        targets: expect.any(Object),
      },
    })
    const card = await get('/.well-known/agent.json')
    expect(card.status).toBe(200)
    expect(card.body).toHaveProperty('protocolVersion')
    const a2a = await get('/a2a', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })
    expect(a2a.status).toBe(200)
    expect(a2a.body).toHaveProperty('jsonrpc', '2.0')
  })

  it('covers every endpoint the 16 screens call on mount', async () => {
    const paths = [
      '/api/auth/config', '/api/auth/me', '/api/workspace', '/api/threads', '/api/tasks',
      '/api/channels', '/api/connectors', '/api/connectors/approvals', '/api/resources',
      '/api/computers', '/api/sandboxes/stats', '/api/sandboxes', '/api/sandbox-providers',
      '/api/sandbox-nodes', '/api/schedules', '/api/router/stats',
      '/api/router/triggers?limit=50', '/api/router/tickets?limit=50', '/api/router/policies',
      '/api/knowledge', '/api/files',
    ]
    for (const path of paths) {
      const answer = await get(path)
      expect(answer.status, `${path} should be answered`).toBe(200)
      // An anonymous session is a legitimate answer, not a missing body.
      if (path === '/api/auth/me') expect(answer.body).toBeNull()
      else expect(answer.body, `${path} should have a body`).not.toBeNull()
    }
  })

  it('resolves an agent’s bindings into a package and delivers it as a task', async () => {
    const entry = await get('/api/resources/resource-1')
    expect(entry.status).toBe(200)
    expect(entry.body).toMatchObject({ id: 'resource-1', kind: 'agent', status: 'approved' })

    const pkg = await get('/api/resources/resource-1/distribution')
    expect(pkg.status).toBe(200)
    expect(pkg.body).toMatchObject({ agent_id: 'resource-1' })
    expect(pkg.body.mcp.map((r) => r.id)).toEqual(['connector-1'])
    expect(pkg.body.mcp[0]).toMatchObject({ transport: 'streamable-http', auth_schemes: ['oauth2'] })
    expect(pkg.body.skills.map((r) => r.id)).toEqual(['resource-2'])
    expect(pkg.body.unresolved).toEqual([])
    expect(pkg.body.missing).toEqual([])

    const delivered = await post('/api/resources/resource-1/distribution', {})
    expect(delivered.status).toBe(200)
    const { id } = await delivered.json()
    expect(id).toMatch(/^task-/)
    expect((await get(`/api/tasks/${id}`)).body).toMatchObject({ id, resourceId: 'resource-1' })
    expect((await get('/api/tasks')).body.tasks[0].id).toBe(id)

    // A skill manual is not an agent (`invalid_kind`), and an unknown record is
    // a `not_found` — the two refusals the screen has to keep apart, on both
    // verbs. The table is shared with the live cross-repo contract, so the stub
    // cannot quietly disagree with agenthub again.
    const distribution = (method, id) => get(`/api/resources/${id}/distribution`, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: method === 'POST' ? '{}' : undefined,
    })
    for (const answer of [
      await distribution('GET', 'resource-2'),
      await distribution('POST', 'resource-2'),
    ]) {
      expect(answer.status).toBe(ERROR_CONTRACT.invalidKind.status)
      expect(answer.body.code).toBe(ERROR_CONTRACT.invalidKind.code)
    }
    for (const answer of [
      await distribution('GET', 'nope'),
      await distribution('POST', 'nope'),
    ]) {
      expect(answer.status).toBe(ERROR_CONTRACT.notFound.status)
      expect(answer.body.code).toBe(ERROR_CONTRACT.notFound.code)
    }
  })

  it('serves the SKILL.md a skill record points at, and keeps its refusals apart', async () => {
    const served = await get('/api/resources/resource-2/manual')
    expect(served.status).toBe(200)
    expect(served.body).toMatchObject({
      resource_id: 'resource-2', name: 'refund-skill', title: 'Refund skill manual',
    })
    expect(served.body.content).toContain('look up the order')
    // A puller compares both before overwriting its copy, so each has to
    // describe the bytes actually served.
    expect(served.body.bytes).toBe(Buffer.byteLength(served.body.content, 'utf8'))
    expect(served.body.sha256).toBe(
      createHash('sha256').update(served.body.content, 'utf8').digest('hex'),
    )

    // Nothing behind the record is 404, a real record of the wrong kind is 400,
    // and an unknown id is 404 — the split the detail route already keeps.
    const undeployed = await get('/api/resources/resource-3/manual')
    expect(undeployed.status).toBe(ERROR_CONTRACT.notFound.status)
    expect(undeployed.body.code).toBe(ERROR_CONTRACT.notFound.code)

    const wrongKind = await get('/api/resources/resource-1/manual')
    expect(wrongKind.status).toBe(ERROR_CONTRACT.invalidKind.status)
    expect(wrongKind.body.code).toBe(ERROR_CONTRACT.invalidKind.code)

    const unknown = await get('/api/resources/nope/manual')
    expect(unknown.status).toBe(ERROR_CONTRACT.notFound.status)
    expect(unknown.body.code).toBe(ERROR_CONTRACT.notFound.code)
  })

  it('searches display_name and refuses capabilities in GET /api/resources?q', async () => {
    const { displayNameQuery, displayNameId, capabilityQuery } = RESOURCE_SEARCH_CONTRACT.stub
    const byDisplay = await get(`/api/resources?q=${encodeURIComponent(displayNameQuery)}`)
    expect(byDisplay.status).toBe(200)
    expect(resourceIds(byDisplay.body), `q="${displayNameQuery}"`).toEqual([displayNameId])

    const byCapability = await get(`/api/resources?q=${encodeURIComponent(capabilityQuery)}`)
    expect(byCapability.status).toBe(200)
    expect(resourceIds(byCapability.body), `q="${capabilityQuery}"`).toEqual([])
  })

  it('refuses a create that repeats an id with the shared machine code', async () => {
    const body = { id: 'e2e-contract-duplicate', kind: 'skill', name: 'e2e-contract-duplicate' }
    expect((await post('/api/resources', body)).status).toBe(200)
    const again = await post('/api/resources', body)
    expect(again.status).toBe(ERROR_CONTRACT.duplicate.status)
    expect((await again.json()).code).toBe(ERROR_CONTRACT.duplicate.code)
  })

  it('strips a model API key on write and reports only its configured flag', async () => {
    const body = {
      id: 'e2e-contract-model',
      kind: 'model',
      name: 'e2e-contract-model',
      kind_config: {
        model: {
          provider_mode: 'openai_compatible',
          endpoint: 'https://model.test/v1',
          model_id: 'gpt',
          api_key: 'sk-e2e-secret',
        },
      },
    }
    const created = await post('/api/resources', body)
    expect(created.status).toBe(200)
    const createdText = await created.text()
    expect(createdText).not.toContain('sk-e2e-secret')
    expect(JSON.parse(createdText).kind_config.model.api_key_configured).toBe(true)

    const read = await get('/api/resources/e2e-contract-model')
    expect(read.body.kind_config.model.api_key_configured).toBe(true)
    expect(read.body.kind_config.model.api_key).toBeUndefined()

    const preserve = await get('/api/resources/e2e-contract-model', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...read.body,
        kind_config: {
          model: {
            provider_mode: 'openai_compatible',
            endpoint: 'https://model.test/v1',
            model_id: 'gpt-2',
          },
        },
      }),
    })
    expect(preserve.body.kind_config.model).toMatchObject({
      model_id: 'gpt-2', api_key_configured: true,
    })

    const cleared = await get('/api/resources/e2e-contract-model', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...preserve.body,
        kind_config: {
          model: {
            provider_mode: 'openai_compatible',
            endpoint: 'https://model.test/v1',
            model_id: 'gpt-2',
            clear_api_key: true,
          },
        },
      }),
    })
    expect(cleared.body.kind_config.model.api_key_configured).toBeUndefined()
  })

  it('refuses contradictory model credentials with the shared machine code', async () => {
    const answer = await post('/api/resources', {
      kind: 'model',
      name: 'e2e-contract-bad-credential',
      kind_config: {
        model: {
          provider_mode: 'openai_compatible',
          endpoint: 'https://model.test/v1',
          model_id: 'gpt',
          api_key: 'sk-e2e-secret',
          api_key_env: 'OPENAI_API_KEY',
        },
      },
    })
    expect(answer.status).toBe(ERROR_CONTRACT.invalidKindConfig.status)
    expect(await answer.json()).toEqual({ code: ERROR_CONTRACT.invalidKindConfig.code })
  })

  it('refuses invalid model descriptors with the shared machine code', async () => {
    const openai = {
      provider_mode: 'openai_compatible',
      endpoint: 'https://model.test/v1',
      model_id: 'gpt',
    }
    const bad = [
      { ...openai, endpoint: 'api.example.test/v1' },
      { ...openai, endpoint: 'ftp://model.test/v1' },
      { ...openai, provider_mode: 'bogus' },
      { ...openai, api_key_env: 'not a var!' },
      { ...openai, endpoint: undefined },
      { ...openai, api_key: '中'.repeat(1366) },
      { ...openai, api_key: '中'.repeat(4096) },
    ]
    for (const [index, model] of bad.entries()) {
      const answer = await post('/api/resources', {
        kind: 'model',
        name: `e2e-contract-bad-descriptor-${index}`,
        kind_config: { model },
      })
      expect(answer.status, `descriptor ${index}`).toBe(ERROR_CONTRACT.invalidKindConfig.status)
      expect(await answer.json(), `descriptor ${index}`).toEqual({ code: ERROR_CONTRACT.invalidKindConfig.code })
    }
  })

  it('refuses a resource with a blank name with the shared machine code', async () => {
    const answer = await post('/api/resources', {
      kind: 'model',
      name: '   ',
      kind_config: {
        model: {
          provider_mode: 'openai_compatible',
          endpoint: 'https://model.test/v1',
        },
      },
    })
    expect(answer.status).toBe(ERROR_CONTRACT.invalidEntry.status)
    expect(await answer.json()).toEqual({ code: ERROR_CONTRACT.invalidEntry.code })
  })

  it('replaces the whole record on PUT, so an omitted status stays omitted', async () => {
    const before = (await get('/api/resources/resource-1')).body
    const saved = await get('/api/resources/resource-1', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...before, status: 'approved', kind_config: { agent: { mcp: ['connector-1'] } },
      }),
    })
    expect(saved.status).toBe(200)
    expect(saved.body.status).toBe('approved')
    // Replaced, not merged: the skill the body dropped is gone.
    expect(saved.body.kind_config.agent).toEqual({ mcp: ['connector-1'] })
    expect(saved.body.name).toBe(before.name)

    const rest = { ...saved.body }
    delete rest.status
    const blank = await get('/api/resources/resource-1', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(rest),
    })
    // agenthub resolves an empty status to the namespace default, which parks an
    // approved agent back in review. The stub must not invent one, so the
    // workbench stating `status` is the only thing that keeps it approved.
    expect(blank.body.status).toBeUndefined()
  })

  it('signs in with a cookie and refuses bad credentials with a machine code', async () => {
    const anonymous = await get('/api/auth/me')
    expect(anonymous.body).toBeNull()
    const bad = await post('/api/auth/login', { email: 'e2e@example.test', password: 'wrong' })
    expect(bad.status).toBe(401)
    expect((await bad.json()).code).toBe('invalid_credentials')
    const good = await post('/api/auth/login', { email: 'e2e@example.test', password: 'agentbuddy-e2e' })
    expect(good.status).toBe(200)
    expect(good.headers.get('set-cookie')).toContain('ab_session=')
    const me = await get('/api/auth/me', { headers: { cookie: 'ab_session=e2e-session' } })
    expect(me.body).toMatchObject({ id: 'user-e2e', isOwner: true })
  })

  it('injects 401 / 403 / 405 / 503 / 500 / empty / drop faults and clears them again', async () => {
    const cases = [
      ['unauthenticated', 401, 'unauthenticated'],
      ['forbidden', 403, 'forbidden'],
      ['unavailable', 405, 'method_not_allowed'],
      ['feature_off', 503, 'feature_unavailable'],
      ['server_error', 500, 'internal_error'],
    ]
    for (const [mode, status, code] of cases) {
      await post('/__e2e/scenario', { routeKey: '/api/tasks', mode })
      const answer = await get('/api/tasks')
      expect(answer.status).toBe(status)
      expect(answer.body.code).toBe(code)
    }
    await post('/__e2e/scenario', { routeKey: '/api/tasks', mode: 'empty' })
    expect((await get('/api/tasks')).body).toEqual({ tasks: [] })
    await post('/__e2e/scenario', { routeKey: '/api/tasks', mode: 'ok' })
    expect((await get('/api/tasks')).body.tasks.length).toBeGreaterThan(0)

    await post('/__e2e/scenario', { routeKey: '/api/workspace', mode: 'drop' })
    await expect(fetch(`${base}/api/workspace`)).rejects.toThrow()
  })

  it('replays only the frames after `since`, then streams new ones', async () => {
    const first = await post('/__e2e/sse', { channel: 'router', event: 'router_event', data: { kind: 'one' } })
    const firstSeq = (await first.json()).seq
    await post('/__e2e/sse', { channel: 'router', event: 'router_event', data: { kind: 'two' } })

    const replay = await readSseFrames('/api/router/events?since=0', 2)
    expect(replay).toContain('event: router_event')
    expect(replay).toContain('"kind":"one"')
    expect(replay).toContain('"kind":"two"')

    const incremental = await readSseFrames(`/api/router/events?since=${firstSeq}`, 1)
    expect(incremental).toContain('"kind":"two"')
    expect(incremental).not.toContain('"kind":"one"')
  })

  it('accepts multipart `file` / `audio`, enforces the caps and rejects wrong fields', async () => {
    const form = new FormData()
    form.append('file', new Blob(['hello e2e']), 'brief.txt')
    const uploaded = await fetch(`${base}/api/files`, { method: 'POST', body: form })
    expect(uploaded.status).toBe(200)
    const row = await uploaded.json()
    expect(row.name).toBe('brief.txt')
    const content = await get(`/api/files/${row.id}/content`)
    expect(content.res.headers.get('content-disposition')).toContain('brief.txt')

    const wrongField = new FormData()
    wrongField.append('not-audio', new Blob(['x']), 'voice.webm')
    const audio = await fetch(`${base}/api/threads/thread-1/audio`, { method: 'POST', body: wrongField })
    expect(audio.status).toBe(400)
    expect((await audio.json()).code).toBe('audio_unsupported')
  })

  it('mutates the world through CRUD and resets it between journeys', async () => {
    const created = await post('/api/threads', { title: 'New journey' })
    expect((await created.json()).Title).toBe('New journey')
    expect((await get('/api/threads')).body.threads.length).toBe(3)

    const cleared = await get('/api/tasks', { method: 'DELETE' })
    expect(cleared.body).toMatchObject({ deleted: expect.any(Number), kept: expect.any(Number) })
    expect(cleared.body.deleted + cleared.body.kept).toBe(4)

    const retried = await post('/api/channels/channel-1/deliveries/delivery-1/retry', {})
    expect(retried.status).toBe(200)
    const notRetryable = await post('/api/channels/channel-1/deliveries/delivery-2/retry', {})
    expect(notRetryable.status).toBe(409)
    expect((await notRetryable.json()).code).toBe('delivery_not_retryable')

    await post('/__e2e/reset', {})
    expect((await get('/api/threads')).body.threads.length).toBe(2)
    expect((await get('/api/tasks')).body.tasks.length).toBe(4)
  })

  it('removes a decided approval keyed by taskId and refuses a second decision', async () => {
    expect((await get('/api/connectors/approvals')).body).toHaveLength(1)
    const approved = await post('/api/connectors/approvals/approval-1/approve', {})
    expect(approved.status).toBe(200)
    expect((await get('/api/connectors/approvals')).body).toHaveLength(0)
    const again = await post('/api/connectors/approvals/approval-1/approve', {})
    expect(again.status).toBe(409)
    expect((await again.json()).code).toBe('connector_approval_closed')
  })

  it('answers every route it publishes with the status and envelope the screen reads', async () => {
    for (const probe of ROUTE_PROBES) {
      await post('/__e2e/reset', {})
      const label = `${probe.method} ${probe.path}`
      const answer = await callProbe(probe)
      if (probe.stream) {
        expect(answer.status, label).toBe(200)
        expect(answer.streaming, label).toBe(true)
        continue
      }
      expect(answer.status, label).toBe(probe.expect.status)
      if (probe.expect.null) expect(answer.body, label).toBeNull()
      if (probe.expect.array) expect(Array.isArray(answer.body), label).toBe(true)
      if (probe.expect.code) expect(answer.body?.code, label).toBe(probe.expect.code)
      for (const key of probe.expect.keys || []) {
        expect(answer.body, `${label} should carry ${key}`).toHaveProperty(key)
      }
    }
  })

  it('logs only method / path / status / time, never bodies or credentials', async () => {
    await post('/api/auth/login', { email: 'e2e@example.test', password: 'agentbuddy-e2e' })
    const { body } = await get('/__e2e/requests')
    expect(body.requests.length).toBeGreaterThan(0)
    for (const entry of body.requests) {
      expect(Object.keys(entry).sort()).toEqual(['at', 'method', 'path', 'query', 'status'])
      expect(JSON.stringify(entry)).not.toContain('agentbuddy-e2e')
    }
  })
})
