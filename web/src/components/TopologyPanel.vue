<script setup>
// The Org screen's second tab: a topology of the assets the tasks actually
// touch. Everything is projected by lib/topology.js; this component only paints
// it twice — hand-written SVG for the flat view and three.js for the spatial one.
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { getTaskSpans, listResources, subscribeTaskEvents } from '../lib/api.js'
import { useWorkbenchStore } from '../lib/workbench-store.js'
import { useCopy, enumLabel } from '../lib/use-copy.js'
import { ACTIVE_STATES, buildTopology, edgePath, healthOf, layout2d, nameOf, pickTaskWindow } from '../lib/topology.js'
import { createTopologyScene } from '../lib/topology-three.js'
import { loadThree } from '../lib/three-loader.js'
import StateDot from './StateDot.vue'

const POLL_MS = 5000
// Tasks and their traces move every few seconds; the catalogue does not. Read
// the whole catalogue once a minute instead of on every tick, and skip ticks
// while the window is hidden.
const CATALOGUE_EVERY = 12

const workbench = useWorkbenchStore()
const { t } = useCopy('topology')

const mode = ref('2d')
const scope = ref('inUse')
const windowSize = ref(10)
const resources = ref([])
const spansByTask = ref({})
const selectedId = ref('')
const loading = ref(true)
const fallback = ref(false)

const canvasRef = ref(null)
const svgRef = ref(null)
const scene = shallowRef(null)
// SVG user unit → CSS px. The drawing is width:100% with a height cap and it
// also follows the browser's zoom, so the pointer target is sized against the
// scale actually on screen rather than against a scale we hope for.
const viewScale = ref(1)

const graph = computed(() =>
  buildTopology({
    resources: resources.value,
    tasks: workbench.tasks,
    spansByTask: spansByTask.value,
    scope: scope.value,
    windowSize: windowSize.value,
  }),
)

const layout = computed(() => layout2d(graph.value.nodes))

const drawnNodes = computed(() =>
  graph.value.nodes.map((node) => {
    // layout2d assigns every node of a known kind, and buildTopology only ever
    // emits known kinds.
    const position = layout.value.positions[node.id]
    const r = 12 + Math.min(node.usage || 0, 4) * 1.6
    return {
      ...node,
      x: position.x,
      y: position.y,
      r,
      // The painted dot is only 24–37 user units across. This transparent
      // circle keeps the pointer target above the 44 CSS px floor: the old
      // fixed 30 user units shrank to 36.3px once the stage (or the browser
      // zoom) scaled the SVG down, so the radius is converted against the
      // scale on screen and never drops below the previous user-unit floor.
      hitR: Math.max(r + 12, 30, 22 / viewScale.value),
      label: node.name.length > 18 ? `${node.name.slice(0, 17)}…` : node.name,
    }
  }),
)

const drawnEdges = computed(() =>
  graph.value.edges
    .map((edge, index) => ({
      ...edge,
      d: edgePath(layout.value.positions[edge.from], layout.value.positions[edge.to], index),
    }))
    .filter((edge) => edge.d),
)

const selectedResource = computed(
  () => resources.value.find((resource) => resource.id === selectedId.value) ?? null,
)
const selectedNode = computed(
  () => graph.value.nodes.find((node) => node.id === selectedId.value) ?? null,
)

function select(id) {
  selectedId.value = id
}

// --- data ---------------------------------------------------------------

let polling = false
let spanFlight = false
let pollTimer = null
let disposed = false
let catalogueTick = 0
let spanTick = 0

async function loadResources() {
  try {
    // `limit: 0` is the server's whole-catalogue window; a paged read would draw
    // a graph that silently misses every record outside the current page.
    const data = await listResources(undefined, { limit: 0 })
    resources.value = data?.resources || []
  } catch (error) {
    console.error('agentbuddy: topology catalogue failed', error)
  }
}

async function loadSpans() {
  if (spanFlight) return
  spanFlight = true
  try {
    const wanted = pickTaskWindow(workbench.tasks, windowSize.value)
    const next = { ...spansByTask.value }
    const keep = new Set(wanted.map((task) => task.id))
    for (const id of Object.keys(next)) if (!keep.has(id)) delete next[id]
    // A task's trace is read once, not once per tick: a finished task's spans
    // never change (they leave with the window), and a running one pushes new
    // spans on its own stream — see syncStreams. The minute-cadence refresh is
    // the safety net for a stream that died, not a per-tick fan-out of one
    // request per task per 5s.
    const refreshActive = spanTick % CATALOGUE_EVERY === 0
    spanTick += 1
    await Promise.all(
      wanted.map(async (task) => {
        const active = ACTIVE_STATES.includes(task?.status?.state)
        if (next[task.id] && !(active && refreshActive)) return
        try {
          const data = await getTaskSpans(task.id)
          next[task.id] = Array.isArray(data?.spans) ? data.spans : []
        } catch (error) {
          console.error('agentbuddy: topology spans failed', error)
        }
      }),
    )
    spansByTask.value = next
  } finally {
    spanFlight = false
  }
}

async function load() {
  if (polling || document.hidden) return
  polling = true
  try {
    const jobs = [workbench.refreshTasks()]
    // The first tick (mount) and every twelfth tick refresh the catalogue; the
    // tasks and spans keep their 5s cadence.
    if (catalogueTick % CATALOGUE_EVERY === 0) jobs.push(loadResources())
    catalogueTick += 1
    await Promise.all(jobs)
    await loadSpans()
    // The panel may have been left while the reads were in flight; subscribing
    // after teardown would leave an EventSource nobody closes.
    if (disposed) return
    syncStreams()
  } finally {
    polling = false
    loading.value = false
  }
}

// --- live task streams ---------------------------------------------------

const streams = new Map()

function syncStreams() {
  const active = new Set(
    workbench.tasks
      .filter((task) => ACTIVE_STATES.includes(task?.status?.state))
      .map((task) => task.id),
  )
  for (const [id, stream] of [...streams]) {
    if (!active.has(id)) {
      stream.close()
      streams.delete(id)
    }
  }
  for (const id of active) {
    if (streams.has(id)) continue
    streams.set(
      id,
      subscribeTaskEvents(id, 0, {
        status: () => {
          workbench.refreshTasks().then(syncStreams)
        },
        span: () => {
          refreshSpans(id)
        },
      }),
    )
  }
}

function stopStreams() {
  for (const stream of streams.values()) stream.close()
  streams.clear()
}

async function refreshSpans(id) {
  try {
    const data = await getTaskSpans(id)
    spansByTask.value = { ...spansByTask.value, [id]: Array.isArray(data?.spans) ? data.spans : [] }
  } catch (error) {
    console.error('agentbuddy: topology span refresh failed', error)
  }
}

// --- 3D canvas -----------------------------------------------------------

function currentTheme() {
  return globalThis.document?.documentElement?.dataset?.theme === 'light' ? 'light' : 'dark'
}

function reducedMotion() {
  return globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches === true
}

let mountToken = 0

async function mountScene() {
  const token = ++mountToken
  try {
    const THREE = await loadThree()
    // The chunk can land after the panel closed, after the canvas went away, or
    // after a newer mount started. Only the newest live mount owns a scene; a
    // stale one must not create a second animation loop that nobody disposes.
    if (disposed) return
    if (!canvasRef.value) return
    if (token !== mountToken) return
    const handle = createTopologyScene(THREE, {
      canvas: canvasRef.value,
      nodes: graph.value.nodes,
      edges: graph.value.edges,
      theme: currentTheme(),
      animate: !reducedMotion(),
    })
    if (!handle) {
      fallback.value = true
      mode.value = '2d'
      return
    }
    scene.value = handle
  } catch (error) {
    // A failure from a superseded mount is expected: the user already left 3D,
    // so it must not flip the live panel into its fallback state.
    if (token !== mountToken) return
    console.error('agentbuddy: topology 3D unavailable', error)
    fallback.value = true
    mode.value = '2d'
  }
}

function disposeScene() {
  scene.value?.dispose()
  scene.value = null
}

let themeObserver = null

function applyTheme() {
  scene.value?.setTheme(currentTheme())
}

// Only the 3D canvas calls these, and it exists only while the scene does.
function rotateBy(dx, dy) {
  scene.value.rotate(dx, dy)
}

function resetScene() {
  scene.value.reset()
}

function onResize() {
  scene.value?.resize()
  measureViewScale()
}

// The <svg> is width:100% with a 600px height cap, and browser zoom changes the
// CSS pixel it lays out in, so the same user-unit radius is a different number
// of CSS pixels on every stage. Measure the scale that is actually painted:
// over the viewBox in both axes, because the height cap can become the limit.
function measureViewScale() {
  const svg = svgRef.value
  if (!svg) {
    // The 3D view has no SVG; the value is only read by the 2D drawing.
    viewScale.value = 1
    return
  }
  const rect = svg.getBoundingClientRect()
  viewScale.value = rect.width > 0 && rect.height > 0
    ? Math.min(rect.width / layout.value.width, rect.height / layout.value.height)
    : 1
}

let drag = null

function onPointerDown(event) {
  drag = { x: event.clientX, y: event.clientY, moved: 0 }
  event.currentTarget.setPointerCapture?.(event.pointerId)
}

function onPointerMove(event) {
  if (!drag) return
  const dx = event.clientX - drag.x
  const dy = event.clientY - drag.y
  drag.x = event.clientX
  drag.y = event.clientY
  drag.moved += Math.abs(dx) + Math.abs(dy)
  if (drag.moved > 3) rotateBy(dx * 0.01, dy * 0.008)
}

function onPointerUp(event) {
  if (!drag) return
  const moved = drag.moved
  drag = null
  if (moved > 6) return
  pickAt(event)
}

function pickAt(event) {
  const rect = event.currentTarget.getBoundingClientRect()
  const x = event.clientX - rect.left
  const y = event.clientY - rect.top
  let best = null
  for (const node of scene.value.projectNodes()) {
    if (!node.visible) continue
    const distance = Math.hypot(node.x - x, node.y - y)
    if (distance <= 28 && (!best || distance < best.distance)) best = { id: node.id, distance }
  }
  if (best) select(best.id)
}

// --- lifecycle -----------------------------------------------------------

watch(mode, async (next) => {
  if (next === '3d') {
    await nextTick()
    await mountScene()
  } else {
    // A mount may still be waiting for the three chunk; invalidate it before
    // disposing what is already on screen.
    mountToken += 1
    disposeScene()
    // The SVG was not in the document while the canvas was, so every
    // measurement taken in that window stored 1 — and a layout that changed
    // behind the canvas never reached the flat drawing either. Re-measuring the
    // SVG that just came back is the one call the hit disc needs: without it
    // the radius stays at its 30-unit floor and drops below 44px as soon as the
    // stage is painted at less than 0.73 scale.
    await nextTick()
    measureViewScale()
  }
})

watch(graph, (next) => {
  scene.value?.update(next.nodes, next.edges)
})

// A new drawing (scope, window size, refreshed catalogue) means a new viewBox
// and possibly a new scale: re-measure once the SVG has painted.
watch(layout, () => nextTick(measureViewScale))

watch(windowSize, () => {
  loadSpans()
})

onMounted(async () => {
  // Every teardown handle exists before the first await, so leaving during the
  // initial read still clears the timer, the observer and the listener.
  themeObserver = new MutationObserver(applyTheme)
  themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
  window.addEventListener('resize', onResize)
  pollTimer = window.setInterval(() => {
    load()
  }, POLL_MS)
  await load()
  // The watch on `layout` covers later drawings; the first one lands here.
  await nextTick()
  measureViewScale()
})

onBeforeUnmount(() => {
  disposed = true
  // Invalidate a mount whose three chunk is still loading: it must not create a
  // scene after the panel is gone.
  mountToken += 1
  window.clearInterval(pollTimer)
  pollTimer = null
  stopStreams()
  disposeScene()
  themeObserver.disconnect()
  themeObserver = null
  window.removeEventListener('resize', onResize)
})
</script>

<template>
  <div class="stack">
    <div class="row row-wrap topo-toolbar">
      <div class="row" data-group="mode" role="group" :aria-label="t('graphLabel')">
        <button
          class="btn btn-sm"
          :class="mode === '2d' ? 'btn-primary' : 'btn-ghost'"
          type="button"
          :aria-pressed="mode === '2d'"
          @click="mode = '2d'"
        >
          {{ t('mode2d') }}
        </button>
        <button
          class="btn btn-sm"
          :class="mode === '3d' ? 'btn-primary' : 'btn-ghost'"
          type="button"
          :aria-pressed="mode === '3d'"
          @click="mode = '3d'"
        >
          {{ t('mode3d') }}
        </button>
      </div>
      <div class="row" data-group="scope" role="group" :aria-label="t('scopeInUse')">
        <button
          class="btn btn-sm"
          :class="scope === 'inUse' ? 'btn-primary' : 'btn-ghost'"
          type="button"
          :aria-pressed="scope === 'inUse'"
          @click="scope = 'inUse'"
        >
          {{ t('scopeInUse') }}
        </button>
        <button
          class="btn btn-sm"
          :class="scope === 'all' ? 'btn-primary' : 'btn-ghost'"
          type="button"
          :aria-pressed="scope === 'all'"
          @click="scope = 'all'"
        >
          {{ t('scopeAll') }}
        </button>
      </div>
      <div class="row" data-group="window" role="group" :aria-label="t('windowRecent')">
        <button
          class="btn btn-sm"
          :class="windowSize === 10 ? 'btn-primary' : 'btn-ghost'"
          type="button"
          :aria-pressed="windowSize === 10"
          @click="windowSize = 10"
        >
          {{ t('windowRecent') }}
        </button>
        <button
          class="btn btn-sm"
          :class="windowSize === 0 ? 'btn-primary' : 'btn-ghost'"
          type="button"
          :aria-pressed="windowSize === 0"
          @click="windowSize = 0"
        >
          {{ t('windowAll') }}
        </button>
      </div>
    </div>

    <section class="card topo-stage">
      <p v-if="graph.truncated" class="topo-note">{{ t('truncated') }}</p>

      <div v-if="loading" class="topo-empty">{{ t('empty') }}</div>

      <div v-else-if="!graph.nodes.length" class="topo-empty">
        <p>{{ t('empty') }}</p>
        <p class="muted">{{ t('emptyHint') }}</p>
      </div>

      <svg
        v-else-if="mode === '2d'"
        ref="svgRef"
        class="topo-svg"
        :viewBox="`0 0 ${layout.width} ${layout.height}`"
        role="img"
        :aria-label="t('graphLabel')"
      >
        <g class="topo-columns">
          <g v-for="column in layout.columns" :key="column.kind" class="topo-column">
            <text class="topo-column-title" :x="column.x" y="34" text-anchor="middle">
              {{ enumLabel('kind', column.kind) }}
            </text>
            <text class="topo-column-count" :x="column.x" y="54" text-anchor="middle">{{ column.count }}</text>
          </g>
        </g>
        <g class="topo-edges">
          <path
            v-for="edge in drawnEdges"
            :key="edge.id"
            class="topo-edge"
            :class="[edge.relation, edge.status, { active: edge.active }]"
            :d="edge.d"
          />
        </g>
        <g class="topo-nodes">
          <g
            v-for="node in drawnNodes"
            :key="node.id"
            class="topo-node"
            :class="[node.kind, { selected: node.id === selectedId, active: node.active }]"
            role="button"
            tabindex="0"
            :aria-label="node.name"
            @click="select(node.id)"
            @keydown.enter.prevent="select(node.id)"
            @keydown.space.prevent="select(node.id)"
          >
            <title>{{ node.name }}</title>
            <circle class="topo-hit" :cx="node.x" :cy="node.y" :r="node.hitR" />
            <circle class="topo-halo" :cx="node.x" :cy="node.y" :r="node.r + 6" />
            <circle class="topo-dot" :cx="node.x" :cy="node.y" :r="node.r" />
            <text class="topo-label" :x="node.x" :y="node.y + node.r + 16" text-anchor="middle">
              {{ node.label }}
            </text>
          </g>
        </g>
      </svg>

      <div v-else class="topo-canvas-wrap">
        <canvas
          ref="canvasRef"
          class="topo-canvas"
          tabindex="0"
          role="img"
          :aria-label="t('graphLabel')"
          @pointerdown="onPointerDown"
          @pointermove="onPointerMove"
          @pointerup="onPointerUp"
          @pointercancel="onPointerUp"
          @keydown.left.prevent="rotateBy(-0.15, 0)"
          @keydown.right.prevent="rotateBy(0.15, 0)"
          @keydown.up.prevent="rotateBy(0, -0.12)"
          @keydown.down.prevent="rotateBy(0, 0.12)"
        ></canvas>
        <div class="row row-wrap topo-canvas-bar">
          <span class="muted">{{ t('rotateHint') }}</span>
          <span class="spacer" />
          <button class="btn btn-ghost btn-sm" type="button" @click="resetScene">{{ t('resetView') }}</button>
        </div>
      </div>

      <p v-if="fallback" class="topo-note">{{ t('fallback2d') }}</p>

      <div class="row row-wrap topo-legend">
        <span class="legend-item">
          <svg class="topo-swatch flow" viewBox="0 0 34 4" aria-hidden="true"><line x1="0" y1="2" x2="34" y2="2" /></svg>
          {{ t('legendFlow') }}
        </span>
        <span class="legend-item">
          <svg class="topo-swatch bind" viewBox="0 0 34 4" aria-hidden="true"><line x1="0" y1="2" x2="34" y2="2" /></svg>
          {{ t('legendBind') }}
        </span>
        <span class="legend-item">
          <svg class="topo-swatch failed" viewBox="0 0 34 4" aria-hidden="true"><line x1="0" y1="2" x2="34" y2="2" /></svg>
          {{ t('legendFailed') }}
        </span>
        <span class="legend-item">
          <svg class="topo-swatch skipped" viewBox="0 0 34 4" aria-hidden="true"><line x1="0" y1="2" x2="34" y2="2" /></svg>
          {{ enumLabel('spanStatus', 'skipped') }}
        </span>
        <span class="legend-item">
          <svg class="topo-swatch waiting" viewBox="0 0 34 4" aria-hidden="true"><line x1="0" y1="2" x2="34" y2="2" /></svg>
          {{ enumLabel('spanStatus', 'input-required') }}
        </span>
      </div>
    </section>

    <div class="topo-lower">
      <section class="card stack topo-list">
        <h2 class="card-title">{{ t('listTitle') }}</h2>
        <p class="muted topo-list-hint">{{ t('listHint') }}</p>
        <div v-if="graph.nodes.length" class="topo-list-body">
          <button
            v-for="node in graph.nodes"
            :key="node.id"
            class="topo-row"
            :class="{ selected: node.id === selectedId }"
            type="button"
            :title="node.name"
            @click="select(node.id)"
          >
            <span class="kind-mark" :data-kind="node.kind" />
            <span class="topo-list-name">{{ node.name }}</span>
            <span class="chip">{{ node.usage }}</span>
            <span class="topo-list-state">{{ node.active ? t('active') : t('idle') }}</span>
          </button>
        </div>
        <p v-else class="muted">{{ t('empty') }}</p>
      </section>

      <section v-if="selectedResource" class="card stack topo-detail">
        <h2 class="card-title">{{ t('detailTitle') }}</h2>
        <div class="tag-row">
          <span class="chip"><strong>{{ nameOf(selectedResource) }}</strong></span>
          <span class="chip">{{ enumLabel('kind', selectedResource.kind) }}</span>
          <span class="chip">{{ selectedNode?.active ? t('active') : t('idle') }}</span>
          <StateDot :state="healthOf(selectedResource)" />
        </div>
        <dl class="topo-facts">
          <div>
            <dt>{{ t('detailKind') }}</dt>
            <dd>{{ enumLabel('kind', selectedResource.kind) }}</dd>
          </div>
          <div>
            <dt>{{ t('detailHealth') }}</dt>
            <dd>{{ enumLabel('health', healthOf(selectedResource)) }}</dd>
          </div>
          <div>
            <dt>{{ t('detailUsage') }}</dt>
            <dd>{{ selectedNode?.usage ?? 0 }}</dd>
          </div>
          <div>
            <dt>{{ t('detailEndpoint') }}</dt>
            <dd class="mono">{{ selectedResource.endpoint || '—' }}</dd>
          </div>
          <div>
            <dt>{{ t('detailCapabilities') }}</dt>
            <dd class="mono">{{ (selectedResource.capabilities ?? []).join(', ') || '—' }}</dd>
          </div>
          <div>
            <dt>{{ t('updatedAt') }}</dt>
            <dd class="mono">{{ selectedResource.updatedAt || '—' }}</dd>
          </div>
        </dl>
      </section>
    </div>
  </div>
</template>
