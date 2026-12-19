// In-process cases for the stub's own parts: the shared state, the fault table
// and the SSE channel. The HTTP surface is exercised in e2e-stub-http.spec.js;
// here nothing listens on a socket.
import { EventEmitter } from 'node:events'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createState, modelRouterModeFromEnv, nextId, recordRequest, resetState } from '../e2e/stub/state.mjs'
import {
  FAILURE_MODES, pushSseEvent, recordedRequests, resetScenarios, resolveScenario, setScenario,
} from '../e2e/stub/scenarios.mjs'
import { closeAllSse, closeClient, openSse, pushEvent } from '../e2e/stub/sse.mjs'
import { ERROR_CONTRACT } from '../e2e/contract/error-contract.mjs'

function fakeRes() {
  const res = new EventEmitter()
  res.writes = []
  res.writeHead = vi.fn()
  res.write = vi.fn((chunk) => {
    res.writes.push(String(chunk))
    return true
  })
  res.end = vi.fn()
  return res
}

function fakeReq() {
  return new EventEmitter()
}

afterEach(() => {
  vi.useRealTimers()
})

describe('stub state', () => {
  it('resolves the instance provider mode from injected environment', () => {
    expect(modelRouterModeFromEnv({})).toBe('mock')
    expect(modelRouterModeFromEnv({ E2E_MODEL_PROVIDER_MODE: 'openai_compatible' }))
      .toBe('openai_compatible')
    expect(modelRouterModeFromEnv({ AGENTHUB_MODEL_ROUTER_MODE: 'openai_compatible' }))
      .toBe('openai_compatible')
    expect(modelRouterModeFromEnv({ E2E_MODEL_PROVIDER_MODE: 'bogus' })).toBe('mock')
    // The stub-only override wins over the server-compatible name.
    expect(modelRouterModeFromEnv({
      E2E_MODEL_PROVIDER_MODE: 'mock', AGENTHUB_MODEL_ROUTER_MODE: 'openai_compatible',
    })).toBe('mock')
  })

  it('starts from one deterministic world', () => {
    const state = createState()
    expect(state.counter).toBe(100)
    expect(state.requests).toEqual([])
    expect(state.sessions.size).toBe(0)
    expect(state.modelKeys.size).toBe(0)
    expect(state.sse).toEqual({ seq: 0, events: new Map(), clients: new Set() })
    expect(state.upgrade.status).toBe('up_to_date')
    expect(state.fixtures.tasks).toHaveLength(4)
  })

  it('mints incrementing ids with the requested prefix', () => {
    const state = createState()
    expect(nextId(state, 'task')).toBe('task-101')
    expect(nextId(state, 'task')).toBe('task-102')
    expect(state.counter).toBe(102)
  })

  it('resets every key in place so callers holding the object see the new world', () => {
    const state = createState()
    state.fixtures.tasks.push({ id: 'task-x' })
    state.counter = 999
    state.requests.push({ method: 'GET' })
    state.modelKeys.set('resource-x', 'sk-old')
    const returned = resetState(state)
    expect(returned).toBe(state)
    expect(state.counter).toBe(100)
    expect(state.requests).toEqual([])
    expect(state.modelKeys.size).toBe(0)
    expect(state.fixtures.tasks).toHaveLength(4)
  })

  it('records method, path, query and status without bodies or cookies', () => {
    const state = createState()
    const entry = recordRequest(state, { method: 'POST', url: '/api/tasks?limit=5' }, 201, { extra: 'kept' })
    expect(entry).toMatchObject({ method: 'POST', path: '/api/tasks', query: '?limit=5', status: 201, extra: 'kept' })
    expect(entry).not.toHaveProperty('body')
    expect(entry).not.toHaveProperty('cookie')
    expect(Number.isNaN(Date.parse(entry.at))).toBe(false)
    expect(state.requests).toHaveLength(1)
  })

  it('defaults the method to GET and the path to / when the request carries neither', () => {
    const state = createState()
    const entry = recordRequest(state, {}, 200)
    expect(entry.method).toBe('GET')
    expect(entry.path).toBe('/')
    expect(entry.query).toBe('')
  })

  it('keeps the request log bounded at 5000 entries', () => {
    const state = createState()
    for (let i = 0; i < 5001; i += 1) recordRequest(state, { method: 'GET', url: `/r/${i}` }, 200)
    expect(state.requests).toHaveLength(5000)
    expect(state.requests[0].path).toBe('/r/1')
    expect(state.requests.at(-1).path).toBe('/r/5000')
  })
})

describe('fault scenarios', () => {
  it('deletes the override when the mode is ok', () => {
    const state = createState()
    setScenario(state, '/api/tasks', 'server_error')
    expect(state.scenarios.size).toBe(1)
    setScenario(state, '/api/tasks', 'ok')
    expect(state.scenarios.size).toBe(0)
  })

  it('rejects an unknown mode instead of silently doing nothing', () => {
    const state = createState()
    expect(() => setScenario(state, '/api/tasks', 'explode')).toThrow('unknown scenario mode: explode')
  })

  it('copies the preset and only overrides values the caller supplied', () => {
    const state = createState()
    setScenario(state, '/api/tasks', 'unavailable')
    expect(state.scenarios.get('/api/tasks')).toEqual(FAILURE_MODES.unavailable)

    setScenario(state, '/api/tasks', 'timeout', { delayMs: 25 })
    expect(state.scenarios.get('/api/tasks')).toEqual({ kind: 'delay', delayMs: 25 })

    setScenario(state, '/api/tasks', 'unavailable', { status: 599, code: 'custom_code' })
    expect(state.scenarios.get('/api/tasks')).toEqual({ kind: 'fail', status: 599, code: 'custom_code' })
  })

  it('matches an exact path, a "METHOD path" key or a trailing-star prefix', () => {
    const state = createState()
    setScenario(state, '/api/tasks', 'empty')
    expect(resolveScenario(state, '/api/tasks', 'GET')).toEqual({ kind: 'empty' })
    expect(resolveScenario(state, '/api/threads', 'GET')).toBeNull()

    setScenario(state, 'POST /api/threads', 'drop')
    expect(resolveScenario(state, '/api/threads', 'POST')).toEqual({ kind: 'drop' })
    expect(resolveScenario(state, '/api/threads', 'GET')).toBeNull()

    setScenario(state, '/api/sandboxes/*', 'server_error')
    expect(resolveScenario(state, '/api/sandboxes/stats', 'GET')).toEqual(FAILURE_MODES.server_error)
    expect(resolveScenario(state, '/api/sandbox-nodes', 'GET')).toBeNull()
  })

  it('clears every override and hands back a copy of the log', () => {
    const state = createState()
    setScenario(state, '/api/tasks', 'empty')
    resetScenarios(state)
    expect(state.scenarios.size).toBe(0)

    recordRequest(state, { method: 'GET', url: '/api/tasks' }, 200)
    const copy = recordedRequests(state)
    copy.push({ method: 'GET', url: '/injected' })
    expect(state.requests).toHaveLength(1)
  })

  it('publishes an SSE event from the control plane payload', () => {
    const state = createState()
    const withEvent = pushSseEvent(state, 'router', { event: 'router_event', data: { kind: 'trigger' } })
    expect(withEvent).toMatchObject({ event: 'router_event', data: { kind: 'trigger' } })

    const bare = pushSseEvent(state, 'router', { kind: 'pass' })
    expect(bare.event).toBe('message')
    expect(bare.data).toEqual({ kind: 'pass' })
  })
})

describe('stub SSE channels', () => {
  it('writes headers, the connected comment and only frames after `since`', () => {
    const state = createState()
    pushEvent(state, 'router', 'router_event', { seq: 1 })
    pushEvent(state, 'router', 'router_event', { seq: 2 })

    const res = fakeRes()
    const client = openSse(state, 'router', fakeReq(), res, 1)
    expect(res.writeHead).toHaveBeenCalledWith(200, expect.objectContaining({
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
    }))
    const body = res.writes.join('')
    expect(body).toContain(': connected\n\n')
    expect(body).not.toContain('id: 1')
    expect(body).toContain('id: 2')
    expect(body).toContain('event: router_event')
    expect(state.sse.clients.size).toBe(1)
    closeClient(state, client)
    expect(state.sse.clients.size).toBe(0)
  })

  it('defaults the event name to message and keeps the channel history per channel', () => {
    const state = createState()
    const item = pushEvent(state, 'thread:1', undefined, { ID: 'm-1' })
    expect(item.event).toBe('message')

    const res = fakeRes()
    const client = openSse(state, 'thread:1', fakeReq(), res, 0, 'message')
    expect(res.writes.join('')).toContain('data: {"ID":"m-1"}')
    expect(res.writes.join('')).not.toContain('event: message')
    closeClient(state, client)
  })

  it('drops a client when its socket closes, and tolerates closing twice', () => {
    const state = createState()
    const req = fakeReq()
    const res = fakeRes()
    const client = openSse(state, 'router', req, res)
    expect(state.sse.clients.size).toBe(1)
    res.emit('close')
    expect(state.sse.clients.size).toBe(0)
    closeClient(state, client)
    expect(client.closed).toBe(true)
  })

  it('closes a client whose write throws and keeps pushing to the rest', () => {
    const state = createState()
    const good = fakeRes()
    const bad = fakeRes()
    let writes = 0
    bad.write = vi.fn((chunk) => {
      writes += 1
      if (writes > 1) throw new Error('socket gone')
      bad.writes.push(String(chunk))
      return true
    })
    const first = openSse(state, 'router', fakeReq(), good)
    const second = openSse(state, 'router', fakeReq(), bad)

    pushEvent(state, 'router', 'router_event', { seq: 1 })
    expect(state.sse.clients.has(second)).toBe(false)
    expect(state.sse.clients.has(first)).toBe(true)
    expect(good.writes.join('')).toContain('event: router_event')

    closeAllSse(state)
    expect(state.sse.clients.size).toBe(0)
    expect(good.end).toHaveBeenCalled()
  })

  it('sends a keep-alive on a real timer and closes the stream when that write fails', async () => {
    vi.useFakeTimers()
    const state = createState()
    const res = fakeRes()
    const client = openSse(state, 'router', fakeReq(), res)
    vi.advanceTimersByTime(15_000)
    expect(res.writes.join('')).toContain(': keep-alive\n\n')

    const broken = fakeRes()
    let writes = 0
    broken.write = vi.fn((chunk) => {
      writes += 1
      if (writes > 1) throw new Error('closed')
      broken.writes.push(String(chunk))
      return true
    })
    const second = openSse(state, 'router', fakeReq(), broken)
    vi.advanceTimersByTime(15_000)
    expect(state.sse.clients.has(second)).toBe(false)
    closeClient(state, client)
  })

  it('ignores a frame pushed to a channel nobody subscribed to', () => {
    const state = createState()
    const res = fakeRes()
    const client = openSse(state, 'router', fakeReq(), res)
    const before = res.writes.length
    pushEvent(state, 'thread:9', 'message', { ID: 'm-9' })
    expect(res.writes).toHaveLength(before)
    expect(state.sse.events.get('thread:9')).toHaveLength(1)
    closeClient(state, client)
  })

  it('survives a stream that is already gone when it tries to end it', () => {
    const state = createState()
    const res = fakeRes()
    res.end = vi.fn(() => { throw new Error('already closed') })
    openSse(state, 'router', fakeReq(), res)
    expect(() => closeAllSse(state)).not.toThrow()
    expect(state.sse.clients.size).toBe(0)
  })
})

describe('error contract', () => {
  it('pins the three refusals the abilities screen tells apart', () => {
    expect(ERROR_CONTRACT.invalidKind).toMatchObject({ status: 400, code: 'invalid_kind' })
    expect(ERROR_CONTRACT.notFound).toMatchObject({ status: 404, code: 'not_found' })
    expect(ERROR_CONTRACT.duplicate).toMatchObject({ status: 400, code: 'resource_already_exists' })
    expect(ERROR_CONTRACT.invalidKindConfig).toMatchObject({ status: 400, code: 'invalid_kind_config' })
    expect(ERROR_CONTRACT.invalidEntry).toMatchObject({ status: 400, code: 'invalid_entry' })
  })
})
