<script setup>
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { checkHealth, getTask, cancelTask, resumeTask, subscribeTaskEvents } from '../lib/api.js'
import { useCopy } from '../lib/use-copy.js'
import { errorMessage } from '../lib/errors.js'
import { buildAttachmentParts } from '../lib/attachments.js'
import { supportsResumeAttachments } from '../lib/server-version.js'
import { formatDuration } from '../lib/format.js'
import StateDot from '../components/StateDot.vue'
import ArtifactList from '../components/ArtifactList.vue'
import AttachmentPicker from '../components/AttachmentPicker.vue'
import { Ban, Send, ArrowLeft } from 'lucide-vue-next'

const props = defineProps({ id: { type: String, required: true } })
const { t } = useCopy('task')

const task = ref(null)
const loading = ref(true)
const errorCode = ref(null)
const answer = ref('')
const resumeError = ref('')
const serverVersion = ref(null)
const picker = ref(null)
const acting = ref(false)
let sub = null

const STEPS = ['submitted', 'working', 'completed']
const ORDER = { submitted: 0, working: 1, 'input-required': 1, completed: 2, failed: 2, canceled: 2 }
const state = computed(() => task.value?.status?.state)
const isWaiting = computed(() => state.value === 'input-required')
const isActive = computed(() => ['submitted', 'working'].includes(state.value))
const attachmentsSupported = computed(() => supportsResumeAttachments(serverVersion.value))
const spans = computed(() => task.value?.spans || [])

// The server's span carries `label` (hub/trace.go); older builds sent `name`.
// Reading only one of them renders an empty column against the other.
const spanLabel = (span) => span.label || span.name || ''

// Span outcomes are ok / error / input-required / skipped, while the dot knows
// the task states; map the two that differ and leave the rest to the stylesheet.
const spanState = (span) => {
  if (span.status === 'ok') return 'completed'
  if (span.status === 'error') return 'failed'
  return span.status || 'failed'
}

function reached(step) {
  const cur = ORDER[state.value]
  return cur !== undefined && ORDER[step] !== undefined && cur >= ORDER[step]
}

async function load() {
  loading.value = true
  try {
    task.value = await getTask(props.id)
    // Attachments on resume only reach the agent on agenthub >= v1.29.0.
    // A health probe failure leaves the capability unknown (fail open), so a
    // transient /healthz error never disables text-only resumes.
    try {
      const health = await checkHealth()
      serverVersion.value = health?.version || null
    } catch {
      serverVersion.value = null
    }
    subscribe()
  } catch (e) {
    errorCode.value = e.code
  } finally {
    loading.value = false
  }
}

function subscribe() {
  if (sub) sub.close()
  sub = subscribeTaskEvents(props.id, task.value?.lastSeq, {
    status: (data) => { if (data?.status) task.value = { ...task.value, ...data, status: data.status } },
    artifact: (data) => { if (data?.artifacts) task.value = { ...task.value, artifacts: data.artifacts } },
  })
}

async function cancel() {
  acting.value = true
  try { await cancelTask(props.id); await load() } finally { acting.value = false }
}

async function resume() {
  acting.value = true
  resumeError.value = ''
  try {
    const parts = await buildAttachmentParts(picker.value.getAttachments())
    if (parts.length && !attachmentsSupported.value) {
      resumeError.value = t('resumeAttachmentsUnsupported')
      return
    }
    await resumeTask(props.id, answer.value, parts)
    answer.value = ''
    picker.value.clear()
    await load()
  } catch (e) {
    resumeError.value = errorMessage(e.code) || e.message || String(e)
  } finally {
    acting.value = false
  }
}

onMounted(load)
onUnmounted(() => sub && sub.close())
</script>

<template>
  <div class="task-page">
    <!-- The way back sits outside the loaded/unloaded branches: the screen may
         open from a notification deep link, and a task that fails to load must
         still leave the operator somewhere to go. A router link, not
         history.back(), so it cannot land outside the app. -->
    <RouterLink class="btn btn-ghost task-back" to="/tasks">
      <ArrowLeft :size="16" class="task-back-icon" aria-hidden="true" />
      {{ t('backToTasks') }}
    </RouterLink>

    <div class="stack" v-if="task">
      <div class="page-head">
        <div>
          <div class="row" style="gap:10px">
            <h1>{{ task.resourceId || task.id }}</h1>
            <StateDot :state="state" />
          </div>
          <p class="sub mono">{{ task.id }}</p>
        </div>
        <div class="row">
          <button v-if="isActive || isWaiting" class="btn btn-sm btn-danger" :disabled="acting" @click="cancel">
            <Ban :size="15" /> {{ t('cancel') }}
          </button>
        </div>
      </div>

      <div class="timeline">
        <template v-for="(step, i) in STEPS" :key="step">
          <span class="sep" v-if="i > 0" />
          <span class="step" :data-on="reached(step)">{{ step }}</span>
        </template>
        <span class="sep" />
        <span class="step" :data-on="isWaiting">input-required</span>
      </div>

      <section class="stack" v-if="isWaiting">
        <h2 class="card-title">{{ t('approvalTitle') }}</h2>
        <p class="muted" style="font-size:13px">{{ t('approvalBody') }}</p>
        <div class="card stack">
          <textarea v-model="answer" :placeholder="t('resumePlaceholder')" />
          <AttachmentPicker ref="picker" :disabled="acting" />
          <p v-if="!attachmentsSupported" class="banner" role="status">{{ t('resumeAttachmentsUnsupported') }}</p>
          <p v-if="resumeError" class="banner banner-error" role="alert">{{ resumeError }}</p>
          <div class="row" style="justify-content:flex-end">
            <button class="btn btn-primary btn-sm" :disabled="acting" @click="resume">
              <Send :size="15" /> {{ t('resumeSubmit') }}
            </button>
          </div>
        </div>
      </section>

      <section class="stack">
        <h2 class="card-title">{{ t('spans') }}</h2>
        <div v-if="spans.length === 0" class="muted" style="font-size:12px">{{ t('spansEmpty') }}</div>
        <div v-else class="spans">
          <div v-for="(span, i) in spans" :key="i" class="span-row">
            <span class="state-dot" :data-state="spanState(span)" />
            <span class="name truncate">{{ spanLabel(span) }}</span>
            <span class="spacer" />
            <span class="dur">{{ formatDuration(span.durationMs) }}</span>
          </div>
        </div>
      </section>

      <section class="stack">
        <h2 class="card-title">{{ t('artifacts') }}</h2>
        <ArtifactList :artifacts="task.artifacts || []" />
      </section>
    </div>
    <div v-else-if="errorCode" class="empty">
      <p>{{ t('notFound') }}</p>
    </div>
  </div>
</template>
