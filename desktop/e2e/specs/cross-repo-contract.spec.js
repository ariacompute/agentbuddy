// The cross-repo half of the contract: the same refusals are asserted against
// the deterministic stub and a real agenthub. A stub is only useful if it
// answers like the server it stands in for, and this file is the executable
// version of that sentence.
//
// It deliberately needs no WebView, no tauri-driver and no built desktop binary:
// `E2E_CONTRACT_ONLY=1` leaves `info.skipped` true, but `info.serverUrl` and the
// credentials are still published, so CI can run this group against a server it
// started in the same job.
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { e2eContext } from '../harness/context.mjs'
import { readE2eConfig } from '../harness/config.mjs'
import { ERROR_CONTRACT } from '../contract/error-contract.mjs'
import { RESOURCE_SEARCH_CONTRACT, resourceIds } from '../contract/resource-search-contract.mjs'

const { info } = e2eContext()
const cfg = readE2eConfig()
const base = info.serverUrl.replace(/\/$/, '')

let cookie = ''
let skillId = ''
let displayNameId = ''
let displayNameQuery = ''
let capabilityQuery = ''
const extraIds = []

async function call(path, { method = 'GET', body } = {}) {
  const headers = cookie ? { Cookie: cookie } : {}
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  const res = await fetch(`${base}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(15_000),
  })
  const text = await res.text()
  let parsed = null
  try { parsed = text ? JSON.parse(text) : null } catch { parsed = text }
  return { status: res.status, body: parsed, setCookie: res.headers.get('set-cookie') }
}

const distribution = (method, id) => call(`/api/resources/${id}/distribution`, {
  method,
  body: method === 'POST' ? {} : undefined,
})

describe.skipIf(!base)('agenthub error contract (stub and live)', () => {
  beforeAll(async () => {
    expect(base, 'a server URL is required: E2E_SERVER_URL (live) or the stub URL').toBeTruthy()
    expect(cfg.credentials.email, 'live runs need E2E_LIVE_EMAIL').toBeTruthy()
    expect(cfg.credentials.password, 'live runs need E2E_LIVE_PASSWORD').toBeTruthy()

    const login = await call('/api/auth/login', {
      method: 'POST',
      body: { email: cfg.credentials.email, password: cfg.credentials.password },
    })
    expect(login.status, `sign in as ${cfg.credentials.email}`).toBe(200)
    expect(login.setCookie, 'a successful login must set a session cookie').toBeTruthy()
    cookie = login.setCookie.split(';')[0]

    // A unique id makes a re-run against the same database harmless; the row is
    // deleted in afterAll (stub mode resets its fixtures instead).
    const id = `e2e-contract-skill-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
    const created = await call('/api/resources', {
      method: 'POST',
      body: {
        id,
        kind: 'skill',
        name: id,
        version: '1.0.0',
        health: 'healthy',
        status: 'approved',
        visibility: 'public',
        namespace: 'default',
      },
    })
    expect([200, 201], `create the temporary skill: ${JSON.stringify(created.body)}`).toContain(created.status)
    skillId = created.body?.id || id
    expect(skillId, 'the created skill must carry an id').toBeTruthy()

    // A resource whose display_name differs from its raw name by a space, and
    // whose capability appears nowhere else, is what makes `q` drift visible:
    // seeded catalogues usually have no display_name at all.
    const token = `e2e-dn-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
    const queries = RESOURCE_SEARCH_CONTRACT.live(token)
    displayNameQuery = queries.displayName
    capabilityQuery = queries.capability
    displayNameId = `e2e-contract-raw-${token}`
    const named = await call('/api/resources', {
      method: 'POST',
      body: {
        id: displayNameId,
        kind: 'skill',
        name: displayNameId,
        display_name: displayNameQuery,
        capabilities: [capabilityQuery],
        version: '1.0.0',
        health: 'healthy',
        status: 'approved',
        visibility: 'public',
        namespace: 'default',
      },
    })
    expect([200, 201], `create the display-name resource: ${JSON.stringify(named.body)}`).toContain(named.status)
    extraIds.push(displayNameId)
  })

  afterAll(async () => {
    // A test must not leave global state behind (M28/M48). Stub fixtures are
    // reset, a real database row is deleted; a failure here must not mask the
    // assertions above, so both paths are best-effort.
    if (info.backend === 'stub') {
      await fetch(`${base}/__e2e/reset`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
        signal: AbortSignal.timeout(5_000),
      }).catch(() => {})
      return
    }
    if (skillId) await call(`/api/resources/${skillId}`, { method: 'DELETE' }).catch(() => {})
    for (const id of extraIds) await call(`/api/resources/${id}`, { method: 'DELETE' }).catch(() => {})
  })

  it('searches display_name but not capabilities in GET /api/resources?q', async () => {
    // Published agenthub v1.28.0 includes `DisplayName` in `matches()`. The
    // stub shares this contract, so a server or stub that drops display_name
    // from its search fields fails here instead of drifting silently.
    const byDisplay = await call(`/api/resources?q=${encodeURIComponent(displayNameQuery)}`)
    expect(byDisplay.status).toBe(200)
    expect(resourceIds(byDisplay.body), `q="${displayNameQuery}"`).toContain(displayNameId)

    const byCapability = await call(`/api/resources?q=${encodeURIComponent(capabilityQuery)}`)
    expect(byCapability.status).toBe(200)
    expect(resourceIds(byCapability.body), `q="${capabilityQuery}"`).not.toContain(displayNameId)
  })

  it('refuses a non-agent target as invalid_kind on GET and POST', async () => {
    for (const method of ['GET', 'POST']) {
      const answer = await distribution(method, skillId)
      expect(answer.status, `${method} /distribution on a skill`).toBe(ERROR_CONTRACT.invalidKind.status)
      expect(answer.body?.code, `${method} /distribution code`).toBe(ERROR_CONTRACT.invalidKind.code)
    }
  })

  it('reports an unknown target as not_found, not invalid_kind', async () => {
    for (const method of ['GET', 'POST']) {
      const answer = await distribution(method, 'e2e-contract-does-not-exist')
      expect(answer.status, `${method} /distribution on an unknown id`).toBe(ERROR_CONTRACT.notFound.status)
      expect(answer.body?.code, `${method} /distribution code`).toBe(ERROR_CONTRACT.notFound.code)
    }
  })

  it('refuses a create that repeats an id as resource_already_exists', async () => {
    const again = await call('/api/resources', {
      method: 'POST',
      body: {
        id: skillId,
        kind: 'skill',
        name: skillId,
        version: '1.0.0',
        health: 'healthy',
        status: 'approved',
        visibility: 'public',
        namespace: 'default',
      },
    })
    // Nothing is created, so afterAll still has exactly one row to delete.
    expect(again.status, 'POST a duplicate id').toBe(ERROR_CONTRACT.duplicate.status)
    expect(again.body?.code, 'POST a duplicate id code').toBe(ERROR_CONTRACT.duplicate.code)
  })

  it('refuses contradictory model credentials as invalid_kind_config', async () => {
    const answer = await call('/api/resources', {
      method: 'POST',
      body: {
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
      },
    })
    // Refused before persistence, so no cleanup row is added.
    expect(answer.status, 'POST contradictory model credentials').toBe(ERROR_CONTRACT.invalidKindConfig.status)
    expect(answer.body?.code, 'invalid_kind_config code').toBe(ERROR_CONTRACT.invalidKindConfig.code)
  })

  it('refuses invalid model descriptors as invalid_kind_config', async () => {
    const openai = {
      provider_mode: 'openai_compatible',
      endpoint: 'https://model.test/v1',
      model_id: 'gpt',
    }
    const bad = [
      ['endpoint without a scheme', { ...openai, endpoint: 'api.example.test/v1' }],
      ['non-http endpoint', { ...openai, endpoint: 'ftp://model.test/v1' }],
      ['unknown provider mode', { ...openai, provider_mode: 'bogus' }],
      ['invalid environment variable name', { ...openai, api_key_env: 'not a var!' }],
      ['OpenAI-compatible model without an endpoint', { ...openai, endpoint: undefined }],
      ['negative timeout_ms', { ...openai, timeout_ms: -1 }],
      ['negative max_tokens', { ...openai, max_tokens: -1 }],
      ['target without a name', { ...openai, targets: [{ name: '' }] }],
      ['target with negative weight', { ...openai, targets: [{ name: 'primary', weight: -1 }] }],
      // Go len(string) counts UTF-8 bytes: 4096 glyphs (12 KiB) or 1366 glyphs
      // (4098 bytes) exceed the cap even when JS .length is at most 4096.
      ['multibyte key over 4096 bytes', { ...openai, api_key: '中'.repeat(1366) }],
      ['12 KiB direct key', { ...openai, api_key: '中'.repeat(4096) }],
      // Go strings.TrimSpace keeps U+FEFF, so the trailing BOM pushes the
      // 4096-byte key over the cap; JS trim() would have stripped it.
      ['4096-byte key with a trailing U+FEFF', { ...openai, api_key: `${'a'.repeat(4096)}\uFEFF` }],
      // Go strings.TrimSpace strips U+0085 first, leaving 4097 bytes.
      ['4097-byte key after a leading U+0085 is trimmed', { ...openai, api_key: `\u0085${'a'.repeat(4097)}` }],
    ]
    for (const [label, model] of bad) {
      const answer = await call('/api/resources', {
        method: 'POST',
        body: {
          kind: 'model',
          name: `e2e-contract-bad-descriptor-${label.replace(/[^a-z]+/gi, '-')}`,
          kind_config: { model },
        },
      })
      expect(answer.status, `POST ${label}`).toBe(ERROR_CONTRACT.invalidKindConfig.status)
      expect(answer.body?.code, `${label} code`).toBe(ERROR_CONTRACT.invalidKindConfig.code)
    }
  })

  it('refuses a resource with a blank name as invalid_entry', async () => {
    const answer = await call('/api/resources', {
      method: 'POST',
      body: {
        kind: 'model',
        name: '   ',
        kind_config: {
          model: {
            provider_mode: 'openai_compatible',
            endpoint: 'https://model.test/v1',
          },
        },
      },
    })
    expect(answer.status, 'POST a blank name').toBe(ERROR_CONTRACT.invalidEntry.status)
    expect(answer.body?.code, 'invalid_entry code').toBe(ERROR_CONTRACT.invalidEntry.code)
  })

  it('accepts a direct key whose leading U+0085 Go TrimSpace strips', async () => {
    const id = `e2e-contract-u0085-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
    const answer = await call('/api/resources', {
      method: 'POST',
      body: {
        id,
        kind: 'model',
        name: id,
        kind_config: {
          model: {
            provider_mode: 'openai_compatible',
            endpoint: 'https://model.test/v1',
            model_id: 'gpt',
            api_key: `\u0085${'a'.repeat(4096)}`,
          },
        },
      },
    })
    // Refused by the pre-fix JS trim() stub; after the fix it matches Go and
    // measures the key after U+0085 is trimmed. Stub fixtures reset in afterAll,
    // a live row is deleted by the id tracked here.
    expect([200, 201], `POST a U+0085-prefixed key: ${JSON.stringify(answer.body)}`).toContain(answer.status)
    extraIds.push(answer.body?.id || id)
  })
})
