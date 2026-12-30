// The "client ↔ server" guard that the stub and the probe table cannot provide:
// agenthub v1.28.0 decodes JSON writes with `DisallowUnknownFields`, so a key
// the client invents is a 400 `bad_request` even when the stub and the route
// probes are green. Released v1.15.0/v1.16.0 shipped `{ answer }` on resume and
// failed silently for every user with an input-required task.
//
// Each case below calls a real api.js wrapper against a capturing `fetch` and
// checks its JSON body against the published server's decoded struct fields
// (desktop/e2e/contract/client-payload-contract.mjs). Adding a write endpoint
// without adding its contract entry fails the "covers every contract entry"
// assertion; changing an existing payload to an unknown key fails the field
// check. To keep the contract honest, the negative case pins the old `{ answer }`
// envelope as rejected.
import { readFileSync } from 'node:fs'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import * as api from '../src/lib/api.js'
import {
  RESUME_NESTED_FIELDS, SERVER_WRITE_FIELDS, unknownFields, writeContractKey,
} from '../../desktop/e2e/contract/client-payload-contract.mjs'

const originalFetch = globalThis.fetch
const captured = []

beforeEach(() => {
  captured.length = 0
  globalThis.fetch = async (url, options = {}) => {
    captured.push({
      url: String(url),
      method: options.method || 'GET',
      body: options.body ? JSON.parse(options.body) : undefined,
    })
    return { ok: true, status: 200, text: async () => '{}' }
  }
})

afterEach(() => {
  globalThis.fetch = originalFetch
})

// Every `post` / `put` / `patch` call with a literal path in api.js, with its
// method, path and whether a second (body) argument was passed.
const WRITE_CALL = /\b(post|put|patch)\(\s*(?:"([^"]+)"|'([^']+)'|`([^`]+)`)\s*(,|\))/g

function apiWriteCalls() {
  const source = readFileSync(new URL('../src/lib/api.js', import.meta.url), 'utf8')
  const writes = []
  for (const match of source.matchAll(WRITE_CALL)) {
    const [, verb, dq, sq, tpl, next] = match
    const path = dq ?? sq ?? tpl
    // `/__shell/*` is the local loopback proxy, not agenthub; bodyless POSTs
    // have no JSON payload to validate against a server struct.
    if (next !== ',' || path.startsWith('/__shell/')) continue
    writes.push({ method: verb.toUpperCase(), path })
  }
  return writes
}

const FILE_PART = { type: 'file', file: { name: 'note.txt', mimeType: 'text/plain', uri: '/api/files/f1/content' } }
const RESOURCE = { id: 'r1', kind: 'skill', name: 'r1', display_name: 'Shown Skill' }

/** Every JSON write wrapper in api.js, with sample arguments that exercise its payload. */
const CASES = [
  ['register', () => api.register('a@b.test', 'secret', 'Ada')],
  ['login', () => api.login('a@b.test', 'secret')],
  ['resumeTask (text + attachment)', () => api.resumeTask('task-1', 'approved', [FILE_PART])],
  ['createThread', () => api.createThread('Hello')],
  ['postThreadMessage', () => api.postThreadMessage('thread-1', 'hi', ['agent-1'])],
  ['createComputer', () => api.createComputer('shell', 'agent-1')],
  ['execSandbox', () => api.execSandbox('sandbox-1', { command: 'echo', args: ['ok'] })],
  ['createSchedule', () => api.createSchedule('goal', '0 * * * *', true)],
  ['updateSchedule', () => api.updateSchedule('schedule-1', { goal: 'new', enabled: false })],
  ['handbackRouterTrigger', () => api.handbackRouterTrigger('ticket-1', 'trigger-1', 'retry')],
  ['saveRouterPolicy', () => api.saveRouterPolicy('manual', { mode: 'auto', keywords: ['refund'] })],
  ['createResource', () => api.createResource(RESOURCE)],
  ['updateResource', () => api.updateResource('r1', RESOURCE)],
  ['batchGetResources', () => api.batchGetResources(['r1', 'r2'])],
  ['createChannel', () => api.createChannel({ name: 'Ops', kind: 'slack', enabled: true })],
  ['updateChannel', () => api.updateChannel('channel-1', { name: 'Ops', enabled: false })],
  ['setConnectorPolicy', () => api.setConnectorPolicy('connector-1', 'auto')],
  ['runConnectorAction', () => api.runConnectorAction('connector-1', 'invoke', { q: 'x' })],
]

describe('client payload ↔ published agenthub struct contract', () => {
  it('sends only fields the published server decodes for every JSON write', async () => {
    const exercised = new Set()
    for (const [label, call] of CASES) {
      captured.length = 0
      await call()
      expect(captured, `${label} must make exactly one request`).toHaveLength(1)
      const { url, method, body } = captured[0]
      const key = writeContractKey(method, url)
      expect(key, `${label}: ${method} ${url} has no published struct contract`).toBeTruthy()
      exercised.add(key)
      expect(unknownFields(body, SERVER_WRITE_FIELDS[key]), `${label} top-level keys`).toEqual([])
    }
    expect([...exercised].sort()).toEqual(Object.keys(SERVER_WRITE_FIELDS).sort())
  })

  it('sends the TaskResumeParams envelope, never the released `{ answer }` key', async () => {
    await api.resumeTask('task-2', 'approved', [FILE_PART])
    const [call] = captured
    expect(call.method).toBe('POST')
    expect(call.url).toBe('/api/tasks/task-2/resume')
    expect(call.body).toEqual({
      message: {
        role: 'user',
        parts: [{ type: 'text', text: 'approved' }, FILE_PART],
      },
    })
    expect(call.body.answer).toBeUndefined()
    expect(unknownFields(call.body.message, RESUME_NESTED_FIELDS.message)).toEqual([])
    for (const part of call.body.message.parts) {
      expect(unknownFields(part, RESUME_NESTED_FIELDS.part)).toEqual([])
      if (part.file) expect(unknownFields(part.file, RESUME_NESTED_FIELDS.file)).toEqual([])
    }
  })

  it('registers a contract entry for every JSON write wrapper in api.js', () => {
    // The reverse direction of "every contract entry is exercised": without it,
    // adding a new JSON-body write wrapper while forgetting SERVER_WRITE_FIELDS
    // leaves the guard green — the exact hole that let `{ answer }` ship.
    const writes = apiWriteCalls()
    expect(writes.length).toBeGreaterThan(0)
    const covered = new Set()
    for (const { method, path } of writes) {
      const key = writeContractKey(method, path)
      expect(key, `${method} ${path} has no published struct contract`).toBeTruthy()
      covered.add(key)
    }
    expect([...covered].sort()).toEqual(Object.keys(SERVER_WRITE_FIELDS).sort())
  })

  it('rejects the legacy `{ answer }` payload in the contract checker', () => {
    // The guard must actually be able to turn red: feeding it the released
    // v1.15.0/v1.16.0 payload yields `answer` as an unknown field.
    expect(unknownFields({ answer: 'approved' }, SERVER_WRITE_FIELDS['POST /api/tasks/{id}/resume']))
      .toEqual(['answer'])
  })
})
