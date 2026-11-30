// Coverage gate for everything in `desktop/` that is not the app itself: the
// release-time scripts in `scripts/` and the E2E harness in `e2e/` (stub,
// contract, process plumbing, WebDriver client).
//
// These run on three CI hosts (and on the release job's own files), so they
// cannot be exercised from the workbench suite: `web/` owns `src/`, this package
// owns the tooling that stamps, signs and publishes the desktop app, and the
// desktop suite's own stand-in server. Keeping a second Vitest project here means
// every half is covered by an instrumented 100% gate instead of one 100% and one
// "trust me".
//
// Nothing is excluded: `scripts/**/*.mjs` plus `e2e/**/*.mjs` is the whole
// surface, and the specs import the real modules in-process — the `isMain` guard
// each script carries, and the fake req/res plus injected `fetch`/`spawn` the e2e
// specs use, are what make that safe. The CLI surface itself is pinned by a
// couple of subprocess cases so the guard cannot rot unnoticed.
//
// The thresholds are part of the gate: a printed v8 report is a map, not a
// gate, and without them deleting a spec would leave CI green while the
// published "100% across four metrics" became stale.
export default {
  test: {
    environment: 'node',
    include: ['tests/**/*.spec.js'],
    setupFiles: ['tests/setup.js'],
    coverage: {
      provider: 'v8',
      reporter: ['text-summary', 'text'],
      // `e2e/**/*.mjs` is the harness the desktop suite runs on: the stub, the
      // error contract, the process/socket plumbing and the WebDriver client.
      // It is instrumented here (in-process, with injected `fetch`/`spawn` fakes)
      // because `e2e/vitest.config.js` drives a real binary and turns coverage
      // off — measured there it would count neither this code nor the app.
      // `e2e/specs/*.spec.js` stays out: those are the tests themselves.
      include: ['scripts/**/*.mjs', 'e2e/**/*.mjs'],
      thresholds: { statements: 100, branches: 100, functions: 100, lines: 100 },
    },
  },
}
