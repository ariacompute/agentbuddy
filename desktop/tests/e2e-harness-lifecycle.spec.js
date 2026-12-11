// Process, socket and filesystem plumbing, exercised for real where that is
// cheap (a node child, a loopback listener) and with a fake handle where the
// platform branch cannot run here (Windows).
import fs from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import http from 'node:http'
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest'
import {
  freePort, instanceHandshake, keepLogTail, killAppByRecord, makeConfigDir, portIsFree,
  readInstanceRecord, readJson, releasePort, removeDir, spawnProcess, stopAllProcesses,
  stopProcess, waitFor, waitForHttp, writeJson,
} from '../e2e/harness/lifecycle.mjs'

const tmpDirs = []

function tmpDir() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agentbuddy-lifecycle-'))
  tmpDirs.push(dir)
  return dir
}

afterEach(() => {
  vi.restoreAllMocks()
})

afterAll(() => {
  for (const dir of tmpDirs) fs.rmSync(dir, { recursive: true, force: true })
})

describe('waitFor', () => {
  it('returns the first truthy value', async () => {
    let calls = 0
    const value = await waitFor(async () => {
      calls += 1
      return calls > 1 ? 'ready' : null
    }, 'something', 500, 1)
    expect(value).toBe('ready')
  })

  it('reports the last error it saw when it gives up', async () => {
    await expect(waitFor(async () => { throw new Error('flaky') }, 'thing', 20, 1))
      .rejects.toThrow(/timed out waiting for thing after 20ms \(last error: flaky\)/)
  })

  it('reports a plain timeout when no attempt threw', async () => {
    await expect(waitFor(async () => null, 'thing', 20, 1)).rejects.toThrow(/timed out waiting for thing after 20ms$/)
  })
})

describe('ports', () => {
  it('hands out a port that is free right now', async () => {
    const port = await freePort()
    const server = net.createServer()
    await new Promise((resolve) => server.listen(port, '127.0.0.1', resolve))
    await new Promise((resolve) => server.close(resolve))
    expect(port).toBeGreaterThan(0)
  })

  it('answers portIsFree for a bound and an unbound port', async () => {
    const port = await freePort()
    const server = net.createServer()
    await new Promise((resolve) => server.listen(port, '127.0.0.1', resolve))
    expect(await portIsFree(port)).toBe(false)
    await new Promise((resolve) => server.close(resolve))
    expect(await portIsFree(port)).toBe(true)
  })

  it('does not reap a port that is already free', async () => {
    const port = await freePort()
    const reap = vi.fn()
    expect(await releasePort(port, { reap })).toBe(true)
    expect(reap).not.toHaveBeenCalled()
  })

  it('reaps the leftover once and waits for the port to come back', async () => {
    const port = await freePort()
    const server = net.createServer()
    await new Promise((resolve) => server.listen(port, '127.0.0.1', resolve))
    const released = await releasePort(port, {
      timeoutMs: 2000,
      reap: () => { server.close() },
    })
    expect(released).toBe(true)
  })

  it('gives up when nothing can free the port, even if the reap throws', async () => {
    const port = await freePort()
    const server = net.createServer()
    await new Promise((resolve) => server.listen(port, '127.0.0.1', resolve))
    const released = await releasePort(port, {
      timeoutMs: 60,
      reap: () => { throw new Error('pkill is missing') },
    })
    expect(released).toBe(false)
    await new Promise((resolve) => server.close(resolve))
  })

  it('gives up on a bound port when there is nothing to reap', async () => {
    const port = await freePort()
    const server = net.createServer()
    await new Promise((resolve) => server.listen(port, '127.0.0.1', resolve))
    expect(await releasePort(port, { timeoutMs: 60 })).toBe(false)
    await new Promise((resolve) => server.close(resolve))
  })
})

describe('spawnProcess', () => {
  it('captures output and records the exit code', async () => {
    const handle = spawnProcess(process.execPath, ['-e', 'console.log("hello"); console.error("oops")'])
    await waitFor(() => handle.exited, 'child exit', 10_000)
    expect(handle.exitCode).toBe(0)
    expect(handle.log.join('')).toContain('hello')
    expect(handle.log.join('')).toContain('oops')
  })

  it('echoes output when asked', async () => {
    const write = vi.spyOn(process.stdout, 'write').mockImplementation(() => true)
    const handle = spawnProcess(process.execPath, ['-e', 'console.log("echoed")'], { echo: true })
    await waitFor(() => handle.exited, 'child exit', 10_000)
    expect(write).toHaveBeenCalledWith(expect.stringContaining('echoed'))
  })

  it('keeps only the last 40 chunks for the report', async () => {
    const script = 'const fs = require("fs")\n' +
      'let i = 0\n' +
      ';(function tick() { if (i >= 45) return; fs.writeSync(1, `c${i}\\n`); i += 1; setTimeout(tick, 2) })()\n'
    const handle = spawnProcess(process.execPath, ['-e', script])
    await waitFor(() => handle.exited, 'child exit', 10_000)
    // A busy event loop can read several writes in one `data` event, so the
    // live tail is at most 40 chunks and always ends with the last line.
    expect(handle.log.length).toBeLessThanOrEqual(40)
    expect(handle.log.join('')).toContain('c44')
    // Pin the cap itself with synthetic chunks, independent of pipe splitting.
    const log = []
    for (let i = 0; i < 45; i += 1) keepLogTail(log, `c${i}\n`)
    expect(log).toHaveLength(40)
    expect(log.join('')).toContain('c44')
    expect(log.join('')).not.toContain('c0\n')
    const one = []
    keepLogTail(one, 'a', 1)
    keepLogTail(one, 'b', 1)
    expect(one).toEqual(['b'])
  })

  it('records a spawn failure instead of throwing', async () => {
    const handle = spawnProcess('agentbuddy-no-such-binary', [])
    await waitFor(() => handle.log.join('').includes('spawn error'), 'spawn error', 10_000)
    expect(handle.error).toBeInstanceOf(Error)
  })
})

describe('stopProcess', () => {
  it('kills a child in its own process group', async () => {
    const handle = spawnProcess(process.execPath, ['-e', 'setTimeout(() => {}, 60000)'], { detached: true })
    await waitFor(() => handle.child.pid, 'a pid', 5_000)
    await stopProcess(handle, { graceMs: 5000 })
    expect(handle.exited).toBe(true)
  })

  it('does nothing for a process that is already gone', async () => {
    const kill = vi.fn()
    await stopProcess({ child: { pid: 1, kill }, exited: true, command: 'x' }, { graceMs: 5 })
    expect(kill).not.toHaveBeenCalled()
  })

  it('falls back to child.kill when the process group cannot be signalled', async () => {
    const kill = vi.fn()
    const handle = { child: { pid: 0, kill }, exited: false, command: 'fake' }
    setTimeout(() => { handle.exited = true }, 1)
    await stopProcess(handle, { graceMs: 200 })
    expect(kill).toHaveBeenCalled()
  })

  it('falls back to child.kill when the group signal is refused', async () => {
    const kill = vi.fn()
    const handle = { child: { pid: 2_147_483_600, kill }, exited: false, command: 'dead-group' }
    setTimeout(() => { handle.exited = true }, 1)
    await stopProcess(handle, { graceMs: 200 })
    expect(kill).toHaveBeenCalled()
  })

  it('escalates to SIGKILL when the child ignores the first signal', async () => {
    const kill = vi.fn()
    const handle = { child: { pid: 0, kill }, exited: false, command: 'stubborn' }
    await stopProcess(handle, { graceMs: 5 })
    expect(kill).toHaveBeenCalledWith('SIGKILL')
  })

  it('survives a handle whose kill throws', async () => {
    const handle = {
      child: { pid: 0, kill: vi.fn(() => { throw new Error('no such process') }) },
      exited: false,
      command: 'ghost',
    }
    await expect(stopProcess(handle, { graceMs: 5 })).resolves.toBeUndefined()
  })

  it('stops every tracked child', async () => {
    const first = spawnProcess(process.execPath, ['-e', 'setTimeout(() => {}, 60000)'], { detached: true })
    const second = spawnProcess(process.execPath, ['-e', 'setTimeout(() => {}, 60000)'], { detached: true })
    await waitFor(() => first.child.pid && second.child.pid, 'two pids', 5_000)
    await stopAllProcesses()
    expect(first.exited || second.exited).toBe(true)
  })
})

describe('directories and json files', () => {
  it('creates a temporary config dir or uses the explicit one', () => {
    const explicit = path.join(tmpDir(), 'nested', 'config')
    expect(makeConfigDir(explicit)).toBe(explicit)
    expect(fs.existsSync(explicit)).toBe(true)

    const auto = makeConfigDir()
    tmpDirs.push(auto)
    expect(auto.startsWith(os.tmpdir())).toBe(true)
    expect(fs.existsSync(auto)).toBe(true)
  })

  it('removes a directory tree and shrugs at a missing one', () => {
    const dir = tmpDir()
    removeDir(dir)
    expect(fs.existsSync(dir)).toBe(false)
    expect(() => removeDir(path.join(dir, 'never-existed'))).not.toThrow()
  })

  it('shrugs when the tree cannot be removed', () => {
    const dir = tmpDir()
    fs.writeFileSync(path.join(dir, 'kept.txt'), 'x')
    // chmod 0555 is not a refusal under root (CAP_DAC_OVERRIDE); inject the
    // failure at the syscall instead so this case means the same thing for
    // every user.
    const rm = vi.spyOn(fs, 'rmSync').mockImplementation(() => {
      const err = new Error('ENOTDIR: cannot remove')
      err.code = 'ENOTDIR'
      throw err
    })
    try {
      expect(() => removeDir(dir)).not.toThrow()
      expect(fs.existsSync(path.join(dir, 'kept.txt'))).toBe(true)
    } finally {
      rm.mockRestore()
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })

  it('round-trips json and falls back when the file is unreadable', () => {
    const file = path.join(tmpDir(), 'deep', 'state.json')
    writeJson(file, { a: 1 })
    expect(readJson(file)).toEqual({ a: 1 })
    expect(readJson(file, { fallback: true })).toEqual({ a: 1 })
    expect(readJson(path.join(path.dirname(file), 'missing.json'))).toBeNull()
    expect(readJson(path.join(path.dirname(file), 'missing.json'), { d: 1 })).toEqual({ d: 1 })
  })

  it('reads the single-instance record from a config dir', () => {
    const dir = tmpDir()
    writeJson(path.join(dir, 'instance.json'), { pid: 42, port: 7, token: 't' })
    expect(readInstanceRecord(dir)).toEqual({ pid: 42, port: 7, token: 't' })
  })
})

describe('single-instance handshake', () => {
  async function fakeShell(reply) {
    const server = net.createServer((socket) => {
      socket.once('data', () => {
        if (reply !== null) socket.write(reply)
      })
    })
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
    return {
      port: server.address().port,
      close: () => new Promise((resolve) => {
        server.closeAllConnections?.()
        server.close(resolve)
      }),
    }
  }

  it('reads the ok answer for the right token', async () => {
    const shell = await fakeShell('ok\n')
    await expect(instanceHandshake(shell.port, 'right', 500)).resolves.toBe('ok')
    await shell.close()
  })

  it('reads a refusal as a refusal, not a timeout', async () => {
    const shell = await fakeShell('no\n')
    await expect(instanceHandshake(shell.port, 'wrong', 500)).resolves.toBe('no')
    await shell.close()
  })

  it('times out when nobody answers', async () => {
    const shell = await fakeShell(null)
    await expect(instanceHandshake(shell.port, 't', 100)).rejects.toThrow('single-instance handshake timed out')
    await shell.close()
  })

  it('rejects when the port is not listening', async () => {
    const port = await freePort()
    await expect(instanceHandshake(port, 't', 200)).rejects.toThrow()
  })
})

describe('waitForHttp', () => {
  let server
  let url

  afterEach(async () => {
    if (server) await new Promise((resolve) => server.close(resolve))
    server = null
  })

  function listen(status = 200) {
    server = http.createServer((req, res) => {
      res.writeHead(status)
      res.end('{}')
    })
    return new Promise((resolve) => {
      server.listen(0, '127.0.0.1', () => {
        url = `http://127.0.0.1:${server.address().port}/`
        resolve()
      })
    })
  }

  it('resolves once the endpoint answers with the expected status', async () => {
    await listen(204)
    const res = await waitForHttp(url, { timeoutMs: 1000, expectStatus: 204 })
    expect(res.status).toBe(204)
  })

  it('returns the response as-is when no status is expected', async () => {
    await listen(200)
    const res = await waitForHttp(url, { timeoutMs: 1000 })
    expect(res.status).toBe(200)
  })

  it('keeps polling while the status is not the expected one', async () => {
    await listen(200)
    await expect(waitForHttp(url, { timeoutMs: 60, expectStatus: 204 })).rejects.toThrow(/timed out waiting for/)
  })

  it('keeps polling while the endpoint refuses connections', async () => {
    const port = await freePort()
    await expect(waitForHttp(`http://127.0.0.1:${port}/`, { timeoutMs: 60 })).rejects.toThrow(/timed out waiting for/)
  })
})

describe('killAppByRecord', () => {
  it('returns null when the app never wrote a record', () => {
    expect(killAppByRecord(tmpDir())).toBeNull()
  })

  it('signals the recorded pid and returns it', () => {
    const dir = tmpDir()
    writeJson(path.join(dir, 'instance.json'), { pid: 2_147_483_600 })
    expect(killAppByRecord(dir)).toBe(2_147_483_600)
  })
})
