// Pure rules for configuring kind=model resources from the organisation form.
//
// agenthub accepts either an environment variable name (api_key_env) or a
// write-only direct API key (api_key). Reads never return the stored key; they
// carry only the derived api_key_configured flag. These helpers keep create and
// edit on the same path: blank direct keys preserve a stored key, switching to
// the environment mode clears it, and an explicit clear removes it on save.

export const PROVIDER_MODES = ['mock', 'openai_compatible']
export const MODEL_AUTH_MODES = ['env', 'direct']

export const FIELD_INPUT_IDS = {
  name: 'resource-name',
  'model.endpoint': 'resource-endpoint',
  'model.provider_mode': 'resource-provider-mode',
  'model.api_key_env': 'resource-api-key-env',
  'model.api_key': 'resource-api-key',
}

const ENV_NAME_RE = /^[A-Za-z_][A-Za-z0-9_]*$/

// agenthub trims with Go strings.TrimSpace (unicode.IsSpace), which differs
// from JS trim(): Go trims U+0085 and keeps U+FEFF, JS does the opposite.
// Mirror Go so the local ceiling and the sent key match what the server sees.
export const MAX_MODEL_API_KEY_BYTES = 4096
const utf8Bytes = (value) => new TextEncoder().encode(value).length
const GO_SPACE = '\\t\\n\\v\\f\\r \\u0085\\u00a0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000'
const GO_TRIM_RE = new RegExp(`^[${GO_SPACE}]+|[${GO_SPACE}]+$`, 'g')

export function fieldErrorId(path) {
  return `field-error-${String(path).replace(/[^a-z0-9]+/gi, '-')}`
}

function text(value) {
  return String(value ?? '').replace(GO_TRIM_RE, '')
}

function effectiveProviderMode(model) {
  return text(model?.provider_mode).toLowerCase() || 'mock'
}

export function initialModelAuthMode(model) {
  if (text(model?.api_key_env)) return 'env'
  if (model?.api_key_configured || text(model?.api_key)) return 'direct'
  return 'env'
}

export function switchModelAuthMode(model, nextMode) {
  const out = { ...(model ?? {}) }
  if (nextMode === 'direct') {
    delete out.api_key_env
    delete out.clear_api_key
  } else {
    delete out.api_key
    // Switching back to the environment-variable mode drops a previously saved
    // direct key on the next save, even when the env variable is left blank.
    if (out.api_key_configured) out.clear_api_key = true
    else delete out.clear_api_key
  }
  return out
}

// Changing provider_mode away from the OpenAI-compatible adapter hides the
// direct-key input, so a typed key must not stay in the draft behind it: the
// server refuses api_key on a non-openai descriptor and the operator would
// have no field left on screen to remove it.
export function setModelProviderMode(model, mode) {
  const out = { ...(model ?? {}), provider_mode: mode }
  if (mode !== 'openai_compatible') delete out.api_key
  return out
}

export function withModelApiKey(model, value) {
  const out = { ...(model ?? {}) }
  const raw = String(value ?? '')
  if (raw === '') {
    delete out.api_key
  } else {
    out.api_key = raw
    delete out.clear_api_key
  }
  return out
}

export function clearModelApiKey(model) {
  const out = { ...(model ?? {}) }
  delete out.api_key
  out.clear_api_key = true
  return out
}

// prepareModelConfig strips read-only derived flags and inactive-mode fields
// before the descriptor is sent to the API. A direct key is trimmed with Go's
// space set so the wire value is exactly what agenthub stores.
export function prepareModelConfig(model, authMode) {
  const next = { ...(model ?? {}) }
  delete next.api_key_configured
  if (authMode === 'direct') {
    delete next.api_key_env
    const key = text(next.api_key)
    if (key) next.api_key = key
    else delete next.api_key
  } else {
    delete next.api_key
  }
  if (!next.clear_api_key) delete next.clear_api_key
  return next
}

function directKeyRequired(model, authMode) {
  const saved = Boolean(model?.api_key_configured)
  const clearPending = Boolean(model?.clear_api_key)
  return authMode === 'direct' && !saved && !clearPending
}

// requiredFieldPaths returns the fields that currently carry a required marker,
// whether or not the user has filled them yet. It mirrors the server's model
// validation for the fields the form can prevent ahead of a save.
export function requiredFieldPaths(form, model, authMode) {
  const paths = ['name']
  if (form.kind === 'model' && effectiveProviderMode(model) === 'openai_compatible') {
    paths.push('model.endpoint')
    if (directKeyRequired(model, authMode)) paths.push('model.api_key')
  }
  return paths
}

export function missingRequiredFields(form, model, authMode) {
  const missing = []
  for (const path of requiredFieldPaths(form, model, authMode)) {
    const value = path === 'name'
      ? form.name
      : path === 'model.endpoint'
        ? form.endpoint
        : model.api_key
    if (!text(value)) missing.push(path)
  }
  return missing
}

function isHTTPURL(value) {
  try {
    const url = new URL(value)
    return url.host !== '' && (url.protocol === 'http:' || url.protocol === 'https:')
  } catch {
    return false
  }
}

// invalidFieldPaths mirrors the server's model descriptor validation for the
// fields the form can reject before a request is sent: a known provider mode,
// an http(s) endpoint when OpenAI-compatible, and a valid environment variable
// name. Blank required fields stay owned by missingRequiredFields so each field
// carries one reason instead of two.
export function invalidFieldPaths(form, model, authMode) {
  if (form?.kind !== 'model') return []
  const paths = []
  const mode = effectiveProviderMode(model)
  if (!PROVIDER_MODES.includes(mode)) paths.push('model.provider_mode')
  if (mode === 'openai_compatible') {
    const endpoint = text(form?.endpoint)
    if (endpoint && !isHTTPURL(endpoint)) paths.push('model.endpoint')
  }
  if (authMode === 'env') {
    const env = text(model?.api_key_env)
    if (env && !ENV_NAME_RE.test(env)) paths.push('model.api_key_env')
  }
  if (authMode === 'direct' && utf8Bytes(text(model?.api_key)) > MAX_MODEL_API_KEY_BYTES) {
    paths.push('model.api_key')
  }
  return paths
}

// buildModelKindConfig turns the form and its UI-only auth mode into the
// kind_config block the server stores. The common form endpoint is the
// effective model endpoint, so it is mirrored into the model descriptor.
export function buildModelKindConfig(model, form, authMode) {
  const prepared = prepareModelConfig(model, authMode)
  prepared.provider_mode = model?.provider_mode || 'mock'
  if (effectiveProviderMode(model) !== 'openai_compatible') delete prepared.api_key
  const endpoint = text(form?.endpoint)
  if (endpoint) prepared.endpoint = endpoint
  else delete prepared.endpoint
  const modelId = text(model?.model_id)
  if (modelId) prepared.model_id = modelId
  else delete prepared.model_id
  return { model: prepared }
}
