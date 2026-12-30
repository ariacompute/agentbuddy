// The missing "client ↔ server" guard: published agenthub v1.28.0 decodes its
// JSON write bodies with `httputil.Decode` (`DisallowUnknownFields`), so one
// extra top-level key turns a legitimate user action into 400 `bad_request`.
// The stub and the probe table only check "stub ↔ server"; this table checks
// what the workbench actually sends against the published Go structs.
//
// Sources in agenthub v1.28.0:
//   internal/handlers/api_auth.go, api.go, channels.go, computers.go,
//   connectors.go, router.go, sandboxes.go, schedules.go, threads.go,
//   internal/registry/registry.go (Entry), internal/a2a/methods.go + types.go.
// Keys are the `json:` tags of the decoded struct, not the response struct.

export const SERVER_WRITE_FIELDS = {
  'POST /api/auth/register': ['email', 'password', 'name'],
  'POST /api/auth/login': ['email', 'password'],
  'POST /api/tasks/{id}/resume': ['id', 'taskId', 'message', 'metadata'],
  'POST /api/threads': ['title', 'participants'],
  'POST /api/threads/{id}/messages': ['body', 'mentions'],
  'POST /api/computers': ['agentId', 'kind', 'sessionRef', 'status', 'lastAction', 'provider', 'scope'],
  'POST /api/sandboxes/{id}/exec': ['command', 'args', 'stdin', 'dir', 'env', 'timeoutMs'],
  'POST /api/schedules': ['goal', 'trigger', 'cronExpr', 'enabled'],
  'PUT /api/schedules/{id}': ['goal', 'trigger', 'cronExpr', 'enabled'],
  'POST /api/router/tickets/{id}/handback': ['triggerId', 'reason'],
  'PUT /api/router/policies/{source}': ['mode', 'allow', 'keywords', 'quietStart', 'quietEnd', 'resource'],
  'POST /api/resources': [
    'id', 'kind', 'name', 'description', 'endpoint', 'version', 'repository', 'tags',
    'capabilities', 'transport', 'auth_schemes', 'env', 'health', 'metadata', 'namespace',
    'status', 'visibility', 'display_name', 'source_id', 'kind_config', 'persona',
    'createdAt', 'updatedAt',
  ],
  'PUT /api/resources/{id}': [
    'id', 'kind', 'name', 'description', 'endpoint', 'version', 'repository', 'tags',
    'capabilities', 'transport', 'auth_schemes', 'env', 'health', 'metadata', 'namespace',
    'status', 'visibility', 'display_name', 'source_id', 'kind_config', 'persona',
    'createdAt', 'updatedAt',
  ],
  'POST /api/resources/batch': ['ids'],
  'POST /api/channels': ['kind', 'name', 'enabled', 'config', 'signingKeyEnv', 'threadId'],
  'PUT /api/channels/{id}': ['kind', 'name', 'enabled', 'config', 'signingKeyEnv', 'threadId'],
  'PUT /api/connectors/{id}/policy': ['policy'],
  'POST /api/connectors/{id}/actions': ['action', 'args'],
}

/** Nested struct fields for the resume envelope (v1.28.0 TaskResumeParams). */
export const RESUME_NESTED_FIELDS = {
  message: ['kind', 'role', 'parts', 'messageId', 'taskId', 'contextId', 'sessionId', 'metadata'],
  part: ['type', 'text', 'file', 'data', 'metadata'],
  file: ['name', 'mimeType', 'bytes', 'uri'],
}

/** Concrete path -> the key used in SERVER_WRITE_FIELDS, or null if unmatched. */
export function writeContractKey(method, path) {
  const clean = path.split('?')[0]
  for (const key of Object.keys(SERVER_WRITE_FIELDS)) {
    const [m, pattern] = key.split(' ')
    if (m !== method) continue
    const re = new RegExp(`^${pattern.replace(/\{[^}]+\}/g, '[^/]+')}$`)
    if (re.test(clean)) return key
  }
  return null
}

/** Top-level JSON keys absent from the server's decoded struct. */
export function unknownFields(payload, fields) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return ['<non-object>']
  return Object.keys(payload).filter((key) => !fields.includes(key))
}
