# Desktop application-level end-to-end testing (user perspective)

Test agentbuddy from the perspective of a real user: launch the packaged debug desktop
client, inspect elements, click, type, and read visible text inside the WebView, and
observe UI changes. We do not call Vue internals, do not read the Pinia store, and do not
add any new IPC surface. Coverage spans the 16 workbench screens plus desktop-shell
behaviors, across both happy and error paths, for a total of 16 specs / 168 cases.

## Architecture

```
Vitest (standalone config, serial) ── W3C WebDriver over fetch ──> tauri-driver
        │                                              │
        │                                              └── AgentBuddy (dev build)
        │                                                     └─ connect page / workbench WebView
        ├── /__shell/* and four-prefix upstream: in-page fetch (with bootstrap Cookie)
        ├── 401/403/CSP/SPA fallback: bare Node fetch (no credentials or foreign Origin)
        ├── single-instance / tray residency: spawn second process + raw TCP handshake on instance.json
        └── node:http deterministic stub (SSE since replay, multipart, fault injection)
                    ↑ When E2E_BACKEND=live, the entire stub is replaced by a real agenthub
```

Tauri v2's `tauri-driver` does **not** require enabling the `webdriver` feature in
Cargo.toml (official docs: "without modifying our Tauri application at all"). The only
product-side change is the optional `e2e-isolation` feature: only under this feature is
`AGENTBUDDY_E2E_CONFIG_DIR` read, redirecting `config.json` / `session.json` /
`instance.json` to a temporary directory so the user's real configuration is not polluted.
Release builds do not enable this feature, and the startup path is exactly the same as
before. Before the orchestrator lets the connect page save any config, it first checks
that `instance.json` landed in the temporary directory, otherwise it aborts immediately.
The happy and error paths of this seam are covered by `src-tauri/src/lib.rs`'s
`e2e_config_dir_tests`; CI runs it with
`cargo test --features e2e-isolation e2e_config_dir`.

## Prerequisites

| Platform | Dependencies |
| --- | --- |
| Linux (authoritative full run) | `webkit2gtk-driver` (provides `WebKitWebDriver`), `xvfb` (provides `xvfb-run`), Tauri WebKitGTK/GTK build deps (see install block below), `tauri-driver` (installed idempotently on demand by `make e2e`), Rust stable |
| Windows (advisory, needs `E2E_ALLOW_BEST_EFFORT=1`) | WebView2 runtime (Evergreen), `msedgedriver` (matching the WebView2 runtime version; resolved from PATH or via `E2E_NATIVE_DRIVER`), `tauri-driver` (auto-installed likewise), Rust stable |
| Common | bun ≥ 1.4.4, Node (Vitest must be launched by Node), `web/dist/index.html`, `desktop/src-tauri/target/debug/AgentBuddy[.exe]` built with `e2e-isolation` |

> The "this machine's Windows cannot launch the Rust test binary" noted in AGENTS.md
> refers to `cargo test`'s test-harness binary, **not** the dev-built desktop application
> process. But if the WebDriver components above are missing on this machine, the
> orchestrator marks the desktop cases as skipped and prints the specific missing items;
> the contract specs are unaffected: `stub-contract.spec.js` still runs for real in stub
> mode, and `cross-repo-contract.spec.js` runs against whichever server is configured.
>
> `E2E_CONTRACT_ONLY=1` needs only bun/Node plus a reachable server (and live credentials
> when `E2E_BACKEND=live`); the desktop binary, `web/dist`, `tauri-driver` and the
> authoritative-platform gate are deliberately out of scope.

### Which platform's result counts

Only the **Linux** run (WebKitGTK + xvfb) is authoritative: it is the one CI runs, and a
green run is supposed to mean that one. The Windows path (WebView2 + msedgedriver) is
useful locally but advisory — letting both count as equal evidence would make "E2E green"
mean two different things depending on who ran it. So:

- `linux` → runs, `authoritative: true` in `artifacts/run.json`.
- any other platform → preflight fails the `authoritative platform` check and the desktop
  suites skip, **unless** `E2E_ALLOW_BEST_EFFORT=1` is set; then they run with
  `authoritative: false` (advisory) and the reason says so.
- `E2E_REQUIRE_DESKTOP=1` (CI) turns "the desktop journeys were skipped" into a setup
  failure. Without it a missing WebDriver would skip fourteen desktop suites and still
  exit 0 — a green run that proves nothing. The two contract specs still run.

**Linux build dependencies (Ubuntu / Debian / WSL2)** — the Tauri v2 crate links
WebKitGTK, GTK, D-Bus, appindicator and friends, so install these *before*
`make e2e-build`:

```bash
sudo apt-get update
sudo apt-get install -y build-essential curl wget file pkg-config \
  libwebkit2gtk-4.1-dev libgtk-3-dev libdbus-1-dev libssl-dev \
  libayatana-appindicator3-dev librsvg2-dev libxdo-dev
```

(If your Tauri pins `webkit2gtk-4.0` instead of `4.1`, substitute that package name.
`webkit2gtk-driver` and `xvfb` from the table are the *runtime* WebDriver/display,
separate from these *build* libraries.)

## Running

```bash
# Default: deterministic stub, offline. Idempotently installs tauri-driver, then
# builds in the order icons → web/dist → debug desktop binary and runs the full
# user journeys.
make e2e

# Install drivers only / build only (can be run separately, but usually not needed)
make e2e-tools  # skips if already installed; no repeated network
make e2e-build

# Server-contract only (no Rust toolchain / WebDriver needed):
# stub-contract + cross-repo-contract, 25 cases.
make e2e-contract

# Real agenthub, error contract only (no desktop binary / WebDriver needed).
# The direct-key case expects the server to have AGENTHUB_ENCRYPTION_KEY set.
E2E_SERVER_URL=http://127.0.0.1:3500 \
E2E_LIVE_EMAIL=ops@example.test \
E2E_LIVE_PASSWORD=... \
make e2e-contract-live

# Real agenthub (same set of desktop cases; fixture-only journeys explicitly skip)
E2E_SERVER_URL=http://127.0.0.1:3500 \
E2E_LIVE_EMAIL=ops@example.test \
E2E_LIVE_PASSWORD=... \
make e2e-live
```

> `cd desktop && bun run test:e2e` runs only the tests, **without building the desktop
> app or installing drivers**; to run the desktop cases use `make e2e`. When skipped, the
> orchestrator prints the reason and the failed prerequisites directly to the terminal;
> the full checklist is still written to `artifacts/run.json`.

`make test` (web Vitest + release-script Vitest + cargo test) and the web/desktop 100%
coverage gates **are unaffected**: `desktop/vitest.config.js` only matches
`tests/**/*.spec.js`, and `web/vite.config.js` only matches `src/**`.

The harness *itself* is gated separately: `desktop/vitest.config.js` includes
`e2e/**/*.mjs` (the stub, the error contract, `harness/`, `driver/` and the two
launchers) and those specs run in-process — a real loopback stub, real short-lived
child processes, and injected `fetch` / `spawn` for the branches a socket cannot
reach. `e2e/specs/**` stays out of it, and this directory's own
`vitest.config.js` still sets `coverage.enabled = false`: measured while driving a
real binary it would describe neither this code nor the app.

## Environment variables

| Variable | Default | Description |
| --- | --- | --- |
| `E2E_BACKEND` | `stub` | `stub` starts a local deterministic server; `live` connects to a real agenthub |
| `E2E_SERVER_URL` | — | Required in live mode, e.g. `http://host:port` |
| `E2E_LIVE_EMAIL` / `E2E_LIVE_PASSWORD` | — | Live-mode login credentials |
| `E2E_LIVE_ALLOW_DESTRUCTIVE` | `0` | In live mode, destructive ops (delete thread / clear task / delete file) are skipped by default; set to `1` only with an isolated account |
| `E2E_APP_BIN` | `desktop/src-tauri/target/debug/AgentBuddy[.exe]` | dev build artifact path |
| `E2E_DRIVER_URL` | `http://127.0.0.1:4444` | tauri-driver address |
| `E2E_TAURI_DRIVER` | `~/.cargo/bin/tauri-driver` (resolved via PATH if absent) | tauri-driver binary |
| `E2E_NATIVE_DRIVER` | — (falls back to a PATH-resolved `msedgedriver` / `WebKitWebDriver`) | Platform WebDriver path; if set but the file is missing, the harness falls back to a same-named binary found on PATH |
| `AGENTBUDDY_E2E_CONFIG_DIR` | auto-created under system temp | When set explicitly it is **not** deleted at the end |
| `E2E_ARTIFACTS` | `desktop/e2e/artifacts` | reports / request-log directory |
| `E2E_TIMEOUT_MS` / `E2E_STARTUP_MS` | `30000` / `120000` | element wait / startup timeout |
| `E2E_HEADED` | `0` | On Linux, do not use `xvfb-run` |
| `E2E_ALLOW_BEST_EFFORT` | `0` | On a non-Linux platform, run the advisory desktop journeys; the report is still `authoritative: false` |
| `E2E_REQUIRE_DESKTOP` | `0` | Turn a skipped desktop run into a failure (CI sets it; a skip there is a red job) |
| `E2E_CONTRACT_ONLY` | `0` | Run only the contract specs (`stub-contract` in stub mode + `cross-repo-contract` in both modes); no WebDriver, desktop binary or authoritative-platform gate |
| `E2E_SCREENSHOTS_DIR` | `agentbuddy/screenshots` (repo root) | screenshot output directory for `shoot.mjs` |

stub fixed credentials: `e2e@example.test` / `agentbuddy-e2e`.

## Case matrix (16 specs / 168 cases)

| spec | Coverage | Happy | Error |
| --- | --- | --- | --- |
| `stub-contract` | endpoints, auth, SSE `since` replay, multipart, fault injection, redacted logs, model credential write semantics, model descriptor validation, channel write decoder and bare-array list envelopes, `/healthz` 21-key shape, one probe per published route | all endpoints 200, every route in `contract/route-probes.mjs` answers with its documented status and envelope, login swaps Cookie, CRUD, `{deleted,kept}`, delete approvals by `taskId`, model `api_key` stripped on write with `api_key_configured` / preserve / clear, `GET /api/channels` / deliveries / schedules as bare arrays | 401/403/405/503 `feature_off`/500/empty/down, second decision 409, repeated resource id 400, contradictory model credentials 400 `invalid_kind_config`, invalid model descriptors (non-http(s) endpoint, unknown `provider_mode`, bad `api_key_env`, missing endpoint) 400 `invalid_kind_config`, channel writes with unknown fields 400 `bad_request`, error field names, limits |
| `cross-repo-contract` | the error codes the abilities screen tells apart, against the stub **and** a real agenthub | a temporary skill is created and deleted, both verbs answer; a direct model key with a leading U+0085 is accepted | non-agent GET/POST → 400 `invalid_kind`; unknown GET/POST → 404 `not_found`; a repeated id → 400 `resource_already_exists`; contradictory model credentials and invalid model descriptors → 400 `invalid_kind_config`; all read `contract/error-contract.mjs` |
| `connect` | F1 connect page, healthz probe, cert toggle, 13 languages / RTL, preferences | successful probe and saved address, 13-language table, `ar` sets `dir=rtl` | empty / invalid / unreachable address each with localized message |
| `auth` | login, registration, OAuth config render, route guard `?next=` | return to workbench after login, deep-link bounce-back | wrong password, `email_taken`, 401 auth failure must not misreport offline vs disconnected offline banner |
| `workbench` | F2/F15 agent cards, activity feed, pending approvals | approve / reject / view / new thread | empty state, 5xx banner |
| `threads` | F3 list, create, @mention, SSE delta, batch delete, clear messages, back link, stop delegating | create / send / select-all delete / clear / back / stop delegating control disappears | cancel second confirm sends no request, list 5xx, `thread_not_found`, unsubscribe `not_found` treated as done, unsubscribe 5xx keeps the control |
| `tasks` | F4 status filter, trace / spans (server `label` + per-span outcome) / artifacts, clear all, resume (text and shared-file attachment) / cancel | filter, `{deleted,kept}` banner, cancel, resume | old server 405 → `feature_unavailable`, task not found |
| `org-channels` | F6/F16 resource create, model resource create/edit with direct API key (preserve on blank, explicit clear), the catalogue's server-side search and paging window, skill manual read-in-place (cache on reopen, missing manual), channel CRUD toggle, delivery receipt retry, the Org screen's topology tab (2D structure, node detail, scope switch, 3D round trip, the 44px hit disc re-measured after a narrowed 3D round trip) | create resource / model resource with validation, key preserve and clear / skill manual open-cache-missing / channel / toggle / retry, `q=` search with its `1–n of n` range, in-use vs catalogue scope, unmount on tab change | resource 5xx, `credential_encryption_unavailable` 503, `delivery_not_retryable` 409 |
| `abilities` | F20 agent bindings (MCP / Skill), resolved package, delivery, and the SKILL.md a bound record points at | list, select, whole-record PUT save, clear all, deliver → task link, view manual once on demand | `feature_unavailable` delivery, unresolvable binding kept and removable, manual 404 / 400 `invalid_kind` |
| `connectors` | F7/F19 policy confirm, action catalog, execute, approval queue | native confirm, one-at-a-time fetch, execute park, approve, reject parked action | catalog read failure, approval 409 keeps row, queue 5xx with retry entry |
| `computers-schedules` | F11/F13/F17/F18 sandbox water level, dry run, terminate, schedule four blocks, trigger detail, run history / ticket cancel / hand back, kick / policy | refresh / create / dry-run / terminate / create target / trigger expand-collapse / run now → ticket → cancel / hand back / policy save read-back | `sbOffTitle` / `routerOff` feature-off state, 5xx |
| `persona-knowledge-files` | F8/F10/F14/F19 persona, knowledge read-only + error retry, shared files, voice fallback | edit save, filter, error banner retry reload, upload download delete | save failure, `internal_error` reload, `files_disabled`, 16 MiB audio / file limit |
| `settings-i18n-theme` | settings page, 13 languages + en fallback, light/dark tokens, RTL, notification settings, execution-node risk confirm decline, accessibility, update status, server and sidebar runtime versions | `<html lang\|dir>`, paired tokens all gray, touch targets ≥44px, focus ring, reduced-motion rules, decline saves nothing | upgrade endpoint unavailable degrades |
| `shell-http` | proxy admission, four-prefix upstream, SPA fallback, security headers, `/__shell/*` | bootstrap Cookie, config read/write, badge clamp 999, notify / executor / upgrade endpoints | no token 401, foreign Origin 403, `invalid_count` / `invalid_json` / `disabled` |
| `native-behaviors` | isolated dir, single-instance recall, background residency, tray badge, deep link, update status | second launch exit code 0 and no new proxy, handshake `ok` | wrong token returns `no`, malicious `link` does not navigate |

**Locators**: `driver/selectors.mjs` reads `web/src/lib/copy/*-copy.js` directly and
resolves button / label text by the current language, so the 13 languages and `ar` RTL
share one set of cases with no hardcoded natural language in templates. Second confirms go
through the `BaseDialog` footer scope to avoid mis-clicking a same-text button on the
background page.

**Semantics WebDriver cannot see** (OS toast clicks, the `is_in_app_path` character
blacklist, one click consumes only one deep link, 13-language tray badge text, semver
skip) are covered by the existing `#[cfg(test)]` pure-function cases in
`desktop/src-tauri/src/{notify,tray,single,upgrade}/*.rs`; this suite is responsible for
pinning the observable parts of those behaviors on a real process (HTTP responses,
unchanged hash, process exit code, badge value).

## Route probes

`contract/route-probes.mjs` holds one request per route the stub publishes: method,
concrete path, and the status / envelope the screen reads. Two layers consume it —
`desktop/tests/e2e-route-probes.spec.js` (no socket) fails when a route has no probe,
a probe fits no route, or table order shadows a route; `specs/stub-contract.spec.js`
runs every probe over a real socket and resets the fixtures before each one.

So a new stub endpoint means a new probe, in the same commit. A route that returns an
envelope (`{ tasks }`) declares `expect.keys`; a bare list (`GET /api/channels`,
deliveries, schedules, connector approvals) declares `array: true`; the four SSE routes
carry `stream: true` and the two uploads describe their multipart field via `form`.
Channel POST/PUT probes send only the six fields agenthub decodes.
Every machine code a stub handler can emit must also exist in `web/src/lib/errors.js`'s
`CODE_KEYS`, which `desktop/tests/e2e-contract.spec.js` checks statically.

## Dual-mode differences

- stub mode: each case resets fixtures and the fault table but **keeps the session**, to
  avoid kicking the WebView back to the login page. The `/__e2e/*` control plane can
  inject 401/403/405/503 `feature_off`/500/timeout/disconnect/empty/slow SSE and push SSE
  frames. A fault affects only the **next** request: after injecting, you must use
  `remount()` (leave the route then return) to trigger a component remount, otherwise the
  same hash produces no `hashchange` and the old view does not re-request. Feature-off
  states require `code=feature_unavailable` (503); `unavailable` only means the old server
  lacks the route (405). Multi-view cases (`tasks` / `connectors` / `computers-schedules`
  / `settings`) all `open()` with a `remount()` first, otherwise the previous case's
  cached action catalog, expanded panel, or scroll position pollutes the next.
  `navigateHash()` zeroes the inner `.content` scroll container: hash routes do not
  auto-reset scroll, otherwise the controls at the top of a new page fall outside the
  viewport. The focus ring is a CSSOM declaration check (2px `outline` + 2px offset):
  under WebKit, programmatic `focus()` does not guarantee `:focus-visible`, and reading
  computed style yields a false 0px.
- live mode: the stub is not started; the connect page is filled directly with
  `E2E_SERVER_URL`. Journeys that depend on deterministic fixtures (hardcoded `thread-1` /
  `task-2` / approval queue, fixed row counts, fault injection, SSE push) are uniformly
  marked `it.skipIf` by `e2eContext().fixtures` — an **explicit skip** in the report, not
  a silent pass after an empty run. Assertions unrelated to data still validate against
  the real server contract; for example an empty JSON-RPC envelope is
  `404 / -32601 method_not_found` on agenthub rather than the stub's 200, and the settings
  version label must be resolved in the current language with a real `/healthz` value.
  Destructive operations require `E2E_LIVE_ALLOW_DESTRUCTIVE=1` and an isolated account to
  avoid polluting the real PostgreSQL. The file-upload case uses a unique temp filename
  each time and best-effort cleans up in `finally` to avoid an `EPERM` from a lingering
  Windows handle that would make the next journey falsely fail.
  Live journeys that open a task or thread detail seed a real A2A turn when the hub
  store is empty (`ensureLiveTask` / `ensureLiveDetail`); that seed addresses
  `demo-agent`, so the live server must expose a sendable agent under that id
  (`AGENTHUB_SEED_DEMO=true` or an equivalent registered resource). The live file
  delete journey uploads one file through the Files screen first, then deletes it,
  because a live store starts with no fixture row.
- live contract-only (`E2E_BACKEND=live E2E_CONTRACT_ONLY=1`): no stub, no WebView, no
  desktop binary. `cross-repo-contract.spec.js` logs in over HTTP with
  `E2E_LIVE_EMAIL` / `E2E_LIVE_PASSWORD`, creates uniquely named skills, asserts the
  `invalid_kind` / `not_found` refusals on both verbs, checks `GET /api/resources?q` finds
  a resource by its `display_name` but not by `capabilities`, checks model descriptor
  refusals and direct-key acceptance (the server needs `AGENTHUB_ENCRYPTION_KEY`; CI sets
  a fixed e2e key), then deletes the rows. This is what CI's `contract-live` job runs
  against both `ariacompute/agenthub@main` (unreleased trunk) and the latest published
  release tag; `contract/resource-search-contract.mjs` and
  `contract/client-payload-contract.mjs` are the shared search and client-write contracts.

## Screenshot generation (live mode only)

`shoot.mjs` runs only `specs/screenshots.spec.js`: it reuses the globalSetup live path
(build → start tauri-driver → open desktop session → connect to the real server → log in),
then re-attaches to the single logged-in session and captures one light-theme
real-desktop screenshot for each of the 16 routes in English (en) and Chinese (zh) — 32
PNGs total — written to `agentbuddy/screenshots/<lang>/<NN>_<feature>.png`. Each file name
is prefixed with a zero-padded index (`01_`, `02_`, …) following the route order
Login, Workbench, Threads, Thread, Tasks, Task, Organisation, Abilities, Channels,
Connectors, Computers, Schedules, Knowledge, Files, Persona, Settings — the same
order as the sidebar, so adding a screen renumbers the files after it. The `<feature>` part uses the
feature's own language (English feature name / Chinese `navXxx` copy, e.g.
`en/02_Workbench.png`, `zh/02_工作台.png`); the directory is separate from
`desktop/e2e/artifacts`.

Prerequisites are the same as the "Running" section: the debug binary with `e2e-isolation`,
`tauri-driver`, `webkit2gtk-driver` (provides `WebKitWebDriver`), `xvfb` for headless runs,
and a reachable `E2E_SERVER_URL`.

Steps:

1. **Build the debug desktop binary** (with `e2e-isolation`; when `web/dist` already
   exists only the Rust build is needed):

   ```bash
   make e2e-build
   # or Rust only: cd desktop/src-tauri && cargo build --features e2e-isolation
   ```

2. **Install the Linux WebDriver, a virtual display, and `tauri-driver`** (Ubuntu / Debian):

   ```bash
   # runtime WebDriver + virtual display
   sudo apt-get update
   sudo apt-get install -y webkit2gtk-driver xvfb
   # webkit2gtk-driver provides WebKitWebDriver; xvfb provides xvfb-run for headless runs.

   # tauri-driver — installs idempotently (skips if already present); falls back to
   # `cargo install tauri-driver --version '^2'` if the Make target is unavailable.
   make e2e-tools
   ```

   The harness resolves `WebKitWebDriver` and `tauri-driver` from PATH; set
   `E2E_NATIVE_DRIVER` only to override the native driver explicitly. For a visible
   window instead of the xvfb headless display, set `E2E_HEADED=1`.

   **Chinese (`zh`) text**: the WebKitGTK webview renders with system fonts, so a
   machine without CJK fonts produces `zh/*.png` full of tofu boxes / garbled glyphs
   (the `en/*.png` are unaffected because Latin fonts exist). Install them once and
   refresh fontconfig:

   ```bash
   sudo apt-get install -y fonts-noto-cjk fonts-wqy-zenhei fonts-wqy-microhei
   fc-cache -fv
   ```

   then re-run `shoot.mjs`.

   **Headless hosts without a GPU** (WSL, CI containers): for the screenshot spec
   alone, add `LIBGL_ALWAYS_SOFTWARE=1`. On the accelerated path WebKitGTK has no
   usable `/dev/dri`, and the captured PNGs come back with rounded corners drawn as
   corner-seamed rectangles (a faint X across every pill, notched input corners);
   software GL renders clean edges and the 32 captures still finish in ~31s:

   ```bash
   cd desktop && LIBGL_ALWAYS_SOFTWARE=1 ./node_modules/.bin/vitest run \
     --config e2e/vitest.config.js screenshots
   ```

   Keep it off the journey run: with software GL the shared WebView died mid-suite
   (`invalid session id: … session deleted because of page crash or hang`) and every
   later spec inherited the dead session. Equally, do **not** reach for
   `WEBKIT_DISABLE_COMPOSITING_MODE=1` — it makes each capture ~10× slower and the
   screenshots case times out at 60s.

   A proxy exported into the shell (`HTTP_PROXY` / `HTTPS_PROXY` / `ALL_PROXY`,
   upper or lower case) also breaks startup: `tauri-driver` dials its own native
   driver through the proxy, the connection is refused, and the run dies at
   `setup-failed` after the 120s timeout. Strip them for the run —
   `env -u HTTP_PROXY -u HTTPS_PROXY -u http_proxy -u https_proxy -u ALL_PROXY -u all_proxy -u NO_PROXY -u no_proxy …`.

3. **Start the real agenthub and ensure `E2E_SERVER_URL` is reachable**, then run the
   entry point. The login account is read from `E2E_LIVE_EMAIL` / `E2E_LIVE_PASSWORD`
   (no committed defaults — set them in your environment before running):

   ```bash
   E2E_SERVER_URL=http://localhost:3500 node desktop/e2e/shoot.mjs

   # for a visible window instead of xvfb:
   E2E_HEADED=1 E2E_SERVER_URL=http://localhost:3500 node desktop/e2e/shoot.mjs
   ```

The exit code reflects the number of failures (non-zero if any screen fails); a
single-screen failure only writes a failure screenshot and records it in `events.jsonl`,
without affecting the rest. The `:id` routes (`/threads/:id`, `/tasks/:id`) resolve a real
id at runtime from `/api/threads` / `/api/tasks`; if none is found, it falls back to a
placeholder and still captures one.

**Troubleshooting the desktop run:** `E2E_NATIVE_DRIVER` is optional on Linux — when unset
(or pointing at a missing file) the harness falls back to a `WebKitWebDriver` on PATH, and
`tauri-driver` is likewise resolved from PATH. Before spawning, the orchestrator kills any
leaked `tauri-driver` / native WebDriver / app processes, then binds a **free port** for the
WebDriver endpoint instead of assuming `4444` is free. Note the native WebDriver uses a
**hardcoded `4445`** that `--port` cannot move, so the harness also waits for that port to be
free and fails fast with a clear message if a foreign process still owns it (rather than
hanging until the 120s startup timeout).

Cleanup is by process group: every child is spawned `detached` on POSIX, so stopping
`xvfb-run` also takes down the `Xvfb` it started, the `tauri-driver` it wraps and the
`WebKitWebDriver` below them. Teardown then **asks 4445 whether it is free** instead of
assuming the kill worked; if it is still bound, the harness reaps by image name once more,
records `nativeDriverPortReleased: false` in `run.json` and warns. Set `E2E_DRIVER_URL` to
manage the driver externally — cleanup and that port check are skipped in that case. If a run
is interrupted, you can also clean up manually:
`pkill -9 -f tauri-driver; pkill -9 -f WebKitWebDriver; pkill -9 -f "Xvfb :"; pkill -9 -f AgentBuddy`.
If `tauri-driver` still fails to bind, its own stderr is echoed (and written to
`artifacts/run.json`) so the real cause shows instead of a bare 120s timeout.

## Artifacts

`desktop/e2e/artifacts/` (gitignored):

- `run.json` — this run's status, `backend`, proxy origin, each prerequisite check result, skip reason
- `session.json` — URL / sessionId for each spec to re-attach to the same WebDriver session
- `events.jsonl` — success / failure audit of each user step
- `requests.jsonl` — requests the stub received, only `method/path/query/status/at`; Cookie, Authorization, password, and email are all redacted
- `failure-*.png` — WebView screenshots written **only on failure**

## Acceptance

1. `make e2e-contract` is green on any machine (25 contract cases run for real: 18 in
   `stub-contract` + 7 in `cross-repo-contract`).
2. The Linux CI `e2e` job passes all cases; `run.json`'s `status` is `finished` with
   `authoritative: true`. Because the job sets `E2E_REQUIRE_DESKTOP=1`, a preflight failure
   fails the job instead of skipping every desktop suite.
3. `make e2e-live`, after configuring an isolated account and a real agenthub, passes the
   same set of cases except the explicit skips.
4. On Windows the journeys run only with `E2E_ALLOW_BEST_EFFORT=1`, and the report says
   `authoritative: false`: nothing local can be mistaken for the Linux result.
5. `make test`, `cd web && bun run test:coverage`, and `cd desktop && bun run
   test:coverage` are green with statement / line / branch / function at 100%. The
   desktop gate now also instruments this directory's support modules
   (`e2e/**/*.mjs`) through the in-process specs described above; `e2e/specs` stays
   outside it.
6. The stub's machine codes are an executable contract, not a comment. A non-agent
   distribution is `400 invalid_kind`, an unknown record is `404 not_found`, on GET and
   POST alike.    `contract/error-contract.mjs` is the single table the stub routes and both
   contract specs read; `cross-repo-contract.spec.js` asserts it against the stub and a
   real agenthub, and CI's `contract-live` job runs exactly that against both
   `ariacompute/agenthub@main` and the latest published tag. A cross-repo drift fails in
   CI instead of waiting for a manual audit.
