<script setup>
// A suggestion with its supporting evidence (F15). The card owns the edit mode
// and the three actions; the caller decides where the suggestion comes from and
// what accepting it means (posting it as a turn, queueing work, and so on).
import { ref } from 'vue'
import { useCopy } from '../lib/use-copy.js'

const props = defineProps({
  suggestion: { type: Object, required: true },
  busy: { type: Boolean, default: false },
  accepted: { type: Boolean, default: false },
})
const emit = defineEmits(['accept', 'reject'])
const { t } = useCopy('thread')

const editing = ref(false)
const draft = ref('')

function baseText() {
  return String(props.suggestion.body || props.suggestion.title || '').trim()
}

function startEdit() {
  draft.value = baseText()
  editing.value = true
}

function cancelEdit() {
  editing.value = false
  draft.value = ''
}

function confirmEdit() {
  const text = draft.value.trim()
  if (!text) return
  editing.value = false
  emit('accept', text)
}

function accept() {
  const text = baseText()
  // A suggestion with neither body nor title has nothing to send; the evidence
  // alone is not an instruction.
  if (!text) return
  emit('accept', text)
}
</script>

<template>
  <article class="card stack" style="border-inline-start:2px solid var(--border)">
    <div class="row" style="gap:8px;justify-content:space-between">
      <strong>{{ suggestion.title }}</strong>
      <div class="row" style="gap:6px">
        <span v-if="accepted" class="chip chip-on">{{ t('ideaAccepted') }}</span>
        <span v-if="suggestion.confidence != null" class="chip chip-mono">
          {{ Math.round(suggestion.confidence * 100) }}%
        </span>
      </div>
    </div>
    <p v-if="!editing && suggestion.body" class="muted">{{ suggestion.body }}</p>
    <textarea v-else-if="editing" v-model="draft" rows="3" :aria-label="t('ideaEdit')" />
    <ul v-if="suggestion.evidence?.length" class="stack" style="gap:4px;margin:0;padding-inline-start:16px">
      <li v-for="(e, i) in suggestion.evidence" :key="i" class="muted" style="font-size:12px">{{ e }}</li>
    </ul>
    <div v-if="!accepted" class="row" style="gap:8px">
      <template v-if="editing">
        <button class="btn btn-sm" :disabled="busy || !draft.trim()" @click="confirmEdit">
          {{ t('ideaSave') }}
        </button>
        <button class="btn btn-ghost btn-sm" :disabled="busy" @click="cancelEdit">
          {{ t('ideaCancel') }}
        </button>
      </template>
      <template v-else>
        <button class="btn btn-sm" :disabled="busy" @click="accept">{{ t('ideaAccept') }}</button>
        <button class="btn btn-ghost btn-sm" :disabled="busy" @click="startEdit">{{ t('ideaEdit') }}</button>
        <button class="btn btn-ghost btn-sm" :disabled="busy" @click="emit('reject')">
          {{ t('ideaDismiss') }}
        </button>
      </template>
    </div>
  </article>
</template>
