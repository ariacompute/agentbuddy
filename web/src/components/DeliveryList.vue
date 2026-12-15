<script setup>
import { useCopy } from '../lib/use-copy.js'
import { enumLabel } from '../lib/use-copy.js'
import { errorMessage } from '../lib/errors.js'
import { formatTime } from '../lib/format.js'
import { RefreshCw } from 'lucide-vue-next'

const props = defineProps({
  deliveries: { type: Array, default: () => [] },
})
const emit = defineEmits(['retry'])
const { t } = useCopy('channel')

function statusKey(d) {
  if (d.status === 'delivered') return 'deliveryOk'
  if (d.status === 'received') return 'deliveryReceived'
  if (d.status === 'pending') return 'deliveryPending'
  return 'deliveryFailed'
}

// Only an outbound receipt that never left can be retried: an inbound one has
// no message of ours to re-send, and a delivered one would post twice.
function canRetry(d) {
  return d.direction === 'outbound' && d.status !== 'delivered'
}
</script>

<template>
  <div class="stack" style="gap:6px;margin-top:10px">
    <div v-if="deliveries.length === 0" class="muted" style="font-size:12px">{{ t('deliveriesEmpty') }}</div>
    <div v-for="d in deliveries" :key="d.id" class="span-row">
      <span class="chip">{{ enumLabel('direction', d.direction) }}</span>
      <span class="chip" :data-on="d.status === 'delivered'">{{ t(statusKey(d)) }}</span>
      <span class="spacer truncate">{{ d.errorCode ? errorMessage(d.errorCode) || errorMessage('internal_error') : '' }}</span>
      <span class="dur">{{ formatTime(d.at) }}</span>
      <button
        v-if="canRetry(d)"
        class="btn btn-ghost btn-sm"
        :aria-label="t('deliveryRetry')"
        :title="t('deliveryRetry')"
        @click="emit('retry', d.id)"
      >
        <RefreshCw :size="14" />
      </button>
    </div>
  </div>
</template>
