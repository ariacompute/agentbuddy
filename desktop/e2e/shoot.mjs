// Standalone screenshot generator. Reuses the e2e orchestrator (globalSetup):
// it builds/verifies the Tauri debug binary, starts tauri-driver, connects to a
// REAL agenthub server and signs in, then runs ONLY specs/screenshots.spec.js,
// which writes agentbuddy/screenshots/<lang>/<feature>.png.
//
// Usage:
//   node desktop/e2e/shoot.mjs
// Required env: E2E_SERVER_URL  (the real agenthub base URL)
//               E2E_LIVE_EMAIL / E2E_LIVE_PASSWORD (login account — no committed
//               defaults; supply them in your environment, never commit them)
// Optional env: E2E_APP_BIN, E2E_NATIVE_DRIVER, E2E_DRIVER_URL, E2E_SCREENSHOTS_DIR
//
// Cross-platform entry point: Vitest must be started by Node (a bun runtime
// silently breaks vi.mock auto-mocking), and the programmatic API avoids the
// .cmd/.sh difference in node_modules/.bin.
import { fileURLToPath } from 'node:url'
import { startVitest } from 'vitest/node'
import { runAsExit } from './harness/entry.mjs'

/** Runs only the screenshot spec and returns the exit code (2 = missing input). */
export async function runShoot({
  env = process.env,
  start = startVitest,
  report = console.error,
} = {}) {
  env.E2E_BACKEND = 'live'

  if (!env.E2E_SERVER_URL) {
    report('[shoot] E2E_SERVER_URL is required (the real agenthub base URL).')
    return 2
  }
  if (!env.E2E_LIVE_EMAIL || !env.E2E_LIVE_PASSWORD) {
    report('[shoot] E2E_LIVE_EMAIL and E2E_LIVE_PASSWORD are required (no defaults).')
    return 2
  }

  const config = fileURLToPath(new URL('./vitest.config.js', import.meta.url))
  const vitest = await start('test', ['screenshots'], { config, run: true })
  const failed = vitest?.state?.getCountOfFailedTests?.() ?? 0
  await vitest.close()
  return failed > 0 ? 1 : 0
}

await runAsExit(import.meta.url, runShoot)
