#!/usr/bin/env node
// The "teeth" of the impeccable gate, split out of scripts/impeccable.sh so
// the decision is covered by desktop/tests instead of being 12 untested lines
// of inline node. Impeccable exits 0 for advisories, so this module — not the
// tool's exit code — decides whether a scan passed.
//
// Pure/decision-only: every input is injected, nothing is read from the
// environment unless a caller explicitly passes it in.
import fs from 'node:fs'
import { runAsEntry } from './lib/entry.mjs'

const MESSAGE = 'Impeccable output was not a JSON findings array'

/** Parse an impeccable JSON findings array; throw on invalid shape. */
function parseFindings(raw) {
  let findings
  try {
    findings = typeof raw === 'string' ? JSON.parse(raw) : raw
  } catch {
    throw new Error(MESSAGE)
  }
  if (!Array.isArray(findings)) throw new Error(MESSAGE)
  return findings
}

/**
 * Decide the gate outcome for parsed findings.
 * Any finding — including an advisory — must fail: the tool itself stays
 * green for advisories, so `> 0` here is the only thing that bites.
 * Returns a result object rather than exiting so tests can assert it.
 */
function decideFindings(findings) {
  const parsed = parseFindings(findings)
  return {
    ok: parsed.length === 0,
    count: parsed.length,
    message: parsed.length > 0
      ? `Impeccable reported ${parsed.length} finding(s); failing the gate.`
      : '',
  }
}

// Named defaults instead of inline arrows: every implementation is an
// ordinary exported function, so v8 can instrument it and tests can call it.
const isFile = (p) => fs.existsSync(p) && fs.statSync(p).isFile()
const isExecutable = (p) => {
  try { fs.accessSync(p, fs.constants.X_OK); return true } catch { return false }
}
const noWhich = () => null
const noCandidates = () => []

/**
 * Resolve a Chromium binary with the four-level fallback the shell script
 * used inline. `exists`/`executable`/`which`/`list` are injected so the whole
 * ladder can be tested without touching the filesystem or PATH.
 */
function findChromium({
  env = {},
  exists = isFile,
  executable = isExecutable,
  which = noWhich,
  list = noCandidates,
} = {}) {
  const usable = (p) => Boolean(p) && exists(p) && executable(p)
  for (const key of ['PUPPETEER_EXECUTABLE_PATH', 'IMPECCABLE_BROWSER']) {
    if (usable(env[key])) return env[key]
  }
  const candidates = list()
    .filter((p) => /\/chromium-[^/]+\/chrome-linux[^/]*\/chrome$/.test(p))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
  for (const p of candidates.reverse()) if (usable(p)) return p
  for (const name of ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser']) {
    const p = which(name)
    if (usable(p)) return p
  }
  return null
}

/** CLI form used by scripts/impeccable.sh: read a findings file and decide. */
function checkFindingsFile(file = process.argv[2], output = console) {
  let result
  try {
    result = decideFindings(fs.readFileSync(file, 'utf8').trim())
  } catch (error) {
    output.error(`!! ${error.message}`)
    return 1
  }
  if (!result.ok) output.error(`!! ${result.message}`)
  return result.ok ? 0 : 1
}

/** PATH lookup with `command -v` semantics, for the shell's CLI form. */
const fsExists = (p) => fs.existsSync(p)
const fsReaddir = (p) => fs.readdirSync(p)
function which(name, { env = process.env, exists = fsExists } = {}) {
  const path = env.PATH || ''
  if (!path) return null
  for (const dir of path.split(':')) {
    const candidate = `${dir || '.'}/${name}`
    if (exists(candidate)) return candidate
  }
  return null
}

/**
 * CLI form: print a usable Chromium path, or exit 1 if none is available.
 * The environment and output are injected so every fallback can be tested.
 */
function findChromiumCli({
  env = process.env,
  output = console,
  exists = fsExists,
  executable = isExecutable,
  readdir = fsReaddir,
} = {}) {
  const home = env.HOME || ''
  const list = () => {
    const cache = `${home}/.cache/ms-playwright`
    if (!exists(cache)) return []
    const out = []
    for (const dir of readdir(cache)) {
      if (!/^chromium-/.test(dir)) continue
      const sub = `${cache}/${dir}`
      if (!exists(sub)) continue
      for (const leaf of readdir(sub)) {
        if (/^chrome-linux/.test(leaf)) out.push(`${sub}/${leaf}/chrome`)
      }
    }
    return out
  }
  const found = findChromium({
    env,
    exists,
    executable,
    which: (name) => which(name, { env, exists }),
    list,
  })
  if (!found) return 1
  output.log(found)
  return 0
}

/** The CLI entry point: no arguments on purpose (runAsEntry contract). */
function main({ argv = process.argv, output = console, ...deps } = {}) {
  return argv[2] === '--find-chromium'
    ? findChromiumCli({ ...deps, output })
    : checkFindingsFile(argv[2], output)
}

runAsEntry(import.meta.url, main)

export {
  parseFindings, decideFindings, findChromium, checkFindingsFile, findChromiumCli,
  which, main, isFile, isExecutable, noWhich, noCandidates, fsExists, fsReaddir,
}
