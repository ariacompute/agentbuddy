<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { useCopy } from '../lib/use-copy.js'
import { listKnowledge } from '../lib/api.js'
import { errorMessage } from '../lib/errors.js'

// `/api/knowledge` shipped with the RAG slice and had a wrapper no screen ever
// called, so the chunks an agent can quote were only visible through curl. The
// screen is deliberately read-only: retrieval belongs to the task, and this is
// the operator's view of what is in there.
const { t } = useCopy('hub')
const { t: to } = useCopy('ops')
// The pager copy is shared with the catalogue: same window, same words.
const { t: tp } = useCopy('org')

// The corpus is read one server-side window at a time: agenthub reports the
// size of the whole filtered set with every page, so the screen never holds —
// or counts — a corpus it cannot see. `limit: 0` is the server's whole-list
// window and is never sent here.
const PAGE_SIZES = [10, 25, 50]
const chunks = ref([])
const total = ref(0)
const pageSize = ref(PAGE_SIZES[0])
const pageIndex = ref(0)
const agent = ref('')
const loading = ref(true)
const error = ref('')
// A server built without the RAG slice answers 503 feature_unavailable; that is
// a switch, not a fault, and the screen says so instead of showing "no chunks".
const featureOff = ref(false)

/** Applies one page. A server that predates the envelope answers a bare array
 *  and no total, and then the page it sent is all there is. */
function applyPage(data) {
  chunks.value = Array.isArray(data) ? data : data?.chunks || []
  total.value = Array.isArray(data) || !Number.isFinite(data?.total) ? chunks.value.length : data.total
}

async function load() {
  loading.value = true
  error.value = ''
  try {
    applyPage(await listKnowledge(agent.value.trim(), {
      limit: pageSize.value,
      offset: pageIndex.value * pageSize.value,
    }))
    featureOff.value = false
  } catch (e) {
    // A failed window is not a page: keep the state honest so the pager does
    // not describe rows that are not on screen.
    total.value = 0
    chunks.value = []
    if (e.code === 'feature_unavailable') {
      featureOff.value = true
    } else {
      error.value = errorMessage(e.code) || e.message
    }
  } finally {
    loading.value = false
  }
}

// The pager describes the window the server reported, not one inferred from the
// rows: an offset past the end is an empty page with an honest range.
const pageCount = computed(() => Math.max(1, Math.ceil(total.value / pageSize.value)))
const rangeStart = computed(() => (chunks.value.length === 0 ? 0 : pageIndex.value * pageSize.value + 1))
const rangeEnd = computed(() =>
  chunks.value.length === 0 ? 0 : Math.min(total.value, pageIndex.value * pageSize.value + chunks.value.length),
)
const canPrev = computed(() => pageIndex.value > 0)
const canNext = computed(() => pageIndex.value + 1 < pageCount.value)
const rangeLabel = computed(() =>
  tp('pageRange')
    .replace('{from}', String(rangeStart.value))
    .replace('{to}', String(rangeEnd.value))
    .replace('{total}', String(total.value)),
)

function prevPage() {
  if (!canPrev.value) return
  pageIndex.value -= 1
  load()
}

function nextPage() {
  if (!canNext.value) return
  pageIndex.value += 1
  load()
}

// A different agent is a different corpus, so it starts at its first page.
function loadFirstPage() {
  pageIndex.value = 0
  load()
}

watch(pageSize, loadFirstPage)
onMounted(load)
</script>

<template>
  <div class="stack">
    <div class="page-head">
      <div>
        <h1>{{ t('knowledgeTitle') }}</h1>
        <p class="sub">{{ to('knowledgeSub') }}</p>
      </div>
      <button class="btn btn-ghost btn-sm" :disabled="loading" @click="load">{{ t('sbRefresh') }}</button>
    </div>

    <section class="card stack">
      <label class="field">
        <span>{{ to('knowledgeAgent') }}</span>
        <input v-model="agent" type="text" placeholder="agent-…" @keyup.enter="loadFirstPage" />
      </label>
      <div class="row" style="gap:8px">
        <span class="chip">{{ total }}</span>
        <button class="btn btn-sm" :disabled="loading" @click="loadFirstPage">{{ t('sbRefresh') }}</button>
      </div>
    </section>

    <nav v-if="total > 0" class="pager" :aria-label="tp('paginationLabel')">
      <button class="btn btn-ghost btn-sm" :disabled="!canPrev" @click="prevPage">{{ tp('pagePrev') }}</button>
      <span class="pager-range mono">{{ rangeLabel }}</span>
      <button class="btn btn-ghost btn-sm" :disabled="!canNext" @click="nextPage">{{ tp('pageNext') }}</button>
      <label class="row pager-size">
        <span>{{ tp('pageSize') }}</span>
        <select v-model.number="pageSize">
          <option v-for="size in PAGE_SIZES" :key="size" :value="size">{{ size }}</option>
        </select>
      </label>
    </nav>

    <div v-if="error" class="banner banner-error">
      <span>{{ error }}</span>
      <button class="btn btn-ghost btn-sm" @click="load">{{ t('sbRetry') }}</button>
    </div>

    <section v-else-if="featureOff" class="card stack">
      <h2 class="card-title">{{ t('knowledgeTitle') }}</h2>
      <p class="muted" style="font-size:12px">{{ t('featureOff') }}</p>
    </section>

    <div v-else-if="loading" class="empty"><p class="muted">…</p></div>
    <div v-else-if="chunks.length === 0" class="empty"><p>{{ t('knowledgeEmpty') }}</p></div>

    <section v-else class="stack">
      <article v-for="chunk in chunks" :key="chunk.id" class="card stack" style="gap:6px">
        <div class="row" style="justify-content:space-between;gap:8px">
          <code class="mono muted" style="font-size:11px">{{ chunk.agentId || '—' }}</code>
          <span v-if="chunk.createdAt" class="muted" style="font-size:11px">{{ chunk.createdAt }}</span>
        </div>
        <p style="white-space:pre-wrap">{{ chunk.chunkText }}</p>
        <p v-if="chunk.sourceRef" class="muted" style="font-size:12px">
          {{ to('knowledgeSource') }}: <code class="mono">{{ chunk.sourceRef }}</code>
        </p>
      </article>
    </section>
  </div>
</template>
