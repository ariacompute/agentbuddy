import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

// WebKit answers '' for an element's text until it settles the first frame, even
// when the element is already laid out. A `wd.text(await waitForElement(...))`
// therefore waits for existence but asserts on an empty string; this exact shape
// was the random red in v4 and v5. Journeys must poll the text instead
// (`waitForSelectorText` / `waitForText`).
const SPECS = join(__dirname, '..', 'e2e', 'specs')

describe('E2E spec source hygiene', () => {
  it('never reads text from an element that was only waited into existence', () => {
    const offenders = readdirSync(SPECS)
      .filter((name) => name.endsWith('.js'))
      .filter((name) => /wd\.text\(\s*await waitForElement\(/.test(readFileSync(join(SPECS, name), 'utf8')))
    expect(offenders).toEqual([])
  })
})
