<script setup>
import { ref, computed, watch, onMounted } from 'vue'
import { useWorkbenchStore } from '../lib/workbench-store.js'
import { useCopy } from '../lib/use-copy.js'
import { errorMessage } from '../lib/errors.js'
import { batchGetResources } from '../lib/api.js'
import { resourceLabel } from '../lib/format.js'
import TaskCard from '../components/TaskCard.vue'
import BaseDialog from '../components/BaseDialog.vue'
import { Trash2 } from 'lucide-vue-next'

const { t } = useCopy('task')
const { t: ts } = useCopy('shell')
const workbench = useWorkbenchStore()
const filter = ref('all')
const showConfirm = ref(false)
const clearing = ref(false)
// A localized reason the clear did not happen, shown inside the confirmation so
// the dialog stays open on the operator's answer.
const error = ref('')
// What the server kept because those runs are still live: the list is empty of
// history, not of work, and the screen has to say which is which.
const notice = ref('')

const filters = [
  { key: 'all', label: t('filterAll') },
  { key: 'active', label: t('filterActive') },
  { key: 'waiting', label: t('filterWaiting') },
  { key: 'done', label: t('filterDone') },
]

const shown = computed(() => {
  const list = workbench.tasks
  if (filter.value === 'active') return list.filter((x) => ['submitted', 'working'].includes(x.status?.state))
  if (filter.value === 'waiting') return list.filter((x) => x.status?.state === 'input-required')
  if (filter.value === 'done') return list.filter((x) => ['completed', 'failed', 'canceled'].includes(x.status?.state))
  return list
})

// Names for the agents the visible rows point at, resolved through one batch
// read rather than a GET per card. The server caps a batch at 100 ids, so the
// set is sliced to that: rows past the ceiling keep their id, which is what the
// card shows anyway when the registry cannot name one.
const BATCH_LIMIT = 100
const names = ref({})
// True only when the whole lookup failed. A `missing` id is the server's
// definitive answer, so a card showing an id is not an error — but every card
// showing one because the call died is, and the page has to say so.
const namesStale = ref(false)

const resourceIds = computed(() => {
  const ids = []
  const seen = new Set()
  for (const task of shown.value) {
    if (!task.resourceId || seen.has(task.resourceId)) continue
    seen.add(task.resourceId)
    ids.push(task.resourceId)
  }
  return ids
})

async function lookupNames(ids) {
  const data = await batchGetResources(ids)
  const next = {}
  for (const resource of data?.resources || []) next[resource.id] = resourceLabel(resource)
  return next
}

async function resolveNames() {
  const ids = resourceIds.value.slice(0, BATCH_LIMIT)
  if (ids.length === 0) {
    names.value = {}
    namesStale.value = false
    return
  }
  // One retry, no backoff: the usual failure is the shell reconnecting to the
  // server mid-flight, and one re-ask costs a single request. Ids that come
  // back in `missing` are never retried — the server answered about them, and
  // asking again would only repeat the same answer.
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      names.value = await lookupNames(ids)
      namesStale.value = false
      return
    } catch {
      // Fall through to the retry; the second failure is reported below.
    }
  }
  // A failed lookup is still not a failed list: the cards keep their ids, and
  // the page offers a retry instead of silently showing identifiers.
  names.value = {}
  namesStale.value = true
}

watch(resourceIds, resolveNames, { immediate: true })

onMounted(() => workbench.refreshTasks())


function askClear() {
  error.value = ''
  notice.value = ''
  showConfirm.value = true
}

function cancelClear() {
  error.value = ''
  showConfirm.value = false
}

// The dialog closes only after the server answered, so a refusal is read in the
// place that asked the question; `clearing` keeps a double click to one request.
async function confirmClear() {
  if (clearing.value) return
  clearing.value = true
  error.value = ''
  notice.value = ''
  const result = await workbench.clearTasks()
  clearing.value = false
  if (result.code) {
    error.value = errorMessage(result.code) || errorMessage('internal_error')
    return
  }
  if (result.kept > 0) notice.value = t('clearAllKept').replace('{count}', String(result.kept))
  filter.value = 'all'
  showConfirm.value = false
}
</script>

<template>
  <div class="stack">
    <div class="page-head">
      <div>
        <h1>{{ t('title') }}</h1>
        <p class="sub">{{ t('subtitle') }}</p>
      </div>
      <div v-if="workbench.tasks.length" class="row">
        <button class="btn btn-ghost btn-sm task-clear" @click="askClear">
          <Trash2 :size="15" aria-hidden="true" /> {{ t('clearAll') }}
        </button>
      </div>
    </div>

    <p v-if="notice" class="banner">{{ notice }}</p>

    <div class="row row-wrap">
      <button
        v-for="f in filters"
        :key="f.key"
        class="btn btn-sm"
        :class="filter === f.key ? 'btn-primary' : 'btn-ghost'"
        @click="filter = f.key"
      >
        {{ f.label }}
      </button>
    </div>

    <p v-if="namesStale" class="muted row names-stale" data-test="names-stale">
      <span>{{ t('namesUnavailable') }}</span>
      <button class="btn btn-ghost btn-sm" @click="resolveNames">{{ ts('actionRetry') }}</button>
    </p>

    <div v-if="workbench.tasks.length === 0" class="empty">
      <p>{{ t('listEmpty') }}</p>
      <p class="muted" style="font-size:12px">{{ t('listEmptyNote') }}</p>
    </div>
    <div v-else class="grid grid-2">
      <TaskCard
        v-for="task in shown"
        :key="task.id"
        :task="task"
        :label="names[task.resourceId]"
      />
    </div>

    <BaseDialog
      v-model="showConfirm"
      :title="t('clearAllTitle')"
      :close-label="ts('actionClose')"
    >
      <p>{{ t('clearAllBody') }}</p>
      <p v-if="error" class="banner banner-error" data-test="clear-error">{{ error }}</p>
      <template #footer>
        <button class="btn btn-ghost btn-sm" :disabled="clearing" @click="cancelClear">
          {{ ts('actionCancel') }}
        </button>
        <button class="btn btn-danger btn-sm" :disabled="clearing" @click="confirmClear">
          {{ t('clearAll') }}
        </button>
      </template>
    </BaseDialog>
  </div>
</template>
