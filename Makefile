# agentbuddy — Tauri v2 desktop shell + Vue 3 workbench, talking to an agenthub server.
#
# Building the desktop app embeds the console at compile time (rust-embed), so
# every desktop target depends on web-build having run first. That dependency is
# spelled out explicitly below rather than hidden in a helper.

SHELL := /bin/bash
BUN   := bun
WEB   := web
DESK  := desktop

VERSION ?= $(shell git describe --tags --abbrev=0 2>/dev/null || echo 0.1.0)

.PHONY: help
help: ## List the targets.
	@grep -E '^[a-zA-Z_-]+:.*?## .*$$' $(MAKEFILE_LIST) \
	  | awk 'BEGIN {FS = ":.*?## "}; {printf "  %-24s %s\n", $$1, $$2}'

# ---------------------------------------------------------------- web (console)

.PHONY: web-install
web-install: ## Install the console dependencies with bun.
	cd $(WEB) && $(BUN) install

.PHONY: web-dev
web-dev: web-install ## Vite dev server on :5173, proxying /api to localhost:3500.
	cd $(WEB) && $(BUN) run dev

.PHONY: web-build
web-build: web-install ## Build the console into web/dist (embedded by the shell).
	cd $(WEB) && $(BUN) run build
	@test -f $(WEB)/dist/index.html || { echo "agentbuddy: console build produced no index.html"; exit 1; }

.PHONY: web-test
web-test: web-install ## Vitest suite (i18n completeness + monochrome guard).
	cd $(WEB) && $(BUN) run test

.PHONY: web-coverage
web-coverage: web-install ## Same suite plus a v8 coverage report.
	cd $(WEB) && $(BUN) run test:coverage

.PHONY: web-audit
web-audit: web-install ## Impeccable UI gate: source scan, plus render scan for each URL argument (needs Chromium).
	bash scripts/impeccable.sh $(URL)

.PHONY: web-smoke
web-smoke: web-install ## Smoke: the real API client and store against a real HTTP stub.
	cd $(WEB) && $(BUN) run test tests/smoke.e2e.spec.js

# ------------------------------------------------------------------- desktop

.PHONY: desktop-install
desktop-install: ## Install the Tauri CLI.
	cd $(DESK) && $(BUN) install

.PHONY: desktop-dev
desktop-dev: desktop-install web-build icons ## Run the shell against the freshly built console.
	cd $(DESK) && $(BUN) run dev

.PHONY: desktop-build
desktop-build: desktop-install web-build icons ## Produce installers for the host platform.
	cd $(DESK) && $(BUN) run build

.PHONY: desktop-test
desktop-test: desktop-install icons ## Rust unit tests (proxy, config, i18n).
	cd $(DESK)/src-tauri && cargo test

.PHONY: desktop-test-report
desktop-test-report: desktop-install icons ## Same run, plus a pasteable summary and a kept log.
	cd $(DESK)/src-tauri && set -o pipefail && cargo test 2>&1 | tee desktop-test.log
	@cd $(DESK)/src-tauri && { echo '### cargo test'; echo '```'; \
		grep -E '^(running [0-9]+ tests|test result:)' desktop-test.log || true; \
		echo '```'; }

.PHONY: desktop-coverage
desktop-coverage: desktop-install icons web-build ## Rust tests with a line-coverage ratchet (>=88%, no exclusions; cargo-llvm-cov required).
	cd $(DESK)/src-tauri && cargo llvm-cov --summary-only --fail-under-lines 88

.PHONY: desktop-scripts-test
desktop-scripts-test: desktop-install ## Vitest for the release-time scripts and the e2e harness (stamp / icons / signing / manifests / stub / driver).
	cd $(DESK) && $(BUN) run test

.PHONY: desktop-scripts-coverage
desktop-scripts-coverage: desktop-install ## Same suite plus the v8 gate over desktop/scripts and desktop/e2e support.
	cd $(DESK) && $(BUN) run test:coverage

.PHONY: desktop-check
desktop-check: desktop-install icons ## cargo check without bundling (fast feedback in CI).
	cd $(DESK)/src-tauri && cargo check --all-targets

.PHONY: desktop-smoke
desktop-smoke: desktop-install icons ## Smoke: bootstrap → cookie → forward → notify over real sockets.
	cd $(DESK)/src-tauri && cargo test proxy::tests::a_whole_shell_session_over_real_sockets

.PHONY: icons
icons: desktop-install ## Re-derive every icon size from assets/app-icon.png.
	cd $(DESK) && $(BUN) run icons

# ------------------------------------------- desktop E2E (tauri-driver / W3C)
#
# These targets are deliberately NOT part of `make test`: they build a debug
# desktop binary and need a platform WebDriver, which the offline unit gates do
# not. `make e2e-contract` is the exception — it needs no toolchain at all.

.PHONY: e2e-tools
e2e-tools: ## Install tauri-driver only if it is missing (repeat runs stay offline-safe).
	@if command -v tauri-driver >/dev/null 2>&1 || \
	   [ -x "$$HOME/.cargo/bin/tauri-driver" ] || \
	   [ -x "$$HOME/.cargo/bin/tauri-driver.exe" ]; then \
		echo "agentbuddy: tauri-driver already installed"; \
	else \
		cargo install tauri-driver --locked; \
	fi

.PHONY: e2e-build
e2e-build: desktop-install web-build icons ## Debug desktop binary with the test-only config-dir seam.
	cd $(DESK)/src-tauri && cargo build --features e2e-isolation

.PHONY: e2e
e2e: e2e-tools e2e-build ## Drive the real desktop client against the deterministic server.
	cd $(DESK) && $(BUN) run test:e2e

.PHONY: e2e-live
e2e-live: e2e-tools e2e-build ## Same journeys against a real agenthub (E2E_SERVER_URL + live credentials).
	cd $(DESK) && $(BUN) run test:e2e:live

.PHONY: e2e-contract
e2e-contract: desktop-install ## Backend contract only; no Rust toolchain or WebDriver needed.
	cd $(DESK) && E2E_CONTRACT_ONLY=1 $(BUN) run test:e2e

.PHONY: e2e-contract-live
e2e-contract-live: desktop-install ## Cross-repo error contract against a running agenthub; no WebDriver needed.
	cd $(DESK) && E2E_BACKEND=live E2E_CONTRACT_ONLY=1 $(BUN) run test:e2e

.PHONY: stamp
stamp: desktop-install ## Write $(VERSION) into Cargo.toml + tauri.conf.json.
	cd $(DESK) && $(BUN) run stamp $(VERSION)

# ---------------------------------------------------------------- aggregate

.PHONY: smoke
smoke: web-smoke desktop-smoke ## Both cross-process smoke tests (loopback only, no network).

.PHONY: test
test: web-test desktop-scripts-test desktop-test ## Everything that runs offline.

.PHONY: build
build: web-build ## Console + a host-platform installer.
	$(MAKE) desktop-build

.PHONY: clean
clean: ## Remove build artefacts.
	rm -rf $(WEB)/dist $(DESK)/src-tauri/target coverage.out
