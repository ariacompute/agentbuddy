// Thread message conventions that need no new server endpoint.
//
// F12.2 (shared files in a conversation): agenthub has no thread_assets table
// yet, so the reference rides inside the message body as a single marker. The
// marker is persisted with the message, which is what makes the attachment
// survive a reload, a reconnect and another device; the download itself is the
// existing `/api/files/{id}/content` route.
//
// F12.3 (browser actions): the hub labels a message with `origin: "browser"`.
// Its body is either a JSON object or a plain one-line action; both render as
// the same card, and a malformed body still shows as text rather than throwing.

const ASSET_MARKER = /\[\[asset:([A-Za-z0-9_-]+)(?::([^\]\s]*))?\]\]/g

function encodeName(name) {
  try {
    return encodeURIComponent(name)
  } catch {
    // A lone surrogate cannot be URI-encoded. The marker only needs a stable
    // reference, so the unreadable name is dropped and the id remains.
    return ''
  }
}

function decodeName(raw) {
  if (!raw) return ''
  try {
    return decodeURIComponent(raw)
  } catch {
    // A hand-edited or truncated marker must not break the whole message.
    return raw
  }
}

/** The token a message body carries for one shared file. */
export function assetMarker(id, name = '') {
  const safeId = String(id || '').trim()
  if (!safeId) return ''
  return `[[asset:${safeId}:${encodeName(String(name || ''))}]]`
}

/**
 * Splits a stored body into readable text and the files it references.
 * Bodies without a marker are returned untouched, so the ordinary message view
 * keeps every newline the author typed.
 */
export function messageAssets(body) {
  const raw = String(body ?? '')
  if (!raw.includes('[[asset:')) return { text: raw, assets: [] }
  const assets = []
  const text = raw
    .replace(ASSET_MARKER, (_match, id, rawName) => {
      assets.push({ id, name: decodeName(rawName) })
      return ''
    })
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
  return { text, assets }
}

const BROWSER_ORIGIN = /^browser(?::|$)/

function normalizeAction(value) {
  const pick = (key) => (typeof value[key] === 'string' ? value[key].trim() : '')
  const action = pick('action') || pick('name') || pick('tool')
  if (!action) return null
  return { action, url: pick('url'), status: pick('status') }
}

/**
 * The browser action a message reports, or null when it is an ordinary turn.
 *
 * `BrowserAction` is the structured shape a future hub may send; `origin` is
 * what today's adapter sets. The plain-text fallback keeps a browser-labelled
 * message visible even when its body is not JSON.
 */
export function browserActionOf(msg) {
  if (!msg) return null
  const direct = msg.BrowserAction
  if (direct && typeof direct === 'object') return normalizeAction(direct)
  if (!BROWSER_ORIGIN.test(String(msg.Origin || ''))) return null
  let parsed = null
  try {
    parsed = JSON.parse(String(msg.Body || ''))
  } catch {
    parsed = null
  }
  if (parsed && typeof parsed === 'object') {
    const action = normalizeAction(parsed)
    if (action) return action
  }
  return { action: String(msg.Body || '').trim(), url: '', status: '' }
}
