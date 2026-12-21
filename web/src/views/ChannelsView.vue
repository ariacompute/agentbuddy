<script setup>
import { ref, computed, onMounted } from 'vue'
import { useWorkbenchStore } from '../lib/workbench-store.js'
import { useCopy } from '../lib/use-copy.js'
import { enumLabel } from '../lib/use-copy.js'
import { createChannel, updateChannel, deleteChannel, retryDelivery } from '../lib/api.js'
import { errorMessage } from '../lib/errors.js'
import ChannelCard from '../components/ChannelCard.vue'
import BaseDialog from '../components/BaseDialog.vue'
import { Plus, X } from 'lucide-vue-next'

const { t } = useCopy('channel')
const { t: ts } = useCopy('shell')
const workbench = useWorkbenchStore()
const showForm = ref(false)
// Two refs, two places: a rejected save belongs inside the dialog the user is
// looking at, while a rejected delete or retry belongs on the page behind it.
const formError = ref(null)
const listError = ref(null)
const saving = ref(false)

const DEFAULT_SIGNING_KEY_ENV = 'AGENTBUDDY_CHANNEL_SIGNING_KEY'

const form = ref({
  name: '', kind: 'slack', threadId: '', signingKeyEnv: DEFAULT_SIGNING_KEY_ENV, destination: '', participants: '',
})

const types = ['slack', 'teams', 'telegram', 'sms']

async function save() {
  saving.value = true
  formError.value = null
  try {
    // agenthub accepts only the channel record's own fields (its decoder
    // refuses unknown keys); the transport destination and participant list
    // travel inside its free-form config map.
    const config = {}
    if (form.value.destination) config.destination = form.value.destination
    if (form.value.participants) {
      config.participants = form.value.participants.split(',').map((s) => s.trim())
    }
    const payload = {
      name: form.value.name,
      kind: form.value.kind,
      // agenthub's Enabled is a bool: omitting it stores false and the new
      // channel would refuse webhooks. The create form has no enable switch,
      // so a newly saved channel starts on.
      enabled: true,
      threadId: form.value.threadId || undefined,
      signingKeyEnv: form.value.signingKeyEnv.trim() || DEFAULT_SIGNING_KEY_ENV,
      config,
    }
    await createChannel(payload)
    await workbench.refreshChannels()
    showForm.value = false
    form.value = { name: '', kind: 'slack', threadId: '', signingKeyEnv: DEFAULT_SIGNING_KEY_ENV, destination: '', participants: '' }
  } catch (e) {
    formError.value = e.code
  } finally {
    saving.value = false
  }
}

async function remove(id) {
  listError.value = null
  try {
    await deleteChannel(id)
    await workbench.refreshChannels()
  } catch (e) {
    // A channel the server cannot see is one that is already gone (the delete
    // answers 404 for an id it does not hold). The operator's intent is
    // satisfied, so the list is refreshed rather than told it failed.
    if (e.code === 'channel_not_found') {
      await workbench.refreshChannels()
      return
    }
    listError.value = e.code
  }
}

async function retry(channelId, deliveryId) {
  listError.value = null
  try {
    await retryDelivery(channelId, deliveryId)
    await workbench.refreshChannels()
  } catch (e) {
    listError.value = e.code
  }
}

onMounted(() => workbench.refreshChannels())
</script>

<template>
  <div class="stack">
    <div class="page-head">
      <div>
        <h1>{{ t('title') }}</h1>
        <p class="sub">{{ t('subtitle') }}</p>
      </div>
      <button class="btn btn-primary" @click="showForm = true"><Plus :size="16" /> {{ t('newChannel') }}</button>
    </div>

    <div class="banner muted">
      <span>{{ t('securityNote') }}</span>
    </div>

    <p v-if="listError" class="empty">{{ errorMessage(listError) || errorMessage('internal_error') }}</p>

    <div v-if="workbench.channels.length === 0" class="empty">
      <p>{{ t('listEmpty') }}</p>
      <p class="muted" style="font-size:12px">{{ t('listEmptyNote') }}</p>
    </div>

    <div class="grid grid-2" v-else>
      <div v-for="c in workbench.channels" :key="c.id" class="card-wrap">
        <div class="row" style="justify-content:flex-end">
          <button class="btn-icon btn-sm" :aria-label="ts('actionDelete')" @click="remove(c.id)"><X :size="15" /></button>
        </div>
        <ChannelCard
          :channel="c"
          :deliveries="workbench.deliveries[c.id] || []"
          @retry="(deliveryId) => retry(c.id, deliveryId)"
        />
      </div>
    </div>

    <BaseDialog
      v-model="showForm"
      :title="t('newChannel')"
      :close-label="ts('actionClose')"
    >
      <div class="field">
        <label>{{ t('fieldName') }}</label>
        <input v-model="form.name" />
      </div>
      <div class="field">
        <label>{{ t('fieldType') }}</label>
        <select v-model="form.kind">
          <option v-for="ty in types" :key="ty" :value="ty">{{ enumLabel('channelType', ty) }}</option>
        </select>
      </div>
      <div class="field">
        <label>{{ t('fieldThread') }}</label>
        <input v-model="form.threadId" :placeholder="'thread id'" />
      </div>
      <div class="field">
        <label>{{ t('fieldSigningKeyEnv') }}</label>
        <input v-model="form.signingKeyEnv" />
        <p class="muted" style="font-size:11px">{{ t('fieldSigningKeyEnvNote') }}</p>
      </div>
      <div v-if="form.kind === 'sms'" class="field">
        <label>{{ t('fieldDestination') }}</label>
        <input v-model="form.destination" />
        <p class="muted" style="font-size:11px">{{ t('fieldDestinationNote') }}</p>
      </div>
      <div class="field">
        <label>{{ t('fieldParticipants') }}</label>
        <input v-model="form.participants" :placeholder="'agent-a, agent-b'" />
      </div>
      <div v-if="formError" class="banner"><span>{{ errorMessage(formError) || errorMessage('internal_error') }}</span></div>
      <template #footer>
        <button class="btn btn-ghost btn-sm" :disabled="saving" @click="showForm = false">{{ ts('actionCancel') }}</button>
        <button class="btn btn-primary btn-sm" :disabled="saving" @click="save">{{ ts('actionCreate') }}</button>
      </template>
    </BaseDialog>
  </div>
</template>
