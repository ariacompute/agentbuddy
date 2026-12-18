#!/usr/bin/env bash
# Run Impeccable front-end quality checks for AgentBuddy.
#
#   scripts/impeccable.sh                          # source scan only (no browser needed)
#   scripts/impeccable.sh http://localhost:5173    # + render scan of the workbench
#   scripts/impeccable.sh URL1 URL2                # render scan of several surfaces
#
# A fixture page is available at /fixture.html on the dev server: it renders the
# key surfaces (buttons, cards, thread messages, status dots, form inputs, touch
# targets) without needing a backend or login, so the render scan can measure
# contrast, font size, spacing and touch targets deterministically.
#
# AB_IMPECCABLE_STRICT=1 turns "no Chromium found" into a hard failure (CI).
#
# The render pass uses Puppeteer, which needs a Chromium. We auto-detect a
# browser from the Playwright cache or the system so no extra download is required.
set -euo pipefail
cd "$(dirname "$0")/.."

WEB=web
URLS=("$@")
STRICT="${AB_IMPECCABLE_STRICT:-0}"

find_chromium() {
  if [ -n "${PUPPETEER_EXECUTABLE_PATH:-}" ] && [ -x "${PUPPETEER_EXECUTABLE_PATH}" ]; then
    echo "${PUPPETEER_EXECUTABLE_PATH}"; return 0
  fi
  if [ -n "${IMPECCABLE_BROWSER:-}" ] && [ -x "${IMPECCABLE_BROWSER}" ]; then
    echo "${IMPECCABLE_BROWSER}"; return 0
  fi
  local p
  p=$(ls -d "$HOME"/.cache/ms-playwright/chromium-*/chrome-linux*/chrome 2>/dev/null | sort -V | tail -n1)
  if [ -n "$p" ] && [ -x "$p" ]; then echo "$p"; return 0; fi
  for b in google-chrome google-chrome-stable chromium chromium-browser; do
    p=$(command -v "$b" 2>/dev/null) && [ -x "$p" ] && { echo "$p"; return 0; }
  done
  return 1
}

OUTPUT="$(mktemp)"
trap 'rm -f "$OUTPUT"' EXIT

# Impeccable's own exit code is 0 for advisories, so a non-empty JSON findings
# array has to fail the gate explicitly (a run can stay green with findings).
check_findings() {
  node - "$OUTPUT" <<'NODE'
const fs = require('fs');
const raw = fs.readFileSync(process.argv[2], 'utf8').trim();
let findings;
try {
  findings = JSON.parse(raw);
} catch (error) {
  console.error('!! Impeccable output was not a JSON findings array');
  process.exit(1);
}
if (!Array.isArray(findings)) {
  console.error('!! Impeccable output was not a JSON findings array');
  process.exit(1);
}
if (findings.length > 0) {
  console.error(`!! Impeccable reported ${findings.length} finding(s); failing the gate.`);
  process.exit(1);
}
NODE
}

echo "==> Impeccable: source scan (web/src, web/index.html)"
( cd "$WEB" && DISABLE_TELEMETRY=1 bun run --silent audit ) | tee "$OUTPUT"
check_findings

if [ "${#URLS[@]}" -gt 0 ]; then
  CHROME=$(find_chromium || true)
  if [ -z "$CHROME" ]; then
    echo "!! No Chromium found; cannot run the render scan." >&2
    echo "!! Install one (e.g. playwright install chromium) or set PUPPETEER_EXECUTABLE_PATH / IMPECCABLE_BROWSER." >&2
    if [ "$STRICT" = "1" ]; then
      echo "!! AB_IMPECCABLE_STRICT=1: failing instead of silently skipping." >&2
      exit 1
    fi
    exit 0
  fi
  export PUPPETEER_EXECUTABLE_PATH="$CHROME"
  for URL in "${URLS[@]}"; do
    echo "==> Impeccable: render scan ($URL) using $CHROME"
    ( cd "$WEB" && DISABLE_TELEMETRY=1 IMPECCABLE_URL="$URL" bun run --silent audit:live ) | tee "$OUTPUT"
    check_findings
  done
fi
