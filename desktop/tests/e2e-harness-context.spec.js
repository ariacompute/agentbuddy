// The per-spec context: attached to the session globalSetup published, or inert
// when that run was skipped.
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  readE2eConfig: vi.fn(() => ({ backend: 'stub' })),
  loadSession: vi.fn(),
  createProxyClient: vi.fn(),
  attachFromSessionInfo: vi.fn(() => ({ sessionId: 's-1' })),
}))

vi.mock('../e2e/harness/config.mjs', () => ({ readE2eConfig: mocks.readE2eConfig }))
vi.mock('../e2e/harness/orchestrator.mjs', () => ({ loadSession: mocks.loadSession }))
vi.mock('../e2e/harness/proxy-client.mjs', () => ({ createProxyClient: mocks.createProxyClient }))
vi.mock('../e2e/driver/session.mjs', () => ({ attachFromSessionInfo: mocks.attachFromSessionInfo }))

const { destructiveAllowed, e2eContext } = await import('../e2e/harness/context.mjs')

beforeEach(() => {
  vi.clearAllMocks()
})

describe('e2eContext', () => {
  it('stays inert when globalSetup skipped the desktop half', () => {
    mocks.loadSession.mockReturnValue({ skipped: true, reason: 'no driver' })
    const ctx = e2eContext()
    expect(ctx.wd).toBeNull()
    expect(ctx.proxy).toBeNull()
    expect(ctx.fixtures).toBe(false)
    expect(mocks.attachFromSessionInfo).not.toHaveBeenCalled()
    expect(mocks.createProxyClient).not.toHaveBeenCalled()
  })

  it('shares reset and requests through the stub control plane', async () => {
    const proxy = { isStub: true, reset: vi.fn(async () => {}), requests: vi.fn(async () => [{ path: '/api/tasks' }]) }
    mocks.loadSession.mockReturnValue({
      skipped: false, driverUrl: 'http://127.0.0.1:4444', sessionId: 's-1', proxyOrigin: 'http://127.0.0.1:5555',
      stubUrl: 'http://127.0.0.1:4321', backend: 'stub', timeoutMs: 1234,
    })
    mocks.createProxyClient.mockReturnValue(proxy)

    const ctx = e2eContext()
    expect(ctx.wd).toEqual({ sessionId: 's-1' })
    expect(ctx.fixtures).toBe(true)
    expect(mocks.createProxyClient).toHaveBeenCalledWith({
      wd: { sessionId: 's-1' },
      proxyOrigin: 'http://127.0.0.1:5555',
      stubUrl: 'http://127.0.0.1:4321',
      backend: 'stub',
      timeoutMs: 1234,
    })

    await ctx.reset()
    expect(proxy.reset).toHaveBeenCalled()
    expect(await ctx.requests()).toEqual([{ path: '/api/tasks' }])
  })

  it('has no fixtures, no reset and no request log against a live server', async () => {
    const proxy = { isStub: false, reset: vi.fn(), requests: vi.fn() }
    mocks.loadSession.mockReturnValue({ skipped: false, backend: 'live' })
    mocks.createProxyClient.mockReturnValue(proxy)

    const ctx = e2eContext()
    expect(ctx.fixtures).toBe(false)
    await ctx.reset()
    expect(proxy.reset).not.toHaveBeenCalled()
    expect(await ctx.requests()).toEqual([])
  })
})

describe('destructiveAllowed', () => {
  it('follows the flag the session published', () => {
    expect(destructiveAllowed({ allowDestructive: true })).toBe(true)
    expect(destructiveAllowed({ allowDestructive: false })).toBe(false)
    expect(destructiveAllowed({})).toBe(false)
  })
})
