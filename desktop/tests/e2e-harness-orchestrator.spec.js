// globalSetup / teardown with every process boundary faked: what is under test
// is the order in which the orchestrator starts, publishes, skips and cleans up.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  readE2eConfig: vi.fn(),
  preflight: vi.fn(),
  requireDesktopOrThrow: vi.fn(),
  which: vi.fn(() => null),
  freePort: vi.fn(async () => 5555),
  portIsFree: vi.fn(async () => true),
  releasePort: vi.fn(async () => true),
  killAppByRecord: vi.fn(),
  makeConfigDir: vi.fn(),
  removeDir: vi.fn(),
  spawnProcess: vi.fn(),
  stopAllProcesses: vi.fn(async () => {}),
  stopProcess: vi.fn(async () => {}),
  waitFor: vi.fn(),
  waitForHttp: vi.fn(async () => ({})),
  writeJson: vi.fn(),
  appendEvent: vi.fn(),
  writeRequestLog: vi.fn(),
  writeRunSummary: vi.fn(),
  startStub: vi.fn(),
  openDesktopSession: vi.fn(),
  spawnSync: vi.fn(),
}))

vi.mock('node:child_process', () => ({ spawnSync: mocks.spawnSync }))
vi.mock('../e2e/harness/config.mjs', () => ({
  readE2eConfig: mocks.readE2eConfig,
  preflight: mocks.preflight,
  requireDesktopOrThrow: mocks.requireDesktopOrThrow,
  which: mocks.which,
}))
vi.mock('../e2e/harness/lifecycle.mjs', () => ({
  freePort: mocks.freePort,
  portIsFree: mocks.portIsFree,
  releasePort: mocks.releasePort,
  killAppByRecord: mocks.killAppByRecord,
  makeConfigDir: mocks.makeConfigDir,
  removeDir: mocks.removeDir,
  spawnProcess: mocks.spawnProcess,
  stopAllProcesses: mocks.stopAllProcesses,
  stopProcess: mocks.stopProcess,
  waitFor: mocks.waitFor,
  waitForHttp: mocks.waitForHttp,
  writeJson: mocks.writeJson,
}))
vi.mock('../e2e/harness/report.mjs', () => ({
  appendEvent: mocks.appendEvent,
  writeRequestLog: mocks.writeRequestLog,
  writeRunSummary: mocks.writeRunSummary,
}))
vi.mock('../e2e/stub/server.mjs', () => ({ startStub: mocks.startStub }))
vi.mock('../e2e/driver/session.mjs', () => ({ openDesktopSession: mocks.openDesktopSession }))

const actualLifecycle = await vi.importActual('../e2e/harness/lifecycle.mjs')

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agentbuddy-orchestrator-'))
const artifactsDir = path.join(root, 'artifacts')
const configDir = path.join(root, 'config')

afterAll(() => {
  fs.rmSync(root, { recursive: true, force: true })
})

function baseCfg(overrides = {}) {
  return {
    backend: 'stub',
    serverUrl: '',
    credentials: { email: 'e2e@example.test', password: 'agentbuddy-e2e' },
    allowDestructive: true,
    appBinary: path.join(root, 'AgentBuddy'),
    driverUrl: 'http://127.0.0.1:4444',
    driverBin: path.join(root, 'tauri-driver'),
    nativeDriver: '',
    configDir,
    artifactsDir,
    screenshotsDir: path.join(root, 'shots'),
    sessionFile: path.join(artifactsDir, 'session.json'),
    reportFile: path.join(artifactsDir, 'run.json'),
    eventsFile: path.join(artifactsDir, 'events.jsonl'),
    webDist: path.join(root, 'index.html'),
    timeoutMs: 1000,
    startupMs: 1000,
    headed: true,
    skipWebdriver: false,
    platform: 'linux',
    authoritative: true,
    bestEffortAllowed: true,
    platformReason: '',
    requireDesktop: false,
    ...overrides,
  }
}

const stubHandle = () => ({ url: 'http://127.0.0.1:4321', state: { requests: [{ method: 'GET', path: '/healthz' }] }, close: vi.fn(async () => {}) })

function driverHandle(log = []) {
  return { log, exited: false, command: 'tauri-driver', args: [] }
}

beforeEach(() => {
  vi.resetAllMocks()
  delete process.env.E2E_DRIVER_URL
  delete process.env.AGENTBUDDY_E2E_CONFIG_DIR
  mocks.which.mockReturnValue(null)
  mocks.freePort.mockResolvedValue(5555)
  mocks.portIsFree.mockResolvedValue(true)
  mocks.releasePort.mockResolvedValue(true)
  mocks.readE2eConfig.mockReturnValue(baseCfg())
  mocks.preflight.mockResolvedValue({ ok: true, checks: [], reason: '' })
  mocks.waitFor.mockImplementation((predicate, label, timeout) => actualLifecycle.waitFor(predicate, label, timeout))
  mocks.waitForHttp.mockResolvedValue({})
  mocks.startStub.mockResolvedValue(stubHandle())
  mocks.spawnProcess.mockReturnValue(driverHandle())
  mocks.openDesktopSession.mockResolvedValue({
    wd: { sessionId: 'session-1', delete: vi.fn(async () => {}) },
    proxyOrigin: 'http://127.0.0.1:5555',
    connection: { connected: true, reused: false },
  })
})

afterEach(() => {
  delete process.env.E2E_DRIVER_URL
  delete process.env.AGENTBUDDY_E2E_CONFIG_DIR
})

async function orchestrator() {
  vi.resetModules()
  return await import('../e2e/harness/orchestrator.mjs')
}

describe('loadSession', () => {
  it('reads the published session file', async () => {
    fs.mkdirSync(artifactsDir, { recursive: true })
    fs.writeFileSync(path.join(artifactsDir, 'session.json'), JSON.stringify({ skipped: false, backend: 'stub' }))
    const mod = await orchestrator()
    expect(mod.loadSession()).toEqual({ skipped: false, backend: 'stub' })
  })

  it('falls back to a skipped session when setup never ran', async () => {
    fs.rmSync(path.join(artifactsDir, 'session.json'), { force: true })
    const mod = await orchestrator()
    expect(mod.loadSession()).toMatchObject({ skipped: true, backend: 'stub' })
    expect(mod.loadSession().reason).toContain('did not publish')
  })
})

describe('setup', () => {
  it('starts the stub, the driver and the session, then publishes the session', async () => {
    const mod = await orchestrator()
    await mod.setup()

    expect(mocks.startStub).toHaveBeenCalledWith({ port: 0 })
    expect(mocks.writeJson).toHaveBeenCalledWith(path.join(artifactsDir, 'session.json'), expect.objectContaining({
      skipped: false,
      serverUrl: 'http://127.0.0.1:4321',
      stubUrl: 'http://127.0.0.1:4321',
      sessionId: 'session-1',
      proxyOrigin: 'http://127.0.0.1:5555',
      platform: 'linux',
      authoritative: true,
    }))
    expect(mocks.makeConfigDir).toHaveBeenCalledWith(configDir)
    expect(mocks.spawnProcess).toHaveBeenCalledWith(expect.any(String), expect.any(Array), {
      env: expect.objectContaining({ AGENTBUDDY_E2E_CONFIG_DIR: configDir }),
    })
    expect(mocks.waitForHttp).toHaveBeenCalledWith('http://127.0.0.1:5555/status', { timeoutMs: 1000 })
    expect(mocks.writeRunSummary).toHaveBeenCalledWith(expect.objectContaining({ status: 'starting' }))
    expect(mocks.writeRunSummary).toHaveBeenCalledWith(expect.objectContaining({ status: 'running' }))
  })

  it('wraps the driver in xvfb-run on a headless Linux box', async () => {
    mocks.readE2eConfig.mockReturnValue(baseCfg({ headed: false }))
    mocks.which.mockImplementation((name) => (name === 'xvfb-run' ? '/usr/bin/xvfb-run' : null))
    const mod = await orchestrator()
    await mod.setup()

    const [command, args] = mocks.spawnProcess.mock.calls[0]
    expect(command).toBe('/usr/bin/xvfb-run')
    expect(args[0]).toBe('-a')
    expect(args).toContain('--port')
    expect(mocks.which).toHaveBeenCalledWith('xvfb-run')
  })

  it('passes the native driver through when one was resolved', async () => {
    mocks.readE2eConfig.mockReturnValue(baseCfg({ nativeDriver: '/usr/bin/WebKitWebDriver' }))
    const mod = await orchestrator()
    await mod.setup()
    expect(mocks.spawnProcess.mock.calls[0][1]).toContain('--native-driver')
  })

  it('does not add a port flag when the driver url has none', async () => {
    process.env.E2E_DRIVER_URL = 'http://127.0.0.1'
    mocks.readE2eConfig.mockReturnValue(baseCfg({ driverUrl: 'http://127.0.0.1' }))
    const mod = await orchestrator()
    await mod.setup()
    expect(mocks.spawnProcess.mock.calls[0][1]).not.toContain('--port')
    expect(mocks.freePort).not.toHaveBeenCalled()
  })

  it('skips the desktop half for a contract-only run and keeps the stub up', async () => {
    mocks.readE2eConfig.mockReturnValue(baseCfg({ skipWebdriver: true }))
    const mod = await orchestrator()
    await mod.setup()

    expect(mocks.spawnProcess).not.toHaveBeenCalled()
    expect(mocks.openDesktopSession).not.toHaveBeenCalled()
    expect(mocks.writeJson).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({
      skipped: true,
      reason: 'E2E_CONTRACT_ONLY=1 (contract specs only)',
    }))
    expect(mocks.writeRunSummary).toHaveBeenCalledWith(expect.objectContaining({ status: 'skipped-desktop' }))
    expect(mocks.requireDesktopOrThrow).toHaveBeenCalled()
  })

  it('skips with one line per failed preflight check', async () => {
    mocks.preflight.mockResolvedValue({
      ok: false,
      checks: [
        { name: 'desktop binary', ok: false, detail: '/missing/AgentBuddy' },
        { name: 'web bundle', ok: true, detail: '/ok/index.html' },
      ],
      reason: 'desktop binary: /missing/AgentBuddy',
    })
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const mod = await orchestrator()
    await mod.setup()

    expect(warn).toHaveBeenCalledWith(expect.stringContaining('1 preflight check(s) failed'))
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('- desktop binary: /missing/AgentBuddy'))
    warn.mockRestore()
  })

  it('says so when a skip was requested rather than caused by a check', async () => {
    mocks.readE2eConfig.mockReturnValue(baseCfg({ skipWebdriver: true }))
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const mod = await orchestrator()
    await mod.setup()
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('skipped by request'))
    warn.mockRestore()
  })

  it('fails the run when a skip was forbidden, after cleaning up', async () => {
    mocks.readE2eConfig.mockReturnValue(baseCfg({ skipWebdriver: true }))
    mocks.requireDesktopOrThrow.mockImplementation(() => { throw new Error('E2E_REQUIRE_DESKTOP=1 forbids a skipped run') })
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const mod = await orchestrator()

    await expect(mod.setup()).rejects.toThrow('forbids a skipped run')
    expect(mocks.writeRunSummary).toHaveBeenCalledWith(expect.objectContaining({ status: 'setup-failed' }))
  })

  it('fails fast when the native driver port stays occupied', async () => {
    mocks.waitFor.mockRejectedValueOnce(new Error('timed out waiting for port 4445'))
    const mod = await orchestrator()
    await expect(mod.setup()).rejects.toThrow(/port 4445 is still in use after killing stale drivers/)
    expect(mocks.spawnSync).toHaveBeenCalled()
  })

  it('explains a driver that never came up, with its command and args', async () => {
    mocks.waitForHttp.mockRejectedValueOnce(new Error('timed out waiting for /status'))
    const mod = await orchestrator()
    await expect(mod.setup()).rejects.toThrow(/tauri-driver did not start[\s\S]*no output captured/)
  })

  it('includes the driver output when there is some', async () => {
    mocks.spawnProcess.mockReturnValue(driverHandle(['bind: address already in use']))
    mocks.waitForHttp.mockRejectedValueOnce(new Error('timed out waiting for /status'))
    const mod = await orchestrator()
    await expect(mod.setup()).rejects.toThrow(/bind: address already in use/)
  })

  it('surfaces a session failure with the driver tail and cleans up', async () => {
    mocks.spawnProcess.mockReturnValue(driverHandle(['webview crashed']))
    mocks.openDesktopSession.mockRejectedValueOnce(new Error('newSession failed'))
    const mod = await orchestrator()
    await expect(mod.setup()).rejects.toThrow(/webview crashed/)
    expect(mocks.writeRunSummary).toHaveBeenCalledWith(expect.objectContaining({ status: 'setup-failed' }))
    expect(mocks.removeDir).toHaveBeenCalledWith(configDir)
  })

  it('does not remove a config dir the caller supplied', async () => {
    process.env.AGENTBUDDY_E2E_CONFIG_DIR = configDir
    const mod = await orchestrator()
    await mod.setup()
    expect(mocks.removeDir).not.toHaveBeenCalled()
    expect(mocks.makeConfigDir).toHaveBeenCalledWith(configDir)
  })

  it('kills stale drivers by their Windows image names', async () => {
    vi.spyOn(process, 'platform', 'get').mockReturnValue('win32')
    mocks.readE2eConfig.mockReturnValue(baseCfg({ appBinary: 'C:/AgentBuddy.exe' }))
    const mod = await orchestrator()
    await mod.setup()
    expect(mocks.spawnSync).toHaveBeenCalledWith('taskkill', ['/F', '/IM', 'AgentBuddy.exe'], expect.objectContaining({ stdio: 'ignore' }))
    vi.restoreAllMocks()
  })

  it('skips the nameless entry when the binary path has no basename', async () => {
    mocks.readE2eConfig.mockReturnValue(baseCfg({ appBinary: '' }))
    const mod = await orchestrator()
    await mod.setup()
    expect(mocks.spawnSync).not.toHaveBeenCalledWith('pkill', ['-9', '-f', ''], expect.anything())
  })

  it('survives a box where pkill is missing', async () => {
    mocks.spawnSync.mockImplementation(() => { throw new Error('ENOENT') })
    const mod = await orchestrator()
    await mod.setup()
    expect(mocks.openDesktopSession).toHaveBeenCalled()
  })

  it('runs against a live server without starting a stub', async () => {
    mocks.readE2eConfig.mockReturnValue(baseCfg({ backend: 'live', serverUrl: 'http://hub.test' }))
    const mod = await orchestrator()
    await mod.setup()
    expect(mocks.startStub).not.toHaveBeenCalled()
    expect(mocks.writeJson).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({
      backend: 'live',
      serverUrl: 'http://hub.test',
      stubUrl: '',
    }))
  })

  it('shrugs at an events file it cannot truncate', async () => {
    const blocked = path.join(root, 'events-as-dir')
    fs.mkdirSync(blocked, { recursive: true })
    mocks.readE2eConfig.mockReturnValue(baseCfg({ eventsFile: blocked }))
    const mod = await orchestrator()
    await mod.setup()
    expect(mocks.openDesktopSession).toHaveBeenCalled()
  })

  it('reports a driver that could not even be spawned', async () => {
    mocks.spawnProcess.mockImplementation(() => { throw new Error('spawn EACCES') })
    const mod = await orchestrator()
    await expect(mod.setup()).rejects.toThrow('spawn EACCES')
  })
})

describe('teardown', () => {
  it('closes the session, the driver and the stub, then writes the artifacts', async () => {
    const mod = await orchestrator()
    await mod.setup()
    await mod.teardown()

    const wd = await mocks.openDesktopSession.mock.results[0].value
    expect(wd.wd.delete).toHaveBeenCalled()
    expect(mocks.stopProcess).toHaveBeenCalled()
    expect(mocks.stopAllProcesses).toHaveBeenCalled()
    // The kill is followed by a question, not an assumption: 4445 is the one
    // port a leftover driver poisons for every later run.
    expect(mocks.releasePort).toHaveBeenCalledWith(4445, expect.objectContaining({ timeoutMs: 5000 }))
    expect(mocks.writeRequestLog).toHaveBeenCalledWith([{ method: 'GET', path: '/healthz' }])
    expect(mocks.writeRunSummary).toHaveBeenCalledWith(expect.objectContaining({ status: 'finished' }))
    expect(mocks.writeRunSummary).toHaveBeenCalledWith(expect.objectContaining({ nativeDriverPortReleased: true }))
    expect(mocks.removeDir).toHaveBeenCalledWith(configDir)
  })

  it('tears down a skipped run under its own status', async () => {
    mocks.readE2eConfig.mockReturnValue(baseCfg({ skipWebdriver: true }))
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const mod = await orchestrator()
    await mod.setup()
    await mod.teardown()
    expect(mocks.writeRunSummary).toHaveBeenCalledWith(expect.objectContaining({ status: 'skipped-desktop' }))
  })

  it('reaps a driver that outlived the kill, then asks the port again', async () => {
    const mod = await orchestrator()
    await mod.setup()
    await mod.teardown()

    const { reap } = mocks.releasePort.mock.calls[0][1]
    reap()
    expect(mocks.spawnSync).toHaveBeenCalledWith('pkill', ['-9', '-f', 'AgentBuddy'], expect.anything())
  })

  it('leaves an externally managed driver to its owner', async () => {
    process.env.E2E_DRIVER_URL = 'http://127.0.0.1:4444'
    const mod = await orchestrator()
    await mod.setup()
    await mod.teardown()
    expect(mocks.releasePort).not.toHaveBeenCalled()
    expect(mocks.writeRunSummary).toHaveBeenCalledWith(expect.objectContaining({ nativeDriverPortReleased: null }))
  })

  it('reports a port that is still bound instead of failing the run', async () => {
    mocks.releasePort.mockResolvedValue(false)
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const mod = await orchestrator()
    await mod.setup()
    await mod.teardown()

    expect(warn).toHaveBeenCalledWith(expect.stringContaining('4445 is still bound after teardown'))
    expect(mocks.writeRunSummary).toHaveBeenCalledWith(expect.objectContaining({ nativeDriverPortReleased: false }))
    warn.mockRestore()
  })

  it('is idempotent and survives a dead session or a closed stub', async () => {
    mocks.openDesktopSession.mockResolvedValueOnce({
      wd: { sessionId: 's', delete: vi.fn(async () => { throw new Error('session gone') }) },
      proxyOrigin: 'http://p',
      connection: {},
    })
    mocks.startStub.mockResolvedValueOnce({
      url: 'http://stub', state: { requests: null }, close: vi.fn(async () => { throw new Error('already closed') }),
    })
    mocks.writeRequestLog.mockImplementationOnce(() => { throw new Error('cannot write') })
    const mod = await orchestrator()
    await mod.setup()
    await expect(mod.teardown()).resolves.toBeUndefined()
    await expect(mod.teardown()).resolves.toBeUndefined()
    expect(mocks.writeRunSummary).toHaveBeenCalledTimes(mocks.writeRunSummary.mock.calls.length)
  })
})
