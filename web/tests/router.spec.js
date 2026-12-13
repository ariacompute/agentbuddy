// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { nextTick } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import { mount } from '@vue/test-utils'

vi.mock('../src/lib/api.js')

import { whoami } from '../src/lib/api.js'
import { useAuthStore } from '../src/lib/auth-store.js'
import { setLang } from '../src/lib/use-copy.js'
import { shellCopy } from '../src/lib/copy/shell-copy.js'
import { hubCopy } from '../src/lib/copy/hub-copy.js'
import { opsCopy } from '../src/lib/copy/ops-copy.js'
import router from '../src/router.js'

// The guard is the only thing standing between a signed-out visitor and the
// workbench, so these tests drive the real router rather than a reimplementation
// of its rules.
beforeEach(() => {
  setActivePinia(createPinia())
  whoami.mockReset()
})

describe('router guard', () => {
  it('sends an anonymous visitor to the login page and remembers the target', async () => {
    whoami.mockResolvedValue(null)
    await router.push('/threads')
    expect(router.currentRoute.value.name).toBe('login')
    expect(router.currentRoute.value.query.next).toBe('/threads')
  })

  it('lets a signed-in visitor through to the requested screen', async () => {
    whoami.mockResolvedValue({ id: 'u1', name: 'Me', permissions: [] })
    await router.push('/schedules')
    expect(router.currentRoute.value.name).toBe('schedules')
  })

  it('guards the ability delivery screen like every other screen', async () => {
    whoami.mockResolvedValue(null)
    await router.push('/abilities')
    expect(router.currentRoute.value.name).toBe('login')
    expect(router.currentRoute.value.query.next).toBe('/abilities')

    whoami.mockResolvedValue({ id: 'u1', name: 'Me', permissions: ['resources:write'] })
    await router.push('/abilities')
    expect(router.currentRoute.value.name).toBe('abilities')
  })

  it('bounces a signed-in visitor away from the login page', async () => {
    whoami.mockResolvedValue({ id: 'u1', name: 'Me', permissions: [] })
    await router.push('/login')
    expect(router.currentRoute.value.name).toBe('workbench')
  })

  it('answers an unknown path with the workbench', async () => {
    whoami.mockResolvedValue({ id: 'u1', name: 'Me', permissions: [] })
    await router.push('/no-such-screen')
    expect(router.currentRoute.value.name).toBe('workbench')
    expect(router.currentRoute.value.fullPath).toBe('/')
  })

  it('does not re-check the session once the user has logged out', async () => {
    const auth = useAuthStore()
    auth.user = null
    auth.loggedOut = true
    whoami.mockClear()

    await router.push('/computers')
    expect(whoami).not.toHaveBeenCalled()
    expect(router.currentRoute.value.name).toBe('login')
    expect(router.currentRoute.value.query.next).toBe('/computers')
  })

  it('skips the session check when a principal is already in memory', async () => {
    const auth = useAuthStore()
    auth.user = { id: 'u1', name: 'Me' }
    whoami.mockClear()

    await router.push('/persona')
    expect(whoami).not.toHaveBeenCalled()
    expect(router.currentRoute.value.name).toBe('persona')
  })
})

// The topbar title is a second copy of the sidebar's label, read from the same
// table by route name. `abilities` and `files` were missing from that map, so
// both screens titled themselves "Workbench" — visibly, in the shipped album.
const TABLES = { shell: shellCopy, hub: hubCopy, ops: opsCopy }
const TITLES = {
  workbench: ['/', 'shell', 'navWorkspace'],
  threads: ['/threads', 'shell', 'navThreads'],
  thread: ['/threads/42', 'shell', 'navThreads'],
  tasks: ['/tasks', 'shell', 'navTasks'],
  task: ['/tasks/42', 'shell', 'navTasks'],
  org: ['/org', 'shell', 'navOrg'],
  abilities: ['/abilities', 'shell', 'navAbilities'],
  channels: ['/channels', 'shell', 'navChannels'],
  connectors: ['/connectors', 'shell', 'navConnectors'],
  computers: ['/computers', 'hub', 'navComputers'],
  schedules: ['/schedules', 'hub', 'navSchedules'],
  persona: ['/persona', 'ops', 'navPersona'],
  knowledge: ['/knowledge', 'ops', 'navKnowledge'],
  files: ['/files', 'ops', 'navFiles'],
  settings: ['/settings', 'shell', 'navSettings'],
}

describe('topbar titles', () => {
  it('names every route the way its sidebar entry does', async () => {
    setLang('en')
    const auth = useAuthStore()
    auth.user = { id: 'u1', name: 'Me', permissions: [] }
    const { default: Topbar } = await import('../src/components/Topbar.vue')
    const wrapper = mount(Topbar, { global: { plugins: [router] } })

    // A screen added without a title would keep the "Workbench" fallback, so
    // the route table itself has to match this fixture — not the other way.
    const known = router.getRoutes().map((route) => route.name).filter(Boolean)
    expect(known.sort()).toEqual([...Object.keys(TITLES), 'login'].sort())

    for (const [name, [path, table, key]] of Object.entries(TITLES)) {
      await router.push(path)
      await nextTick()
      expect(wrapper.find('.topbar .title').text(), `${path} (${name})`).toBe(TABLES[table].en[key])
    }
    wrapper.unmount()
  })
})
