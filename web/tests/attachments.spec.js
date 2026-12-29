// @vitest-environment jsdom
// Attachment helpers and the shared picker used by the task resume card.
// Covers the wire pieces (file parts, base64, upload flow) plus every refusal
// path the picker renders.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { nextTick } from 'vue'
import { flushPromises } from '@vue/test-utils'
import { mountWith } from './helpers/vue-utils.js'
import { setLang } from '../src/lib/use-copy.js'

vi.mock('../src/lib/api.js')

import { fileContentUrl, listFiles, uploadFile } from '../src/lib/api.js'
import {
  DEFAULT_MIME,
  appendAttachmentFiles,
  attachmentFromFile,
  attachmentItemKey,
  attachmentPart,
  buildAttachmentParts,
  fileToBase64,
  uploadAttachments,
  uploadedAttachmentItem,
} from '../src/lib/attachments.js'
import { resetFilesLimit } from '../src/lib/files-limit.js'
import { errorMessage } from '../src/lib/errors.js'
import { filesCopy } from '../src/lib/copy/files-copy.js'
import AttachmentPicker from '../src/components/AttachmentPicker.vue'

function bytesOf(text) {
  const out = new Uint8Array(text.length)
  for (let i = 0; i < text.length; i += 1) out[i] = text.charCodeAt(i)
  return out
}

function fakeFile(name, type, text = '') {
  const bytes = bytesOf(text)
  return {
    name,
    size: bytes.length,
    type,
    arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
  }
}

function fileItem(overrides = {}) {
  const file = overrides.file || fakeFile('note.txt', 'text/plain', 'hello')
  return {
    key: 'att-1',
    kind: 'file',
    name: 'note.txt',
    size: file.size,
    mime: 'text/plain',
    ...overrides,
    file,
  }
}

function uriItem(overrides = {}) {
  return {
    key: 'att-2',
    kind: 'uri',
    name: 'stored.txt',
    size: 12,
    mime: 'text/plain',
    id: 'f1',
    uri: '/api/files/f1/content',
    ...overrides,
  }
}

beforeEach(() => {
  setLang('en')
  vi.clearAllMocks()
  resetFilesLimit()
  fileContentUrl.mockImplementation((id) => `/api/files/${id}/content`)
  uploadFile.mockResolvedValue({ id: 'f1', name: 'stored.txt', size: 12, mime: 'text/plain' })
  listFiles.mockResolvedValue({ files: [], maxBytes: 1024 * 1024, backend: 'local' })
})

afterEach(() => {
  document.body.innerHTML = ''
  vi.clearAllMocks()
  resetFilesLimit()
})

describe('attachment helpers', () => {
  it('builds picker items with a stable default MIME', () => {
    const first = attachmentFromFile(fakeFile('a.txt', 'text/plain', 'a'))
    const second = attachmentFromFile(fakeFile('b.bin', '', 'b'))
    expect(first.key).not.toBe(second.key)
    expect(first.key).toMatch(/^att-/)
    expect(attachmentItemKey()).toMatch(/^att-/)
    expect(first).toMatchObject({ kind: 'file', name: 'a.txt', mime: 'text/plain' })
    expect(second.mime).toBe(DEFAULT_MIME)
  })

  it('appends picked files without mutating the current list', () => {
    expect(appendAttachmentFiles()).toEqual([])
    const current = [fileItem({ key: 'keep' })]
    const next = appendAttachmentFiles(current, [fakeFile('b.txt', 'text/plain', 'bb')])
    expect(next).toHaveLength(2)
    expect(next[0].key).toBe('keep')
    expect(next[1].name).toBe('b.txt')
    expect(current).toHaveLength(1)
  })

  it('turns an uploaded item into a shared-file reference', () => {
    const item = fileItem({ name: 'client.txt', size: 99, mime: 'text/plain' })
    const uploaded = uploadedAttachmentItem(item, {
      id: 'f9', name: 'server.txt', size: 5, mime: 'text/markdown',
    })
    expect(uploaded).toEqual({
      key: 'att-1',
      kind: 'uri',
      name: 'server.txt',
      size: 5,
      mime: 'text/markdown',
      id: 'f9',
      uri: '/api/files/f9/content',
    })

    const fallback = uploadedAttachmentItem(item, { id: 'f8', name: '', mime: '', size: 0 })
    expect(fallback).toMatchObject({ name: 'client.txt', mime: 'text/plain', size: 0 })
    const noSize = uploadedAttachmentItem(item, { id: 'f7' })
    expect(noSize.size).toBe(99)
  })

  it('uploads inline items one by one and keeps failures inline', async () => {
    const ok = await uploadAttachments([fileItem()])
    expect(uploadFile).toHaveBeenCalledTimes(1)
    expect(ok.error).toBe('')
    expect(ok.items[0]).toMatchObject({ kind: 'uri', id: 'f1', uri: '/api/files/f1/content' })

    const upload = vi.fn()
      .mockRejectedValueOnce({ code: 'files_disabled' })
      .mockRejectedValueOnce({})
      .mockRejectedValueOnce(null)
      .mockResolvedValue({ id: 'f2', name: 'ok.txt', size: 3, mime: 'text/plain' })
    const result = await uploadAttachments(
      [uriItem(), fileItem({ key: 'a' }), fileItem({ key: 'b' }), fileItem({ key: 'c' }), fileItem({ key: 'd' })],
      upload,
    )
    expect(result.items.map((item) => item.kind)).toEqual(['uri', 'file', 'file', 'file', 'uri'])
    // The last refusal's code is kept so the screen can localise it.
    expect(result.error).toBe('internal_error')
    expect(upload).toHaveBeenCalledTimes(4)

    const refused = await uploadAttachments([fileItem()], vi.fn().mockRejectedValue({ code: 'files_disabled' }))
    expect(refused.error).toBe('files_disabled')
    expect(refused.items[0].kind).toBe('file')
  })

  it('refuses an oversized upload locally when the limit is known', async () => {
    const upload = vi.fn().mockResolvedValue({ id: 'f1', name: 'small.txt', size: 3, mime: 'text/plain' })
    const refused = await uploadAttachments([fileItem({ size: 2048 })], upload, 1024)
    expect(refused.error).toBe('file_too_large')
    expect(refused.items[0].kind).toBe('file')
    expect(upload).not.toHaveBeenCalled()

    const allowed = await uploadAttachments([fileItem({ size: 512 })], upload, 1024)
    expect(allowed.error).toBe('')
    expect(allowed.items[0].kind).toBe('uri')
    expect(upload).toHaveBeenCalledTimes(1)
  })

  it('encodes files to base64 in chunks', async () => {
    expect(await fileToBase64(fakeFile('empty.bin', '', ''))).toBe('')
    expect(await fileToBase64(fakeFile('a.txt', 'text/plain', 'hello'))).toBe('aGVsbG8=')
    const large = await fileToBase64(fakeFile('big.bin', '', 'A'.repeat(40000)))
    expect(large).toHaveLength(53336)
    expect(large.endsWith('QQ==')).toBe(true)
  })

  it('builds inline and URI file parts and skips empty items', async () => {
    expect(await attachmentPart(null)).toBeNull()
    expect(await attachmentPart({ kind: 'file', name: 'x' })).toBeNull()
    expect(await attachmentPart(uriItem({ uri: '' }))).toBeNull()
    expect(await attachmentPart(uriItem())).toEqual({
      type: 'file',
      file: { name: 'stored.txt', mimeType: 'text/plain', uri: '/api/files/f1/content' },
    })
    expect(await attachmentPart(uriItem({ mime: '' }))).toMatchObject({
      file: { mimeType: DEFAULT_MIME },
    })

    expect(await attachmentPart(fileItem())).toEqual({
      type: 'file',
      file: { name: 'note.txt', mimeType: 'text/plain', bytes: 'aGVsbG8=' },
    })
    expect(await attachmentPart(fileItem({
      name: '',
      mime: '',
      file: fakeFile('inner.txt', 'text/csv', 'hi'),
    }))).toEqual({
      type: 'file',
      file: { name: 'inner.txt', mimeType: 'text/csv', bytes: 'aGk=' },
    })
    expect(await attachmentPart(fileItem({
      name: '',
      mime: '',
      file: fakeFile('', '', 'hi'),
    }))).toEqual({
      type: 'file',
      file: { name: 'attachment', mimeType: DEFAULT_MIME, bytes: 'aGk=' },
    })
  })

  it('collects parts in order and drops items with nothing to send', async () => {
    expect(await buildAttachmentParts()).toEqual([])
    const parts = await buildAttachmentParts([
      fileItem(),
      uriItem({ uri: '' }),
      uriItem(),
    ])
    expect(parts).toHaveLength(2)
    expect(parts[0].file.bytes).toBe('aGVsbG8=')
    expect(parts[1].file.uri).toBe('/api/files/f1/content')
  })
})

describe('AttachmentPicker', () => {
  function mountPicker(options = {}) {
    return mountWith(AttachmentPicker, options)
  }

  async function pick(wrapper, files) {
    const input = wrapper.find('.attachments input[type="file"]')
    Object.defineProperty(input.element, 'files', { value: files, configurable: true })
    await input.trigger('change')
    return input
  }

  it('renders the picker copy and no upload button until a file is chosen', () => {
    const { wrapper } = mountPicker()
    expect(wrapper.text()).toContain(filesCopy.en.attachmentPick)
    expect(wrapper.text()).toContain(filesCopy.en.attachmentHint)
    expect(wrapper.find('.attachment-list').exists()).toBe(false)
    expect(wrapper.find('.attachment-actions button').exists()).toBe(false)
  })

  it('lists chosen files and removes them on request', async () => {
    const { wrapper } = mountPicker()
    const file = fakeFile('note.txt', 'text/plain', 'hello')
    const input = await pick(wrapper, [file])
    expect(input.element.value).toBe('')
    expect(wrapper.findAll('.attachment-item')).toHaveLength(1)
    expect(wrapper.text()).toContain('note.txt')
    expect(wrapper.text()).toContain('0.0 KiB')
    expect(wrapper.find('.attachment-actions button').text()).toContain(filesCopy.en.attachmentUpload)

    await wrapper.find('.attach-remove').trigger('click')
    expect(wrapper.find('.attachment-item').exists()).toBe(false)

    // An empty pick list leaves the existing selection alone.
    await wrapper.vm.onFiles({ target: { files: null, value: 'x' } })
    expect(wrapper.find('.attachment-item').exists()).toBe(false)
    expect(wrapper.find('.attachment-actions button').exists()).toBe(false)
  })

  it('uploads an inline file to shared files and shows the uploaded mark', async () => {
    const { wrapper } = mountPicker()
    await pick(wrapper, [fakeFile('note.txt', 'text/plain', 'hello')])
    await wrapper.find('.attachment-actions button').trigger('click')
    await flushPromises()

    expect(uploadFile).toHaveBeenCalledTimes(1)
    expect(wrapper.find('.attachment-item .chip').text()).toBe(filesCopy.en.attachmentUploaded)
    expect(wrapper.text()).toContain('stored.txt')
    // The only inline item is gone, so there is nothing left to upload.
    expect(wrapper.find('.attachment-actions button').exists()).toBe(false)
    expect(wrapper.find('.attachment-error').exists()).toBe(false)
  })

  it('shows the uploading label while an upload is in flight', async () => {
    let release
    uploadFile.mockReturnValue(new Promise((resolve) => { release = resolve }))
    const { wrapper } = mountPicker()
    await pick(wrapper, [fakeFile('note.txt', 'text/plain', 'hello')])
    const pending = wrapper.vm.uploadAll()
    await nextTick()
    const button = wrapper.find('.attachment-actions button')
    expect(button.text()).toContain(filesCopy.en.attachmentUploading)
    expect(button.attributes('disabled')).toBeDefined()
    // A second call while uploading is a no-op.
    await wrapper.vm.uploadAll()
    // Removing a row is refused while uploading.
    wrapper.vm.remove(0)
    expect(wrapper.find('.attachment-item').exists()).toBe(true)
    release({ id: 'f1', name: 'stored.txt', size: 5, mime: 'text/plain' })
    await pending
    await flushPromises()
    expect(uploadFile).toHaveBeenCalledTimes(1)
  })

  it('reports an upload refusal and keeps the inline item', async () => {
    uploadFile.mockRejectedValue({ code: 'files_disabled' })
    const { wrapper } = mountPicker()
    await pick(wrapper, [fakeFile('note.txt', 'text/plain', 'hello')])
    await wrapper.find('.attachment-actions button').trigger('click')
    await flushPromises()

    expect(wrapper.find('.attachment-error').text()).toBe(errorMessage('files_disabled'))
    expect(wrapper.find('.attachment-item .chip').exists()).toBe(false)
    expect(wrapper.find('.attachment-actions button').exists()).toBe(true)
  })

  it('refuses an oversized upload before sending it', async () => {
    listFiles.mockResolvedValue({ files: [], maxBytes: 100, backend: 'local' })
    const { wrapper } = mountPicker()
    await pick(wrapper, [fakeFile('big.txt', 'text/plain', 'x'.repeat(200))])
    await wrapper.find('.attachment-actions button').trigger('click')
    await flushPromises()

    expect(wrapper.find('.attachment-error').text()).toBe(errorMessage('file_too_large'))
    expect(uploadFile).not.toHaveBeenCalled()
    expect(wrapper.find('.attachment-item').exists()).toBe(true)
  })

  it('does nothing on upload when empty or disabled, and clears on request', async () => {
    const { wrapper } = mountPicker({ props: { disabled: true } })
    await wrapper.vm.uploadAll()
    expect(listFiles).not.toHaveBeenCalled()
    expect(uploadFile).not.toHaveBeenCalled()
    expect(wrapper.find('.attach-pick').classes()).toContain('disabled')
    expect(wrapper.find('.attachments input').attributes('disabled')).toBeDefined()

    await wrapper.vm.onFiles({
      target: { files: [fakeFile('note.txt', 'text/plain', 'hello')], value: '' },
    })
    wrapper.vm.remove(0)
    expect(wrapper.find('.attachment-item').exists()).toBe(true)
    expect(wrapper.vm.getAttachments()).toHaveLength(1)

    const copy = wrapper.vm.getAttachments()
    copy.length = 0
    expect(wrapper.vm.getAttachments()).toHaveLength(1)

    wrapper.vm.clear()
    await nextTick()
    expect(wrapper.find('.attachment-item').exists()).toBe(false)
  })

  it('lets a failed pick be cleared together with its error', async () => {
    uploadFile.mockRejectedValue({ code: 'files_disabled' })
    const { wrapper } = mountPicker()
    await pick(wrapper, [fakeFile('note.txt', 'text/plain', 'hello')])
    await wrapper.find('.attachment-actions button').trigger('click')
    await flushPromises()
    expect(wrapper.find('.attachment-error').exists()).toBe(true)

    wrapper.vm.clear()
    await nextTick()
    expect(wrapper.find('.attachment-error').exists()).toBe(false)
    expect(wrapper.find('.attachment-item').exists()).toBe(false)
  })
})
