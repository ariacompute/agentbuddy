<script setup>
import { onMounted, ref, computed } from 'vue'
import { useCopy } from '../lib/use-copy.js'
import { listResources, updateResource } from '../lib/api.js'
import { errorMessage } from '../lib/errors.js'
import { resourceLabel } from '../lib/format.js'

const { t } = useCopy('hub')
const agents = ref([])
const selectedId = ref('')
const loading = ref(true)
const error = ref('')
const saving = ref(false)
const saved = ref(false)
// The screen opens on what the record holds; changing anything is an explicit
// step, so the operator never edits a live persona by accident.
const editing = ref(false)

const form = ref({ display_name: '', role: '', instruction: '', mbti: '', avatar_ref: '', title: '', knowledge_ref: '' })

const selected = computed(() => agents.value.find((a) => a.id === selectedId.value) || null)

// Every persona field, in the same order as the edit form. One list drives both
// the read-out and its labels, so a new field cannot appear in one mode only.
const READ_FIELDS = [
  { key: 'display_name', label: 'personaDisplayName' },
  { key: 'title', label: 'personaJobTitle' },
  { key: 'role', label: 'personaRole' },
  { key: 'mbti', label: 'personaMbti' },
  { key: 'instruction', label: 'personaInstruction' },
  { key: 'avatar_ref', label: 'personaAvatar' },
  { key: 'knowledge_ref', label: 'personaKnowledge' },
]

async function load() {
  loading.value = true
  error.value = ''
  try {
    const data = await listResources('agent', { discoverable: true })
    // The server's discoverable view already contains only approved agents that
    // this caller may reach; re-filtering here would let the client overrule the
    // registry's curation decision.
    agents.value = data?.resources || []
    if (agents.value.length) {
      selectedId.value = agents.value[0].id
      loadForm(agents.value[0])
    }
  } catch (e) {
    error.value = errorMessage(e.code) || e.message
  } finally {
    loading.value = false
  }
}

function loadForm(agent) {
  const p = agent.persona || {}
  form.value = {
    // The registry column is the only display name; persona carries no label.
    display_name: agent.display_name || '',
    role: p.role || '',
    instruction: p.instruction || '',
    mbti: p.mbti || '',
    avatar_ref: p.avatar_ref || '',
    title: p.title || '',
    knowledge_ref: p.knowledge_ref || '',
  }
}

function onSelect() {
  saved.value = false
  // A different agent is a different persona: open it read-only rather than
  // carrying the previous agent's edit mode (and half-typed draft) across.
  editing.value = false
  if (selected.value) loadForm(selected.value)
}

function startEdit() {
  saved.value = false
  error.value = ''
  editing.value = true
}

function cancelEdit() {
  editing.value = false
  saved.value = false
  error.value = ''
  // Drop the draft: leaving edit mode must not leave half-typed values on the
  // read-out, which is meant to show what the server holds.
  if (selected.value) loadForm(selected.value)
}

async function save() {
  const agent = selected.value
  if (!agent || saving.value) return
  saving.value = true
  saved.value = false
  error.value = ''
  try {
    // PUT /api/resources/{id} replaces the whole record: a body holding only
    // `persona` has no kind/name to validate and would wipe every other field.
    // Re-send the entry untouched except for display_name and the persona fields
    // this form owns. A legacy persona.displayName must never be echoed back:
    // the server decodes strictly and now rejects that key.
    const { display_name, ...personaFields } = form.value
    const persona = { ...(agent.persona || {}), ...personaFields }
    delete persona.displayName
    const stored = await updateResource(agent.id, { ...agent, display_name, persona })
    // The server trims, caps and validates the persona. Mirror what it stored so
    // the read-out shows the saved values rather than a half-typed draft.
    if (stored && stored.id) {
      Object.assign(agent, stored)
      loadForm(agent)
    }
    saved.value = true
    // Back to the read-out: it now shows exactly what the server kept.
    editing.value = false
  } catch (e) {
    error.value = errorMessage(e.code) || e.message
  } finally {
    saving.value = false
  }
}

const MBTI = ['INTJ','INTP','ENTJ','ENTP','INFJ','INFP','ENFJ','ENFP','ISTJ','ISFJ','ESTJ','ESFJ','ISTP','ISFP','ESTP','ESFP']

onMounted(load)
</script>

<template>
  <div class="stack">
    <div class="page-head"><div><h1>{{ t('personaTitle') }}</h1></div></div>

    <p v-if="error" class="empty">{{ error }}</p>
    <div v-else-if="loading" class="empty"><p class="muted">…</p></div>
    <div v-else-if="agents.length === 0" class="empty"><p>{{ t('computersEmpty') }}</p></div>

    <section v-else class="card stack">
      <label class="field">
        <span>{{ t('personaName') }}</span>
        <select v-model="selectedId" @change="onSelect">
          <option v-for="a in agents" :key="a.id" :value="a.id">{{ resourceLabel(a) }}</option>
        </select>
      </label>

      <div v-if="!editing" class="stack">
        <div v-for="f in READ_FIELDS" :key="f.key" class="field">
          <span>{{ t(f.label) }}</span>
          <p class="persona-value" :class="{ 'is-empty': !form[f.key] }">{{ form[f.key] || '—' }}</p>
        </div>
        <div class="row" style="gap:8px">
          <button class="btn btn-sm" @click="startEdit">{{ t('personaEdit') }}</button>
          <span v-if="saved" class="muted" style="font-size:11px">{{ t('personaSaved') }}</span>
        </div>
      </div>

      <template v-else>
        <label class="field">
          <span>{{ t('personaDisplayName') }}</span>
          <input v-model="form.display_name" type="text" />
        </label>
        <label class="field">
          <span>{{ t('personaJobTitle') }}</span>
          <input v-model="form.title" type="text" />
        </label>
        <label class="field">
          <span>{{ t('personaRole') }}</span>
          <input v-model="form.role" type="text" />
        </label>
        <label class="field">
          <span>{{ t('personaMbti') }}</span>
          <select v-model="form.mbti">
            <option value="">—</option>
            <option v-for="m in MBTI" :key="m" :value="m">{{ m }}</option>
          </select>
        </label>
        <label class="field">
          <span>{{ t('personaInstruction') }}</span>
          <textarea v-model="form.instruction" rows="4" />
        </label>
        <label class="field">
          <span>{{ t('personaAvatar') }}</span>
          <input v-model="form.avatar_ref" type="text" placeholder="ref://" />
        </label>
        <label class="field">
          <span>{{ t('personaKnowledge') }}</span>
          <input v-model="form.knowledge_ref" type="text" placeholder="kb://" />
          <span class="muted" style="font-size:11px">{{ t('personaKnowledgeHint') }}</span>
        </label>
        <div class="row" style="gap:8px">
          <button class="btn btn-sm" :disabled="saving || !selected" @click="save">{{ saving ? t('personaSaving') : t('personaSave') }}</button>
          <button class="btn btn-ghost btn-sm" :disabled="saving" @click="cancelEdit">{{ t('personaCancel') }}</button>
        </div>
      </template>
    </section>
  </div>
</template>
