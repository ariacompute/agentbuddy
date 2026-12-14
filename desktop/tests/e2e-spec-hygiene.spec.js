import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

// WebKit answers '' for an element's text until it settles the first frame, even
// when the element is already laid out. A `wd.text(await waitForElement(...))`
// therefore waits for existence but asserts on an empty string; this exact shape
// was the random red in v4 and v5. Journeys must poll the text instead
// (`waitForSelectorText` / `waitForText`).
//
// The first version of this guard only matched the inline call on one line, so
// the same bug could come back as an element bound to a variable, or as a call
// split across lines. The scan below covers every shape the suite can write.
const SPECS = join(__dirname, '..', 'e2e', 'specs')

const WAIT = /wd\.text\s*\(\s*await\s+waitForElement\s*\(/

// A spec that makes up an id for a detail screen drives the app to its "not
// found" arm: the page still paints, the step still passes, and the screenshot
// album shows an error page where the feature should be. The generator shipped
// exactly that for four rounds — `firstId(res, 'tasks') || 'task-2'`.
const INVENTED_ID = /\|\|\s*['"`](?:task|thread|channel|resource|file|computer|schedule|agent|knowledge)-/

/** Element names bound straight from `await waitForElement(...)`. */
function boundNames(source) {
  const names = []
  const pattern = /(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*await\s+waitForElement\s*\(/g
  for (const match of source.matchAll(pattern)) names.push(match[1])
  return names
}

/** Every way a spec reads text from an element nobody has polled yet. */
export function scan(specs) {
  const offenders = []
  for (const { name, source } of specs) {
    if (WAIT.test(source)) offenders.push(`${name}: wd.text(await waitForElement(...))`)
    if (INVENTED_ID.test(source)) offenders.push(`${name}: invents a fixture id instead of reading one`)
    if (/waitForElement\s*\([^;]*?\)\s*\.then\s*\([^;]*?wd\.text\s*\(/.test(source)) {
      offenders.push(`${name}: waitForElement(...).then(... wd.text(...))`)
    }
    for (const bound of boundNames(source)) {
      if (new RegExp(`wd\\.text\\s*\\(\\s*${bound}\\s*[,)]`).test(source)) {
        offenders.push(`${name}: wd.text(${bound}) where ${bound} came from waitForElement`)
      }
    }
  }
  return offenders
}

function readSpecs() {
  return readdirSync(SPECS)
    .filter((name) => name.endsWith('.js'))
    .map((name) => ({ name, source: readFileSync(join(SPECS, name), 'utf8') }))
}

const SCREENSHOTS_SPEC = join(__dirname, '..', 'e2e', 'specs', 'screenshots.spec.js')

describe('E2E spec source hygiene', () => {
  it('fails a screenshot route with no NAV title instead of skipping its assertion', () => {
    const source = readFileSync(SCREENSHOTS_SPEC, 'utf8')
    expect(source).toContain('if (!entry) throw new Error')
    expect(source).toContain("waitForSelectorText(wd, CSS, '.topbar .title', titleOf(route, lang)")
    expect(source).not.toContain('if (title)')
  })

  it('never reads text from an element that was only waited into existence', () => {
    expect(scan(readSpecs())).toEqual([])
  })

  it('catches the shapes the first guard missed', () => {
    // Each fixture is the bug written a different way; the scan must flag all.
    const shapes = [
      { name: 'inline.js', source: 'const t = await wd.text(await waitForElement(wd, CSS, "#x"))' },
      { name: 'split.js', source: 'const t = await wd.text(\n  await waitForElement(wd, CSS, "#x"),\n)' },
      { name: 'bound.js', source: 'const el = await waitForElement(wd, CSS, "#x")\nexpect(await wd.text(el)).toContain("x")' },
      { name: 'then.js', source: 'await waitForElement(wd, CSS, "#x").then((el) => wd.text(el))' },
      { name: 'invented.js', source: 'const id = firstId(res, "tasks") || "task-2"' },
      { name: 'invented-thread.js', source: "return `/threads/${firstId(res, 'threads') || 'thread-1'}`" },
    ]
    expect(scan(shapes)).toHaveLength(shapes.length)

    // The polled shapes the suite actually uses stay clean, and so does an id
    // that was read from the server and then refused when it is missing.
    const clean = [
      { name: 'poll.js', source: 'const text = await waitFor(async () => {\n  const el = await tryFind(wd, CSS, "#x")\n  return el ? wd.text(el) : null\n}, "text")' },
      { name: 'polled.js', source: 'await waitForText(wd, "Ready", info.timeoutMs)' },
      { name: 'read.js', source: 'const id = firstId(res, "tasks")\nif (!id) throw new Error("no tasks")' },
      { name: 'boot.js', source: 'const gate = globalThis.__gate || null' },
    ]
    expect(scan(clean)).toEqual([])
  })
})
