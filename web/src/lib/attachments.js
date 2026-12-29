// Attachment helpers for sending files with a task answer. An attachment item
// is either an inline File (bytes sent base64 in the message) or a shared-file
// reference (id + URI the server resolves against the caller's own files),
// mirroring the agenthub Playground picker's wire format.
import { fileContentUrl, uploadFile } from './api.js'

export const DEFAULT_MIME = 'application/octet-stream'

export function attachmentItemKey() {
  return `att-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}

/** One picker item for a File the person chose. */
export function attachmentFromFile(file) {
  return {
    key: attachmentItemKey(),
    kind: 'file',
    name: file.name,
    size: file.size,
    mime: file.type || DEFAULT_MIME,
    file,
  }
}

/** Appends picked files to the current list without touching the original. */
export function appendAttachmentFiles(items = [], files = []) {
  const next = items.slice()
  for (const file of files) next.push(attachmentFromFile(file))
  return next
}

/** The uploaded (URI) item for an inline item plus its /api/files metadata. */
export function uploadedAttachmentItem(item, meta) {
  return {
    key: item.key,
    kind: 'uri',
    name: meta.name || item.name,
    size: meta.size ?? item.size,
    mime: meta.mime || item.mime,
    id: meta.id,
    uri: fileContentUrl(meta.id),
  }
}

/**
 * Uploads every inline item one at a time (the files endpoint takes a single
 * file per request) and keeps failed items inline so they can still be sent or
 * retried. When `maxBytes` is known, an oversized file is refused locally
 * before any bytes leave. Returns the new item list and the last machine
 * readable error code.
 */
export async function uploadAttachments(items, upload = uploadFile, maxBytes = 0) {
  const next = []
  let error = ''
  for (const item of items) {
    if (item.kind !== 'file') {
      next.push(item)
      continue
    }
    if (maxBytes > 0 && item.size > maxBytes) {
      next.push(item)
      error = 'file_too_large'
      continue
    }
    try {
      const meta = await upload(item.file)
      next.push(uploadedAttachmentItem(item, meta))
    } catch (uploadError) {
      next.push(item)
      error = (uploadError && uploadError.code) || 'internal_error'
    }
  }
  return { items: next, error }
}

/**
 * Chunked ArrayBuffer -> base64 so large files do not overflow the argument
 * stack through String.fromCharCode.
 */
export async function fileToBase64(file) {
  const bytes = new Uint8Array(await file.arrayBuffer())
  let binary = ''
  const chunk = 0x8000
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk))
  }
  return btoa(binary)
}

/** One file part for an attachment item, or null when it carries nothing. */
export async function attachmentPart(item) {
  if (!item) return null
  if (item.kind === 'uri') {
    if (!item.uri) return null
    return {
      type: 'file',
      file: { name: item.name, mimeType: item.mime || DEFAULT_MIME, uri: item.uri },
    }
  }
  if (!item.file) return null
  return {
    type: 'file',
    file: {
      name: item.name || item.file.name || 'attachment',
      mimeType: item.mime || item.file.type || DEFAULT_MIME,
      bytes: await fileToBase64(item.file),
    },
  }
}

/** The file parts for every attachment item, in the order shown. */
export async function buildAttachmentParts(items = []) {
  const parts = []
  for (const item of items) {
    const part = await attachmentPart(item)
    if (part) parts.push(part)
  }
  return parts
}
