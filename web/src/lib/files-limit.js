// The shared-files ceiling, read at most once per app run.
//
// `GET /api/files` answers the caller's whole listing just to carry `maxBytes`,
// and the conversation screen only needs that one number before it sends a clip.
// Opening five conversations used to mean five full listings for a scalar. The
// screen that already reads the list (`/files`) records the number here, and
// every later reader reuses it; the first reader pays for one request and
// concurrent readers share it.
//
// 0 is never cached: it means "feature off, or the read failed", which the
// server is still the authority on, so the next caller asks again.
import { listFiles } from './api.js'

let known = 0
let inflight = null

/** Records a ceiling a caller has already read from a listing. */
export function rememberFilesLimit(value) {
  const bytes = Number(value)
  if (Number.isFinite(bytes) && bytes > 0) known = bytes
}

/**
 * The server's upload ceiling in bytes; 0 means "no local limit known".
 *
 * Never rejects: a failed read is not an error the screen can act on — the
 * upload itself still reports the server's answer.
 */
export function filesLimit() {
  if (known > 0) return Promise.resolve(known)
  if (!inflight) {
    inflight = Promise.resolve()
      .then(() => listFiles())
      .then((data) => {
        rememberFilesLimit(data?.maxBytes)
        return known
      })
      .catch(() => known)
      .finally(() => { inflight = null })
  }
  return inflight
}

/** Forgets the cached ceiling (tests, and a sign-out that may reach another server). */
export function resetFilesLimit() {
  known = 0
  inflight = null
}
