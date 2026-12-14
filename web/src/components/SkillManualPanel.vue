<script setup>
// One skill's SKILL.md, fetched only when somebody asks for it.
//
// The record carries metadata and an endpoint, not the body: the endpoint is a
// directory inside agenthub's container or a URL this client cannot read. The
// server serves the text at /api/resources/{id}/manual, so the card shows the
// routine an agent would follow instead of a path string. Fetching on demand
// keeps a catalogue page from downloading every manual at once.
import { computed, ref, watch } from 'vue'
import { getResourceManual } from '../lib/api.js'
import { errorMessage } from '../lib/errors.js'
import { formatBytes } from '../lib/format.js'
import { useCopy } from '../lib/use-copy.js'

const props = defineProps({
  resourceId: { type: String, required: true },
})

const { t } = useCopy('skill')
const open = ref(false)
const loading = ref(false)
const error = ref('')
const manual = ref(null)

// A request belongs to the id it was made for: a card can be reused for another
// record while that fetch is still in flight, and a late answer must not land on
// the new card.
let request = 0

// A card can be reused for another record (a new catalogue page, another agent's
// package), so a fetched body belongs to the id that produced it.
watch(
  () => props.resourceId,
  () => {
    request += 1
    open.value = false
    loading.value = false
    error.value = ''
    manual.value = null
  },
)

const body = computed(() => (manual.value?.content || '').trim())

// One line of status at a time: the server's failure when it failed, the empty
// answer when it answered with nothing, and quiet otherwise.
const status = computed(() => {
  if (!open.value) return ''
  if (loading.value) return t('manualLoading')
  if (error.value) return error.value
  if (!body.value) return t('manualEmpty')
  return ''
})

async function toggle() {
  if (open.value) {
    open.value = false
    return
  }
  open.value = true
  if (manual.value || loading.value) return
  loading.value = true
  error.value = ''
  const token = ++request
  try {
    const loaded = await getResourceManual(props.resourceId)
    if (token === request) manual.value = loaded
  } catch (e) {
    if (token !== request) return
    // A 404 is the ordinary "nothing behind this record" answer whether it
    // carries agenthub's JSON envelope or a proxy's plain body: ApiError keeps
    // the HTTP status even when the body had no machine code to read.
    error.value = (e?.status === 404 || e?.code === 'not_found')
      ? t('manualMissing')
      : errorMessage(e?.code) || t('manualUnavailable')
  } finally {
    if (token === request) loading.value = false
  }
}
</script>

<template>
  <div class="stack tight skill-manual">
    <button type="button" class="btn btn-ghost btn-sm" :aria-expanded="open" @click="toggle">
      {{ open ? t('manualClose') : t('manualOpen') }}
    </button>
    <p v-if="status" class="muted small">{{ status }}</p>
    <template v-else-if="open && body">
      <div class="row row-wrap skill-manual-head">
        <strong>{{ manual.title || manual.name }}</strong>
        <span class="muted small">{{ formatBytes(manual.bytes) }}</span>
      </div>
      <pre class="mono" :aria-label="t('manualTitle')">{{ body }}</pre>
    </template>
  </div>
</template>
