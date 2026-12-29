<script setup>
// Shared attachment picker for messages that carry A2A file parts (the task
// resume card). Inline files travel as base64 in the resume body (64 KiB cap);
// larger files are uploaded to /api/files first and sent as a file URI the
// server resolves against the caller's own shared files.
import { computed, ref } from 'vue'
import { Paperclip, Upload, X } from 'lucide-vue-next'
import { uploadFile } from '../lib/api.js'
import { appendAttachmentFiles, uploadAttachments } from '../lib/attachments.js'
import { filesLimit } from '../lib/files-limit.js'
import { errorMessage } from '../lib/errors.js'
import { useCopy } from '../lib/use-copy.js'

const props = defineProps({
  disabled: { type: Boolean, default: false },
})

const { t } = useCopy('files')

const items = ref([])
const uploading = ref(false)
const error = ref('')

const hasInline = computed(() => items.value.some((item) => item.kind === 'file'))

const sizeLabel = (size) => `${(size / 1024).toFixed(1)} KiB`

function onFiles(event) {
  const picked = Array.from(event.target.files || [])
  items.value = appendAttachmentFiles(items.value, picked)
  event.target.value = ''
}

function remove(index) {
  if (props.disabled || uploading.value) return
  items.value.splice(index, 1)
}

async function uploadAll() {
  if (!hasInline.value || props.disabled || uploading.value) return
  uploading.value = true
  error.value = ''
  try {
    const limit = await filesLimit()
    const result = await uploadAttachments(items.value, uploadFile, limit)
    items.value = result.items
    error.value = result.error
  } finally {
    uploading.value = false
  }
}

function getAttachments() {
  return items.value.slice()
}

function clear() {
  items.value = []
  error.value = ''
}

defineExpose({ getAttachments, clear, uploadAll })
</script>

<template>
  <div class="attachments">
    <div class="attachment-actions">
      <label class="btn btn-ghost btn-sm attach-pick" :class="{ disabled: disabled || uploading }">
        <Paperclip :size="14" aria-hidden="true" />
        {{ t('attachmentPick') }}
        <input
          class="files-input"
          type="file"
          multiple
          :disabled="disabled || uploading"
          @change="onFiles"
        />
      </label>
      <button
        v-if="hasInline"
        class="btn btn-ghost btn-sm"
        type="button"
        :disabled="disabled || uploading"
        @click="uploadAll"
      >
        <Upload :size="14" aria-hidden="true" />
        {{ uploading ? t('attachmentUploading') : t('attachmentUpload') }}
      </button>
    </div>
    <p class="muted attachment-hint">{{ t('attachmentHint') }}</p>
    <p v-if="error" class="muted attachment-error" role="alert">{{ errorMessage(error) }}</p>
    <ul v-if="items.length" class="attachment-list" :aria-label="t('attachmentLabel')">
      <li v-for="(item, index) in items" :key="item.key" class="attachment-item">
        <span class="attachment-name">{{ item.name }}</span>
        <span class="muted attachment-size">{{ sizeLabel(item.size) }} · {{ item.mime }}</span>
        <span v-if="item.kind === 'uri'" class="chip">{{ t('attachmentUploaded') }}</span>
        <span class="spacer"></span>
        <button
          class="btn btn-ghost btn-sm attach-remove"
          type="button"
          :title="t('attachmentRemove')"
          :aria-label="t('attachmentRemove')"
          :disabled="disabled || uploading"
          @click="remove(index)"
        >
          <X :size="14" aria-hidden="true" />
        </button>
      </li>
    </ul>
  </div>
</template>
