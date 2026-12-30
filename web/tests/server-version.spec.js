import { describe, expect, it } from 'vitest'
import {
  RESUME_ATTACHMENTS_MIN_VERSION,
  parseServerVersion,
  supportsResumeAttachments,
} from '../src/lib/server-version.js'

describe('server version capability gate', () => {
  it('parses semver versions with or without a leading v', () => {
    expect(parseServerVersion('v1.28.0')).toEqual([1, 28, 0])
    expect(parseServerVersion('1.29.0')).toEqual([1, 29, 0])
    expect(parseServerVersion('v2.0.1+build')).toEqual([2, 0, 1])
  })

  it('returns null for dev and stub version strings', () => {
    expect(parseServerVersion(null)).toBeNull()
    expect(parseServerVersion('')).toBeNull()
    expect(parseServerVersion('dev')).toBeNull()
    expect(parseServerVersion('e2e-stub-1.0')).toBeNull()
  })

  it('requires agenthub >= v1.29.0 for attachment resume', () => {
    expect(RESUME_ATTACHMENTS_MIN_VERSION).toBe('1.29.0')
    expect(supportsResumeAttachments('v1.28.0')).toBe(false)
    expect(supportsResumeAttachments('1.28.9')).toBe(false)
    expect(supportsResumeAttachments('0.9.9')).toBe(false)
    expect(supportsResumeAttachments('v1.29.0')).toBe(true)
    expect(supportsResumeAttachments('1.29.1')).toBe(true)
    expect(supportsResumeAttachments('v2.0.0')).toBe(true)
  })

  it('fails open when the server version is unknown', () => {
    expect(supportsResumeAttachments(null)).toBe(true)
    expect(supportsResumeAttachments('dev')).toBe(true)
    expect(supportsResumeAttachments('e2e-stub-1.0')).toBe(true)
  })
})
