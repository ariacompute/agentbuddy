// At least one request per route the stub answers, so "the stub stands in for
// agenthub" is something a test walks through rather than a claim in a comment.
// A route may have extra probes for a refusal shape (e.g. the legacy resume
// envelope); `probesByRoute()` only requires every route to be hit at least once.
//
// Routing is matched, not keyed: every probe names a method and a concrete
// path, and `probesByRoute()` resolves it against `routes.mjs`'s own patterns.
// A route with no probe, a probe that matches nothing, and a probe that fits
// two patterns are therefore all visible without hand-copying regex sources —
// editing a pattern only has to keep the paths it still accepts.
//
// `expect.keys` is the envelope the screen destructures (`{ tasks }`);
// `expect.array` is a bare list, which is what agenthub returns for channels,
// schedules and deliveries; `expect.code` pins the machine code of a refusal.
// `stream` marks the four SSE endpoints, which are read for their headers and
// one frame instead of a JSON body. `form` builds a multipart body: the two
// upload routes are only reachable that way.

export const ROUTE_PROBES = [
  // ---- Health / discovery / A2A ------------------------------------------
  { method: 'GET', path: '/healthz', expect: { status: 200, keys: ['status', 'auth', 'version', 'commit', 'buildNote', 'agentVersion', 'dshVersion', 'updatedAt', 'stale', 'mixed', 'runtimeVersions', 'protocolVersion', 'env', 'mode', 'resources', 'health', 'tasks', 'methods', 'legacyMethods', 'pushEnabled', 'database'] } },
  { method: 'GET', path: '/.well-known/agent.json', expect: { status: 200, keys: ['protocolVersion'] } },
  { method: 'POST', path: '/a2a', body: {}, expect: { status: 200, keys: ['jsonrpc', 'result'] } },

  // ---- Auth ---------------------------------------------------------------
  { method: 'GET', path: '/api/auth/config', expect: { status: 200, keys: ['oauth', 'registrationOpen'] } },
  // Signed out is a legitimate answer, and it is `null` rather than `{}`: the
  // login guard keys on it.
  { method: 'GET', path: '/api/auth/me', expect: { status: 200, null: true } },
  { method: 'POST', path: '/api/auth/register', body: { email: 'probe@example.test', password: 'probe-pass', name: 'Probe' }, expect: { status: 200, keys: ['ok'] } },
  { method: 'POST', path: '/api/auth/login', body: { email: 'e2e@example.test', password: 'agentbuddy-e2e' }, expect: { status: 200, keys: ['ok'] } },
  { method: 'POST', path: '/api/auth/logout', body: {}, expect: { status: 200, keys: ['ok'] } },

  // ---- Workspace / threads ------------------------------------------------
  { method: 'GET', path: '/api/workspace', expect: { status: 200, keys: ['agents', 'activity'] } },
  { method: 'GET', path: '/api/threads', expect: { status: 200, keys: ['threads'] } },
  { method: 'POST', path: '/api/threads', body: { title: 'Probe thread' }, expect: { status: 200, keys: ['ID', 'Title'] } },
  { method: 'GET', path: '/api/threads/thread-1/events', stream: true },
  { method: 'POST', path: '/api/threads/thread-1/audio', form: { field: 'audio', name: 'voice.webm', bytes: 64 }, expect: { status: 200, keys: ['ok', 'message'] } },
  { method: 'DELETE', path: '/api/threads/thread-1/messages', expect: { status: 204 } },
  { method: 'POST', path: '/api/threads/thread-1/messages', body: { body: 'probe', mentions: ['agent-1'] }, expect: { status: 200, keys: ['message', 'delegated', 'routed'] } },
  { method: 'GET', path: '/api/threads/thread-1', expect: { status: 200, keys: ['thread', 'messages'] } },
  { method: 'DELETE', path: '/api/threads/thread-2', expect: { status: 204 } },

  // ---- Tasks --------------------------------------------------------------
  { method: 'GET', path: '/api/tasks', expect: { status: 200, keys: ['tasks'] } },
  { method: 'DELETE', path: '/api/tasks', expect: { status: 200, keys: ['deleted', 'kept'] } },
  { method: 'GET', path: '/api/tasks/task-1/events', stream: true },
  { method: 'POST', path: '/api/tasks/task-1/cancel', body: {}, expect: { status: 200, keys: ['ok'] } },
  { method: 'POST', path: '/api/tasks/task-2/resume', body: { message: { role: 'user', parts: [{ type: 'text', text: 'approved' }] } }, expect: { status: 200, keys: ['id', 'status'] } },
  // The released v1.15.0/v1.16.0 client sent `{ answer }`; agenthub's strict
  // decoder refuses it with 400. Pin the refusal so the stub cannot regress to
  // accepting the old envelope while the live contract stays green.
  { method: 'POST', path: '/api/tasks/task-2/resume', body: { answer: 'approved' }, expect: { status: 400, code: 'bad_request' } },
  { method: 'GET', path: '/api/tasks/task-1', expect: { status: 200, keys: ['id', 'status', 'spans'] } },
  { method: 'GET', path: '/api/tasks/task-1/spans', expect: { status: 200, keys: ['spans'] } },

  // ---- Computers ----------------------------------------------------------
  { method: 'GET', path: '/api/computers', expect: { status: 200, keys: ['computers'] } },
  { method: 'POST', path: '/api/computers', body: { kind: 'shell', agentId: 'agent-1' }, expect: { status: 200, keys: ['id'] } },
  { method: 'GET', path: '/api/computers/computer-1', expect: { status: 200, keys: ['id', 'kind', 'status'] } },
  { method: 'DELETE', path: '/api/computers/computer-1', expect: { status: 200, keys: ['ok'] } },

  // ---- Sandboxes ----------------------------------------------------------
  { method: 'GET', path: '/api/sandboxes/stats', expect: { status: 200, keys: ['activeLeases', 'onlineNodes'] } },
  { method: 'GET', path: '/api/sandboxes/events', stream: true },
  { method: 'GET', path: '/api/sandboxes', expect: { status: 200, keys: ['leases', 'default'] } },
  { method: 'GET', path: '/api/sandboxes/sandbox-1', expect: { status: 200, keys: ['lease', 'execs'] } },
  { method: 'POST', path: '/api/sandboxes/sandbox-1/exec', body: { command: 'git', args: ['status'] }, expect: { status: 200, keys: ['exitCode', 'stdout', 'truncated'] } },
  { method: 'POST', path: '/api/sandboxes/sandbox-1/renew', body: {}, expect: { status: 200, keys: ['ok'] } },
  { method: 'DELETE', path: '/api/sandboxes/sandbox-1', expect: { status: 204 } },
  { method: 'GET', path: '/api/sandbox-providers', expect: { status: 200, keys: ['groups', 'default'] } },
  { method: 'POST', path: '/api/sandbox-providers/refresh', body: {}, expect: { status: 200, keys: ['groups', 'default'] } },
  { method: 'GET', path: '/api/sandbox-nodes', expect: { status: 200, keys: ['nodes'] } },

  // ---- Schedules ----------------------------------------------------------
  { method: 'GET', path: '/api/schedules', expect: { status: 200, array: true } },
  { method: 'POST', path: '/api/schedules', body: { goal: 'Probe goal' }, expect: { status: 200, keys: ['id'] } },
  { method: 'PUT', path: '/api/schedules/schedule-1', body: { goal: 'Renamed', enabled: false }, expect: { status: 200, keys: ['id', 'goal', 'enabled'] } },
  { method: 'DELETE', path: '/api/schedules/schedule-1', expect: { status: 204 } },
  { method: 'POST', path: '/api/schedules/schedule-1/run', body: {}, expect: { status: 200, keys: ['kicked'] } },

  // ---- Router / scheduler -------------------------------------------------
  { method: 'GET', path: '/api/router/stats', expect: { status: 200, keys: ['pending', 'passes'] } },
  { method: 'GET', path: '/api/router/events', stream: true },
  { method: 'GET', path: '/api/router/triggers', expect: { status: 200, keys: ['triggers'] } },
  { method: 'GET', path: '/api/router/triggers/trigger-1', expect: { status: 200, keys: ['id', 'source', 'at'] } },
  { method: 'GET', path: '/api/router/tickets', expect: { status: 200, keys: ['tickets'] } },
  { method: 'GET', path: '/api/router/tickets/ticket-1', expect: { status: 200, keys: ['id', 'state'] } },
  { method: 'POST', path: '/api/router/tickets/ticket-1/cancel', body: {}, expect: { status: 200, keys: ['ok'] } },
  { method: 'POST', path: '/api/router/tickets/ticket-1/handback', body: {}, expect: { status: 200, keys: ['ok'] } },
  { method: 'DELETE', path: '/api/router/threads/thread-1/subscription', expect: { status: 200, keys: ['ok'] } },
  { method: 'GET', path: '/api/router/policies', expect: { status: 200, keys: ['policies'] } },
  { method: 'PUT', path: '/api/router/policies/slack', body: { mode: 'auto' }, expect: { status: 200, keys: ['source', 'mode'] } },
  { method: 'POST', path: '/api/router/passes', body: {}, expect: { status: 200, keys: ['kicked'] } },

  // ---- Knowledge / resources ---------------------------------------------
  { method: 'GET', path: '/api/knowledge', expect: { status: 200, keys: ['chunks', 'total', 'limit', 'offset'] } },
  { method: 'GET', path: '/api/resources', expect: { status: 200, keys: ['resources'] } },
  { method: 'POST', path: '/api/resources', body: { id: 'probe-resource', name: 'probe', kind: 'skill' }, expect: { status: 200, keys: ['id'] } },
  { method: 'POST', path: '/api/resources/batch', body: { ids: ['resource-1', 'resource-missing'] }, expect: { status: 200, keys: ['resources', 'missing'] } },
  { method: 'GET', path: '/api/resources/resource-1', expect: { status: 200, keys: ['id', 'kind', 'status'] } },
  { method: 'GET', path: '/api/resources/resource-2/manual', expect: { status: 200, keys: ['resource_id', 'name', 'version', 'title', 'content', 'bytes', 'sha256'] } },
  { method: 'PUT', path: '/api/resources/resource-1', body: { name: 'planner', kind: 'agent', status: 'approved' }, expect: { status: 200, keys: ['id', 'name', 'status'] } },
  { method: 'GET', path: '/api/resources/resource-1/distribution', expect: { status: 200, keys: ['agent_id', 'mcp', 'skills', 'unresolved'] } },
  { method: 'POST', path: '/api/resources/resource-1/distribution', body: {}, expect: { status: 200, keys: ['id'] } },

  // ---- Channels -----------------------------------------------------------
  // The published agenthub contract is the source of truth here: the stub is
  // made to satisfy these probes, never the other way around. Create is 201
  // with the whole record, delete is 204 with no body, and every owner-scoped
  // route refuses an unknown id with 404 `channel_not_found`.
  { method: 'GET', path: '/api/channels', expect: { status: 200, array: true } },
  { method: 'POST', path: '/api/channels', body: { name: 'Probe channel', kind: 'slack' }, expect: { status: 201, keys: ['id', 'kind', 'name', 'enabled', 'config', 'signingKeyEnv', 'threadId', 'ownerId'] } },
  { method: 'GET', path: '/api/channels/channel-1', expect: { status: 200, keys: ['id', 'kind', 'name', 'enabled', 'config', 'signingKeyEnv', 'threadId', 'ownerId'] } },
  { method: 'PUT', path: '/api/channels/channel-1', body: { name: 'Renamed', enabled: false }, expect: { status: 200, keys: ['id', 'kind', 'name', 'enabled', 'config', 'signingKeyEnv', 'threadId', 'ownerId'] } },
  { method: 'DELETE', path: '/api/channels/channel-1', expect: { status: 204 } },
  { method: 'GET', path: '/api/channels/channel-1/deliveries', expect: { status: 200, array: true } },
  { method: 'POST', path: '/api/channels/channel-1/deliveries/delivery-1/retry', body: {}, expect: { status: 200, keys: ['ok', 'id'] } },
  { method: 'POST', path: '/api/channels/channel-1/webhook', body: { text: 'probe' }, expect: { status: 200, keys: ['ok', 'deduplicated'] } },
  { method: 'GET', path: '/api/channels/channel-missing', expect: { status: 404, code: 'channel_not_found' } },
  { method: 'PUT', path: '/api/channels/channel-missing', body: { name: 'x' }, expect: { status: 404, code: 'channel_not_found' } },
  { method: 'DELETE', path: '/api/channels/channel-missing', expect: { status: 404, code: 'channel_not_found' } },
  { method: 'GET', path: '/api/channels/channel-missing/deliveries', expect: { status: 404, code: 'channel_not_found' } },

  // ---- Connectors ---------------------------------------------------------
  { method: 'GET', path: '/api/connectors', expect: { status: 200, keys: ['connectors'] } },
  { method: 'GET', path: '/api/connectors/approvals', expect: { status: 200, array: true } },
  { method: 'POST', path: '/api/connectors/approvals/approval-1/approve', body: {}, expect: { status: 200, keys: ['id'] } },
  { method: 'POST', path: '/api/connectors/approvals/approval-1/reject', body: {}, expect: { status: 200, keys: ['id'] } },
  { method: 'GET', path: '/api/connectors/connector-1/actions', expect: { status: 200, keys: ['policy', 'actions'] } },
  { method: 'POST', path: '/api/connectors/connector-1/actions', body: { action: 'create_issue' }, expect: { status: 200, keys: ['parked'] } },
  { method: 'PUT', path: '/api/connectors/connector-1/policy', body: { policy: 'auto' }, expect: { status: 200, keys: ['ok'] } },

  // ---- Shared files -------------------------------------------------------
  { method: 'GET', path: '/api/files', expect: { status: 200, keys: ['files', 'maxBytes', 'backend'] } },
  { method: 'POST', path: '/api/files', form: { field: 'file', name: 'probe.txt', bytes: 16 }, expect: { status: 200, keys: ['id', 'name', 'sha256'] } },
  { method: 'GET', path: '/api/files/file-1/content', expect: { status: 200 } },
  { method: 'DELETE', path: '/api/files/file-1', expect: { status: 204 } },
]

/**
 * Resolves every probe against the stub's own route table.
 *
 * Matching is first-match-wins, exactly as `route()` dispatches: `/api/sandboxes/stats`
 * also fits `GET /api/sandboxes/{id}`, and the table's order is what keeps the
 * two apart. That ordering is load-bearing, so a route that lost it shows up as
 * `missing` (every probe for it landed on the earlier pattern) rather than as a
 * silently wrong answer.
 *
 * Returns the route keys nobody probes (`missing`) and probes that no route
 * accepts (`stale`) — the two ways the table and the server can drift apart.
 */
export function probesByRoute(routeKeys, probes = ROUTE_PROBES) {
  const routes = routeKeys.map((key) => {
    const at = key.indexOf(' ')
    return { key, method: key.slice(0, at), pattern: new RegExp(key.slice(at + 1)) }
  })
  const hits = new Map(routes.map(({ key }) => [key, 0]))
  const stale = []
  for (const probe of probes) {
    const matched = routes.find((r) => r.method === probe.method && r.pattern.test(probe.path))
    if (!matched) stale.push(`${probe.method} ${probe.path}`)
    else hits.set(matched.key, hits.get(matched.key) + 1)
  }
  return { missing: [...hits].filter(([, count]) => count === 0).map(([key]) => key), stale }
}
