// Process / socket / filesystem plumbing for the E2E harness.
//
// Every wait here is bounded and every child process is registered for cleanup.
// The desktop run starts three processes (stub, tauri-driver, app) and one
// WebView; a leaked one would poison the next run's single-instance assertion.
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'

const alive = new Set()

/** Polls a predicate with a deadline instead of sleeping a fixed amount. */
export async function waitFor(predicate, label, timeoutMs = 10_000, intervalMs = 50) {
  const deadline = Date.now() + timeoutMs
  let lastError
  while (Date.now() < deadline) {
    try {
      const value = await predicate()
      if (value) return value
    } catch (error) {
      lastError = error
    }
    await new Promise((resolve) => setTimeout(resolve, intervalMs))
  }
  const suffix = lastError ? ` (last error: ${lastError.message})` : ''
  throw new Error(`timed out waiting for ${label} after ${timeoutMs}ms${suffix}`)
}

/** Binds port 0 to get a free port, then releases it. */
export function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer()
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address()
      server.close(() => resolve(port))
    })
  })
}

/** Resolves true when `port` can be bound on loopback right now. */
export function portIsFree(port) {
  return new Promise((resolve) => {
    const server = net.createServer()
    server.once('error', () => resolve(false))
    server.listen(port, '127.0.0.1', () => server.close(() => resolve(true)))
  })
}

/**
 * Waits for `port` to be bindable, giving `reap` one chance to clean up.
 *
 * tauri-driver's native WebDriver uses a hardcoded 4445 that `--port` cannot
 * move, so a leftover process there makes every later case wait out its timeout.
 * Teardown asks this question explicitly instead of trusting the kill: a false
 * answer is reported, not thrown, so it cannot mask the journeys' real result.
 */
export async function releasePort(port, { timeoutMs = 5_000, reap = null } = {}) {
  if (await portIsFree(port)) return true
  if (reap) {
    try { reap() } catch { /* best effort: the wait below is the real answer */ }
  }
  try {
    await waitFor(() => portIsFree(port), `port ${port} to be released`, timeoutMs)
    return true
  } catch {
    return false
  }
}

/**
 * Spawns a child, keeping stdout/stderr tail for a failed run's report.
 *
 * Children are their own process group on POSIX (`detached`), because the
 * desktop run starts a tree — `xvfb-run` → `tauri-driver` → the app plus the
 * native WebDriver — and only a group signal reaches the whole tree. Without it
 * `stopProcess` could only kill the `xvfb-run` script, leaving `Xvfb` and
 * `WebKitWebDriver` behind; a leaked `WebKitWebDriver` keeps port 4445 bound and
 * makes every later orchestrator case time out.
 */
/** Chunks of child output kept for a failed run's report. */
export const LOG_CHUNKS_KEPT = 40

/**
 * Appends one output chunk and trims the tail. Counting chunks rather than
 * lines is deliberate: the kernel may coalesce several writes into one `data`
 * event, so the retained tail is a fixed number of chunks, not of lines.
 */
export function keepLogTail(log, text, limit = LOG_CHUNKS_KEPT) {
  log.push(text)
  if (log.length > limit) log.shift()
}

export function spawnProcess(command, args = [], options = {}) {
  const child = spawn(command, args, {
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
    detached: process.platform !== 'win32',
    ...options,
  })
  const handle = {
    child,
    command,
    args,
    log: [],
    exited: false,
    exitCode: null,
  }
  const collect = (chunk) => {
    const text = chunk.toString()
    keepLogTail(handle.log, text)
    if (options.echo) process.stdout.write(text)
  }
  child.stdout?.on('data', collect)
  child.stderr?.on('data', collect)
  child.once('exit', (code) => {
    handle.exited = true
    handle.exitCode = code
    alive.delete(handle)
  })
  child.once('error', (error) => {
    handle.error = error
    handle.log.push(`spawn error: ${error.message}`)
  })
  alive.add(handle)
  return handle
}

/** Sends `signal` to the child's process group; false when it is not a leader. */
function signalGroup(pid, signal) {
  // `process.kill(-0)` would hit the caller's own group, so a falsy pid is a
  // "no group" answer rather than something to try.
  if (!pid) return false
  try {
    process.kill(-pid, signal)
    return true
  } catch {
    return false
  }
}

/** Kills one child (and, on POSIX, its process group). */
export async function stopProcess(handle, { signal = 'SIGTERM', graceMs = 2000 } = {}) {
  if (!handle || handle.exited) return
  const { child } = handle
  try {
    if (process.platform === 'win32') {
      spawn('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' })
    } else if (child.pid) {
      if (!signalGroup(child.pid, signal)) child.kill(signal)
    } else {
      child.kill(signal)
    }
  } catch { /* already gone */ }
  try {
    await waitFor(() => handle.exited, `${handle.command} to exit`, graceMs)
  } catch {
    if (!signalGroup(child.pid, 'SIGKILL')) {
      try { child.kill('SIGKILL') } catch { /* already gone */ }
    }
  }
  alive.delete(handle)
}

/** Safety net for an interrupted run. */
export async function stopAllProcesses() {
  await Promise.all([...alive].map((handle) => stopProcess(handle)))
}

/** Creates an isolated config directory for the app under test. */
export function makeConfigDir(explicit) {
  const dir = explicit || fs.mkdtempSync(path.join(os.tmpdir(), 'agentbuddy-e2e-'))
  fs.mkdirSync(dir, { recursive: true })
  return dir
}

export function removeDir(dir) {
  try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 }) } catch { /* best effort */ }
}

export function readJson(file, fallback = null) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')) } catch { return fallback }
}

export function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, JSON.stringify(value, null, 2))
}

/** Reads the single-instance record the app writes into its config dir. */
export function readInstanceRecord(configDir) {
  return readJson(path.join(configDir, 'instance.json'))
}

/**
 * Speaks the shell's single-instance wire protocol on the raw TCP port:
 *   -> "agentbuddy/1 show <token>\n"
 *   <- "ok\n" | "no\n"
 * A wrong token must be refused; this is the same handshake a second launch uses.
 */
export function instanceHandshake(port, token, timeoutMs = 1500) {
  return new Promise((resolve, reject) => {
    const socket = net.createConnection({ host: '127.0.0.1', port })
    let buffer = ''
    const done = (value) => { socket.destroy(); resolve(value) }
    socket.setTimeout(timeoutMs)
    socket.once('error', reject)
    socket.once('timeout', () => {
      // Destroy before rejecting: a live socket left behind keeps the caller's
      // event loop (and the stub's `close()`) waiting on a connection nobody
      // will ever finish.
      socket.destroy()
      reject(new Error('single-instance handshake timed out'))
    })
    socket.on('data', (chunk) => {
      buffer += chunk.toString()
      if (buffer.includes('\n')) done(buffer.split('\n')[0].trim())
    })
    socket.once('connect', () => socket.write(`agentbuddy/1 show ${token}\n`))
  })
}

/** HTTP reachability probe with a bounded deadline. */
export async function waitForHttp(url, { timeoutMs = 10_000, expectStatus = null } = {}) {
  return waitFor(async () => {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(2000) })
      if (expectStatus !== null) return res.status === expectStatus ? res : null
      return res
    } catch {
      return null
    }
  }, `${url} to answer`, timeoutMs)
}

/** Kills the app process named in the single-instance record (driver leaves it behind). */
export function killAppByRecord(configDir) {
  const record = readInstanceRecord(configDir)
  if (!record?.pid) return null
  try {
    if (process.platform === 'win32') {
      spawn('taskkill', ['/PID', String(record.pid), '/T', '/F'], { stdio: 'ignore' })
    } else {
      process.kill(record.pid, 'SIGTERM')
    }
  } catch { /* already gone */ }
  return record.pid
}
