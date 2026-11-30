// Every knob and every preflight line, including the ones a CI box usually
// fails. No driver is spawned: `which`, existence checks and one local server.
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { afterAll, describe, expect, it, vi } from 'vitest'
import { preflight, readE2eConfig, requireDesktopOrThrow, resolveNativeDriver, which, isRTL } from '../e2e/harness/config.mjs'

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'agentbuddy-config-'))

afterAll(() => {
  fs.rmSync(tmp, { recursive: true, force: true })
})

function existing(name) {
  const file = path.join(tmp, name)
  fs.writeFileSync(file, '')
  return file
}

describe('readE2eConfig', () => {
  it('refuses a backend that is neither stub nor live', () => {
    expect(() => readE2eConfig({ E2E_BACKEND: 'prod' }, 'linux')).toThrow("E2E_BACKEND must be 'stub' or 'live', got 'prod'")
  })

  it('lowercases the backend', () => {
    expect(readE2eConfig({ E2E_BACKEND: 'LIVE' }, 'linux').backend).toBe('live')
  })

  it('defaults to stub credentials and allows destructive journeys', () => {
    const cfg = readE2eConfig({}, 'linux')
    expect(cfg.backend).toBe('stub')
    expect(cfg.serverUrl).toBe('')
    expect(cfg.credentials).toEqual({ email: 'e2e@example.test', password: 'agentbuddy-e2e' })
    expect(cfg.allowDestructive).toBe(true)
  })

  it('takes live credentials from the environment and nothing else', () => {
    const cfg = readE2eConfig({ E2E_BACKEND: 'live', E2E_SERVER_URL: 'https://hub.test' }, 'linux')
    expect(cfg.serverUrl).toBe('https://hub.test')
    expect(cfg.credentials).toEqual({ email: '', password: '' })
    expect(cfg.allowDestructive).toBe(false)
  })

  it('lets a live run opt into destructive journeys', () => {
    const cfg = readE2eConfig(
      { E2E_BACKEND: 'live', E2E_LIVE_EMAIL: 'a', E2E_LIVE_PASSWORD: 'b', E2E_LIVE_ALLOW_DESTRUCTIVE: 'yes' },
      'linux',
    )
    expect(cfg.credentials).toEqual({ email: 'a', password: 'b' })
    expect(cfg.allowDestructive).toBe(true)
  })

  it('honours every explicit path and timeout', () => {
    const cfg = readE2eConfig({
      E2E_ARTIFACTS: path.join(tmp, 'artifacts'),
      E2E_SCREENSHOTS_DIR: path.join(tmp, 'shots'),
      E2E_APP_BIN: '/opt/agentbuddy',
      E2E_DRIVER_URL: 'http://127.0.0.1:9999',
      E2E_TAURI_DRIVER: '/opt/tauri-driver',
      AGENTBUDDY_E2E_CONFIG_DIR: path.join(tmp, 'config'),
      E2E_TIMEOUT_MS: '1500',
      E2E_STARTUP_MS: '2500',
      E2E_HEADED: 'true',
      E2E_CONTRACT_ONLY: '1',
      E2E_REQUIRE_DESKTOP: '1',
    }, 'linux')
    expect(cfg).toMatchObject({
      appBinary: '/opt/agentbuddy',
      driverUrl: 'http://127.0.0.1:9999',
      driverBin: '/opt/tauri-driver',
      configDir: path.join(tmp, 'config'),
      timeoutMs: 1500,
      startupMs: 2500,
      headed: true,
      skipWebdriver: true,
      requireDesktop: true,
    })
    expect(cfg.artifactsDir).toBe(path.join(tmp, 'artifacts'))
    expect(cfg.screenshotsDir).toBe(path.join(tmp, 'shots'))
    expect(cfg.sessionFile).toBe(path.join(tmp, 'artifacts', 'session.json'))
    expect(cfg.reportFile).toBe(path.join(tmp, 'artifacts', 'run.json'))
    expect(cfg.eventsFile).toBe(path.join(tmp, 'artifacts', 'events.jsonl'))
  })

  it('derives the paths from the repo when nothing is set', () => {
    const cfg = readE2eConfig({}, 'linux')
    expect(cfg.appBinary.endsWith(path.join('target', 'debug', process.platform === 'win32' ? 'AgentBuddy.exe' : 'AgentBuddy'))).toBe(true)
    expect(cfg.webDist.endsWith(path.join('web', 'dist', 'index.html'))).toBe(true)
    expect(cfg.driverUrl).toBe('http://127.0.0.1:4444')
    expect(cfg.timeoutMs).toBe(30_000)
    expect(cfg.startupMs).toBe(120_000)
    expect(cfg.headed).toBe(false)
  })

  it('falls back to ~/.cargo/bin for tauri-driver when it is not on PATH', () => {
    const savedPath = process.env.PATH
    process.env.PATH = tmp
    try {
      const cfg = readE2eConfig({}, 'linux')
      expect(cfg.driverBin).toBe(path.join(os.homedir(), '.cargo', 'bin', process.platform === 'win32' ? 'tauri-driver.exe' : 'tauri-driver'))
    } finally {
      process.env.PATH = savedPath
    }
  })
})

describe('which', () => {
  it('accepts an existing absolute path and rejects a missing one', () => {
    const file = existing('probe-bin')
    expect(which(file)).toBe(file)
    expect(which(path.join(tmp, 'nope'))).toBeNull()
  })

  it('looks up a bare name on PATH and skips empty segments', () => {
    const dir = path.join(tmp, 'path-dir')
    fs.mkdirSync(dir, { recursive: true })
    const name = process.platform === 'win32' ? 'probe-on-path.exe' : 'probe-on-path'
    fs.writeFileSync(path.join(dir, name), '')

    const savedPath = process.env.PATH
    process.env.PATH = `:${dir}`
    try {
      expect(which('probe-on-path')).toBe(path.join(dir, name))
      expect(which('not-on-path')).toBeNull()
    } finally {
      process.env.PATH = savedPath
    }
  })

  it('treats a name with a separator as a relative path', () => {
    const dir = path.join(tmp, 'rel')
    fs.mkdirSync(dir, { recursive: true })
    const file = path.join(dir, 'tool')
    fs.writeFileSync(file, '')
    const saved = process.cwd()
    process.chdir(tmp)
    try {
      expect(which(path.join('rel', 'tool'))).toBe(path.join('rel', 'tool'))
    } finally {
      process.chdir(saved)
    }
  })
})

describe('resolveNativeDriver', () => {
  it('prefers an explicit driver that exists', () => {
    const file = existing('msedgedriver')
    expect(resolveNativeDriver({ E2E_NATIVE_DRIVER: file })).toBe(file)
  })

  it('ignores an explicit driver that does not exist', () => {
    const emptyPath = path.join(tmp, 'empty-path')
    fs.mkdirSync(emptyPath, { recursive: true })
    const saved = process.env.PATH
    process.env.PATH = emptyPath
    try {
      expect(resolveNativeDriver({ E2E_NATIVE_DRIVER: path.join(tmp, 'missing') })).toBe('')
    } finally {
      process.env.PATH = saved
    }
  })

  it('finds the platform driver on PATH', () => {
    const dir = path.join(tmp, 'native')
    fs.mkdirSync(dir, { recursive: true })
    const name = process.platform === 'win32' ? 'msedgedriver.exe' : 'WebKitWebDriver'
    fs.writeFileSync(path.join(dir, name), '')
    const saved = process.env.PATH
    process.env.PATH = dir
    try {
      expect(resolveNativeDriver({})).toBe(path.join(dir, name))
    } finally {
      process.env.PATH = saved
    }
  })
})

describe('language helpers', () => {
  it('marks Arabic as the only right-to-left language', () => {
    expect(isRTL('ar')).toBe(true)
    expect(isRTL('he')).toBe(false)
  })
})

describe('requireDesktopOrThrow message', () => {
  it('says no reason was recorded rather than ending in an empty bracket', () => {
    expect(() => requireDesktopOrThrow({ requireDesktop: true }, true, '')).toThrow(/no reason recorded/)
  })
})

describe('which on Windows', () => {
  it('looks for the .exe spelling', () => {
    vi.spyOn(process, 'platform', 'get').mockReturnValue('win32')
    const dir = path.join(tmp, 'win-path')
    fs.mkdirSync(dir, { recursive: true })
    fs.writeFileSync(path.join(dir, 'tauri-driver.exe'), '')
    const saved = process.env.PATH
    process.env.PATH = dir
    try {
      expect(which('tauri-driver')).toBe(path.join(dir, 'tauri-driver.exe'))
    } finally {
      process.env.PATH = saved
      vi.restoreAllMocks()
    }
  })

  it('treats a missing PATH as an empty one', () => {
    const saved = process.env.PATH
    delete process.env.PATH
    try {
      expect(which('anything')).toBeNull()
    } finally {
      process.env.PATH = saved
    }
  })
})

describe('preflight driver fallbacks', () => {
  const cfgFor = (overrides = {}) => ({ ...readE2eConfig({}, 'linux'), ...overrides })

  it('falls back to PATH for the WebKit driver and says how to install it', async () => {
    const dir = path.join(tmp, 'webkit-path')
    fs.mkdirSync(dir, { recursive: true })
    const saved = process.env.PATH
    process.env.PATH = dir
    try {
      const missing = await preflight(cfgFor({ bestEffortAllowed: true, nativeDriver: '', headed: true }), 'http://127.0.0.1:1')
      expect(missing.checks.find((c) => c.name === 'WebKitWebDriver').detail).toContain('install webkit2gtk-driver')

      const name = process.platform === 'win32' ? 'WebKitWebDriver.exe' : 'WebKitWebDriver'
      fs.writeFileSync(path.join(dir, name), '')
      const found = await preflight(cfgFor({ bestEffortAllowed: true, nativeDriver: '', headed: true }), 'http://127.0.0.1:1')
      expect(found.checks.find((c) => c.name === 'WebKitWebDriver').ok).toBe(true)
    } finally {
      process.env.PATH = saved
    }
  })

  it('accepts xvfb-run when it is installed', async () => {
    const dir = path.join(tmp, 'xvfb-path')
    fs.mkdirSync(dir, { recursive: true })
    const name = process.platform === 'win32' ? 'xvfb-run.exe' : 'xvfb-run'
    fs.writeFileSync(path.join(dir, name), '')
    const saved = process.env.PATH
    process.env.PATH = dir
    try {
      const result = await preflight(cfgFor({
        bestEffortAllowed: true, nativeDriver: path.join(dir, name), headed: false,
      }), 'http://127.0.0.1:1')
      const xvfb = result.checks.find((c) => c.name === 'xvfb-run')
      expect(xvfb.ok).toBe(true)
      expect(xvfb.detail).toBe(path.join(dir, name))
    } finally {
      process.env.PATH = saved
    }
  })

  it('reports a live run with an email but no password', async () => {
    const cfg = cfgFor({
      backend: 'live',
      bestEffortAllowed: true,
      skipWebdriver: true,
      credentials: { email: 'ops@example.test', password: '' },
    })
    const result = await preflight(cfg, 'http://127.0.0.1:1')
    expect(result.checks.find((c) => c.name === 'live credentials').detail).toBe('ops@example.test')
  })

  it('says how to install xvfb when it is missing', async () => {
    const emptyPath = path.join(tmp, 'no-xvfb-path')
    fs.mkdirSync(emptyPath, { recursive: true })
    const saved = process.env.PATH
    process.env.PATH = emptyPath
    try {
      const result = await preflight(cfgFor({
        bestEffortAllowed: true, nativeDriver: existing('WebKitWebDriver-headless'), headed: false,
      }), 'http://127.0.0.1:1')
      expect(result.checks.find((c) => c.name === 'xvfb-run').detail).toBe('install xvfb')
    } finally {
      process.env.PATH = saved
    }
  })

  it('reports a live run with no email at all', async () => {
    const cfg = cfgFor({
      backend: 'live',
      bestEffortAllowed: true,
      skipWebdriver: false,
      credentials: { email: '', password: 'b' },
    })
    const result = await preflight(cfg, 'http://127.0.0.1:1')
    expect(result.checks.find((c) => c.name === 'live credentials').detail).toBe('E2E_LIVE_EMAIL missing')
  })

  it('reports an unreachable live server on a full desktop run', async () => {
    const server = http.createServer()
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
    const { port } = server.address()
    await new Promise((resolve) => server.close(resolve))

    const cfg = cfgFor({
      backend: 'live',
      bestEffortAllowed: true,
      skipWebdriver: false,
      credentials: { email: 'a', password: 'b' },
    })
    const result = await preflight(cfg, `http://127.0.0.1:${port}`)
    expect(result.checks.find((c) => c.name === 'live /healthz').ok).toBe(false)
  })
})

describe('preflight desktop prerequisites', () => {
  const cfgFor = (overrides = {}) => ({ ...readE2eConfig({}, 'linux'), ...overrides })

  it('lists every missing prerequisite with the path it wanted', async () => {
    const cfg = cfgFor({
      platform: 'linux',
      bestEffortAllowed: true,
      webDist: path.join(tmp, 'no-web', 'index.html'),
      appBinary: path.join(tmp, 'no-bin'),
      driverBin: path.join(tmp, 'no-driver'),
      nativeDriver: '',
      headed: false,
    })
    const result = await preflight(cfg, 'http://127.0.0.1:1')
    const names = result.checks.map((c) => c.name)
    expect(names).toContain('web bundle')
    expect(names).toContain('desktop binary')
    expect(names).toContain('tauri-driver')
    expect(names).toContain('WebKitWebDriver')
    expect(result.ok).toBe(false)
    expect(result.reason).toContain('web bundle:')
  })

  it('accepts a linux run whose files and drivers are present', async () => {
    const bin = existing('AgentBuddy')
    const dist = path.join(tmp, 'dist')
    fs.mkdirSync(dist, { recursive: true })
    fs.writeFileSync(path.join(dist, 'index.html'), '')
    const native = existing('WebKitWebDriver')
    const driver = existing('tauri-driver')

    const cfg = cfgFor({
      platform: 'linux',
      bestEffortAllowed: true,
      webDist: path.join(dist, 'index.html'),
      appBinary: bin,
      driverBin: driver,
      nativeDriver: native,
      headed: true,
    })
    const result = await preflight(cfg, 'http://127.0.0.1:1')
    expect(result.checks.every((c) => c.ok)).toBe(true)
    expect(result.ok).toBe(true)
  })

  it('asks for xvfb-run on a headless linux run', async () => {
    const cfg = cfgFor({ platform: 'linux', bestEffortAllowed: true, headed: false, nativeDriver: existing('WebKitWebDriver') })
    const result = await preflight(cfg, 'http://127.0.0.1:1')
    const xvfb = result.checks.find((c) => c.name === 'xvfb-run')
    expect(xvfb).toBeTruthy()
    expect(xvfb.detail).toContain('xvfb')
  })

  it('asks for msedgedriver on Windows', async () => {
    const cfg = cfgFor({ platform: 'win32', bestEffortAllowed: true, nativeDriver: existing('msedgedriver') })
    const result = await preflight(cfg, 'http://127.0.0.1:1')
    const edge = result.checks.find((c) => c.name === 'msedgedriver')
    expect(edge.ok).toBe(true)

    // CI images can ship msedgedriver on PATH; isolate the lookup so the
    // "not on PATH" hint is asserted instead of an incidental driver path.
    const emptyPath = path.join(tmp, 'no-msedge-path')
    fs.mkdirSync(emptyPath, { recursive: true })
    const savedPath = process.env.PATH
    process.env.PATH = emptyPath
    try {
      const missing = await preflight({ ...cfg, nativeDriver: '' }, 'http://127.0.0.1:1')
      expect(missing.checks.find((c) => c.name === 'msedgedriver').detail).toContain('E2E_NATIVE_DRIVER')
    } finally {
      process.env.PATH = savedPath
    }
  })

  it('refuses a platform tauri-driver cannot drive directly', async () => {
    const cfg = cfgFor({ platform: 'darwin', bestEffortAllowed: true })
    const result = await preflight(cfg, 'http://127.0.0.1:1')
    expect(result.checks.find((c) => c.name === 'platform').detail).toContain('Windows and Linux only')
  })

  it('marks a malformed server URL as a failed check', async () => {
    const cfg = cfgFor({ bestEffortAllowed: true, skipWebdriver: true })
    const result = await preflight(cfg, 'not-a-url')
    expect(result.checks).toEqual([{ name: 'server URL', ok: false, detail: 'not-a-url' }])
  })

  it('accepts a live server that answers /healthz', async () => {
    const server = http.createServer((req, res) => {
      res.writeHead(req.url === '/healthz' ? 200 : 404)
      res.end('{}')
    })
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
    const serverUrl = `http://127.0.0.1:${server.address().port}`
    try {
      const cfg = cfgFor({
        backend: 'live',
        bestEffortAllowed: true,
        skipWebdriver: true,
        credentials: { email: 'a', password: 'b' },
      })
      const result = await preflight(cfg, `${serverUrl}/`)
      expect(result.ok).toBe(true)
      expect(result.checks.find((c) => c.name === 'live /healthz').ok).toBe(true)
    } finally {
      await new Promise((resolve) => server.close(resolve))
    }
  })

  it('checks live credentials and /healthz on a full desktop run too', async () => {
    const server = http.createServer((req, res) => {
      res.writeHead(req.url === '/healthz' ? 200 : 404)
      res.end('{}')
    })
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
    const serverUrl = `http://127.0.0.1:${server.address().port}`
    const dist = path.join(tmp, 'live-dist')
    fs.mkdirSync(dist, { recursive: true })
    fs.writeFileSync(path.join(dist, 'index.html'), '')
    try {
      const cfg = cfgFor({
        backend: 'live',
        bestEffortAllowed: true,
        skipWebdriver: false,
        headed: true,
        webDist: path.join(dist, 'index.html'),
        appBinary: existing('AgentBuddy-live'),
        driverBin: existing('tauri-driver-live'),
        nativeDriver: existing('WebKitWebDriver-live'),
        credentials: { email: 'a', password: 'b' },
      })
      const result = await preflight(cfg, serverUrl)
      expect(result.ok).toBe(true)
      expect(result.checks.map((c) => c.name)).toEqual(
        expect.arrayContaining(['live credentials', 'live /healthz']),
      )
    } finally {
      await new Promise((resolve) => server.close(resolve))
    }
  })
})
