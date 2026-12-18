<script setup>
import { reactive, ref, computed, watch, onMounted, onBeforeUnmount } from 'vue'
import { listResources, createResource, getResource, updateResource } from '../lib/api.js'
import { useWorkbenchStore } from '../lib/workbench-store.js'
import { useCopy } from '../lib/use-copy.js'
import { enumLabel } from '../lib/use-copy.js'
import { formatBytes, formatDuration, resourceLabel } from '../lib/format.js'
import { errorMessage } from '../lib/errors.js'
import {
  FIELD_INPUT_IDS,
  MODEL_AUTH_MODES,
  PROVIDER_MODES,
  buildModelKindConfig,
  clearModelApiKey,
  fieldErrorId,
  initialModelAuthMode,
  invalidFieldPaths,
  missingRequiredFields,
  requiredFieldPaths,
  setModelProviderMode,
  switchModelAuthMode,
  withModelApiKey,
} from '../lib/model-config.js'
import PersonaAvatar from '../components/PersonaAvatar.vue'
import SkillManualPanel from '../components/SkillManualPanel.vue'
import TopologyPanel from '../components/TopologyPanel.vue'

const { t } = useCopy('org')
const { t: to } = useCopy('ops')
const { t: ts } = useCopy('shell')
const workbench = useWorkbenchStore()

// The catalogue is the default view; the topology tab is mounted lazily so its
// polling and 3D chunk only exist while someone is looking at the graph.
const tab = ref('catalog')

// The catalogue is read one server-side window at a time: agenthub reports the
// size of the whole filtered set with each page, so this screen never has to
// hold — or count — every registered resource. Only the current page is here.
const PAGE_SIZES = [25, 50, 100]
const resources = ref([])
const counts = ref({})
const health = ref({})
const total = ref(0)
const skills = ref([])
const loading = ref(true)
const pageSize = ref(PAGE_SIZES[0])
const pageIndex = ref(0)
const kindFilter = ref('')
const query = ref('')

const kinds = ['model', 'agent', 'mcp', 'skill', 'cli', 'custom']

// `POST /api/resources` had a wrapper and no form, so registering anything meant
// curl. The catalogue is the console's front door; it should not be the one place
// that needs a terminal.
const form = reactive({ kind: 'agent', name: '', version: '', endpoint: '' })
// Model descriptors are edited as one object so create and edit share the same
// write-only API key rules; the auth mode is UI state, not stored config.
const modelConfig = ref({ provider_mode: 'mock' })
const modelAuthMode = ref('env')
const editingEntry = ref(null)
const editingId = ref('')
const creating = ref(false)
const created = ref('')
const formError = ref('')
const showValidation = ref(false)

const providerMode = computed(() => modelConfig.value.provider_mode || 'mock')
const savedKeyPrompt = computed(() =>
  Boolean(modelConfig.value.api_key_configured && !modelConfig.value.clear_api_key),
)
const requiredFields = computed(() => {
  const out = {}
  for (const path of requiredFieldPaths(form, modelConfig.value, modelAuthMode.value)) out[path] = true
  return out
})
const missingFields = computed(() =>
  missingRequiredFields(form, modelConfig.value, modelAuthMode.value),
)
const invalidFields = computed(() =>
  invalidFieldPaths(form, modelConfig.value, modelAuthMode.value),
)
const fieldErrors = computed(() => {
  const out = {}
  if (!showValidation.value) return out
  for (const path of missingFields.value) out[path] = to('resourceRequired')
  for (const path of invalidFields.value) {
    if (path === 'model.provider_mode') out[path] = to('resourceInvalidProviderMode')
    else if (path === 'model.endpoint') out[path] = to('resourceInvalidEndpoint')
    else if (path === 'model.api_key') out[path] = to('resourceInvalidApiKeyLength')
    else out[path] = to('resourceInvalidApiKeyEnv')
  }
  return out
})
const hasValidationErrors = computed(() => Object.keys(fieldErrors.value).length > 0)
const hasInvalidFields = computed(() => invalidFields.value.length > 0)

/** Applies one page. A server that predates paging answers without `total`, and
 *  then the page it sent is the whole catalogue it has. */
function applyPage(data) {
  resources.value = data.resources || []
  counts.value = data.counts || {}
  health.value = data.health || {}
  total.value = Number.isFinite(data.total) ? data.total : resources.value.length
}

async function load() {
  try {
    applyPage(await listResources(kindFilter.value || undefined, {
      q: query.value.trim() || undefined,
      limit: pageSize.value,
      offset: pageIndex.value * pageSize.value,
    }))
  } catch (e) {
    console.error('agentbuddy: org load failed', e)
  } finally {
    loading.value = false
  }
}

/**
 * Reads the skill manuals on their own, without the window.
 *
 * The chart above is one page of a mixed catalogue, so a page that happens to
 * hold no skill would read as "no skills registered". `limit: 0` is the server's
 * "everything" window, which is exactly the question this section asks. The
 * local kind check keeps an entry out of Skills when an older server ignored
 * `kind=`; a stray row must not appear twice.
 */
async function loadSkills() {
  try {
    const data = await listResources('skill', { limit: 0 })
    skills.value = (data.resources || []).filter((entry) => entry.kind === 'skill')
  } catch {
    skills.value = []
  }
}

function setModelField(field, value) {
  if (field === 'provider_mode') {
    modelConfig.value = setModelProviderMode(modelConfig.value, value)
    return
  }
  const next = { ...modelConfig.value }
  if (value === '') delete next[field]
  else next[field] = value
  modelConfig.value = next
}

function switchAuth(next) {
  if (next === modelAuthMode.value) return
  modelAuthMode.value = next
  modelConfig.value = switchModelAuthMode(modelConfig.value, next)
}

function onApiKeyInput(value) {
  modelConfig.value = withModelApiKey(modelConfig.value, value)
}

function onClearApiKey() {
  modelConfig.value = clearModelApiKey(modelConfig.value)
}

function focusField(path) {
  const target = document.getElementById(FIELD_INPUT_IDS[path])
  if (target) target.focus()
}

function resetDraft() {
  form.name = ''
  form.version = ''
  form.endpoint = ''
  modelConfig.value = { provider_mode: 'mock' }
  modelAuthMode.value = 'env'
  editingEntry.value = null
  showValidation.value = false
}

function cancelEdit() {
  resetDraft()
  formError.value = ''
  created.value = ''
}

async function startEdit(resource) {
  if (creating.value || editingId.value) return
  editingId.value = resource.id
  formError.value = ''
  created.value = ''
  showValidation.value = false
  try {
    const record = await getResource(resource.id)
    const model = { ...(record.kind_config?.model || {}) }
    editingEntry.value = record
    form.kind = record.kind || 'model'
    form.name = record.name || ''
    form.version = record.version || ''
    form.endpoint = record.endpoint || model.endpoint || ''
    modelConfig.value = model
    modelAuthMode.value = initialModelAuthMode(model)
  } catch (e) {
    formError.value = errorMessage(e.code) || e.message
  } finally {
    editingId.value = ''
  }
}

function buildCreatePayload(name) {
  const body = {
    kind: form.kind,
    name,
    display_name: name,
    version: form.version.trim(),
    endpoint: form.endpoint.trim(),
  }
  if (form.kind === 'model') {
    body.kind_config = buildModelKindConfig(modelConfig.value, form, modelAuthMode.value)
  }
  return body
}

function buildUpdatePayload(entry, name) {
  return {
    ...entry,
    kind: form.kind,
    name,
    display_name: entry.display_name || name,
    version: form.version.trim(),
    endpoint: form.endpoint.trim(),
    kind_config: {
      ...(entry.kind_config || {}),
      model: buildModelKindConfig(modelConfig.value, form, modelAuthMode.value).model,
    },
  }
}

async function submit() {
  if (creating.value) return
  const missing = missingFields.value
  const invalid = invalidFields.value
  if (missing.length || invalid.length) {
    showValidation.value = true
    focusField(missing[0] || invalid[0])
    return
  }
  const name = form.name.trim()
  const editing = editingEntry.value
  creating.value = true
  formError.value = ''
  created.value = ''
  try {
    const entry = editing
      ? await updateResource(editing.id, buildUpdatePayload(editing, name))
      : await createResource(buildCreatePayload(name))
    created.value = entry?.id || name
    resetDraft()
    await load()
    if (!editing) await loadSkills()
  } catch (e) {
    formError.value = errorMessage(e.code) || e.message
  } finally {
    creating.value = false
  }
}

// The tab strip states the whole catalogue, which is why the server computes the
// counts without the kind filter: a tab must not read "0" because the page in
// view happens to belong to another kind.
const kindTabs = computed(() => [
  { key: '', label: t('kindAll'), count: total.value },
  ...kinds.map((kind) => ({ key: kind, label: enumLabel('kind', kind), count: counts.value[kind] || 0 })),
])

const byKind = computed(() => {
  const map = {}
  for (const k of kinds) map[k] = []
  for (const r of resources.value) (map[r.kind] || (map[r.kind] = [])).push(r)
  return map
})

const healthEntries = computed(() =>
  Object.entries(health.value).map(([key, count]) => ({ key, label: enumLabel('health', key), count })),
)

// The pager describes the window the server reported, not one inferred from the
// rows: an offset past the end is an empty page with an honest range.
const pageCount = computed(() => Math.max(1, Math.ceil(total.value / pageSize.value)))
// An empty page (the server shrank the set under us, or the offset is past the
// end) has no rows: report 0–0 rather than 26–25 of 25.
const rangeStart = computed(() => (resources.value.length === 0 ? 0 : pageIndex.value * pageSize.value + 1))
const rangeEnd = computed(() =>
  resources.value.length === 0 ? 0 : Math.min(total.value, pageIndex.value * pageSize.value + resources.value.length),
)
const canPrev = computed(() => pageIndex.value > 0)
const canNext = computed(() => pageIndex.value + 1 < pageCount.value)
const rangeLabel = computed(() =>
  t('pageRange')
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

// A filter change starts at the first page: staying on page four of a result set
// that just shrank to two pages would show an empty grid over a catalogue that
// still has rows.
function reloadFromFirstPage() {
  pageIndex.value = 0
  load()
}

watch([kindFilter, pageSize], reloadFromFirstPage)

// The search runs on the server, so one keystroke must not become one request:
// 250ms is short enough to feel live and long enough to type a word.
let searchTimer = null
watch(query, () => {
  clearTimeout(searchTimer)
  searchTimer = setTimeout(reloadFromFirstPage, 250)
})
onBeforeUnmount(() => clearTimeout(searchTimer))

const budget = computed(() => {
  const tasks = workbench.tasks
  const states = {}
  let bytes = 0
  let ms = 0
  for (const task of tasks) {
    const s = task.status?.state || 'unknown'
    states[s] = (states[s] || 0) + 1
    for (const a of task.artifacts || []) {
      for (const p of a.parts || []) {
        if (p.file?.bytes) bytes += p.file.bytes.length
      }
    }
    ms += task.status?.durationMs || 0
  }
  return {
    total: tasks.length,
    running: states.working || 0,
    waiting: states['input-required'] || 0,
    bytes,
    ms,
  }
})

onMounted(() => {
  load()
  loadSkills()
})
</script>

<template>
  <div class="stack">
    <div class="page-head">
      <div>
        <h1>{{ t('title') }}</h1>
        <p class="sub">{{ t('subtitle') }}</p>
      </div>
    </div>

    <div class="row row-wrap" role="group" :aria-label="t('tabGroup')">
      <button
        class="btn btn-sm"
        :class="tab === 'catalog' ? 'btn-primary' : 'btn-ghost'"
        type="button"
        :aria-pressed="tab === 'catalog'"
        @click="tab = 'catalog'"
      >
        {{ t('tabCatalog') }}
      </button>
      <button
        class="btn btn-sm"
        :class="tab === 'topology' ? 'btn-primary' : 'btn-ghost'"
        type="button"
        :aria-pressed="tab === 'topology'"
        @click="tab = 'topology'"
      >
        {{ t('tabTopology') }}
      </button>
    </div>

    <template v-if="tab === 'catalog'">

    <section class="card stack">
      <h2 class="card-title">{{ editingEntry ? to('resourceEditTitle') : to('resourceTitle') }}</h2>
      <div class="grid grid-2" style="gap:12px">
        <label class="field">
          <span>{{ to('resourceKind') }}</span>
          <select v-model="form.kind" :disabled="Boolean(editingEntry)">
            <option v-for="k in kinds" :key="k" :value="k">{{ enumLabel('kind', k) }}</option>
          </select>
        </label>
        <label class="field">
          <span>
            {{ to('resourceName') }}
            <span class="required-mark" aria-hidden="true">*</span>
            <span class="sr-only">{{ to('resourceRequired') }}</span>
          </span>
          <input
            id="resource-name"
            v-model="form.name"
            type="text"
            placeholder="my-agent"
            aria-required="true"
            :aria-invalid="fieldErrors.name ? 'true' : undefined"
            :aria-describedby="fieldErrors.name ? fieldErrorId('name') : undefined"
          />
          <p v-if="fieldErrors.name" :id="fieldErrorId('name')" class="field-error" role="alert">
            {{ fieldErrors.name }}
          </p>
        </label>
        <label class="field">
          <span>{{ to('resourceVersion') }}</span>
          <input v-model="form.version" type="text" placeholder="1.0.0" />
        </label>
        <label class="field">
          <span>
            {{ to('resourceEndpoint') }}
            <template v-if="requiredFields['model.endpoint']">
              <span class="required-mark" aria-hidden="true">*</span>
              <span class="sr-only">{{ to('resourceRequired') }}</span>
            </template>
          </span>
          <input
            id="resource-endpoint"
            v-model="form.endpoint"
            type="text"
            placeholder="https://"
            :aria-required="requiredFields['model.endpoint'] ? 'true' : undefined"
            :aria-invalid="fieldErrors['model.endpoint'] ? 'true' : undefined"
            :aria-describedby="fieldErrors['model.endpoint'] ? fieldErrorId('model.endpoint') : undefined"
          />
          <p
            v-if="fieldErrors['model.endpoint']"
            :id="fieldErrorId('model.endpoint')"
            class="field-error"
            role="alert"
          >
            {{ fieldErrors['model.endpoint'] }}
          </p>
        </label>
      </div>

      <div v-if="form.kind === 'model'" class="stack" style="gap:12px">
        <h3>{{ to('resourceModelTitle') }}</h3>
        <div class="grid grid-2" style="gap:12px">
          <label class="field">
            <span>{{ to('resourceProviderMode') }}</span>
            <select
              id="resource-provider-mode"
              :value="providerMode"
              :aria-invalid="fieldErrors['model.provider_mode'] ? 'true' : undefined"
              :aria-describedby="fieldErrors['model.provider_mode'] ? fieldErrorId('model.provider_mode') : undefined"
              @change="setModelField('provider_mode', $event.target.value)"
            >
              <option v-for="m in PROVIDER_MODES" :key="m" :value="m">{{ enumLabel('providerMode', m) }}</option>
            </select>
            <p
              v-if="fieldErrors['model.provider_mode']"
              :id="fieldErrorId('model.provider_mode')"
              class="field-error"
              role="alert"
            >
              {{ fieldErrors['model.provider_mode'] }}
            </p>
          </label>
          <template v-if="providerMode === 'openai_compatible'">
            <label class="field">
              <span>{{ to('resourceModelId') }}</span>
              <input
                id="resource-model-id"
                type="text"
                placeholder="gpt-4o-mini"
                :value="modelConfig.model_id ?? ''"
                @input="setModelField('model_id', $event.target.value)"
              />
            </label>
            <label class="field">
              <span>{{ to('resourceAuthMode') }}</span>
              <select
                id="resource-auth-mode"
                :value="modelAuthMode"
                @change="switchAuth($event.target.value)"
              >
                <option v-for="a in MODEL_AUTH_MODES" :key="a" :value="a">
                  {{ a === 'env' ? to('resourceAuthEnv') : to('resourceAuthDirect') }}
                </option>
              </select>
            </label>
            <label v-if="modelAuthMode === 'env'" class="field">
              <span>{{ to('resourceAuthEnv') }}</span>
              <input
                id="resource-api-key-env"
                type="text"
                placeholder="OPENAI_API_KEY"
                :value="modelConfig.api_key_env ?? ''"
                :aria-invalid="fieldErrors['model.api_key_env'] ? 'true' : undefined"
                :aria-describedby="fieldErrors['model.api_key_env'] ? fieldErrorId('model.api_key_env') : undefined"
                @input="setModelField('api_key_env', $event.target.value)"
              />
              <p
                v-if="fieldErrors['model.api_key_env']"
                :id="fieldErrorId('model.api_key_env')"
                class="field-error"
                role="alert"
              >
                {{ fieldErrors['model.api_key_env'] }}
              </p>
            </label>
            <div v-else class="field">
              <label for="resource-api-key">
                {{ to('resourceApiKey') }}
                <span v-if="requiredFields['model.api_key']" class="required-mark" aria-hidden="true">*</span>
                <span v-if="requiredFields['model.api_key']" class="sr-only">{{ to('resourceRequired') }}</span>
              </label>
              <input
                id="resource-api-key"
                type="password"
                autocomplete="new-password"
                spellcheck="false"
                :placeholder="savedKeyPrompt ? to('resourceApiKeySavedPlaceholder') : to('resourceApiKeyPlaceholder')"
                :value="modelConfig.api_key ?? ''"
                :aria-required="requiredFields['model.api_key'] ? 'true' : undefined"
                :aria-invalid="fieldErrors['model.api_key'] ? 'true' : undefined"
                :aria-describedby="fieldErrors['model.api_key'] ? fieldErrorId('model.api_key') : undefined"
                @input="onApiKeyInput($event.target.value)"
              />
              <p class="muted" style="font-size:11px">{{ to('resourceApiKeyHint') }}</p>
              <p
                v-if="fieldErrors['model.api_key']"
                :id="fieldErrorId('model.api_key')"
                class="field-error"
                role="alert"
              >
                {{ fieldErrors['model.api_key'] }}
              </p>
              <button
                v-if="savedKeyPrompt"
                class="btn btn-ghost btn-sm"
                type="button"
                @click="onClearApiKey"
              >
                {{ to('resourceApiKeyClear') }}
              </button>
              <p v-if="modelConfig.clear_api_key" class="muted" style="font-size:11px">
                {{ to('resourceApiKeyClearPending') }}
              </p>
            </div>
          </template>
        </div>
      </div>

      <div class="row row-wrap" style="gap:10px">
        <button class="btn btn-sm" :disabled="creating" @click="submit">
          {{ editingEntry ? ts('actionSave') : to('resourceCreate') }}
        </button>
        <button
          v-if="editingEntry"
          class="btn btn-ghost btn-sm"
          :disabled="creating"
          @click="cancelEdit"
        >
          {{ ts('actionCancel') }}
        </button>
        <span v-if="created" class="muted" style="font-size:12px">{{ to('resourceNew') }}: <code class="mono">{{ created }}</code></span>
      </div>
      <p v-if="hasValidationErrors" class="field-error validation-summary" role="alert">
        {{ hasInvalidFields ? to('resourceInvalidSummary') : to('resourceRequiredSummary') }}
      </p>
      <p v-if="formError" class="muted" style="font-size:12px">{{ formError }}</p>
    </section>

    <section class="stack">
      <h2 class="card-title">{{ t('chartTitle') }}</h2>
      <p class="muted" style="font-size:12px">{{ t('chartNote') }}</p>

      <div class="row row-wrap" role="group" :aria-label="t('kindLabel')">
        <button
          v-for="tab in kindTabs"
          :key="tab.key"
          class="btn btn-sm"
          :class="kindFilter === tab.key ? 'btn-primary' : 'btn-ghost'"
          @click="kindFilter = tab.key"
        >
          {{ tab.label }} <span class="chip">{{ tab.count }}</span>
        </button>
      </div>

      <input
        v-model="query"
        class="org-search"
        type="search"
        :placeholder="t('searchPlaceholder')"
        :aria-label="t('searchPlaceholder')"
      />

      <nav v-if="total > 0" class="pager" :aria-label="t('paginationLabel')">
        <button class="btn btn-ghost btn-sm" :disabled="!canPrev" @click="prevPage">{{ t('pagePrev') }}</button>
        <span class="pager-range mono">{{ rangeLabel }}</span>
        <button class="btn btn-ghost btn-sm" :disabled="!canNext" @click="nextPage">{{ t('pageNext') }}</button>
        <label class="row pager-size">
          <span>{{ t('pageSize') }}</span>
          <select v-model.number="pageSize">
            <option v-for="size in PAGE_SIZES" :key="size" :value="size">{{ size }}</option>
          </select>
        </label>
      </nav>

      <div v-if="healthEntries.length" class="row row-wrap org-health">
        <span class="muted" style="font-size:12px">{{ t('healthSummary') }}</span>
        <span v-for="entry in healthEntries" :key="entry.key" class="chip">
          {{ entry.label }} <strong>{{ entry.count }}</strong>
        </span>
      </div>

      <div v-if="total === 0 && !loading" class="empty">{{ t('chartEmpty') }}</div>
      <div class="org-grid">
        <div v-for="kind in kinds" :key="kind" class="org-col" v-show="byKind[kind].length">
          <h3>
            <span class="kind-mark" :data-kind="kind" />
            {{ enumLabel('kind', kind) }}
            <span class="chip" style="margin-inline-start:auto">{{ byKind[kind].length }}</span>
          </h3>
          <div class="stack" style="gap:8px">
            <div v-for="r in byKind[kind]" :key="r.id" class="row" style="gap:8px">
              <PersonaAvatar :persona="r.persona" :name="resourceLabel(r)" :size="26" />
              <span class="truncate">{{ resourceLabel(r) }}</span>
              <span class="spacer" />
              <button
                v-if="kind === 'model'"
                class="btn btn-ghost btn-sm"
                type="button"
                :disabled="Boolean(editingId) || creating"
                :aria-label="`${ts('actionEdit')} ${resourceLabel(r)}`"
                @click="startEdit(r)"
              >
                {{ ts('actionEdit') }}
              </button>
              <span class="chip">{{ enumLabel('health', r.health?.status || r.health) }}</span>
            </div>
          </div>
        </div>
      </div>
    </section>

    <section class="stack">
      <h2 class="card-title">{{ t('skillsTitle') }}</h2>
      <p class="muted" style="font-size:12px">{{ t('skillsNote') }}</p>
      <div v-if="skills.length === 0" class="empty">{{ t('skillsEmpty') }}</div>
      <div class="grid grid-2" v-else>
        <div v-for="s in skills" :key="s.id" class="card card-hover">
          <strong>{{ resourceLabel(s) }}</strong>
          <div class="tag-row" style="margin-top:8px">
            <span v-for="cap in (s.capabilities || []).slice(0, 8)" :key="cap" class="chip">{{ cap }}</span>
          </div>
          <SkillManualPanel :resource-id="s.id" />
        </div>
      </div>
    </section>
    </template>

    <TopologyPanel v-if="tab === 'topology'" />

    <section class="stack">
      <h2 class="card-title">{{ t('budgetTitle') }}</h2>
      <p class="muted" style="font-size:12px">{{ t('budgetNote') }}</p>
      <div class="grid grid-2">
        <div class="card">
          <div class="stat-row">
            <div class="stat"><div class="k">{{ t('budgetTasks') }}</div><div class="v">{{ budget.total }}</div></div>
            <div class="stat"><div class="k">{{ t('budgetRunning') }}</div><div class="v">{{ budget.running }}</div></div>
            <div class="stat"><div class="k">{{ t('budgetWaiting') }}</div><div class="v">{{ budget.waiting }}</div></div>
          </div>
        </div>
        <div class="card">
          <div class="stat-row">
            <div class="stat"><div class="k">{{ t('budgetArtifacts') }}</div><div class="v">{{ formatBytes(budget.bytes) }}</div></div>
            <div class="stat"><div class="k">{{ t('budgetDuration') }}</div><div class="v">{{ formatDuration(budget.ms) }}</div></div>
          </div>
        </div>
      </div>
    </section>
  </div>
</template>
