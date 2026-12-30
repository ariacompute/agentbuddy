// The desktop E2E suite can only run in full on Linux with a built Tauri binary,
// but its most expensive failure was a plain wiring mistake: specs imported a
// helper that the driver never exported (Vite's SSR transform silently yields
// `undefined` instead of a link error) and called helpers without the `wd`
// session. Pin both contracts statically so they are caught on any machine.
import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { ERROR_CONTRACT } from '../e2e/contract/error-contract.mjs'

const E2E_ROOT = fileURLToPath(new URL('../e2e/', import.meta.url))
const WORKBENCH_ERRORS = readFileSync(
  fileURLToPath(new URL('../../web/src/lib/errors.js', import.meta.url)),
  'utf8',
)
const helpers = readFileSync(join(E2E_ROOT, 'driver', 'helpers.mjs'), 'utf8')
const specDir = join(E2E_ROOT, 'specs')
const specs = readdirSync(specDir)
  .filter((name) => name.endsWith('.spec.js'))
  .map((name) => {
    const src = readFileSync(join(specDir, name), 'utf8')
    return { name, src, calls: stripComments(src) }
  })

function exportedNames(src) {
  const names = new Set()
  for (const m of src.matchAll(/export\s+(?:async\s+function|function|const|let|var|class)\s+([A-Za-z_$][\w$]*)/g)) {
    names.add(m[1])
  }
  for (const m of src.matchAll(/export\s*\{([^}]*)\}/g)) {
    for (const part of m[1].split(',')) {
      const name = part.trim().split(/\s+as\s+/).pop().trim()
      if (name) names.add(name)
    }
  }
  return names
}

function importedFromHelpers(src) {
  const names = []
  for (const m of src.matchAll(/import\s*\{([^}]*)\}\s*from\s*'([^']+)'/g)) {
    if (!m[2].endsWith('driver/helpers.mjs')) continue
    for (const part of m[1].split(',')) {
      const name = part.trim().split(/\s+as\s+/)[0].trim()
      if (name) names.push(name)
    }
  }
  return names
}

/**
 * Blanks out line and block comments without touching string literals: URLs and
 * XPath selectors are full of `//`, and a note like `// pageText() is the whole
 * body` is prose, not a call. Characters are replaced one-for-one (newlines
 * kept) so the remaining call sites stay where the regex expects them.
 */
function stripComments(src) {
  let out = ''
  let quote = ''
  let comment = ''
  for (let i = 0; i < src.length; i += 1) {
    const ch = src[i]
    const next = src[i + 1] || ''
    if (comment === 'line') {
      out += ch === '\n' ? '\n' : ' '
      if (ch === '\n') comment = ''
      continue
    }
    if (comment === 'block') {
      out += ch === '\n' ? '\n' : ' '
      if (ch === '*' && next === '/') {
        out += ' '
        i += 1
        comment = ''
      }
      continue
    }
    if (quote) {
      out += ch
      if (ch === '\\') {
        out += next
        i += 1
      } else if (ch === quote) quote = ''
      continue
    }
    if (ch === '"' || ch === "'" || ch === '`') {
      quote = ch
      out += ch
      continue
    }
    if (ch === '/' && next === '/') {
      comment = 'line'
      out += ' '
      continue
    }
    if (ch === '/' && next === '*') {
      comment = 'block'
      out += ' '
      continue
    }
    out += ch
  }
  return out
}

/** Helpers whose declared first parameter is the WebDriver session. */
function wdFirstNames(src) {
  const names = new Set()
  for (const m of src.matchAll(/export\s+async\s+function\s+([A-Za-z_$][\w$]*)\s*\(\s*wd\b/g)) {
    names.add(m[1])
  }
  return names
}

/** Machine codes the workbench has a copy key for. */
function localisedCodes(src) {
  const open = src.indexOf('CODE_KEYS = {')
  const close = src.indexOf('\n}', open)
  return new Set([...src.slice(open, close).matchAll(/^\s{2}([a-z0-9_]+):/gm)].map((m) => m[1]))
}

/** Codes a stub source file can put on the wire, by handler and by scenario. */
function emittedCodes(src) {
  return [...src.matchAll(/code\('([a-z0-9_]+)'|code: '([a-z0-9_]+)'/g)].map((m) => m[1] || m[2])
}

describe('desktop E2E driver contract', () => {
  it('exports every helper the journeys import', () => {
    const exported = exportedNames(helpers)
    const missing = []
    for (const spec of specs) {
      for (const name of importedFromHelpers(spec.src)) {
        if (!exported.has(name)) missing.push(`${spec.name}: ${name}`)
      }
    }
    expect(missing, `missing helpers exports: ${missing.join(', ')}`).toEqual([])
  })

  it('passes the WebDriver session first to every wd-owning helper', () => {
    const bad = []
    for (const spec of specs) {
      for (const name of wdFirstNames(helpers)) {
        // Skip method calls (`wd.click(id)`) and CSS pseudo-classes
        // (`nth-of-type(1)`); only bare helper calls count.
        const calls = new RegExp(`(?<![\\w.\\-])${name}\\s*\\(\\s*([^,)\\n]*)`, 'g')
        for (const m of spec.calls.matchAll(calls)) {
          if (m[1].trim() !== 'wd') bad.push(`${spec.name}: ${name}(${m[1].trim()}…)`)
        }
      }
    }
    expect(bad, `helpers called without wd: ${bad.join(', ')}`).toEqual([])
  })

  it('ignores comments but still sees real calls and string literals', () => {
    const src = [
      '// pageText() is prose, not a call',
      '/* click() is prose too */',
      "const url = 'http://127.0.0.1:1';",
      'const xpath = `(//section)[1]`;',
      'await waitForText(wd, label);',
      'await pageText(proxy);',
    ].join('\n')
    const code = stripComments(src)
    expect(code).not.toContain('pageText()')
    expect(code).not.toContain('click()')
    expect(code).toContain("'http://127.0.0.1:1'")
    expect(code).toContain('`(//section)[1]`')
    expect(code).toContain('waitForText(wd, label)')
    expect(code).toContain('pageText(proxy)')
  })

  it('only sends machine codes the workbench can localise', () => {
    // A code the stub invents but `errors.js` has no key for renders as its own
    // spelling, so a journey asserting localised text would silently be
    // asserting the machine code. `errors.js` is the table the server's codes
    // are mirrored into (AGENTS.md: 131 entries), and it is the only place a
    // code becomes a sentence.
    const known = localisedCodes(WORKBENCH_ERRORS)
    expect(known.size).toBeGreaterThan(100)
    const emitted = [
      ...emittedCodes(readFileSync(join(E2E_ROOT, 'stub', 'routes.mjs'), 'utf8')),
      ...emittedCodes(readFileSync(join(E2E_ROOT, 'stub', 'scenarios.mjs'), 'utf8')),
      ...Object.values(ERROR_CONTRACT).map((entry) => entry.code),
    ]
    expect(emitted.length).toBeGreaterThan(20)
    const unlocalised = [...new Set(emitted)].filter((code) => !known.has(code))
    expect(unlocalised, `codes with no copy key: ${unlocalised.join(', ')}`).toEqual([])
  })

  it('keeps the fault-injection vocabulary in sync with the stub', () => {
    const scenarios = readFileSync(join(E2E_ROOT, 'stub', 'scenarios.mjs'), 'utf8')
    const contract = readFileSync(join(specDir, 'stub-contract.spec.js'), 'utf8')
    for (const mode of ['unauthenticated', 'forbidden', 'unavailable', 'feature_off', 'server_error']) {
      expect(scenarios).toContain(`${mode}:`)
      expect(contract).toContain(`'${mode}'`)
    }
  })

  it('keeps the distribution error table as the one source for stub and contracts', () => {
    // The stub and the live contract must not each write their own 400/404:
    // that is exactly how the 409 `bad_request` drifted from agenthub's
    // `invalid_kind` while both sides looked self-consistent.
    const table = readFileSync(join(E2E_ROOT, 'contract', 'error-contract.mjs'), 'utf8')
    const routes = readFileSync(join(E2E_ROOT, 'stub', 'routes.mjs'), 'utf8')
    const stubContract = readFileSync(join(specDir, 'stub-contract.spec.js'), 'utf8')
    const liveContract = readFileSync(join(specDir, 'cross-repo-contract.spec.js'), 'utf8')
    expect(routes).toContain("from '../contract/error-contract.mjs'")
    for (const key of ['invalidKind', 'notFound', 'duplicate', 'invalidKindConfig', 'invalidEntry']) {
      expect(table).toContain(`${key}:`)
      expect(routes).toContain(`ERROR_CONTRACT.${key}`)
      expect(stubContract).toContain(`ERROR_CONTRACT.${key}`)
      expect(liveContract).toContain(`ERROR_CONTRACT.${key}`)
    }
  })

  it('keeps the display_name search contract in sync across stub, live contract and docs', () => {
    // Published agenthub v1.28.0 searches display_name (`1d9b734`). Test the
    // same contract on both backends so a stub that still searches only `name`
    // cannot drift silently behind the released server again.
    const shared = readFileSync(join(E2E_ROOT, 'contract', 'resource-search-contract.mjs'), 'utf8')
    const routes = readFileSync(join(E2E_ROOT, 'stub', 'routes.mjs'), 'utf8')
    const stubContract = readFileSync(join(specDir, 'stub-contract.spec.js'), 'utf8')
    const liveContract = readFileSync(join(specDir, 'cross-repo-contract.spec.js'), 'utf8')
    const agents = readFileSync(fileURLToPath(new URL('../../AGENTS.md', import.meta.url)), 'utf8')
    expect(routes).toContain('from \'../contract/resource-search-contract.mjs\'')
    expect(routes).toContain('RESOURCE_SEARCH_FIELDS')
    expect(shared).toContain("'display_name'")
    expect(stubContract).toContain('RESOURCE_SEARCH_CONTRACT')
    expect(liveContract).toContain('RESOURCE_SEARCH_CONTRACT')
    expect(shared).toContain('v1.28.0')
    expect(agents).toContain('display_name')
    expect(agents).not.toContain('display_name` 与 `capabilities` 只展示、不参与搜索')
  })

  it('pins the client-to-server write payload contract used by the web suite', () => {
    const contract = readFileSync(join(E2E_ROOT, 'contract', 'client-payload-contract.mjs'), 'utf8')
    const webGuard = readFileSync(
      fileURLToPath(new URL('../../web/tests/client-payload-contract.spec.js', import.meta.url)), 'utf8',
    )
    expect(contract).toContain("'POST /api/tasks/{id}/resume': ['id', 'taskId', 'message', 'metadata']")
    expect(contract).toContain('DisallowUnknownFields')
    expect(webGuard).toContain('client-payload-contract.mjs')
    expect(webGuard).toContain('toBeUndefined()')
  })

  it('checks the live contract against both unreleased trunk and the published tag', () => {
    // A green contract against agenthub@main proves only that the client works
    // against unreleased code (e.g. attachments.go). The published leg is what
    // tells us what released users actually get, and keeps main-only features
    // from being advertised before the server ships them.
    const ci = readFileSync(fileURLToPath(new URL('../../.github/workflows/ci.yml', import.meta.url)), 'utf8')
    const agents = readFileSync(fileURLToPath(new URL('../../AGENTS.md', import.meta.url)), 'utf8')
    expect(ci).toContain('server_label: main')
    expect(ci).toContain('server_label: published')
    expect(ci).toContain('releases/latest')
    expect(ci).toContain('ref: ${{ steps.server.outputs.ref }}')
    expect(agents).toContain('未发布主干')
    expect(agents).toContain('attachments.go')
  })
})
