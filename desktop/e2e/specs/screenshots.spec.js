// Screenshot generator: drives the single already-authenticated desktop session
// through every screen, in English and Chinese (light theme), and writes one PNG
// per screen to agentbuddy/screenshots/<lang>/<feature>.png.
//
// A shot is only taken of a screen that proves it is that screen: the topbar has
// to name the route the way the sidebar does, and the two detail screens have to
// show their body rather than their "not found" arm. A failed shot is recorded
// (events.jsonl + failure screenshot) and counted; the spec fails if any shot
// was not taken. That is what the album's first four rounds were missing: an
// error page and an empty list both look like a successful capture.
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { e2eContext } from '../harness/context.mjs'
import {
  CSS, navigateHash, pageFetch, scrollToTop, selectLanguage, step, waitForElement,
  waitForSelectorText,
} from '../driver/helpers.mjs'
import { signIn, signOut } from '../driver/session.mjs'
import { NAV, t } from '../driver/selectors.mjs'
import { saveScreenshot } from '../harness/report.mjs'

const { info, cfg, wd, fixtures } = e2eContext()

const LANGS = ['en', 'zh']
// ROUTES order also defines the zero-padded file prefix (01_, 02_, …):
// Login, Workbench, Threads, Thread, Tasks, Task, Organisation, Abilities,
// Channels, Connectors, Computers, Schedules, Knowledge, Files, Persona,
// Settings. Abilities sits next to Organisation because that is where the
// sidebar puts it; the numbering follows the nav, not the order screens landed
// in, so a new screen shifts the files after it.
const ROUTES = [
  '/login', '/', '/threads', '/threads/:id', '/tasks', '/tasks/:id',
  '/org', '/abilities', '/channels', '/connectors', '/computers', '/schedules',
  '/knowledge', '/files', '/persona', '/settings',
]
// File names use the feature's own language, matching the sidebar navXxx copy.
const ROUTE_NAMES = {
  '/login': { en: 'Login', zh: '登录' },
  '/': { en: 'Workbench', zh: '工作台' },
  '/threads': { en: 'Threads', zh: '会话' },
  '/threads/:id': { en: 'Thread', zh: '会话详情' },
  '/tasks': { en: 'Tasks', zh: '任务' },
  '/tasks/:id': { en: 'Task', zh: '任务详情' },
  '/org': { en: 'Organisation', zh: '组织' },
  '/channels': { en: 'Channels', zh: '通道' },
  '/connectors': { en: 'Connectors', zh: '连接器' },
  '/settings': { en: 'Settings', zh: '设置' },
  '/computers': { en: 'Computers', zh: '计算机' },
  '/schedules': { en: 'Schedules', zh: '目标调度' },
  '/persona': { en: 'Persona', zh: '人格' },
  '/knowledge': { en: 'Knowledge', zh: '知识库' },
  '/files': { en: 'Files', zh: '文件' },
  '/abilities': { en: 'Abilities', zh: '能力下发' },
}

// Zero-padded display index for the file name (01_, 02_, …), from ROUTES order.
function prefixFor(route) {
  return String(ROUTES.indexOf(route) + 1).padStart(2, '0')
}

function pickId(item) {
  return item?.ID ?? item?.id ?? item?.threadId ?? item?.taskId ?? undefined
}

/** Resolves the first id from a list endpoint, tolerant of wrapper shapes. */
function firstId(res, pluralKey) {
  const body = res?.body
  if (!body) return null
  const arr = Array.isArray(body) ? body : (body[pluralKey] || body.items || body.data || body.rows)
  if (!Array.isArray(arr) || arr.length === 0) return null
  return pickId(arr[0])
}

/** Live servers have no fixed fixtures; pull a real id so detail screens render. */
async function firstIdFrom(wd, path, pluralKey) {
  const res = await pageFetch(wd, path)
  const id = firstId(res, pluralKey)
  if (!id) {
    // Never invent one: `task-2` on a server that has no task-2 renders the
    // "not found" page, and that is exactly the album this suite shipped for
    // four rounds — a screenshot of a working feature that shows an error.
    throw new Error(`${path} listed no ${pluralKey} id (${JSON.stringify(res?.body).slice(0, 200)})`)
  }
  return id
}

async function resolveRoute(wd, route) {
  if (route === '/threads/:id') return `/threads/${await firstIdFrom(wd, '/api/threads', 'threads')}`
  if (route === '/tasks/:id') return `/tasks/${await firstIdFrom(wd, '/api/tasks', 'tasks')}`
  return route
}

/** Live servers start empty and earlier journeys delete what they created
 * (the batch thread delete clears every thread; the task clear-all removes
 * finished runs). Put one real record of each kind behind the two detail
 * screens so they render their body instead of the "not found" arm. */
async function ensureLiveDetail() {
  if (fixtures) return
  const threads = await pageFetch(wd, '/api/threads')
  if (firstId(threads, 'threads') === null) {
    const created = await pageFetch(wd, '/api/threads', {
      method: 'POST',
      body: { title: 'E2E live thread', participants: [] },
    })
    if (!created.ok || !pickId(created.body)) {
      throw new Error(`could not seed a live thread: ${created.status} ${JSON.stringify(created.body).slice(0, 200)}`)
    }
  }
  const tasks = await pageFetch(wd, '/api/tasks')
  if (firstId(tasks, 'tasks') === null) {
    const sent = await pageFetch(wd, '/a2a', {
      method: 'POST',
      body: {
        jsonrpc: '2.0',
        id: 1,
        method: 'message/send',
        params: {
          message: { role: 'user', parts: [{ type: 'text', text: 'e2e live screenshot task' }] },
          metadata: { resourceId: 'demo-agent' },
        },
      },
    })
    if (!sent.ok || sent.body?.error || !pickId(sent.body?.result)) {
      throw new Error(`could not seed a live task: ${sent.status} ${JSON.stringify(sent.body).slice(0, 200)}`)
    }
  }
}

// The title the topbar must show, read from the same copy the sidebar uses. A
// missing map entry throws in titleOf instead of skipping the assertion:
// `abilities` and `files` once fell back to "Workbench" and the album shipped
// that mistake.
const DETAIL_OF = { '/threads/:id': '/threads', '/tasks/:id': '/tasks' }

function titleOf(route, lang) {
  const nav = DETAIL_OF[route] || route
  const entry = NAV.find(([, , path]) => path === nav)
  // A route without a NAV entry used to return null, and a truthiness guard
  // then skipped its screenshot assertion without a word. The contract is the
  // opposite: no mapping means the shot must fail, not pass quietly.
  if (!entry) throw new Error(`no NAV title for screenshot route ${route} (looked up ${nav})`)
  return t(entry[0], entry[1], lang)
}

// The screen's own body, for the two routes whose failure mode is a nearly empty
// page rather than a visibly broken one.
const BODY = { '/threads/:id': '.thread', '/tasks/:id': '.task-page .timeline' }

async function waitForScreen(wd, route, lang) {
  if (route === '/login') {
    await waitForElement(wd, CSS, 'input[type="email"]', info.timeoutMs)
  } else {
    await waitForElement(wd, CSS, '.shell', info.timeoutMs)
    await waitForSelectorText(wd, CSS, '.topbar .title', titleOf(route, lang), info.timeoutMs)
    const body = BODY[route]
    if (body) await waitForElement(wd, CSS, body, info.timeoutMs)
  }
  // Let lists, avatars and charts paint before the shutter falls.
  await wd.execute('return new Promise((r) => setTimeout(r, 600))').catch(() => {})
}

describe.skipIf(info.skipped)('agentbuddy screenshots (en / zh)', () => {
  beforeAll(async () => {
    // globalSetup signs in and lands on the workbench; make that explicit.
    await navigateHash(wd, '/')
    await waitForElement(wd, CSS, '.shell', info.timeoutMs)
    await ensureLiveDetail()
  })

  // One WebView is shared by every spec file and the language is persisted, so
  // the last shot's language would be inherited by whichever file runs next and
  // its English copy lookups would fail. Leave the session in English.
  afterAll(async () => {
    await selectLanguage(wd, 'en').catch(() => {})
  })

  // Derived from ROUTES so the title cannot drift from what is captured.
  it(`captures all ${ROUTES.length} screens in English and Chinese`, async () => {
    // Walk en then zh. The login screen needs an anonymous session, so each
    // language's login shot signs out, captures, then signs back in.
    const order = []
    for (const lang of LANGS) {
      for (const route of ROUTES) order.push({ lang, route, name: ROUTE_NAMES[route][lang] })
    }

    let signedIn = true
    let currentLang = null
    let failures = 0
    const failed = []
    let currentStep = 'open'

    for (const { lang, route, name } of order) {
      try {
        if (lang !== currentLang) {
          currentStep = `lang-${lang}`
          await step(wd, currentStep, async () => { await selectLanguage(wd, lang) })
          currentLang = lang
        }

        if (route === '/login') {
          if (signedIn) {
            currentStep = 'signout'
            await step(wd, currentStep, async () => { await signOut(wd, info.timeoutMs) })
            signedIn = false
            await selectLanguage(wd, lang).catch(() => {}) // re-assert on the login page
          }
          currentStep = `shot-${lang}-login`
          await step(wd, currentStep, async () => {
            await waitForScreen(wd, '/login', lang)
            await scrollToTop(wd)
            const png = await wd.screenshot()
            saveScreenshot(png, `${lang}/${prefixFor(route)}_${name}`)
          })
          currentStep = 'signin'
          await step(wd, currentStep, async () => { await signIn(wd, cfg.credentials, { timeoutMs: info.timeoutMs }) })
          signedIn = true
          await waitForElement(wd, CSS, '.shell', info.timeoutMs)
        } else {
          if (!signedIn) {
            currentStep = 'signin'
            await step(wd, currentStep, async () => { await signIn(wd, cfg.credentials, { timeoutMs: info.timeoutMs }) })
            signedIn = true
            await waitForElement(wd, CSS, '.shell', info.timeoutMs)
            await selectLanguage(wd, lang).catch(() => {})
          }
          currentStep = `shot-${lang}-${route}`
          await step(wd, currentStep, async () => {
            const path = await resolveRoute(wd, route)
            await navigateHash(wd, path)
            await waitForScreen(wd, route, lang)
            const png = await wd.screenshot()
            saveScreenshot(png, `${lang}/${prefixFor(route)}_${name}`)
          })
        }
      } catch (error) {
        // step() already recorded the failure and saved a failure screenshot.
        // Carry its message into the run summary too: "no tasks id" and "the
        // topbar says Workbench" are different bugs with the same file name.
        failures += 1
        failed.push(`${lang}/${name} (${route}) @ ${currentStep}: ${error?.message || error}`)
      }
    }

    expect(failures, `failed screens: ${failed.join(', ') || 'none'}`).toBe(0)
  })
})
