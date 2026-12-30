// @vitest-environment jsdom
// The display-name dimension guard: one canonical resource whose display_name
// differs from its raw registry name by more than case/punctuation, traversed
// across every resource surface (catalogue, abilities, topology, workbench card,
// projections, server-side search). Point tests could all pass while one view
// still falls back to `name`; a single shared fixture across the surface makes
// that drift fail loudly.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { setLang } from '../src/lib/use-copy.js'
import { resourceLabel } from '../src/lib/format.js'
import { buildTopology, nameOf } from '../src/lib/topology.js'
import { mountWith } from './helpers/vue-utils.js'

vi.mock('../src/lib/api.js')

import { getResource, getResourceDistribution, listResources } from '../src/lib/api.js'
import AbilitiesView from '../src/views/AbilitiesView.vue'
import OrgView from '../src/views/OrgView.vue'
import AgentCard from '../src/components/AgentCard.vue'

const CANONICAL = {
  id: 'res-canonical',
  kind: 'agent',
  name: 'raw-registry-name',
  display_name: 'Canonical Shown Name',
  health: 'healthy',
  status: 'approved',
  visibility: 'public',
  description: 'A distinct human-facing label',
  capabilities: ['canonical-capability'],
  tags: ['surface'],
  kind_config: { agent: { mcp: [], skills: [] } },
  persona: { instructions: 'be terse' },
}

beforeEach(() => {
  vi.clearAllMocks()
  setLang('en')
  listResources.mockImplementation((kind) => Promise.resolve({
    resources: kind && kind !== 'agent' ? [] : [CANONICAL],
    total: 1,
    counts: { agent: 1 },
    health: { healthy: 1 },
  }))
  getResource.mockResolvedValue({ ...CANONICAL })
  getResourceDistribution.mockResolvedValue({ agent_id: CANONICAL.id, mcp: [], skills: [], unresolved: [], missing: [] })
})

afterEach(() => {
  document.body.innerHTML = ''
  setLang('en')
})

function assertsCanonicalLabel(text, surface) {
  expect(text, `${surface} renders display_name`).toContain(CANONICAL.display_name)
  expect(text, `${surface} must not fall back to raw name`).not.toContain(CANONICAL.name)
}

describe('canonical display_name surface guard', () => {
  it('projects display_name through the shared format and topology helpers', () => {
    expect(resourceLabel(CANONICAL)).toBe(CANONICAL.display_name)
    expect(nameOf(CANONICAL)).toBe(CANONICAL.display_name)
    const graph = buildTopology({
      resources: [CANONICAL],
      tasks: [{ id: 't1', status: { state: 'completed' }, resourceId: CANONICAL.id }],
      spansByTask: {},
      scope: 'inUse',
      windowSize: 10,
    })
    expect(graph.nodes.map((node) => node.name)).toEqual([CANONICAL.display_name])
  })

  it('renders display_name on the workbench agent card', () => {
    const { wrapper } = mountWith(AgentCard, { props: { agent: CANONICAL } })
    assertsCanonicalLabel(wrapper.text(), 'AgentCard')
  })

  it('renders display_name in the org catalogue', async () => {
    const { wrapper } = mountWith(OrgView)
    await flushPromises()
    assertsCanonicalLabel(wrapper.text(), 'OrgView catalogue')
  })

  it('renders and searches display_name on the abilities screen', async () => {
    const { wrapper } = mountWith(AbilitiesView)
    await flushPromises()
    assertsCanonicalLabel(wrapper.text(), 'AbilitiesView list')

    const search = wrapper.find('input[type="search"], input[placeholder*="Search"]')
    expect(search.exists(), 'abilities search input').toBe(true)
    await search.setValue(CANONICAL.display_name)
    expect(wrapper.findAll('.agent-item')).toHaveLength(1)
    assertsCanonicalLabel(wrapper.text(), 'AbilitiesView search by display_name')
    await search.setValue('no-such-label')
    expect(wrapper.findAll('.agent-item')).toHaveLength(0)
  })

  it('sends display_name queries to the server where v1.28.0 matches() searches it', async () => {
    const { wrapper } = mountWith(OrgView)
    await flushPromises()
    const q = wrapper.find('input[type="search"]')
    expect(q.exists(), 'org search input').toBe(true)
    await q.setValue(CANONICAL.display_name)
    // OrgView debounces its search box by 250 ms.
    await new Promise((resolve) => setTimeout(resolve, 300))
    await flushPromises()
    expect(listResources).toHaveBeenCalledWith(undefined, expect.objectContaining({ q: CANONICAL.display_name }))
  })
})
