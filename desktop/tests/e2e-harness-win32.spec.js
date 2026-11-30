// The Windows arms of the process plumbing. `spawn` and `process.platform` are
// both faked: running the real taskkill here would be wrong, and pretending the
// arm does not exist is what left it uncovered.
import { afterEach, describe, expect, it, vi } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const { spawnMock } = vi.hoisted(() => ({ spawnMock: vi.fn() }))

vi.mock('node:child_process', () => ({ spawn: spawnMock }))

const { killAppByRecord, stopProcess } = await import('../e2e/harness/lifecycle.mjs')

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'agentbuddy-win32-'))

afterEach(() => {
  vi.restoreAllMocks()
  spawnMock.mockReset()
})

describe('Windows process handling', () => {
  it('kills the whole process tree with taskkill', async () => {
    vi.spyOn(process, 'platform', 'get').mockReturnValue('win32')
    const handle = { child: { pid: 4321, kill: vi.fn() }, exited: false, command: 'AgentBuddy.exe' }
    setTimeout(() => { handle.exited = true }, 1)

    await stopProcess(handle, { graceMs: 500 })

    expect(spawnMock).toHaveBeenCalledWith('taskkill', ['/PID', '4321', '/T', '/F'], { stdio: 'ignore' })
  })

  it('kills the leftover app named in the single-instance record', () => {
    vi.spyOn(process, 'platform', 'get').mockReturnValue('win32')
    const dir = fs.mkdtempSync(path.join(tmp, 'config-'))
    fs.writeFileSync(path.join(dir, 'instance.json'), JSON.stringify({ pid: 777, port: 1, token: 't' }))

    expect(killAppByRecord(dir)).toBe(777)
    expect(spawnMock).toHaveBeenCalledWith('taskkill', ['/PID', '777', '/T', '/F'], { stdio: 'ignore' })
  })
})
