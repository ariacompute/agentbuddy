import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

// Monochrome guard, mirroring agenthub: the UI must live on the black→white
// luminance axis only. Any literal colour with a hue fails the build.
const ROOT = join(__dirname, '..', 'src')

function walk(dir) {
  const out = []
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry)
    const st = statSync(full)
    if (st.isDirectory()) out.push(...walk(full))
    else if (/\.(css|vue|js)$/.test(entry)) out.push(full)
  }
  return out
}

const FILES = walk(ROOT)

function text() {
  return FILES.map((f) => readFileSync(f, 'utf8')).join('\n')
}

// Colour words with a hue. Neutral greys are intentionally allowed.
const HUE_WORDS = [
  'red', 'blue', 'green', 'yellow', 'orange', 'purple', 'pink', 'cyan',
  'magenta', 'brown', 'lime', 'teal', 'navy', 'maroon', 'olive', 'violet',
  'indigo', 'aqua', 'fuchsia', 'crimson', 'gold', 'salmon', 'khaki', 'coral',
]

describe('monochrome style guard', () => {
  const src = text()

  it('has no hue colour words', () => {
    const found = []
    for (const word of HUE_WORDS) {
      // Exclude matches glued to a hyphen (e.g. `input-required`, a protocol
      // state, not a colour) or to other word chars in any language
      // (e.g. French `redémarrage`). Unicode-aware `\p{L}` covers accented
      // and non-Latin letters; a hue word used as a colour stands alone.
      const re = new RegExp(`(^|[^\\p{L}\\p{N}_-])${word}(?![\\p{L}\\p{N}_-])`, 'iu')
      if (re.test(src)) found.push(word)
    }
    expect(found, `hue words present: ${found.join(', ')}`).toEqual([])
  })

  it('hex colours are neutral (R==G==B)', () => {
    const re = /#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})\b/g
    let m
    while ((m = re.exec(src))) {
      const hex = m[1]
      const full = hex.length === 3 ? hex.split('').map((c) => c + c).join('') : hex
      const r = parseInt(full.slice(0, 2), 16)
      const g = parseInt(full.slice(2, 4), 16)
      const b = parseInt(full.slice(4, 6), 16)
      expect(r === g && g === b, `non-neutral hex #${hex}`).toBe(true)
    }
  })

  it('rgb/rgba are neutral', () => {
    const re = /rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/g
    let m
    while ((m = re.exec(src))) {
      expect(Number(m[1]) === Number(m[2]) && Number(m[2]) === Number(m[3]),
        `non-neutral rgb ${m[0]}`).toBe(true)
    }
  })

  it('hsl is desaturated (saturation 0)', () => {
    // matches hsl(210 24% 15%) and hsl(210, 24%, 15%)
    const re = /hsl\(\s*(\d+)\s*[, ]\s*(\d+)%/g
    let m
    while ((m = re.exec(src))) {
      expect(Number(m[2]), `hsl with saturation ${m[0]}`).toBe(0)
    }
  })
})

// Regression guard: Action / Arguments / Run used to sit in a plain `.row`.
// The inputs kept their intrinsic ~177px each, so the row ran outside the
// ~300px `.grid-2` card and squeezed the Run button. jsdom has no layout, so
// pin the CSS contract and the class that wires it to the component.
describe('connector action form layout', () => {
  const css = readFileSync(join(ROOT, 'style.css'), 'utf8')
  const card = readFileSync(join(ROOT, 'components', 'ConnectorCard.vue'), 'utf8')

  const declarations = (selector) => {
    const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    return css.match(new RegExp(`${escaped}\\s*\\{([^}]*)\\}`))?.[1] || ''
  }

  it('wraps the controls and lets inputs shrink below their intrinsic width', () => {
    expect(declarations('.connector-actions')).toMatch(/flex-wrap:\s*wrap/)
    const inputs = declarations('.connector-actions > input')
    expect(inputs).toMatch(/flex:\s*1 1\s+110px/)
    expect(inputs).toMatch(/min-width:\s*0/)
    expect(declarations('.connector-actions > .btn')).toMatch(/flex:\s*none/)
  })

  it('uses the wrapping container and design-system text inputs', () => {
    expect(card).toContain('class="connector-actions"')
    expect(card.match(/<input[^>]*type="text"/g)).toHaveLength(2)
  })
})

// The desktop E2E suite measures real bounding boxes on the settings screen;
// jsdom has no layout engine, so pin the declarations that keep every button
// and select at the 44px touch-target floor.
describe('touch-target floor', () => {
  const css = readFileSync(join(ROOT, 'style.css'), 'utf8')
  const switcher = readFileSync(join(ROOT, 'components', 'LanguageSwitcher.vue'), 'utf8')
  const declarations = (source, selector) => {
    const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    return source.match(new RegExp(`(?:^|\\n)\\s*${escaped}\\s*\\{([^}]*)\\}`))?.[1] || ''
  }

  it('gives .btn, .btn-sm and select the full touch-min height', () => {
    for (const selector of ['.btn', '.btn-sm', 'select']) {
      expect(declarations(css, selector), `${selector} min-height`).toMatch(/min-height:\s*var\(--touch-min\)/)
    }
  })

  it('gives every SVG topology node a transparent hit surface', () => {
    const hit = declarations(css, '.topo-node .topo-hit')
    expect(hit).toMatch(/fill:\s*transparent/)
    expect(hit).toMatch(/pointer-events:\s*all/)
    const panel = readFileSync(join(ROOT, 'components', 'TopologyPanel.vue'), 'utf8')
    expect(panel).toContain('class="topo-hit"')
    expect(panel).toMatch(/hitR:\s*Math\.max\(/)
  })

  it('styles every edge status and its legend swatch', () => {
    expect(declarations(css, '.topo-edge.skipped')).toMatch(/stroke-dasharray:\s*1 5/)
    expect(declarations(css, '.topo-edge.input-required')).toMatch(/stroke-dasharray:\s*4 3/)
    // The legend copies the edge's dash pattern instead of a border style:
    // dashes and dots at the same ratios the graph uses.
    expect(declarations(css, '.topo-swatch.skipped line')).toMatch(/stroke-dasharray:\s*1 5/)
    expect(declarations(css, '.topo-swatch.waiting line')).toMatch(/stroke-dasharray:\s*4 3/)
  })

  it('does not shrink the topbar language switcher below touch-min', () => {
    expect(declarations(switcher, '.lang-select')).toMatch(/min-height:\s*var\(--touch-min\)/)
  })

  it('declares a global 2px focus ring with a 2px offset', () => {
    const ring = declarations(css, ':focus-visible')
    expect(ring).toMatch(/outline:\s*2px solid var\(--accent\)/)
    expect(ring).toMatch(/outline-offset:\s*2px/)
  })
})

// The render scan only ever sees the login shell plus fixture.html. If the
// fixture quietly loses a class's styles, those surfaces are no longer a proxy
// for the real components. Pin every fixture class to a rule in style.css.
describe('fixture class coverage', () => {
  const css = readFileSync(join(ROOT, 'style.css'), 'utf8')
  const fixture = readFileSync(join(__dirname, '..', 'fixture.html'), 'utf8')

  // `from-agent` is deliberately unstyled: ThreadView.vue:676 emits it for
  // non-user messages, and style.css only defines `.msg.from-user`. The
  // fixture mirrors that real DOM, so the missing rule is intentional.
  const INTENTIONALLY_UNSTYLED = new Set(['from-agent'])

  it('uses at least one fixture class (the parser must actually see them)', () => {
    const classes = [...fixture.matchAll(/class="([^"]+)"/g)]
      .flatMap((m) => m[1].split(/\s+/))
      .filter(Boolean)
    expect(classes.length).toBeGreaterThan(0)
  })

  it('keeps every styled fixture class defined in the stylesheet', () => {
    const classes = new Set(
      [...fixture.matchAll(/class="([^"]+)"/g)]
        .flatMap((m) => m[1].split(/\s+/))
        .filter(Boolean)
        .filter((name) => !INTENTIONALLY_UNSTYLED.has(name)),
    )
    const missing = [...classes].filter((name) => {
      const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      return !new RegExp(`\\.${escaped}(?![\\w-])`).test(css)
    })
    expect(missing, `fixture classes without a style.css rule: ${missing.join(', ')}`).toEqual([])
  })
})

// N11 requires --text-3 to clear WCAG AA 4.5:1 on every surface, in both
// themes. jsdom cannot compute CSS variables, so parse the token blocks and
// apply the WCAG relative-luminance/contrast formula directly.
describe('secondary text WCAG AA', () => {
  const css = readFileSync(join(ROOT, 'style.css'), 'utf8')
  const SURFACES = ['--bg-base', '--bg-surface', '--bg-elevated']

  const block = (selector) => {
    const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    return css.match(new RegExp(`(?:^|\\n)${escaped}\\s*\\{([^}]*)\\}`))?.[1] || ''
  }
  const tokens = (source) => {
    const out = {}
    for (const m of source.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) out[m[1]] = m[2].trim()
    return out
  }

  const colour = (value) => {
    if (value.startsWith('#')) {
      const hex = value.slice(1)
      const full = hex.length === 3 ? hex.split('').map((c) => c + c).join('') : hex
      return { rgb: [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16)), alpha: 1 }
    }
    const m = value.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([\d.]+))?\s*\)$/)
    expect(m, `unsupported colour token ${value}`).not.toBeNull()
    return { rgb: [Number(m[1]), Number(m[2]), Number(m[3])], alpha: m[4] === undefined ? 1 : Number(m[4]) }
  }
  const composite = (fg, bg) => fg.rgb.map((c, i) => c * fg.alpha + bg.rgb[i] * (1 - fg.alpha))
  const luminance = (rgb) =>
    rgb
      .map((c) => c / 255)
      .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
      .reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0)
  const contrast = (fg, bg) => {
    const [l1, l2] = [luminance(composite(fg, bg)), luminance(bg.rgb)].sort((a, b) => b - a)
    return (l1 + 0.05) / (l2 + 0.05)
  }

  const darkBase = block(':root')
  const lightBase = block("[data-theme='light']")
  const high = css.match(/@media\s*\(prefers-contrast:\s*more\)\s*\{([\s\S]*?)\n\}/)?.[1] || ''
  const darkHigh = high.match(/(?:^|\n)\s*:root\s*\{([^}]*)\}/)?.[1] || ''
  const lightHigh = high.match(/(?:^|\n)\s*\[data-theme='light'\]\s*\{([^}]*)\}/)?.[1] || ''

  const themes = [
    { name: 'dark', base: tokens(darkBase), high: tokens(darkHigh) },
    { name: 'light', base: tokens(lightBase), high: tokens(lightHigh) },
  ]

  it('clears 4.5:1 on every surface in both themes, normal and high contrast', () => {
    for (const { name, base, high: highBlock } of themes) {
      for (const [variant, vars] of [
        ['normal', base],
        ['prefers-contrast: more', { ...base, ...highBlock }],
      ]) {
        const text = vars['--text-3']
        expect(text, `${name} ${variant}: --text-3 must be declared`).toBeTruthy()
        for (const surface of SURFACES) {
          const bgValue = vars[surface]
          expect(bgValue, `${name} ${variant}: ${surface} must be declared`).toBeTruthy()
          const ratio = contrast(colour(text), colour(bgValue))
          expect(ratio, `${name} ${variant}: --text-3 on ${surface} is ${ratio.toFixed(2)}:1`)
            .toBeGreaterThanOrEqual(4.5)
        }
      }
    }
  })

  it('keeps every token in the monochrome luminance axis', () => {
    for (const { name, base } of themes) {
      for (const key of ['--text-3', ...SURFACES]) {
        const { rgb } = colour(base[key])
        expect(new Set(rgb).size, `${name} ${key} has a hue`).toBe(1)
      }
    }
  })
})
