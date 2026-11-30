// Async entry wrapper for the two Vitest launchers in `e2e/`.
//
// `scripts/lib/entry.mjs` decides whether a script is the process entry point and
// sets an exit *code*; these launchers must actually exit with a code after an
// `await`, and the exit call itself has to be reachable from a test or the gate
// would need an exclusion. So the decision and the exit are one function that
// takes both as parameters.
import { isMain } from '../../scripts/lib/entry.mjs'

/**
 * Runs `main()` and exits with the code it returns, but only when `url` is the
 * process entry point. Importing the launcher must never exit the test runner.
 */
export function runAsExit(url, main, { exit = process, isMainFn = isMain } = {}) {
  if (!isMainFn(url)) return undefined
  return main().then((code) => exit.exit(code))
}
