// In-process guard for the route probe table: every route the stub publishes
// must have exactly one probe, and every probe must fit a route. The contract
// spec runs the probes over a real socket; this decides whether the table is
// complete at all, without a server, so "a new endpoint was added but no test
// touches it" fails in the cheap suite instead of only in the e2e job.
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { ROUTE_PROBES, probesByRoute } from '../e2e/contract/route-probes.mjs'
import { routeKeys } from '../e2e/stub/routes.mjs'

describe('route probe table', () => {
  it('covers every published route and nothing else', () => {
    expect(probesByRoute(routeKeys())).toEqual({ missing: [], stale: [] })
  })

  it('reports a route nobody probes', () => {
    const keys = ['GET ^\\/api\\/one$', 'GET ^\\/api\\/two$']
    const probes = [{ method: 'GET', path: '/api/one' }]
    expect(probesByRoute(keys, probes)).toEqual({ missing: ['GET ^\\/api\\/two$'], stale: [] })
  })

  it('reports a probe that no route accepts, including a wrong method', () => {
    const keys = ['GET ^\\/api\\/one$']
    expect(probesByRoute(keys, [{ method: 'GET', path: '/api/nope' }]).stale).toEqual(['GET /api/nope'])
    expect(probesByRoute(keys, [{ method: 'POST', path: '/api/one' }]).stale).toEqual(['POST /api/one'])
  })

  it('resolves in table order, so a shadowed route is reported as missing', () => {
    // `/api/x/stats` also fits the `{id}` pattern. Dispatch is first-match-wins,
    // so whichever pattern comes first claims the probe — and the other one
    // must read as "missing" rather than as a passing probe.
    const wildcard = 'GET ^\\/api\\/x\\/([^/]+)$'
    const exact = 'GET ^\\/api\\/x\\/stats$'
    const probe = [{ method: 'GET', path: '/api/x/stats' }]
    expect(probesByRoute([wildcard, exact], probe)).toEqual({ missing: [exact], stale: [] })
    expect(probesByRoute([exact, wildcard], probe)).toEqual({ missing: [wildcard], stale: [] })
  })

  it('gives every probe an assertion to make', () => {
    for (const probe of ROUTE_PROBES) {
      expect(probe.path.startsWith('/'), `${probe.method} ${probe.path}`).toBe(true)
      if (probe.stream) expect(probe.expect, `${probe.method} ${probe.path}`).toBeUndefined()
      else expect(probe.expect?.status, `${probe.method} ${probe.path}`).toBeTypeOf('number')
    }
  })

  it('pins the probe count documented in AGENTS.md (88)', () => {
    // New probe -> this test and AGENTS.md fail together, so the documented
    // baseline can never silently decay the way 82 -> 87 did.
    expect(ROUTE_PROBES.length).toBe(88)
    const agents = readFileSync(
      fileURLToPath(new URL('../../AGENTS.md', import.meta.url)), 'utf8',
    )
    expect(agents).toContain('88 条探针')
  })
})
