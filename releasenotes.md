# agentbuddy Release Notes

agentbuddy is the Tauri v2 desktop client for agenthub. It opens the agenthub
workbench — Workspace, Threads, Tasks, Org, Abilities, Channels, Connectors,
Computers, Schedules, Persona and Settings — against whichever server the user
points it at, over a loopback proxy that rewrites `/api`, `/a2a`, `/healthz` and
`/.well-known`.

## 1. Platform Overview

- **Desktop client, not a server**: agentbuddy owns no backend and no database.
  It is a Tauri v2 shell (Rust) around the agenthub web workbench, reusing
  agenthub's authentication, A2A orchestration, registry and task state machine.
- **Loopback proxy**: a Rust axum proxy bound to `127.0.0.1:0` forwards only the
  prefixes `/api`, `/a2a`, `/healthz` and `/.well-known` to the user-configured
  agenthub server; every other path falls back to the embedded SPA `index.html`.
  Adding a new `/api/*` endpoint on the server needs no desktop code change.
- **13 languages**: en / zh / zh-TW / es / fr / de / it / ru / ja / ko / pt / ar /
  hi; the shell's own copy is kept in sync with the workbench language set.
- **Pure monochrome UI**: every surface is pure greyscale (hex channels equal, no
  hue words), enforced by a Vitest style guard.

## 2. Desktop Shell

- **Tray & quit**: a tray icon with Open / Settings / About / Quit; Quit really
  exits the process.
- **System notifications**: delivered via `tauri-plugin-notification`; enabled by
  default on first run. The workbench sends an in-app path with each one
  (`{"title","body","link"}`), and clicking the toast actually navigates there: the
  shell parks the path, and on a body click (`tap`) restores the window and assigns
  `window.location.hash`, which is a real route change for the hash-based workbench.
  Only same-origin paths are accepted (`//host`, `javascript:` and control
  characters are refused), the value is JSON-encoded before it reaches `eval`, and
  a click consumes it once.
- **Auto-update**: at startup and then once every 24 hours the shell probes both
  `github.com/ariacompute/agentbuddy` and `gitee.com/ariacompute/agentbuddy` in
  parallel, using whichever mirror answers fastest — no IP or location lookup, and
  a failed mirror falls back to the other. Semver comparison plus OS/architecture
  matching pick the signed package for this machine. A newer release raises a
  system notification (clicking it opens Settings) and shows a settings card, a
  sidebar banner and an About-page status. "Upgrade now" lets
  `tauri-plugin-updater` verify the minisign signature, install and restart;
  automatic checks can be switched off and a version skipped. Platforms without a
  published package get a manual-download link instead of a retry loop.
- **Session persistence**: the agenthub session cookie is persisted across app
  restarts — saved per server URL and resumed in the cookie jar on launch — so a
  server switch or relaunch does not force a re-login.
- **Proxy hardening**: the loopback proxy is the only way into the console, so it
  now refuses to be widened by the far side — an upstream `Set-Cookie` named
  `ab_proxy` (or carrying a `__Host-` / `__Secure-` prefix) is dropped rather than
  overwriting the shell's own admission cookie; `Location` is matched by **origin**
  rather than by string prefix, so a redirect to `hub.example.com.evil.test` is no
  longer rewritten onto the loopback origin; a forwarded path carrying `..`, `\`,
  `//` or their percent-encoded spellings is refused with `400 invalid_target`
  before it reaches a server that might normalise it; and every `/__shell/*` answer
  plus every JSON error the shell writes carries `Cache-Control: no-store` and
  `X-Content-Type-Options: nosniff`.
- **Theme**: the app defaults to the light theme, with a toggle on the
  connection/about page that sets the persisted `agentbuddy.theme`.
- **Version stamp**: a `vX.Y.Z@commit` stamp (built from the latest git tag plus
  the short commit) is shown on the login and About screens.
- **Close behaviour**: on window close the shell reads the `background`
  preference — when on (default) the window is hidden and the app stays resident
  in the tray; when off the app exits. Only the tray Quit ever force-exits.
- **Single instance**: launching the app again while it is parked in the tray
  raises *that* window — same page, same proxy port, same session — instead of
  starting a second copy with a second tray icon and an empty window. The first
  process publishes `{pid, port, token}` to `instance.json` in the config
  directory and answers a one-line loopback handshake; a record nobody answers is
  treated as stale, so a crash behaves exactly like a clean quit.
- **Proxy admission control**: binding to `127.0.0.1` keeps the network out, not
  the machine, so the port is no longer enough on its own. Each launch mints a
  256-bit token and a single-use bootstrap nonce; the window opens
  `/__shell/bootstrap?nonce=…`, receives
  `ab_proxy=<token>; HttpOnly; SameSite=Strict` and is redirected to `/`. Every
  other route — `/api`, `/a2a`, `/__shell/*`, the static bundle — requires that
  cookie, or `Authorization: Bearer` for a native client, and a request whose
  `Origin` names another site is refused before the cookie is inspected. The
  token never enters JavaScript (so an injected script cannot read it) and is
  stripped from anything forwarded upstream. A wrong guess at the nonce does not
  spend it: guessing 256 bits is hopeless, while clearing it would let any local
  process deny the window its one startup.
- **Content security policy**: the window opens a plain loopback origin, so the
  CSP in `tauri.conf.json` never reaches those responses — the proxy sends its
  own, `script-src 'self'` plus a fresh nonce per response, which is why the
  first-paint theme script lives in `web/public/theme-init.js` instead of inline.
  Policies the server chose are forwarded untouched: only hop-by-hop headers are
  dropped, so upstream `Content-Security-Policy`, `Strict-Transport-Security` and
  `X-Frame-Options` survive.
- **Credential store**: the saved session cookie is bearer-equivalent, so it goes
  to Windows Credential Manager (DPAPI), macOS Keychain or Linux Secret Service,
  per server URL. When no store answers — a headless box, a locked keychain — the
  shell falls back to an owner-only `session.json`, logs the fact, and reports the
  backend as `sessionBackend` through `/__shell/config`. An existing plaintext
  session is migrated on first read and then deleted.
- **Icon-only buttons are named in the interface's language**: the theme toggle,
  the notification panel's close button and a channel row's delete button paint a
  glyph and nothing else, so their `aria-label` is the entire accessible name. All
  three read the shell copy (`themeLabel` / `actionClose` / `actionDelete`) now,
  instead of the hardcoded English words they used to carry.

## 3. Workbench

- **Vue 3 + Vite (bun)** workbench hosted by the shell, with a left sidebar +
  right content layout.
- **Screens**: the original eight — Login, Workspace, Threads, TaskTrace, Org,
  Channels, Connectors and Settings — plus the agent-capability screens, with
  Threads and Tasks each gaining a dedicated list view alongside their detail
  views, and Schedules growing from a goal list into a scheduler console. Persona
  and Knowledge now have sidebar entries: both had a route and a screen, but only
  `/persona` was reachable by typing the URL and the knowledge screen did not
  exist at all. The sixteenth screen, Abilities, binds MCP servers and skill
  manuals to an agent and hands the resolved package over as a task (see §5).
- **No orphan endpoint wrappers**: every named endpoint export of `lib/api.js` must
  be referenced by at least one screen, enforced by `tests/api-usage.spec.js`.
  Its allow-list is limited to five non-endpoint plumbing exports (`BASE`, `ApiError`,
  `authConfig`, `isAuthError`, `request`), each still used inside `api.js`; no
  endpoint wrapper may be exempt. `tests/round4.spec.js` pins each screen→endpoint pairing with both a
  success and a failure case, so "the wrapper exists but nothing calls it" fails
  the build instead of hiding.
- **Screen wiring**: the Org catalogue can register a resource from the UI
  (`POST /api/resources`), the Connectors screen lists a connector's declared
  actions on demand (`GET /api/connectors/{id}/actions`), the Computers screen
  lists agent computer cards and deletes one after re-reading it
  (`GET /api/computers`, `GET/DELETE /api/computers/{id}`), the Scheduler shows
  the router's intake policies and saves them
  (`GET /api/router/policies`, `PUT /api/router/policies/{source}`), triggers and
  tickets expand into their body and verdict, live router frames refresh the lists,
  and a thread composer offers `@` mention candidates from the agents that have
  spoken and can stop delegating (`DELETE /api/router/subscriptions/{threadId}`).
- **Paged catalogue**: the Org chart reads one server-side window at a time
  (`GET /api/resources?limit=25|50|100&offset=`, `limit=0` for everything) and
  states the window the server reported — "1–25 of 137" — instead of counting the
  rows that happened to arrive. The kind tabs read the whole-catalogue `counts` the
  server computes before the kind filter, so selecting one kind cannot make the
  others read zero; the health strip reads `health`. Search is a server-side `q`
  behind a 250ms debounce (one keystroke is not one request), any filter or
  page-size change restarts at page one, unmounting drops a pending search, and the
  skill manuals are their own unwindowed read — a mixed page holding no skill is
  not "no skills registered".
- **Model resource configuration**: the Org registration card creates and edits
  `kind=model` resources — mock or OpenAI-compatible mode, endpoint, model id,
  and either an API-key environment variable or a write-only direct API key.
  Editing reads the full record first and preserves unrelated fields on save; a
  blank key keeps the stored one, while the explicit clear button or switching
  to the environment mode sends `clear_api_key`. Required fields are checked
  before posting with focus moved to the first missing input, and the form and
  enum copy is localized in all 13 languages. The new server codes
  `credential_encryption_unavailable` and
  `model_provider_credential_unavailable` are localized as well.
- **Catalogue topology**: the Org page has a second tab that draws the resource
  and task graph two ways — a hand-written SVG layout and a three.js (WebGL)
  scene, plus a text fallback when the context is refused. `three` loads lazily in
  its own chunk, so the 2D view never downloads it, and a mount token makes a
  3D→2D→3D toggle during that load discard the stale scene instead of leaking a
  renderer and a 60fps animation loop. Flow edges are driven by real task spans
  (`GET /api/tasks/{id}/spans`); the `skipped` and `input-required` hop statuses
  get their own dash pattern and legend rows instead of looking healthy, and the
  legend draws those patterns with a real `<line>` instead of a border style it
  could never match. Every node carries a transparent `.topo-hit` circle sized
  against the scale the SVG is painted at (22 CSS px of radius, never below the
  previous 30 user units), so the graph stays a 44px touch target on a narrow
  stage or a zoomed view instead of shrinking to 36.3px, and the E2E journey
  measures it. The whole catalogue is re-read about once a minute rather than on
  every 5s poll, and polling pauses while the document is hidden; tasks keep the
  5s cadence, while a task's trace is read once — running tasks push new spans on
  their event stream — and re-read about once a minute as the safety net for a
  stream that died.
- **Paged knowledge corpus**: `GET /api/knowledge` answers the paged envelope
  agenthub sends — `{chunks,total,limit,offset}`, newest first with `id` as the
  tiebreak — and the Knowledge screen reads one window at a time with a page-size
  control and an honest "1–10 of 137" range, instead of pulling the whole corpus
  and calling its page length "total". `limit: 0` is never sent from the screen.
  The stub answers the same envelope and now refuses the same illegal windows the
  server refuses (`limit=abc`, `offset=-1`, `limit=500` → `400 bad_request`)
  instead of clamping them into a 200.
- **Conversation extras** (F11.4 / F12.2 / F12.3 / F14.4 / F15.2): a computer card
  carries a takeover switch that says it is UI-only and never calls an endpoint;
  the thread composer uploads a file to the shared-files store and keeps it as an
  `[[asset:id:name]]` marker in the message body, rendered as a download link so
  it survives reloads while the server has no `thread_assets` table; a message
  whose `origin` is `browser` renders as an action card; a suggestion can be
  edited, accepted (posted as a normal turn) or dismissed; and the persona editor
  exposes `knowledge_ref`, which the hub reads as reference context for that
  agent's delegated runs. Reply rows also receive the agent's persona, so an
  `avatar_ref` image finally renders in the conversation (P3-7).
- **Agents named, not numbered**: a task row used to print the raw `resourceId`.
  The task list now resolves the ids it can see in one `POST /api/resources/batch`
  (deduped, capped at the server's 100). Ids the registry cannot answer for, and a
  failed batch, both fall back to the id, so a lookup problem never empties a list.
- **Approval buttons say what they do**: the workbench's approval card asked its
  `task` copy table for `approvalApprove` / `approvalReject` / `approvalView`,
  which only exist in `workspace`. A missing key resolves to `undefined`, so all
  three buttons were blank in all thirteen languages while the body rendered
  normally. The card now reads the `workspace` namespace, and
  `tests/copy-keys.spec.js` checks every literal `t('key')` in `src/**` against
  the namespace its own `useCopy('ns')` chose — the guard that would have caught it
  (dynamic keys are pinned by an exact allow-list, so a new one has to be declared).
- **Settings saves cannot overtake each other**: every control on the settings
  screen posts the whole preference block, so two quick changes could arrive out
  of order and let the older snapshot win (flip background, then type quiet
  minutes, and background reverts). Writes are now queued: the snapshot is taken
  when the control changes and replayed in that order. The shell side already
  merges per field, which `cargo test` now pins so a single-field patch from the
  connect page (`{lang}`, `{notify_enabled}`) cannot reset the rest.
- **Thread stream reconnects on its own terms**: `subscribeThreadEvents` no longer
  relies on the browser's implicit retry. It retries a dropped stream up to three
  times a second apart (then stops), and keeps a `seq` cursor from the frames it
  sees — a no-op today, because agenthub resends the whole thread history on every
  connect and its messages carry no `seq`, which is why the transcript merges by
  message id. If the hub ever numbers thread frames the query string starts
  working with no client change.
- **One size ceiling for every upload**: the composer's paperclip now reads the
  server's `maxBytes` (the same listing the shared-files screen uses) and refuses
  an oversized file before sending a byte, instead of uploading it in full to be
  rejected at the end.
- **Deletes mean gone**: agenthub answers 404 — no longer 204 — when a delete targets an
  id the caller cannot see, so a goal, channel, computer or file removed on another
  machine comes back as `schedule_not_found` / `channel_not_found` / `computer_not_found` /
  `file_not_found`. All four screens take that as "already done" and reload, instead of
  raising a refusal in front of a row that no longer exists; every other failure still
  surfaces with localized copy and leaves the row in place.
- **Knowledge codes are localized too**: the two machine codes agenthub added for the
  knowledge store — `knowledge_not_found` and `knowledge_invalid` — are in the copy
  table and translated in all 13 languages (133 codes). Audited against agenthub's own
  sources: every code the server can emit resolves to a sentence here, and the only
  entries the server does not emit are the two documented compatibility aliases.
- **i18n & theme**: a language switcher (13 languages) and light/dark theme,
  persona avatars and a notification center.
- **Task cards say when, not how long ago**: the "Updated" chip prints the status
  stamp in the viewer's locale instead of `now - timestamp`. The old age text had
  no unit above minutes, so a month-old task read "44358m 50s"; it also read the
  clock on every paint, which is why two captures of the same screen never
  matched.
- **Every screen titles itself**: the topbar reads the same copy as the sidebar on
  all 15 top-level routes. `/abilities` and `/files` fell back to "Workbench"
  because the title map had no entry for those two route names.

## 4. Channels, Connectors & Speech

- **Channels**: bind Slack / Teams / Telegram / SMS surfaces to threads; view
  deliveries and configure signing keys (env-var name only). A failed delivery
  carries a retry action (`POST /api/channels/{id}/deliveries/{did}/retry`), a
  delivered one offers none, and every channel error renders localized copy
  instead of the raw code.
- **Connectors**: list `kind=mcp` resources, set the `off / ask_first / allowed`
  policy, and fire actions; `ask_first` surfaces an in-app HITL approval card.
- **Speech**: record a voice clip, upload it (multipart) to
  `POST /api/threads/{id}/audio`, and play back the agent's TTS reply.

## 5. Agent Capability Views

Mirroring agenthub's F10–F16, the workbench gains views over the agent capability
surface. The scheduler drives agenthub's real trigger router; the rest are
deterministic scaffolds, with deep behaviours still marked `TODO(real)` on the
server side:

- **Execution environments**: the Computers screen is now a console over agenthub's
  sandbox control plane — a provider catalogue grouped by isolation layer with each
  backend's availability *and its reason*, a five-metric water level (active leases /
  queued jobs / online nodes / recent runs / last sweep), lease cards with an expiry
  countdown, and an audit drawer with a try-it runner. Revoking a lease asks first;
  a screen with the feature switched off says "sandboxes are off" and how to turn it
  on, rather than drawing a water level of zero.
- **Scheduler**: reads agenthub's trigger router instead of a mock ticker — a
  water-level strip (to decide / running / awaiting a person / last batch /
  last pass), the goal's run history as a timeline that links into the real
  task trace, and the recent trigger stream with the verdict on every row
  (`GET /api/router/stats`, `/triggers`, `/tickets`). "Run now" fires one goal
  (`POST /api/schedules/{id}/run`), "Run a pass" asks for a single beat
  (`POST /api/router/passes`), and a run in flight can be cancelled or handed
  back. When the server has the scheduler switched off, the screen says so
  instead of reporting a healthy row of zeros.
- **Goals**: creates, edits and deletes proactive goals — goal / cron
  expression / enabled (`GET/POST/PUT/DELETE /api/schedules`), with the cron
  expression validated on save.
- **Persona editor**: edits an agent's persona profile — role, instruction, MBTI,
  avatar and title — and persists it to agenthub through the resource update
  endpoint.
- **Ability delivery**: binds MCP servers and skill manuals to an agent and
  delivers the package agenthub resolves from them. The left column is a
  searchable agent list (health dot, bound count, an edge bar on the selected
  row); the right one edits the two binding groups and previews the result — for
  each MCP server its transport, endpoint or command, tool allow-list, required
  environment variables and auth schemes, for each manual its triggers, steps,
  tools and a truncated instruction. Saving is a **whole-record** `PUT`
  (`GET /api/resources/{id}` first, only `kind_config.agent.mcp/skills`
  changed, everything else returned as received) and it re-reads the package
  afterwards, because the package is derived from the bindings. `status` is
  stated explicitly: an empty one would resolve to the namespace default and
  send an approved agent back to review. Ids that are bound but invisible stay
  in the draft as dashed "unresolved" chips and can only be removed on purpose —
  "you may not see it" must not become "it was never bound". "Clear all" is
  offered on a freshly opened record too (withdrawing every ability is itself
  the edit), and delivery (`POST /api/resources/{id}/distribution`) works on an
  empty package on purpose, since an empty package is how an agent is told its
  abilities were withdrawn. The answer is the task id, with a link straight into
  `/tasks/{id}`; refusals keep their machine code (`forbidden`,
  `feature_unavailable`, "not an agent") and are localized. Without
  `resources:write` the save, clear, checkbox and deliver controls are disabled
  and say why.
- **Skill manual viewer**: the capability preview truncates a manual's
  instructions, so every bound skill carries a *View manual* button that reads the
  whole SKILL.md on demand (`GET /api/resources/{id}/manual`) — a catalogue or
  package page downloads no manual until somebody asks. The answer stays with the
  record id it was read for: collapsing and reopening costs no request, and a body
  that arrives while the panel is closed is kept rather than fetched again. A 404
  reads "this record has no readable manual" whether it carries agenthub's JSON
  envelope or a proxy's plain body — the HTTP status, not the body, decides. An
  older agenthub has no such route: its catch-all serves index.html with 200, so
  the panel says the manual is empty rather than inventing a 404. An empty body
  says the manual is empty, and any other failure names its machine code. Changing the card's record drops the body, the heading and any
  late answer or late failure, so a reused card never shows another skill's
  manual.

## 6. Execution Node (BYOM)

Settings gains an **Execution node** block, off by default. Turning it on asks for
confirmation first, because it lets the server run commands on this machine under the
user's identity. What it does *not* do is as important as what it does:

- **no shell** — the argv is executed directly; only an exact name from the allow list is
  accepted, so `sh`, `bash` and `cmd` are refused by construction — and so is every
  **launcher** (`env`, `sudo`, `xargs`, `timeout`, `setsid`, `chroot`, `ssh`, `docker`,
  `make`, `gdb`, …), because allowing `env` allows `env sh -c '…'`; the check ignores case
  and a trailing `.exe`, and it runs again on every job so an allow list written by an
  older build gets no benefit of the doubt;
- **one root** — the working root must be an absolute path and cannot be a filesystem
  root (`/`, `C:\`), which would mean "anywhere on this machine"; nothing outside it can be
  read, written or run;
- **bounded** — a timeout kills the process group, output is truncated, concurrency is
  capped;
- **visible** — node id, last heartbeat and the last refusal reason are shown in the block,
  localised from the machine code the shell returns.

The node lives in the Rust process. The web view only reads its state through
`/__shell/executor`, so a compromised console page gains no filesystem or command access.

## 7. Auth & Offline Resilience

- The workbench distinguishes an expired session from a server that is down, so
  it prompts a re-login instead of reporting a false offline state, and returns
  to the login page on sign-out.
- **Quiet hours are counted from the moment you set them.** The period used to be
  anchored to when the settings were first read, so "mute for 30 minutes" on a tab
  that had been open for two hours produced a window already in the past and never
  muted anything. Both reading and saving now anchor at the current time.

## 8. Cross-platform Build & Release

- Six downloads: `deb` + portable tarball (Linux), `dmg` + portable tarball
  (macOS aarch64), `msi` + portable zip (Windows). Together with `latest.json`,
  `latest-gitee.json` and `SHA256SUMS` that is exactly nine assets per release.
- With `UPDATER_PUBKEY` and `TAURI_SIGNING_PRIVATE_KEY` set as repository secrets,
  the public key is injected into `desktop/src-tauri/src/upgrade/mod.rs` (runtime
  verification) and `tauri.conf.json`'s `plugins.updater.pubkey`, and each of the
  six downloads is signed directly with `tauri signer sign --app-version V`.
  The base64 signatures live inside `latest.json` (GitHub asset URLs) and
  `latest-gitee.json` (Gitee asset URLs): `platforms` points at the installable
  asset for each OS, `signatures` covers all six. No extra updater archive,
  `.sig` file or `updater-*.json` is published, and `bundle.createUpdaterArtifacts`
  is never enabled — so no AppImage or duplicate MSI is built. Gitee mirrors
  upload the same six downloads plus `latest-gitee.json` renamed to
  `latest.json`; each manifest only ever points at its own mirror. A `verify`
  step refuses to publish unless the set is exactly these nine files. Without
  the signing key the same nine files ship with empty `platforms`/`signatures`
  and clients fall back to manual download.
- **The generated icons were not decodable PNGs.** The icon encoder wrote
  `BFINAL` into bit 7 of the stored-block header instead of bit 0, so every file
  it produced — the three PNG sizes and the ICO/ICNS wrapped around one — was a
  valid container holding an IDAT no inflater can read (`unexpected end of file`).
  The header is `BFINAL | BTYPE=00` now, the committed `assets/app-icon.png` is
  regenerated from the fixed encoder, and the suite inflates every size, checks
  the per-scanline filter byte and recomputes each chunk CRC.
- **A truncated `verify` no longer passes.** `latest-json.mjs` answered a usage
  error with exit code 0 — it set `process.exitCode` but still returned 0 — so a
  release step that had lost an argument counted as success. It exits 1 now.
- **Release tooling is tested like code**: the five scripts under
  `desktop/scripts/` (version stamp, icon encoder, public-key injection, signing
  secrets, `latest.json` assembly) run on three CI hosts and on the release job's
  own files, yet only `latest-json.mjs` had tests, and those were subprocess cases
  the coverage tool cannot see. They now have their own Vitest project
  (`desktop/vitest.config.js`), a CI job that needs no Rust toolchain, and
  **100%** statements, lines, branches and functions over `scripts/**` with no
  file excluded.
- `vitest` and `@vitest/coverage-v8` are pinned to the same version (2.1.9) in
  both packages: mixed versions print "Running mixed versions is not supported"
  and quietly make the percentages meaningless.
- Building from source on Linux also needs `libdbus-1-dev` and `pkg-config`: the
  session lives in the Secret Service, which is reached over D-Bus. Windows and
  macOS need nothing extra — Credential Manager and Keychain are part of the OS.

## 9. Tests

- Vitest covers i18n completeness, the monochrome guard, connector policy,
  monitor, notifications, voice, the auth guard and shell root, the modal and
  the recorder, the API client (one case per endpoint wrapper, so a moved route
  fails here rather than on one screen), plus a suite per view (filters, budget,
  persona switching, goal create/toggle/delete plus every failure path, schedule
  water level and countdown, channel create/delete/retry and the SMS-only
  destination field, the execution-environment console and its lease actions,
  sign-in and sign-up, one screen→endpoint suite with both the success and the
  failure path, an export-usage guard over `lib/api.js`, and a suite for the
  branches the happy paths never took, plus the shared-files screen and the
  connector approval queue, and a follow-up pass over the arms a happy path never
  takes: a failure with no machine code, a row missing its MIME type or name, an
  approval without arguments, the upgrade card with all three shell routes,
  every status machine code and the no-shell path, the catalogue's page window and
  its range label, both page ends, the debounced search — nothing before the timer
  and exactly one request after it — and a search dropped on unmount, the
  unwindowed skill read and the path where only that read fails, and the batch
  read's dedupe, missing ids, 100-id ceiling and failure fallback). A final pass
  calls the handlers behind disabled controls directly (early returns, empty
  bodies, unknown machine codes) and server-renders the no-`window` setup branch;
  the abilities screen adds two suites of its own — the merge rules (a whole
  record out, only two arrays changed, `status` filled in, unresolved ids kept)
  and the screen (catalogue read, package preview with skills-only and
  nothing-but-an-id shapes, save carrying the complete entry, a stale answer for
  a merely-previous agent dropped, clear on an untouched record, 403/503 and the
  codeless-message fallback, and every write guard reached by calling the
  handler), and the skill manual panel with a suite of its own: opened on demand
  and reused without a second request, a 404, an empty body, a record carrying no
  `content` field at all, a failure with no machine code, an unlocalised code, a
  body that arrived while the panel was collapsed, and a late answer plus a late
  failure both dropped once the card shows another record. **45 spec files, 1232
  cases**, all offline.
- **Every literal copy key is checked against its own namespace**:
  `tests/copy-keys.spec.js` walks `src/**`, reads the `useCopy('ns')` each file
  declares, and asserts every literal `t('key')` resolves to a non-empty English
  string in that table (539 call sites today). `const`, `let` and `var` are all
  recognised, so a `let { t } = useCopy(...)` can no longer make the scanner skip
  a whole file. The twelve non-literal sites (`t(key)`, `t(map[x])`) are an exact
  allow-list, and each one declares the keys it can produce: they are resolved
  against the same tables (`lib/errors.js` is derived from `CODE_KEYS`, not copied
  by hand), so a missing sentence behind a map is caught too. This is the guard
  the three blank approval buttons would have tripped.
- **Reconnects no longer leak streams**: `subscribeThreadEvents` / `subscribeTaskEvents`
  close the `EventSource` whose error they are handling (and the previous one before
  every explicit reconnect). A browser retries a dropped network connection by
  itself, so retrying on top of that used to leave the old instance alive: each drop
  added one more connection that never stopped reconnecting and made the server
  replay the thread's whole history again. The regression test pins the count —
  after three drops exactly one source is open, and `close()` shuts all of them.
- **Task-resume file attachments require agenthub ≥ v1.29.0**: older servers
  (`v1.28.0` and before) only record attached files in history and replace a
  text-less resume answer with `"approved"`. The console reads `version` from
  `/healthz` (`lib/server-version.js`), shows a localised 13-language hint and
  refuses to send an attachment resume against an older server, while text-only
  resumes keep working. Unknown / dev / stub versions fail open.
- **The attachment ceiling is read once per run**: `/files` already holds the
  listing, so it records `maxBytes` in `lib/files-limit.js`; the conversation screen
  reuses it instead of pulling the whole listing again for a scalar. 0 and a failed
  read are never cached, and the picker asks once more when no ceiling is known yet,
  so choosing a file before the mount read landed can no longer upload a clip the
  server will reject.
- `bun run test:coverage` (v8, `make web-coverage`) reports **100%** of statements,
  lines, branches and functions (15819 statements, 3124 branches, 631
  functions, 15819 lines). No defensive arm is left untested and no file is
  excluded from the report.
- **The topology tab is tested at both ends**: jsdom cases pin the 2D projection,
  the mount token's three stale paths (toggle, unmount, failed import), the
  hit-circle geometry, the slower catalogue cadence with the hidden-document
  pause, and the four edge statuses with their five-item legend; the E2E journey
  measures every `.topo-hit` rectangle and clicks it to open the detail card.
- **Assertions wait for effects, not for a tick.** One `flushPromises` after a
  click is a race the moment the machine is busy: the click's promise chain can
  settle after the assertion. `testTimeout`/`hookTimeout` are 20s (booting the
  whole app under jsdom is the slowest case, and v8 instrumentation roughly
  doubles it) and every "acted, then assert the request/route/state" site waits
  with `vi.waitFor`. That turned a suite that failed one or two random cases per
  instrumented run into one that passes five runs in a row.
- `cd desktop && bun run test` (or `test:coverage`) covers the release-time scripts instead
  of trusting them: **26 spec files, 506 cases** over the icon encoder, the version
  stamp, the three signing scripts (inject, verify, prepare), the `latest.json`
  assembly (collect / manifest / verify, every rejection included), the
  entry-point helper and an E2E spec-hygiene scan — **100%** of statements, lines,
  branches and functions (3715 statements, 3715 lines, 1370 branches and 263
  functions over `e2e/**` and `scripts/**`, with no exclusion). It
  needs no Rust toolchain, so CI runs it as its own job. The icon case asserts which five files were written
  and that files it does not own survive, rather than that the checkout's
  `src-tauri/icons` holds exactly five entries: `tauri icon` leaves android/,
  ios/ and the Square*Logo set in the same directory.
- The scripts are importable rather than shell-only: pure functions plus an
  argument-free `main()`, with directories, roots, environment and argv injected
  through defaulted parameters, failures turned into `::error::` and exit code 1.
  The entry decision lives in `scripts/lib/entry.mjs`, so "am I the process that
  was started?" is an ordinary function the suite can call — which is why the gate
  reaches 100% without an `exclude` or an `/* v8 ignore */` marker. `cli.spec.js`
  still spawns the real scripts to pin argv parsing and process exit codes.
- `cargo test` covers the proxy (admission control, the nonce handshake, cookie
  rewriting, streaming, the origin gate), config (language fallback, per-server
  session storage, the plaintext migration), i18n (every locale carries every key
  in English order, codes pinned to `web/src/lib/languages.js`) and the tray
  mapping — 291 cases on Linux plus one Windows-only case, including this round's
  tray badge (`badge_text` / `title_for`: zero, `99+`, one assertion per language),
  five for static file serving (the real `app_version_stamp()` shape instead of a copy of its
  format string; a client route answered with the shell and a **per-response**
  CSP nonce; a missing asset as a 404 rather than the SPA fallback; immutable
  caching for `assets/` against `no-cache` everywhere else; the about page's
  boot `page`), and a Windows timeout case that proves the `start_kill` fallback
  stops a slow `ping` instead of waiting it out. CI runs `cargo test` on **both**
  the Linux and Windows matrices; a local Windows host without the native entry
  point falls back to `cargo check --all-targets`, reported as not executed. CI
  writes the Linux run into `GITHUB_STEP_SUMMARY` and uploads
  `desktop-test.log`, and `make desktop-test-report` produces the same summary
  locally.
- **The desktop lane drives the real client**: `desktop/e2e` launches the debug
  binary through `tauri-driver` and `WebKitWebDriver`, reads visible text and
  clicks elements, and asserts through the request log rather than through the
  store — **16 spec files / 146 cases**, Linux is the authoritative platform and
  any other host records itself as advisory. The stub behind it answers every
  endpoint the screens call, including the three this round added for abilities
  (one record, the resolved package, the delivery that answers a task id) and the
  skill manual route: `/api/resources/{id}/manual` answers a fixture's SKILL.md
  with its UTF-8 byte count and SHA-256, a record without a manual gets
  `not_found`, a record that is not a skill gets `invalid_kind`, and the route has
  its own contract probe. It also
  replaces a resource wholesale on `PUT` exactly like agenthub, so the contract
  case can prove that an omitted `status` stays omitted. Seventeen of those cases
  need no Rust toolchain at all, which is what CI runs first. Two isolation
  faults surfaced here and are fixed: navigating to the hash the screen already
  sits on fires no `hashchange`, so the new journey remounts before asserting
  (otherwise the previous case's cached entry wins), and the screenshot run left
  the one shared WebView in Chinese, which made whichever file ran next look for
  English labels and time out — it now restores English in `afterAll`. The
  manual journey counts requests rather than reading the store: opening the
  abilities screen asks for no manual, the button asks once, and collapsing then
  reopening adds no second read. The
  screenshots cover 16 routes in both languages, 32 PNGs.
- **The journeys were flaky; the waits were the cause.** Seven consecutive full
  Linux runs used to fail six times, with a different set each run: a status read
  taken between "the tone flipped" and "the label is readable", a request count
  read in the same tick as the click that triggers it, a preference read back
  before its POST landed, a notification card located by "the first section that
  contains a number field". All four now wait for the effect (and the settings
  card carries a `data-settings` marker instead of a positional XPath); three
  consecutive full runs passed 143/143 with no failures before this round's manual
  journey joined the suite, which now holds 146 cases. The eight new journeys are
  this round's five §3.1 features plus the thread persona avatar: takeover is
  UI-only (asserted by counting `/api/computers` writes), a file uploaded through
  the paperclip survives a reload, a browser-origin turn renders as an action
  card, a suggestion is accepted / edited / dismissed, the persona avatar comes
  from the nested `avatar_ref`, and a saved `knowledge_ref` is read back from the
  resource. `POST /api/resources/batch` joined the stub with its own probe, so the
  task list's name lookup is contract-tested instead of always falling back.
  Three more races of the same family — an element-text read that WebKit answers
  with `''` until it settles the first frame, a `location.reload()` followed by the
  next case's navigation into a half-booted document, and an `open()` satisfied by
  the sidebar's own `section.card` while the knowledge list was still loading —
  now wait for the element's text, the route plus composer after the reload, and
  `article.card` respectively. This round extends the same rule across the suite:
  four `wd.text(await waitForElement(…))` sites in `connect.spec.js` (the Arabic
  label that read as `''`), a post-request text read in `connectors.spec.js`, and
  twenty-six read-after-click assertions now wait for the text itself with
  `waitForSelectorText` / `waitForText`. `desktop/tests/e2e-spec-hygiene.spec.js`
  fails any spec that reintroduces the read-before-render pattern.
- **The harness takes its processes down by process group.** `xvfb-run` wraps
  `tauri-driver`, which spawns the app and `WebKitWebDriver`; killing only the
  `xvfb-run` script left `Xvfb` and the native driver behind, and a leaked
  `WebKitWebDriver` holds the hardcoded port 4445, which made every later
  orchestrator case wait out its timeout. Children are now spawned `detached` on
  POSIX, the whole group gets `SIGTERM` and then `SIGKILL`, and teardown asks the
  port whether it is free (reaping once more by image name if not), recording
  `nativeDriverPortReleased` in `run.json`. The E2E document's case count is back
  in step with the suite: 16 specs / 146 cases.
- **The screenshot album proves what it captures**: before every shutter,
  `specs/screenshots.spec.js` asserts that the topbar names the route the way the
  sidebar does — in both languages, on all 16 screens — and that the two detail
  screens render their body rather than their "not found" arm. A detail id has to
  be read from the server: the generator used to fall back to `task-2`, which is
  precisely how the album shipped an error page for four rounds, and
  `e2e-spec-hygiene.spec.js` now rejects an invented `|| 'task-…'` id outright.
- **The 44px hit target is measured again after a 3D round trip**:
  `org-channels.spec.js` narrows the stage to 520px while the canvas owns it,
  changes the scope the unmounted SVG cannot measure, switches back to 2D and
  asserts every hit disc is still at least 44px. The panel never re-measured the
  SVG that came back, which was the last open defect from the v8 assessment.
- Coverage baselines are records of a measurement, not targets to round: web is
  45 specs / **1232** cases, 15819 statements, 3124 branches and 631 functions;
  desktop is 26 specs / **506** cases, 3715 statements, 263 functions and 1370
  branches.
