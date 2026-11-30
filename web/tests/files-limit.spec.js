// The shared-files ceiling cache: one read per app run, shared by `/files` and
// the conversation composer.
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../src/lib/api.js')

import { listFiles } from '../src/lib/api.js'
import { filesLimit, rememberFilesLimit, resetFilesLimit } from '../src/lib/files-limit.js'

beforeEach(() => {
  vi.resetAllMocks()
  resetFilesLimit()
})

describe('filesLimit', () => {
  it('reuses a ceiling another screen already read, without a request', async () => {
    rememberFilesLimit(1024)
    expect(await filesLimit()).toBe(1024)
    expect(listFiles).not.toHaveBeenCalled()
  })

  it('ignores a missing, zero or unusable ceiling', async () => {
    rememberFilesLimit(0)
    rememberFilesLimit('nope')
    rememberFilesLimit(undefined)
    listFiles.mockResolvedValue({ files: [], maxBytes: 64 })
    expect(await filesLimit()).toBe(64)
    expect(listFiles).toHaveBeenCalledTimes(1)
  })

  it('shares one request between concurrent readers', async () => {
    listFiles.mockResolvedValue({ files: [], maxBytes: 2048 })
    const [first, second] = await Promise.all([filesLimit(), filesLimit()])
    expect(first).toBe(2048)
    expect(second).toBe(2048)
    expect(listFiles).toHaveBeenCalledTimes(1)
    // The next caller finds the cached value instead of asking again.
    expect(await filesLimit()).toBe(2048)
    expect(listFiles).toHaveBeenCalledTimes(1)
  })

  it('answers 0 when the read fails and asks again next time', async () => {
    listFiles.mockRejectedValue(Object.assign(new Error('off'), { code: 'files_disabled' }))
    expect(await filesLimit()).toBe(0)

    listFiles.mockResolvedValue({ files: [], maxBytes: 12 })
    expect(await filesLimit()).toBe(12)
    expect(listFiles).toHaveBeenCalledTimes(2)
  })

  it('answers 0 when the listing carries no ceiling', async () => {
    listFiles.mockResolvedValue({ files: [] })
    expect(await filesLimit()).toBe(0)
  })

  it('forgets the cached ceiling on reset', async () => {
    rememberFilesLimit(99)
    resetFilesLimit()
    listFiles.mockResolvedValue({ files: [], maxBytes: 5 })
    expect(await filesLimit()).toBe(5)
    expect(listFiles).toHaveBeenCalledTimes(1)
  })
})
