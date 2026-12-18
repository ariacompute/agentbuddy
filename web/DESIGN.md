# AgentBuddy Web — Design System Contract

This is the front-end design contract for the AgentBuddy workbench. It is consumed by
[Impeccable](https://impeccable.style) (`bun run audit` / `audit:live`) to recognize
intentional choices and avoid flagging the deliberate monochrome, high-density
instrument aesthetic as "AI slop". Keep it in sync with `src/style.css` and the
`tests/style.spec.js` guards. If a rule is sanctioned below, record the reason in the
table and add it to `.impeccable/config.json` `ignoreRules`.

## Product posture

AgentBuddy is a **desktop workbench for supervising agents** — threads, task traces,
HITL approvals, an org directory with 2D/3D topology, connectors, schedules, files.
It is a professional instrument, not a consumer landing page. That intent dictates:

- A strict **monochrome** palette: every colour sits on the `#000000` ↔ `#FFFFFF`
  luminance axis. Distinction is carried by luminance, stroke strength, shape, line
  style and motion — never by hue. This is a HARD RULE enforced by `tests/style.spec.js`.
- A compact type scale so many parallel readouts fit in one viewport without scrolling.
- Light (default) and dark themes that flip the **same** grey tokens; no hue is ever introduced.
- Neutral elevation shadows and a restrained white/black "glow" on surfaces — never a
  chromatic halo.
- Dense information panels, some nested grouping, and a live audit/task stream.

## Tokens

### Color (monochrome only)

- Dark base: `--bg-base #050505`, `--bg-surface #0d0d0d`, `--bg-elevated #161616`.
- Strokes: `--stroke-1/2/3` are white at 8% / 16% / 30% opacity.
- Text: `--text-1 #ffffff`, `--text-2` white 70%, `--text-3` white 52% (dark theme).
  Light theme inverts the same ladder (`--text-3` black 60%). See the contrast note below.
- `--accent` is pure white/black; `--accent-soft/-softer` are white/black at low opacity.
- The **kind ladder** (`--grade-*` = `#ffffff → #cccccc → #999999 → #666666 → #454545 → #2e2e2e`)
  encodes resource kinds and status on one grey ramp, so the eye never learns a second
  colour encoding. Status never relies on colour alone: shape, line style and a text label
  carry it too.
- Brand badge (`--brand-badge-bg/-fg`) reuses the same neutral tile as agenthub's "A" mark.

### Type

- Sans stack: `'PingFang SC', 'Helvetica Neue', system-ui, -apple-system, 'Segoe UI',
  'Noto Sans *', sans-serif` — a **multi-script system stack** for 13 languages
  (CJK, Arabic, Devanagari, Japanese, Korean). `Inter` appears only as one fallback in
  the chain, never as the primary face; no single overused face drives the UI.
- Mono stack: `'SFMono-Regular', 'JetBrains Mono', Menlo, Consolas, ...` for IDs,
  timestamps and readouts.
- Scale: body 14px/1.55, section titles 24px, card titles 15px, labels 11–13px,
  mono readouts 11–12px. Functional labels at 11px are a conscious density decision
  in an instrument console, not an oversight.

### Shape & motion

- Radii: `--radius 14px`, `--radius-sm 10px`, `--radius-lg 20px` — subtly rounded surfaces.
- Elevation: `--glow` / `--glow-hover` / `--shadow` are **neutral** (white ring + black
  blur) — depth, not a coloured glow.
- Durations `--dur-fast 0.12s` / `--dur 0.16s`, easing `cubic-bezier(0.4, 0, 0.2, 1)` —
  a smooth deceleration, never bounce/elastic.
- `prefers-reduced-motion: reduce` disables every animation and transition globally;
  `prefers-contrast: more` raises text/stroke contrast.
- RTL: layout uses logical properties; `[dir='rtl']` flips directional icons.

## Intentional patterns (sanctioned by `.impeccable/config.json`)

The table below records deliberate choices that a generic UI linter may flag. Keep it
empty until a real finding justifies an entry; then add the rule to `ignoreRules` with
its reason here.

| Impeccable rule | Why it is intentional here |
| --- | --- |
| *(none yet — source scan is clean at 0 findings; add only on a real render finding)* | |

### Notes on likely false positives

- **`dark-glow` / `radial-halo`**: the `--glow` tokens are neutral (white 1px ring + black
  blurred shadow), not chromatic. They create depth on a monochrome surface, so they are
  not the coloured halo the rule targets.
- **`pulsing-dot`**: the dot animations (`@keyframes pulse`) are bound to genuinely live
  SSE-backed state (pending messages, running tasks, live topology), not decoration —
  reserve is satisfied. Static states use a plain dot with a text label.
- **`tiny-text` / `undersized-ui-text`**: 11px labels are instrument readouts in a
  high-density console; the 44px touch floor (`--touch-min`) still applies to every
  interactive target, verified by `tests/style.spec.js`.
- **`overused-font`**: `Inter` is one fallback in a 13-language system stack, not the
  display face; CJK/Arabic/Devanagari glyphs come from their own `Noto Sans *` faces.

## Changelog

- **2026-12-18**: initial contract authored with the impeccable gate rollout (source
  scan baseline 0 findings; render scan gate added via `scripts/impeccable.sh`).
- **Source-scan scope (2026-12-18):** impeccable's source scan on `web/src` and
  `index.html` runs **regex rules only** (e.g. `gradient-text`); element rules that
  need a parsed page (contrast, font size, touch targets) do not run there, so
  "0 findings" from `bun run audit` is an **undercount, not a clean bill of health**.
  We deliberately keep `.vue` on the regex engine so the write-pattern rules and
  line numbers are not lost; element rules are covered by the render scan (login
  shell + `fixture.html`, light/dark) and by the unit guards in `tests/style.spec.js`
  (monochrome, touch targets, focus ring, fixture class coverage, WCAG AA on `--text-3`).
- **Contrast fix (2026-12-18):** the render scan flagged secondary text (`--text-3`)
  at 4.2–4.3:1, below WCAG AA 4.5:1, on both themes. Dark `--text-3` was promoted
  from white 0.44 → 0.52 and light from black 0.52 → 0.60 (≈5.5–5.7:1 measured),
  staying on the monochrome axis. `prefers-contrast: more` already raised it further
  (0.66 / 0.68) and was left unchanged. Source + render scans are now clean at 0
  findings for both themes with no ignore rules.
