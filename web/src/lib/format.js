// Presenters. A value that cannot be shown honestly becomes an em dash rather
// than a misleading zero — every one of these is a pure function.
export const DASH = '—'

/**
 * The human-facing label of a registry entry. `display_name` is the single
 * source of truth; `name` is the stable registry identifier and the fallback
 * when no label was chosen. Persona carries no second display name and no
 * camelCase alias is injected onto the entry: PUT bodies are decoded with
 * DisallowUnknownFields, so an extra key would be refused as bad_request.
 *
 * This is the one definition of the rule for the whole console: the topology
 * projection and every card/picker import it instead of growing a copy.
 * agenthub's EffectiveDisplayName() stops at `name` — a stored record always
 * has one. The extra `id` fallback is client-only: a task or span can name a
 * resource that is no longer in the catalogue, and the graph must still show
 * something. Keeping that extension here makes it explicit instead of letting
 * each view decide on its own.
 */
export function resourceLabel(entry) {
  if (!entry) return ''
  return entry.display_name || entry.name || entry.id || ''
}

export function formatBytes(value) {
  const n = Number(value)
  if (!Number.isFinite(n) || n < 0) return DASH
  if (n < 1024) return `${Math.round(n)} B`
  const units = ['KB', 'MB', 'GB']
  let size = n / 1024
  let unit = 0
  while (size >= 1024 && unit < units.length - 1) {
    size /= 1024
    unit += 1
  }
  return `${size.toFixed(size >= 100 ? 0 : 1)} ${units[unit]}`
}

// A span is milliseconds and a budget may be a day, so every magnitude has its
// own tier. The old top tier was minutes, which turned a month-old stamp into
// "44358m 50s" and a 24h budget into "1440m 0s" — a number the reader has to
// divide in their head to learn nothing useful.
export function formatDuration(value) {
  const n = Number(value)
  if (!Number.isFinite(n) || n < 0) return DASH
  if (n < 1000) return `${Math.round(n)} ms`
  // Round once, to whole seconds, before splitting the value into tiers.
  // Rounding each remainder separately printed 1m 60s / 23h 60m / 1d 24h
  // whenever a fractional value crossed a unit boundary.
  const seconds = Math.round(n / 1000)
  if (seconds < 60) return `${(n / 1000).toFixed(1)} s`
  if (seconds < 3600) {
    return `${Math.floor(seconds / 60)}m ${seconds % 60}s`
  }
  if (seconds < 86400) {
    return `${Math.floor(seconds / 3600)}h ${Math.floor((seconds % 3600) / 60)}m`
  }
  return `${Math.floor(seconds / 86400)}d ${Math.floor((seconds % 86400) / 3600)}h`
}

/** Renders an RFC 3339 stamp in the viewer's locale, or an em dash. */
export function formatTime(value, lang) {
  if (!value) return DASH
  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) return DASH
  try {
    return new Intl.DateTimeFormat(lang || undefined, {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(date)
  } catch (error) {
    console.error('agentbuddy: cannot format time', error)
    return DASH
  }
}

/** A short stamp for dense lists: time only, or the date when it is older. */
export function formatShortTime(value, lang) {
  if (!value) return DASH
  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) return DASH
  const sameDay = new Date().toDateString() === date.toDateString()
  try {
    return new Intl.DateTimeFormat(lang || undefined, sameDay
      ? { timeStyle: 'short' }
      : { dateStyle: 'short' }).format(date)
  } catch (error) {
    console.error('agentbuddy: cannot format short time', error)
    return DASH
  }
}

export function formatRows(value) {
  const n = Number(value)
  if (!Number.isInteger(n) || n < 0) return DASH
  return String(n)
}

/** Percentages are always rendered with an explicit denominator nearby. */
export function formatRatio(part, whole) {
  const a = Number(part)
  const b = Number(whole)
  if (!Number.isFinite(a) || !Number.isFinite(b) || b <= 0) return DASH
  return `${Math.round((a / b) * 100)}%`
}
