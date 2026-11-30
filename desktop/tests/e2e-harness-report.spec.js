// Artifact writing, against a temporary artifacts/screenshots root. Reporting
// must never throw into a test run, so the unwritable cases are covered too.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agentbuddy-report-'))
const artifactsDir = path.join(root, 'artifacts')
const screenshotsDir = path.join(root, 'screenshots')
process.env.E2E_ARTIFACTS = artifactsDir
process.env.E2E_SCREENSHOTS_DIR = screenshotsDir

const report = await import('../e2e/harness/report.mjs')

const PNG = Buffer.from('89504e470d0a1a0a', 'hex').toString('base64')

// A read-only directory still accepts writes from root (CAP_DAC_OVERRIDE).
// Replacing the directory with a regular file makes every child write fail
// with ENOTDIR for every user, which is the condition these cases mean to test.
function occupyWithFile(dir) {
  fs.rmSync(dir, { recursive: true, force: true })
  fs.writeFileSync(dir, 'not a directory')
}

function restoreDirectory(dir) {
  fs.rmSync(dir, { force: true })
  fs.mkdirSync(dir, { recursive: true })
}

afterAll(() => {
  for (const dir of [artifactsDir, screenshotsDir]) {
    try { fs.chmodSync(dir, 0o755) } catch { /* may not exist */ }
  }
  fs.rmSync(root, { recursive: true, force: true })
})

describe('redaction', () => {
  it('passes primitives and nullish values through', () => {
    expect(report.redact(null)).toBeNull()
    expect(report.redact(undefined)).toBeUndefined()
    expect(report.redact('plain')).toBe('plain')
    expect(report.redact(7)).toBe(7)
  })

  it('masks every credential-shaped key, at any depth', () => {
    const redacted = report.redact({
      cookie: 'ab_proxy=x',
      Authorization: 'Bearer y',
      'set-cookie': 'a=b',
      password: 'p',
      email: 'e@x',
      api_key: 'k',
      'api-key': 'k2',
      apiKey: 'k3',
      token: 't',
      nested: { headers: [{ token: 'deep' }] },
      safe: 'kept',
    })
    expect(redacted).toMatchObject({
      cookie: '***', Authorization: '***', password: '***', email: '***', safe: 'kept',
    })
    expect(redacted['api_key']).toBe('***')
    expect(redacted['api-key']).toBe('***')
    expect(redacted.nested.headers[0].token).toBe('***')
  })

  it('maps arrays element by element', () => {
    expect(report.redact([{ token: 'x' }, 'ok', null])).toEqual([{ token: '***' }, 'ok', null])
  })
})

describe('paths', () => {
  it('keeps unicode and separators, and neutralises the rest', () => {
    expect(report.sanitizePath('zh/登录 页?')).toBe('zh/登录_页_')
    expect(report.sanitizePath('a//b')).toBe('a/b')
    expect(report.sanitizePath('/leading')).toBe('leading')
    expect(report.sanitizePath('x'.repeat(200))).toHaveLength(120)
    expect(report.sanitizePath('')).toBe('')
  })

  it('creates the artifacts directory and joins the name', () => {
    expect(report.artifactPath('thing.json')).toBe(path.join(artifactsDir, 'thing.json'))
    expect(fs.existsSync(artifactsDir)).toBe(true)
  })
})

describe('run artifacts', () => {
  it('appends one redacted event per call', () => {
    report.appendEvent({ event: 'step', token: 'secret' })
    report.appendEvent({ event: 'teardown' })
    const lines = fs.readFileSync(path.join(artifactsDir, 'events.jsonl'), 'utf8').trim().split('\n')
    expect(lines).toHaveLength(2)
    const first = JSON.parse(lines[0])
    expect(first).toMatchObject({ event: 'step', token: '***' })
    expect(Number.isNaN(Date.parse(first.at))).toBe(false)
  })

  it('writes, reads back and redacts the run summary', () => {
    report.writeRunSummary({ status: 'finished', cookie: 'x' })
    const summary = report.readRunSummary()
    expect(summary).toMatchObject({ status: 'finished', cookie: '***', backend: 'stub' })
    expect(summary.platform).toBe(process.platform)
  })

  it('returns null instead of throwing on a missing or corrupt summary', () => {
    const file = path.join(artifactsDir, 'run.json')
    const saved = fs.readFileSync(file, 'utf8')
    fs.writeFileSync(file, '{ not json')
    expect(report.readRunSummary()).toBeNull()
    fs.unlinkSync(file)
    expect(report.readRunSummary()).toBeNull()
    fs.writeFileSync(file, saved)
  })

  it('writes a request log, one line per request, and an empty file for none', () => {
    const file = report.writeRequestLog([{ method: 'GET', path: '/api/tasks', token: 't' }])
    expect(fs.readFileSync(file, 'utf8')).toBe(`${JSON.stringify({ method: 'GET', path: '/api/tasks', token: '***' })}\n`)

    report.writeRequestLog([])
    expect(fs.readFileSync(file, 'utf8')).toBe('')
  })
})

describe('screenshots', () => {
  it('saves a failure screenshot under a sanitized name', () => {
    const file = report.saveFailureScreenshot(PNG, 'save task?')
    expect(file).toMatch(/failure-save_task_-\d+\.png$/)
    expect(fs.readFileSync(file)).toEqual(Buffer.from(PNG, 'base64'))
  })

  it('saves a screenshot under a language subfolder', () => {
    const file = report.saveScreenshot(PNG, 'zh/02 工作台')
    expect(file).toBe(path.join(screenshotsDir, 'zh', '02_工作台.png'))
    expect(fs.existsSync(file)).toBe(true)
  })

  it('returns null when there is no image to save', () => {
    expect(report.saveFailureScreenshot('', 'x')).toBeNull()
    expect(report.saveScreenshot(null, 'x')).toBeNull()
  })

  it('returns null instead of throwing when the directory refuses the write', () => {
    fs.mkdirSync(screenshotsDir, { recursive: true })
    occupyWithFile(screenshotsDir)
    try {
      expect(report.saveScreenshot(PNG, 'blocked')).toBeNull()
    } finally {
      restoreDirectory(screenshotsDir)
    }
  })
})

describe('unwritable artifacts directory', () => {
  it('swallows a failure to append an event or write the summary', () => {
    fs.mkdirSync(artifactsDir, { recursive: true })
    // A file where the directory should be: mkdirSync and child writes both
    // fail with ENOTDIR, even under a root user with DAC override.
    occupyWithFile(artifactsDir)
    try {
      expect(() => report.appendEvent({ event: 'nope' })).not.toThrow()
      expect(() => report.writeRunSummary({ status: 'nope' })).not.toThrow()
      expect(fs.existsSync(path.join(artifactsDir, 'events.jsonl'))).toBe(false)
    } finally {
      restoreDirectory(artifactsDir)
    }
  })

  it('swallows a failure to write a failure screenshot', () => {
    fs.mkdirSync(artifactsDir, { recursive: true })
    occupyWithFile(artifactsDir)
    try {
      expect(report.saveFailureScreenshot(PNG, 'blocked')).toBeNull()
    } finally {
      restoreDirectory(artifactsDir)
    }
  })
})
