// Every literal `t('key')` in the product has to name a key its namespace owns.
//
// The completeness review found the workbench's approval card binding
// `useCopy('task')` while asking for `approvalApprove` / `approvalReject` /
// `approvalView` — keys that only exist in `workspace-copy.js` and
// `connector-copy.js`. `use-copy.js` resolves a missing key to `undefined`, so
// all three buttons rendered empty in all thirteen languages and nothing failed:
// the coverage gate only proves the expression ran, and `copy-fallback.spec.js`
// only proves the keys a table *has* are translated. Neither reads the call site.
//
// This guard closes that blind spot by reading the source the way the other
// static guards do (see `api-usage.spec.js`): the file that takes `useCopy('ns')`
// decides the namespace, and every literal argument to that alias is asserted
// against that namespace's English table. Dynamic keys (`t(key)`, `t(map[x])`)
// cannot be resolved statically, so they are pinned by an exact allowlist — a new
// one has to be declared here, which keeps them from quietly accumulating.
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { withCopy } from '../src/lib/copy/scheduler-copy.js'
import { CODE_KEYS } from '../src/lib/errors.js'
import { shellCopy } from '../src/lib/copy/shell-copy.js'
import { workspaceCopy } from '../src/lib/copy/workspace-copy.js'
import { threadCopy } from '../src/lib/copy/thread-copy.js'
import { taskCopy } from '../src/lib/copy/task-copy.js'
import { orgCopy } from '../src/lib/copy/org-copy.js'
import { channelCopy } from '../src/lib/copy/channel-copy.js'
import { connectorCopy } from '../src/lib/copy/connector-copy.js'
import { settingsCopy } from '../src/lib/copy/settings-copy.js'
import { upgradeCopy } from '../src/lib/copy/upgrade-copy.js'
import { errorsCopy } from '../src/lib/copy/errors-copy.js'
import { hubCopy } from '../src/lib/copy/hub-copy.js'
import { abilitiesCopy } from '../src/lib/copy/abilities-copy.js'
import { skillCopy } from '../src/lib/copy/skill-copy.js'
import { opsCopy } from '../src/lib/copy/ops-copy.js'
import { filesCopy } from '../src/lib/copy/files-copy.js'
import { topologyCopy } from '../src/lib/copy/topology-copy.js'

// Mirrors the COPIES map in use-copy.js. `settings` is the folded table the
// screen actually resolves through, so a key that lives only in `upgrade-copy`
// counts as present there too.
const NAMESPACES = {
  shell: shellCopy,
  workspace: workspaceCopy,
  thread: threadCopy,
  task: taskCopy,
  org: orgCopy,
  channel: channelCopy,
  connector: connectorCopy,
  settings: withCopy(settingsCopy, upgradeCopy),
  errors: errorsCopy,
  hub: hubCopy,
  ops: opsCopy,
  files: filesCopy,
  topology: topologyCopy,
  abilities: abilitiesCopy,
  skill: skillCopy,
}

// Call sites whose key is not a literal. Each one is a deliberate indirection
// (a map, an error-code table, an announcement kind), never a way to smuggle a
// key past the gate: the list is compared for equality, so adding or removing a
// site fails this spec until the table is updated on purpose.
const DYNAMIC = [
  'components/ConnectorCard.vue::runState',
  'components/DeliveryList.vue::statusKey(d',
  'components/NotificationCenter.vue::titleKey(note.kind',
  'lib/errors.js::key',
  'lib/workbench-store.js::note.titleKey',
  'views/ComputersView.vue::map[layer]',
  'views/ComputersView.vue::map[state]',
  'views/PersonaEditor.vue::f.label',
  'views/SchedulesView.vue::DISPOSITION_COPY[d] || \'routerUndecided\'',
  'views/SettingsView.vue::key',
  'views/SettingsView.vue::map[raw]',
  'views/ThreadView.vue::key',
]

// What each dynamic site can actually produce, and in which namespace.
//
// The list above only proves the call site is deliberate; it never proved the
// keys behind it exist — `t(map[state])` renders blank for a state nobody
// declared, exactly like a literal typo. This table closes that: every value is
// resolved against the English copy of the namespace the site calls `t` from.
// `lib/errors.js` is derived from `CODE_KEYS` instead of being copied by hand,
// so a new server code cannot arrive without a sentence.
const DYNAMIC_KEYS = [
  {
    site: 'components/ConnectorCard.vue::runState',
    ns: 'connector',
    keys: ['runQueued', 'runParked', 'runFailed'],
  },
  {
    site: 'components/DeliveryList.vue::statusKey(d',
    ns: 'channel',
    keys: ['deliveryOk', 'deliveryReceived', 'deliveryPending', 'deliveryFailed'],
  },
  {
    site: 'components/NotificationCenter.vue::titleKey(note.kind',
    ns: 'workspace',
    keys: ['notifyResult', 'notifyApproval', 'notifyFailure', 'notifyDigest'],
  },
  {
    site: 'lib/errors.js::key',
    ns: 'errors',
    keys: Object.values(CODE_KEYS),
  },
  {
    // `decide()` hands back `notify<Kind>` or, once the burst limit is hit,
    // `digestTitle`; both end up on a toast title.
    site: 'lib/workbench-store.js::note.titleKey',
    ns: 'workspace',
    keys: ['notifyResult', 'notifyApproval', 'notifyFailure', 'digestTitle'],
  },
  {
    site: 'views/ComputersView.vue::map[layer]',
    ns: 'hub',
    keys: [
      'sbLayerContainer', 'sbLayerUserKernel', 'sbLayerMicrovm', 'sbLayerProcess',
      'sbLayerPlatform', 'sbLayerRemote', 'sbLayerNone',
    ],
  },
  {
    site: 'views/ComputersView.vue::map[state]',
    ns: 'hub',
    keys: ['sbStateStarting', 'sbStateReady', 'sbStateExpired', 'sbStateTerminated', 'sbStateFailed'],
  },
  {
    site: 'views/PersonaEditor.vue::f.label',
    ns: 'hub',
    keys: [
      'personaDisplayName', 'personaJobTitle', 'personaRole', 'personaMbti',
      'personaInstruction', 'personaAvatar', 'personaKnowledge',
    ],
  },
  {
    site: 'views/SchedulesView.vue::DISPOSITION_COPY[d] || \'routerUndecided\'',
    ns: 'hub',
    keys: [
      'routerAccepted', 'routerFiltered', 'routerIgnored', 'routerStopped',
      'routerUndecided', 'routerQueue',
    ],
  },
  {
    // `UPGRADE_STATUS` maps the shell's machine codes to sentences; `idle` is
    // deliberately empty (`t('')` is never called), and unknown codes fall back
    // to `upgradeFailed`, so that one is listed too.
    site: 'views/SettingsView.vue::key',
    ns: 'settings',
    keys: [
      'upgradeChecking', 'upgradeUpToDate', 'upgradeAvailable', 'upgradeUnsupported',
      'upgradeBusy', 'upgradeNotConfigured', 'upgradeFailed',
    ],
  },
  {
    site: 'views/SettingsView.vue::map[raw]',
    ns: 'hub',
    keys: [
      'sbReasonRootUnusable', 'sbReasonCommandNotAllowed', 'sbReasonServerMissing',
      'sbReasonDirOutsideRoot', 'sbReasonEnvNotAllowed', 'sbReasonSpawnFailed',
    ],
  },
  {
    site: 'views/ThreadView.vue::key',
    ns: 'thread',
    keys: ['delegateForbidden', 'delegateNotApproved', 'delegateUnavailable', 'delegateFailed'],
  },
]

const here = dirname(fileURLToPath(import.meta.url))
const srcRoot = resolve(here, '../src')

function sourceFiles(dir = srcRoot) {
  const out = []
  for (const name of readdirSync(dir)) {
    const full = join(dir, name)
    if (statSync(full).isDirectory()) {
      out.push(...sourceFiles(full))
      continue
    }
    if (/\.(js|vue)$/.test(name)) out.push(full)
  }
  return out
}

/**
 * Drops comments before scanning.
 *
 * A commented-out `t('oldKey')` is not a call, and the two shapes the source
 * uses (`/* … *\/` blocks and full-line `//` / `*` lines) are the only ones a
 * whole-line strip can remove without touching string literals.
 */
function withoutComments(text) {
  return text
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .split('\n')
    .map((line) => (/^\s*(\/\/|\*)/.test(line) ? '' : line))
    .join('\n')
}

const DESTRUCTURE = /(?:const|let|var)\s*\{([^}]*)\}\s*=\s*useCopy\(\s*['"]([a-z]+)['"]\s*\)/g
const WHOLE_TABLE = /(?:const|let|var)\s+([A-Za-z0-9_]+)\s*=\s*useCopy\(\s*['"]([a-z]+)['"]\s*\)/g

/** Every `alias('…')` the file makes, with the namespace the alias came from. */
function callsIn(rel, text) {
  const aliases = []
  let match
  DESTRUCTURE.lastIndex = 0
  while ((match = DESTRUCTURE.exec(text))) {
    for (const part of match[1].split(',')) {
      const named = part.trim().match(/^(t|te)\s*(?::\s*([A-Za-z0-9_]+))?$/)
      if (named) aliases.push({ call: named[2] || named[1], ns: match[2] })
    }
  }
  WHOLE_TABLE.lastIndex = 0
  while ((match = WHOLE_TABLE.exec(text))) {
    aliases.push({ call: `${match[1]}.t`, ns: match[2] })
  }
  const calls = []
  for (const alias of aliases) {
    const pattern = new RegExp(`\\b${alias.call.replace('.', '\\.')}\\s*\\(([^)]*)\\)`, 'g')
    let hit
    while ((hit = pattern.exec(text))) {
      const arg = hit[1].trim().replace(/\s+/g, ' ')
      const literal = arg.match(/^['"]([A-Za-z0-9_]+)['"]$/)
      calls.push(literal
        ? { rel, ns: alias.ns, key: literal[1], literal: true }
        : { rel, ns: alias.ns, arg, literal: false })
    }
  }
  return calls
}

const CALLS = sourceFiles().flatMap((path) => callsIn(
  relative(srcRoot, path).replaceAll('\\', '/'),
  withoutComments(readFileSync(path, 'utf8')),
))
const LITERAL = CALLS.filter((call) => call.literal)
const DYNAMIC_FOUND = [...new Set(CALLS.filter((call) => !call.literal).map((call) => `${call.rel}::${call.arg}`))].sort()

describe('copy keys used by the source', () => {
  it('reads the whole product, not one directory', () => {
    expect(new Set(CALLS.map((call) => call.rel)).size).toBeGreaterThan(25)
    // A floor, not a target: it fails loudly if the scanner stops recognising
    // the alias shapes, which would make every assertion below vacuous.
    expect(LITERAL.length).toBeGreaterThan(500)
  })

  it('resolves every literal key in the namespace it was taken from', () => {
    const missing = []
    for (const call of LITERAL) {
      const table = NAMESPACES[call.ns]
      expect(table, `${call.rel} uses an unknown namespace "${call.ns}"`).toBeTruthy()
      const text = table.en[call.key]
      if (typeof text !== 'string' || text.length === 0) {
        missing.push(`${call.rel}: ${call.ns}.${call.key}`)
      }
    }
    expect(missing).toEqual([])
  })

  it('keeps the non-literal call sites on an explicit list', () => {
    expect(DYNAMIC_FOUND).toEqual([...DYNAMIC].sort())
  })

  it('declares the keys behind every non-literal call site', () => {
    // A new `t(map[x])` must bring its key set with it, or the table below has
    // nothing to resolve and the site stays unguarded.
    expect(DYNAMIC_KEYS.map((entry) => entry.site).sort()).toEqual([...DYNAMIC].sort())
  })

  it('resolves every declared dynamic key in the namespace it is read from', () => {
    const missing = []
    for (const entry of DYNAMIC_KEYS) {
      const table = NAMESPACES[entry.ns]
      expect(table, `${entry.site} uses an unknown namespace "${entry.ns}"`).toBeTruthy()
      for (const key of entry.keys) {
        const text = table.en[key]
        if (typeof text !== 'string' || text.length === 0) {
          missing.push(`${entry.site}: ${entry.ns}.${key}`)
        }
      }
    }
    expect(missing).toEqual([])
  })

  it('keeps the sidebar runtime-version line on copy keys', () => {
    // copy-keys only sees `t('…')` calls. The v20 assessment found the
    // freshness marks (`stale` / `mixed`) and the `updated` tooltip prefix
    // written as English literals in Sidebar.vue, which this scanner cannot
    // catch on its own. Pin the call sites so a regression goes back to a
    // hardcoded English line.
    const src = readFileSync(join(srcRoot, 'components/Sidebar.vue'), 'utf8')
    for (const key of ['runtimeAgent', 'runtimeDsh', 'runtimeStale', 'runtimeMixed', 'runtimeUpdated']) {
      expect(src, `Sidebar.vue must resolve ${key} through t()`).toContain(`t('${key}')`)
    }
    expect(src).not.toMatch(/marks\.push\('stale'\)/)
    expect(src).not.toMatch(/marks\.push\('mixed'\)/)
    expect(src).not.toMatch(/`updated \$\{/)
  })

  it('recognises let / var aliases, not only const', () => {
    // `let { t } = useCopy('hub')` used to make the scanner skip the whole file
    // silently: the guard stayed green while that screen went unchecked.
    const calls = callsIn('sample.vue', [
      "let { t: tl } = useCopy('hub')",
      "var { t: tv } = useCopy('ops')",
      "const whole = useCopy('files')",
      "tl('a')",
      "tv('b')",
      "whole.t('c')",
    ].join('\n'))
    expect(calls.map((call) => `${call.ns}.${call.key}`)).toEqual(['hub.a', 'ops.b', 'files.c'])
  })
})
