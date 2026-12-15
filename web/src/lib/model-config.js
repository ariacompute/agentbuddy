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
  'model.api_key': 'resource-api-key',
}

export function fieldErrorId(path) {
  return `field-error-${String(path).replace(/[^a-z0-9]+/gi, '-')}`
}

function text(value) {
  return String(value ?? '').trim()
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
// before the descriptor is sent to the API.
export function prepareModelConfig(model, authMode) {
  const next = { ...(model ?? {}) }
  delete next.api_key_configured
  if (authMode === 'direct') {
    delete next.api_key_env
  } else {
    delete next.api_key
  }
  if (!text(next.api_key)) delete next.api_key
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
  const mode = model?.provider_mode || 'mock'
  if (form.kind === 'model' && mode === 'openai_compatible') {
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

// buildModelKindConfig turns the form and its UI-only auth mode into the
// kind_config block the server stores. The common form endpoint is the
// effective model endpoint, so it is mirrored into the model descriptor.
export function buildModelKindConfig(model, form, authMode) {
  const prepared = prepareModelConfig(model, authMode)
  prepared.provider_mode = model?.provider_mode || 'mock'
  const endpoint = text(form?.endpoint)
  if (endpoint) prepared.endpoint = endpoint
  else delete prepared.endpoint
  const modelId = text(model?.model_id)
  if (modelId) prepared.model_id = modelId
  else delete prepared.model_id
  return { model: prepared }
}
