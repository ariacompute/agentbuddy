// Capabilities that depend on the released agenthub version, read from
// `/healthz`. `version` comes from `config.Version` (injected from
// `git describe --tags`), so it looks like `v1.28.0` or `1.28.0`. Dev builds and
// the E2E stub report non-semver strings: those fail open rather than blocking
// the workbench on an unrecognised version.
export const RESUME_ATTACHMENTS_MIN_VERSION = '1.29.0'

/** `[major, minor, patch]`, or null when the string is not a semver version. */
export function parseServerVersion(raw) {
  const match = /^v?(\d+)\.(\d+)\.(\d+)/.exec(String(raw || ''))
  return match ? [Number(match[1]), Number(match[2]), Number(match[3])] : null
}

/**
 * Whether the server delivers file parts from a resume answer to the agent.
 * `internal/handlers/attachments.go` (`hasFilePart`) first shipped in agenthub
 * v1.29.0; older servers keep attachments in history only and replace a
 * text-less resume with "approved", so the client must warn instead of
 * silently sending an attachment that will never reach the agent.
 */
export function supportsResumeAttachments(rawVersion) {
  const version = parseServerVersion(rawVersion)
  if (!version) return true
  const min = parseServerVersion(RESUME_ATTACHMENTS_MIN_VERSION)
  for (let i = 0; i < 3; i += 1) {
    if (version[i] !== min[i]) return version[i] > min[i]
  }
  return true
}
