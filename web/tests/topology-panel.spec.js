// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { nextTick } from 'vue'
import { flushPromises } from '@vue/test-utils'
import { mountWith } from './helpers/vue-utils.js'
import { useWorkbenchStore } from '../src/lib/workbench-store.js'
import { setLang } from '../src/lib/use-copy.js'

vi.mock('../src/lib/api.js')

// The component asks this seam for the chunk, so a test can hold the import open
// without touching the real module cache. No gate means the ordinary import.
vi.mock('../src/lib/three-loader.js', () => ({
  loadThree: () => globalThis.__threeGate ?? import('three'),
}))

// A stand-in for three: the scene factory only needs the handful of classes it
// constructs, and this keeps the suite off WebGL entirely. `__noWebgl` makes the
// renderer refuse and `__sceneBoom` makes the factory throw outside its own
// try/catch, which is how both fallback arms are reached.
vi.mock('three', () => {
  class Vector3 {
    constructor(x = 0, y = 0, z = 0) {
      this.x = x
      this.y = y
      this.z = z
    }
    set(x, y, z) {
      this.x = x
      this.y = y
      this.z = z
      return this
    }
    project() {
      this.x = 0
      this.y = 0
      this.z = globalThis.__projectZ ?? 0.5
      return this
    }
  }
  class Object3D {
    constructor() {
      this.children = []
      this.position = new Vector3()
      this.scale = new Vector3(1, 1, 1)
      this.userData = {}
    }
    add(child) {
      this.children.push(child)
      return this
    }
    remove(child) {
      this.children = this.children.filter((entry) => entry !== child)
      return this
    }
    lookAt() {}
  }
  class Scene extends Object3D {
    constructor() {
      super()
      if (globalThis.__sceneBoom) throw new Error('scene boom')
    }
  }
  class Group extends Object3D {}
  class Mesh extends Object3D {
    constructor(geometry, material) {
      super()
      this.geometry = geometry
      this.material = material
    }
  }
  class Line extends Mesh {
    computeLineDistances() {
      this.distances = true
    }
  }
  class Points extends Mesh {}
  class Sprite extends Object3D {
    constructor(material) {
      super()
      this.material = material
    }
  }
  class PerspectiveCamera extends Object3D {
    updateProjectionMatrix() {}
  }
  class WebGLRenderer {
    constructor(options) {
      if (globalThis.__noWebgl) throw new Error('no webgl')
      this.canvas = options.canvas
      // Scenes are tracked so a leaked one is visible as an extra renderer.
      ;(globalThis.__renderers ||= []).push(this)
    }
    setPixelRatio() {}
    setSize() {}
    render() {}
    dispose() {
      this.disposed = true
    }
  }
  class SphereGeometry {
    constructor(radius) {
      this.radius = radius
    }
    dispose() {}
  }
  class BufferGeometry {
    setFromPoints(points) {
      this.points = points
      return this
    }
    setAttribute(name, attribute) {
      this.attribute = attribute
      return this
    }
    dispose() {}
  }
  class BufferAttribute {
    constructor(array) {
      this.array = array
    }
    setXYZ() {}
  }
  class Material {
    constructor(options = {}) {
      Object.assign(this, options)
    }
    dispose() {}
  }
  class MeshBasicMaterial extends Material {}
  class LineBasicMaterial extends Material {}
  class LineDashedMaterial extends Material {}
  class PointsMaterial extends Material {}
  class SpriteMaterial extends Material {}
  class CanvasTexture {
    constructor(canvas) {
      this.canvas = canvas
    }
    dispose() {}
  }
  class QuadraticBezierCurve3 {
    constructor(from, control, to) {
      this.from = from
      this.control = control
      this.to = to
    }
    getPoints(count) {
      return Array.from({ length: count }, () => new Vector3())
    }
    getPoint() {
      return new Vector3()
    }
  }
  return {
    Vector3,
    Object3D,
    Scene,
    Group,
    Mesh,
    Line,
    Points,
    Sprite,
    PerspectiveCamera,
    WebGLRenderer,
    SphereGeometry,
    BufferGeometry,
    BufferAttribute,
    MeshBasicMaterial,
    LineBasicMaterial,
    LineDashedMaterial,
    PointsMaterial,
    SpriteMaterial,
    CanvasTexture,
    QuadraticBezierCurve3,
  }
})

import { getTaskSpans, listResources, listTasks, subscribeTaskEvents } from '../src/lib/api.js'
import TopologyPanel from '../src/components/TopologyPanel.vue'
import OrgView from '../src/views/OrgView.vue'

const RESOURCES = [
  {
    id: 'agent-1',
    kind: 'agent',
    name: 'planner',
    health: { status: 'degraded' },
    endpoint: 'https://agent.test/a2a',
    capabilities: ['plan', 'route'],
    updatedAt: '2026-01-02T00:00:00Z',
    kind_config: { agent: { mcp: ['mcp-1'], skills: ['skill-1'] } },
  },
  { id: 'mcp-1', kind: 'mcp', name: 'search', health: 'unhealthy' },
  { id: 'skill-1', kind: 'skill', name: 'triage', health: 'healthy' },
  { id: 'model-1', kind: 'model', name: 'a rather long model resource name', health: 'healthy' },
]

const TASKS = [
  { id: 't-live', resourceId: 'agent-1', status: { state: 'working', timestamp: '2026-01-02T00:00:00Z' } },
]

const SPANS = {
  't-live': [
    { resourceId: 'agent-1', status: 'ok', startAt: '2026-01-02T00:00:01Z', endAt: '2026-01-02T00:00:02Z' },
    { resourceId: 'mcp-1', status: 'error', startAt: '2026-01-02T00:00:03Z', endAt: '2026-01-02T00:00:04Z' },
    { resourceId: 'skill-1', status: 'ok', startAt: '2026-01-02T00:00:05Z' },
  ],
}

let intervals = []
const realSetInterval = window.setInterval

function captureInterval() {
  window.setInterval = (fn) => {
    intervals.push(fn)
    return intervals.length
  }
}

beforeEach(() => {
  intervals = []
  captureInterval()
  document.documentElement.dataset.theme = 'dark'
  document.body.innerHTML = ''
  globalThis.matchMedia = () => ({ matches: true })
  HTMLCanvasElement.prototype.getContext = () => null
  globalThis.__renderers = []
  delete globalThis.__threeGate
  listResources.mockReset()
  listTasks.mockReset()
  getTaskSpans.mockReset()
  subscribeTaskEvents.mockReset()
  listResources.mockResolvedValue({ resources: RESOURCES, counts: {}, health: {}, total: RESOURCES.length })
  listTasks.mockResolvedValue({ tasks: TASKS })
  getTaskSpans.mockImplementation((id) => Promise.resolve({ spans: SPANS[id] ?? [] }))
  subscribeTaskEvents.mockReturnValue({ close: vi.fn() })
})

afterEach(() => {
  window.setInterval = realSetInterval
  delete globalThis.__noWebgl
  delete globalThis.__sceneBoom
  delete globalThis.__projectZ
  delete globalThis.matchMedia
  delete globalThis.requestAnimationFrame
  delete globalThis.cancelAnimationFrame
  delete globalThis.__threeGate
  delete globalThis.__renderers
  setLang('en')
})

// Holds the next `loadThree()` until the test releases or rejects it. The mock
// loader returns this promise, so the chunk can land at a chosen point relative
// to the user's mode switches; release resolves with the module the panel needs.
function gateThree() {
  let releaseGate
  let reject
  const promise = new Promise((resolve, fail) => {
    releaseGate = resolve
    reject = fail
  })
  globalThis.__threeGate = promise
  return {
    release: async () => releaseGate(await import('three')),
    reject,
  }
}

function captureFrames() {
  const frames = []
  globalThis.requestAnimationFrame = (fn) => {
    frames.push(fn)
    return frames.length
  }
  globalThis.cancelAnimationFrame = vi.fn()
  return frames
}

async function mountPanel() {
  const mounted = mountWith(TopologyPanel)
  await flushPromises()
  return mounted
}

describe('TopologyPanel', () => {
  it('draws the flat graph, lists the nodes and opens a detail card', async () => {
    const { wrapper } = await mountPanel()

    expect(wrapper.findAll('.topo-column-title')).toHaveLength(6)
    const nodes = wrapper.findAll('.topo-node')
    expect(nodes).toHaveLength(3)
    // The painted dot is small; a transparent circle carries the pointer target.
    for (const node of nodes) {
      const hit = node.find('.topo-hit')
      expect(hit.exists()).toBe(true)
      expect(Number(hit.attributes('r'))).toBeGreaterThanOrEqual(30)
    }
    expect(wrapper.findAll('.topo-edge')).toHaveLength(3)
    expect(wrapper.findAll('.topo-row')).toHaveLength(3)
    // The active task marks its resources as running.
    expect(wrapper.findAll('.topo-node.active')).toHaveLength(3)

    await nodes[0].trigger('click')
    expect(nodes[0].classes()).toContain('selected')
    const detail = wrapper.find('.topo-detail')
    expect(detail.exists()).toBe(true)
    expect(detail.text()).toContain('planner')
    expect(detail.text()).toContain('https://agent.test/a2a')

    // A keyboard user opens the same node from the flat list.
    await wrapper.findAll('.topo-row')[1].trigger('click')
    expect(wrapper.find('.topo-detail').text()).toContain('search')
    wrapper.unmount()
  })

  it('uses the display name in the detail card', async () => {
    listResources.mockResolvedValueOnce({
      resources: RESOURCES.map((resource) =>
        resource.id === 'agent-1'
          ? { ...resource, display_name: 'Planner display name' }
          : resource,
      ),
      counts: {},
      health: {},
      total: RESOURCES.length,
    })
    const { wrapper } = await mountPanel()
    const row = wrapper.findAll('.topo-row').find((entry) => entry.text().includes('Planner display name'))
    expect(row).toBeTruthy()
    expect(row.find('.topo-list-name').text()).toBe('Planner display name')
    await row.trigger('click')
    const chip = wrapper.find('.topo-detail .chip strong')
    expect(chip.text()).toBe('Planner display name')
    expect(chip.text()).not.toContain('planner')
    wrapper.unmount()
  })

  it('switches scope and window without losing the selection', async () => {
    const { wrapper } = await mountPanel()
    const node = wrapper.findAll('.topo-node')[0]
    await node.trigger('click')
    await node.trigger('keydown', { key: 'Enter' })

    const scope = wrapper.findAll('[data-group="scope"] button')
    await scope[0].trigger('click')
    expect(scope[0].attributes('aria-pressed')).toBe('true')
    await scope[1].trigger('click')
    expect(scope[1].attributes('aria-pressed')).toBe('true')
    expect(wrapper.findAll('.topo-node')).toHaveLength(4)

    // A long label is shortened; the full name stays in the accessible title.
    const modelLabel = wrapper.find('.topo-node.model .topo-label')
    expect(modelLabel.text().endsWith('…')).toBe(true)
    expect(wrapper.find('.topo-node.model title').text()).toBe('a rather long model resource name')

    const windowTabs = wrapper.findAll('[data-group="window"] button')
    await windowTabs[0].trigger('click')
    expect(windowTabs[0].attributes('aria-pressed')).toBe('true')
    await windowTabs[1].trigger('click')
    expect(windowTabs[1].attributes('aria-pressed')).toBe('true')
    expect(wrapper.findAll('.topo-node')).toHaveLength(4)
    wrapper.unmount()
  })

  it('shows the empty state for an empty catalogue and for a load that never started', async () => {
    listResources.mockResolvedValue({})
    listTasks.mockResolvedValue({ tasks: [] })
    const pending = mountWith(TopologyPanel)
    // Before the first read lands the panel says nothing is drawable yet.
    expect(pending.wrapper.find('.topo-empty').text()).toBeTruthy()
    await flushPromises()
    expect(pending.wrapper.find('.topo-empty').text()).toContain('Nothing to draw yet')
    expect(pending.wrapper.findAll('.topo-row')).toHaveLength(0)
    pending.wrapper.unmount()
  })

  it('says when the node cap cut the catalogue down', async () => {
    const many = Array.from({ length: 121 }, (_, index) => ({ id: `model-${index}`, kind: 'model', name: `m${index}` }))
    listResources.mockResolvedValue({ resources: many })
    listTasks.mockResolvedValue({ tasks: [] })
    const { wrapper } = await mountPanel()
    await wrapper.findAll('[data-group="scope"] button')[1].trigger('click')
    expect(wrapper.find('.topo-note').text()).toContain('Only the busiest resources are drawn.')
    expect(wrapper.findAll('.topo-node')).toHaveLength(120)
    wrapper.unmount()
  })

  it('polls, keeps one stream per running task and drops it when the task ends', async () => {
    const close = vi.fn()
    let handlers = null
    subscribeTaskEvents.mockImplementation((id, since, entry) => {
      handlers = entry
      return { close }
    })
    const { wrapper } = await mountPanel()
    expect(subscribeTaskEvents).toHaveBeenCalledWith('t-live', 0, expect.objectContaining({ status: expect.any(Function), span: expect.any(Function) }))

    // A span frame refetches only that task's trace.
    const spansBefore = getTaskSpans.mock.calls.length
    handlers.span()
    await flushPromises()
    expect(getTaskSpans.mock.calls.length).toBe(spansBefore + 1)

    // An answer without a `spans` field means "no trace", not a crash; a failed
    // refresh keeps the graph that is already on screen.
    getTaskSpans.mockResolvedValueOnce({})
    handlers.span()
    await flushPromises()
    expect(wrapper.findAll('.topo-edge.bind')).toHaveLength(2)

    getTaskSpans.mockRejectedValueOnce(new Error('span down'))
    handlers.span()
    await flushPromises()
    expect(wrapper.findAll('.topo-edge.bind')).toHaveLength(2)

    // A status frame re-reads the task list; the stream stays while it runs.
    const tasksBefore = listTasks.mock.calls.length
    handlers.status()
    await flushPromises()
    expect(listTasks.mock.calls.length).toBe(tasksBefore + 1)
    expect(close).not.toHaveBeenCalled()

    // The interval re-runs the same load; the running task keeps its stream and
    // its trace is not re-read on every tick — its stream pushes new spans.
    const spansBeforeTick = getTaskSpans.mock.calls.length
    listTasks.mockResolvedValue({
      tasks: [{ ...TASKS[0], status: { state: 'working', timestamp: '2026-01-02T00:00:09Z' } }],
    })
    intervals[0]()
    await flushPromises()
    expect(close).not.toHaveBeenCalled()
    expect(getTaskSpans.mock.calls.length).toBe(spansBeforeTick)

    // Once the task finishes the stream is closed and the finished task's spans
    // are no longer re-fetched.
    listTasks.mockResolvedValue({
      tasks: [{ ...TASKS[0], status: { state: 'completed', timestamp: '2026-01-02T00:01:00Z' } }],
    })
    intervals[0]()
    await flushPromises()
    expect(close).toHaveBeenCalledTimes(1)

    const spansAfterFinish = getTaskSpans.mock.calls.length
    intervals[0]()
    await flushPromises()
    expect(getTaskSpans.mock.calls.length).toBe(spansAfterFinish)

    wrapper.unmount()
  })

  it('paints the two non-failure hop statuses and lists them in the legend', async () => {
    getTaskSpans.mockResolvedValue({
      spans: [
        { resourceId: 'mcp-1', status: 'skipped', startAt: '2026-01-02T00:00:02Z' },
        { resourceId: 'skill-1', status: 'skipped', startAt: '2026-01-02T00:00:03Z' },
        { resourceId: 'model-1', status: 'input-required', startAt: '2026-01-02T00:00:04Z' },
      ],
    })
    const { wrapper } = await mountPanel()
    expect(wrapper.findAll('.topo-edge.skipped')).toHaveLength(1)
    expect(wrapper.findAll('.topo-edge.input-required')).toHaveLength(1)
    expect(wrapper.findAll('.topo-legend .legend-item')).toHaveLength(5)
    // The legend draws the same line the graph draws: a real <line> per swatch,
    // not a border that can only be solid/dashed/dotted.
    const swatches = wrapper.findAll('.topo-swatch line')
    expect(swatches).toHaveLength(5)
    expect(wrapper.findAll('.topo-swatch.skipped')).toHaveLength(1)
    expect(wrapper.findAll('.topo-swatch.waiting')).toHaveLength(1)
    wrapper.unmount()
  })

  it('sizes the hit disc for the scale the SVG is painted at', async () => {
    const { wrapper } = await mountPanel()
    const svg = wrapper.find('.topo-svg')
    // A stage narrower than the 1200-unit viewBox: 600 CSS px, so the drawing
    // paints at half scale and a 22-unit radius would be 11 CSS px.
    svg.element.getBoundingClientRect = () => ({ width: 600, height: 400 })
    window.dispatchEvent(new Event('resize'))
    await nextTick()
    // 22 / 0.5 = 44 user units → 22 CSS px of radius, i.e. the 44px target.
    expect(Number(wrapper.find('.topo-hit').attributes('r'))).toBe(44)

    // Before layout (a zero-height box) the scale is unknown and the disc keeps
    // its previous user-unit floor instead of dividing by zero.
    svg.element.getBoundingClientRect = () => ({ width: 600, height: 0 })
    window.dispatchEvent(new Event('resize'))
    await nextTick()
    expect(Number(wrapper.find('.topo-hit').attributes('r'))).toBe(30)
    wrapper.unmount()
  })

  it('re-measures the flat drawing when it comes back from 3D', async () => {
    const gate = gateThree()
    captureFrames()
    // Half scale everywhere: 600 CSS px over the 1200-unit viewBox.
    const rect = vi.spyOn(Element.prototype, 'getBoundingClientRect')
      .mockReturnValue({ width: 600, height: 400, top: 0, left: 0, right: 600, bottom: 400, x: 0, y: 0 })
    const { wrapper } = await mountPanel()
    expect(Number(wrapper.find('.topo-hit').attributes('r'))).toBe(44)

    await wrapper.findAll('[data-group="mode"] button')[1].trigger('click')
    await flushPromises()
    expect(wrapper.find('.topo-svg').exists()).toBe(false)
    // A resize in 3D lands with no SVG to measure: it must not throw, and the
    // scale it cannot see stays at 1 rather than keeping a lucky old value.
    window.dispatchEvent(new Event('resize'))
    await nextTick()

    await wrapper.findAll('[data-group="mode"] button')[0].trigger('click')
    await flushPromises()
    await nextTick()
    // The SVG is back and has to be measured again. Without that one call the
    // disc keeps its 30-unit floor, which is 15 CSS px of radius at this scale.
    expect(Number(wrapper.find('.topo-hit').attributes('r'))).toBe(44)
    wrapper.unmount()
    await gate.release()
    await flushPromises()
    rect.mockRestore()
  })

  it('ignores a poll that arrives while the previous one is still running', async () => {
    const { wrapper } = await mountPanel()
    let release = null
    listTasks.mockImplementation(
      () => new Promise((resolve) => {
        release = () => resolve({ tasks: TASKS })
      }),
    )
    intervals[0]()
    intervals[0]()
    release()
    await flushPromises()
    // The mount read plus exactly one poll: the second tick was dropped because
    // the first was still in flight.
    expect(listTasks).toHaveBeenCalledTimes(2)
    wrapper.unmount()
  })

  it('reads the whole catalogue on its own slower cadence', async () => {
    const { wrapper } = await mountPanel()
    const spansAtMount = getTaskSpans.mock.calls.length
    expect(listResources).toHaveBeenCalledTimes(1)
    for (let tick = 1; tick < 12; tick += 1) {
      intervals[0]()
      await flushPromises()
    }
    // Eleven 5s ticks only touch tasks; neither the catalogue nor the traces
    // are re-read (the traces arrive on each running task's stream).
    expect(listResources).toHaveBeenCalledTimes(1)
    expect(getTaskSpans.mock.calls.length).toBe(spansAtMount)
    intervals[0]()
    await flushPromises()
    // The twelfth tick is the one-minute catalogue refresh, and the one-minute
    // re-read that covers a task whose span stream died.
    expect(listResources).toHaveBeenCalledTimes(2)
    expect(getTaskSpans.mock.calls.length).toBe(spansAtMount + 1)
    wrapper.unmount()
  })

  it('suspends the whole poll while the document is hidden', async () => {
    const { wrapper } = await mountPanel()
    const resourcesBefore = listResources.mock.calls.length
    const tasksBefore = listTasks.mock.calls.length
    const spansBefore = getTaskSpans.mock.calls.length
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true })
    try {
      intervals[0]()
      await flushPromises()
    } finally {
      delete document.hidden
    }
    expect(listResources.mock.calls.length).toBe(resourcesBefore)
    expect(listTasks.mock.calls.length).toBe(tasksBefore)
    expect(getTaskSpans.mock.calls.length).toBe(spansBefore)
    wrapper.unmount()
  })

  it('does not subscribe after the panel was left during the first read', async () => {
    let release = null
    listResources.mockImplementation(
      () => new Promise((resolve) => {
        release = () => resolve({ resources: RESOURCES })
      }),
    )
    const { wrapper } = mountWith(TopologyPanel)
    wrapper.unmount()
    release()
    await flushPromises()
    // Teardown ran before the catalogue landed: no stream is opened afterwards.
    expect(subscribeTaskEvents).not.toHaveBeenCalled()
  })

  it('logs a failing catalogue read and a failing span read instead of blanking the graph', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    listResources.mockRejectedValue(new Error('catalogue down'))
    getTaskSpans.mockRejectedValue(new Error('spans down'))
    const { wrapper } = await mountPanel()
    expect(error).toHaveBeenCalled()
    expect(wrapper.find('.topo-empty').exists()).toBe(true)
    wrapper.unmount()
    error.mockRestore()
  })

  it('mounts the spatial scene, rotates, picks a node, resets and follows the theme', async () => {
    const capture = []
    globalThis.requestAnimationFrame = (fn) => {
      capture.push(fn)
      return capture.length
    }
    globalThis.cancelAnimationFrame = vi.fn()
    delete globalThis.matchMedia
    const { wrapper } = await mountPanel()

    await wrapper.findAll('[data-group="mode"] button')[1].trigger('click')
    await flushPromises()
    const canvas = wrapper.find('.topo-canvas')
    expect(canvas.exists()).toBe(true)
    expect(capture).toHaveLength(1)

    const element = canvas.element
    element.setPointerCapture = vi.fn()
    const dispatch = async (type, x, y) => {
      element.dispatchEvent(new window.MouseEvent(type, { bubbles: true, clientX: x, clientY: y }))
      await nextTick()
    }

    // A drag rotates instead of selecting.
    await dispatch('pointerdown', 10, 10)
    await dispatch('pointermove', 60, 60)
    await dispatch('pointerup', 60, 60)
    expect(wrapper.find('.topo-detail').exists()).toBe(false)

    // A click picks the node nearest the pointer (the fake projection lands
    // every node on the canvas centre).
    await dispatch('pointerdown', 320, 180)
    await dispatch('pointerup', 320, 180)
    expect(wrapper.find('.topo-detail').exists()).toBe(true)

    // A node behind the camera is skipped: nothing new is selected.
    globalThis.__projectZ = 2
    await dispatch('pointerdown', 320, 180)
    await dispatch('pointerup', 320, 180)
    expect(wrapper.findAll('.topo-row.selected')).toHaveLength(1)
    delete globalThis.__projectZ

    // A move without a press, and a release without a press, do nothing.
    await dispatch('pointermove', 5, 5)
    await dispatch('pointerup', 5, 5)

    await canvas.trigger('keydown', { key: 'ArrowLeft' })
    await canvas.trigger('keydown', { key: 'ArrowRight' })
    await canvas.trigger('keydown', { key: 'ArrowUp' })
    await canvas.trigger('keydown', { key: 'ArrowDown' })
    await dispatch('pointercancel', 0, 0)

    await wrapper.find('.topo-canvas-bar button').trigger('click')
    window.dispatchEvent(new window.Event('resize'))

    // A data reload while the scene is up pushes the new graph into it.
    listTasks.mockResolvedValue({ tasks: [] })
    intervals[0]()
    await flushPromises()

    // The console's light theme flips the palette of the live scene.
    document.documentElement.dataset.theme = 'light'
    await nextTick()
    await Promise.resolve()

    await wrapper.findAll('[data-group="mode"] button')[0].trigger('click')
    await flushPromises()
    expect(wrapper.find('.topo-canvas').exists()).toBe(false)
    wrapper.unmount()
  })

  it('falls back to the flat graph when the host has no WebGL', async () => {
    globalThis.__noWebgl = true
    const { wrapper } = await mountPanel()
    await wrapper.findAll('[data-group="mode"] button')[1].trigger('click')
    await flushPromises()
    expect(wrapper.find('.topo-canvas').exists()).toBe(false)
    expect(wrapper.find('.topo-note').text()).toContain('3D is unavailable here')
    wrapper.unmount()
  })

  it('falls back to the flat graph when the scene factory throws', async () => {
    globalThis.__sceneBoom = true
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const { wrapper } = await mountPanel()
    await wrapper.findAll('[data-group="mode"] button')[1].trigger('click')
    await flushPromises()
    expect(error).toHaveBeenCalled()
    expect(wrapper.find('.topo-note').text()).toContain('3D is unavailable here')
    wrapper.unmount()
    error.mockRestore()
  })

  it('treats a first span answer without the field as an empty trace', async () => {
    getTaskSpans.mockResolvedValue({})
    const { wrapper } = await mountPanel()
    // Only the structural bindings are left once no hop was recorded.
    expect(wrapper.findAll('.topo-edge.bind')).toHaveLength(2)
    expect(wrapper.findAll('.topo-edge.flow')).toHaveLength(0)
    wrapper.unmount()
  })

  it('drops a window change that lands while the spans are already loading', async () => {
    let release = null
    getTaskSpans.mockImplementation(
      () => new Promise((resolve) => {
        release = () => resolve({ spans: [] })
      }),
    )
    const { wrapper } = mountWith(TopologyPanel)
    await flushPromises()
    await wrapper.findAll('[data-group="window"] button')[1].trigger('click')
    release()
    await flushPromises()
    expect(getTaskSpans).toHaveBeenCalledTimes(1)
    wrapper.unmount()
  })

  it('loads the three chunk through the lazy loader seam', async () => {
    // The real seam is mocked for the panel; importActual keeps it covered and
    // pins that it still resolves the same namespace.
    const actual = await vi.importActual('../src/lib/three-loader.js')
    const THREE = await actual.loadThree()
    expect(typeof THREE.WebGLRenderer).toBe('function')
  })

  it('keeps one scene when 3D is switched off and on while the chunk loads', async () => {
    // The first mount is still waiting for three when the user leaves and comes
    // back; only the newest mount may own a scene, or the first one leaks its
    // animation loop forever.
    const gate = gateThree()
    const frames = captureFrames()
    delete globalThis.matchMedia
    const { wrapper } = await mountPanel()
    const mode = wrapper.findAll('[data-group="mode"] button')
    await mode[1].trigger('click')
    await flushPromises()
    await mode[0].trigger('click')
    await flushPromises()
    await mode[1].trigger('click')
    await flushPromises()
    await gate.release()
    await flushPromises()

    expect(globalThis.__renderers).toHaveLength(1)
    expect(frames).toHaveLength(1)
    wrapper.unmount()
    expect(globalThis.cancelAnimationFrame).toHaveBeenCalledTimes(1)
  })

  it('leaves 3D before the chunk lands without creating a scene', async () => {
    const gate = gateThree()
    const frames = captureFrames()
    const { wrapper } = await mountPanel()
    const mode = wrapper.findAll('[data-group="mode"] button')
    await mode[1].trigger('click')
    await flushPromises()
    await mode[0].trigger('click')
    await flushPromises()
    await gate.release()
    await flushPromises()

    expect(globalThis.__renderers).toHaveLength(0)
    expect(frames).toHaveLength(0)
    expect(wrapper.find('.topo-note').exists()).toBe(false)
    wrapper.unmount()
  })

  it('ignores a chunk failure from a mount the user already left', async () => {
    const gate = gateThree()
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const { wrapper } = await mountPanel()
    const mode = wrapper.findAll('[data-group="mode"] button')
    await mode[1].trigger('click')
    await flushPromises()
    await mode[0].trigger('click')
    await flushPromises()
    gate.reject(new Error('chunk down'))
    await flushPromises()

    expect(globalThis.__renderers).toHaveLength(0)
    expect(error).not.toHaveBeenCalled()
    expect(wrapper.find('.topo-note').exists()).toBe(false)
    wrapper.unmount()
    error.mockRestore()
  })

  it('creates no scene when the panel closes while the 3D chunk is still loading', async () => {
    const gate = gateThree()
    const frames = captureFrames()
    const { wrapper } = await mountPanel()
    await wrapper.findAll('[data-group="mode"] button')[1].trigger('click')
    await flushPromises()
    wrapper.unmount()
    await gate.release()
    await flushPromises()

    expect(globalThis.__renderers).toHaveLength(0)
    expect(frames).toHaveLength(0)
  })
})

describe('OrgView tabs', () => {
  it('mounts the topology only while its tab is selected', async () => {
    const { wrapper } = mountWith(OrgView)
    await flushPromises()
    expect(wrapper.find('.topo-stage').exists()).toBe(false)
    expect(wrapper.find('.org-grid').exists()).toBe(true)

    const tabs = wrapper.findAll('.page-head + div button')
    await tabs[1].trigger('click')
    await flushPromises()
    expect(wrapper.find('.topo-stage').exists()).toBe(true)
    expect(wrapper.find('.org-grid').exists()).toBe(false)

    await tabs[0].trigger('click')
    await flushPromises()
    expect(wrapper.find('.topo-stage').exists()).toBe(false)
    expect(wrapper.find('.org-grid').exists()).toBe(true)
    wrapper.unmount()
  })
})
