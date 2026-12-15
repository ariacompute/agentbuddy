// Machine readable codes from the server -> a copy key. The server never sends
// prose: every message a user reads starts here and is localised in copy/.
import { useCopy } from './use-copy.js'

export const CODE_KEYS = {
  bad_request: 'badRequest',
  unauthorized: 'unauthorized',
  unauthenticated: 'unauthenticated',
  forbidden: 'forbidden',
  not_found: 'notFound',
  method_not_allowed: 'methodNotAllowed',
  payload_too_large: 'payloadTooLarge',
  rate_limited: 'rateLimited',
  csrf_origin_mismatch: 'csrfOriginMismatch',
  internal_error: 'internalError',
  // agenthub has no such code. It stays because the suite uses it as the
  // stand-in for "the backend is down", and an error already held by the UI
  // must keep reading as a sentence.
  service_unavailable: 'serviceUnavailable',

  // Accounts and governance — the login form, the session banner, and the
  // admin plane agenthub exposes even where the workbench has no screen yet.
  invalid_credentials: 'invalidCredentials',
  email_taken: 'emailTaken',
  weak_password: 'weakPassword',
  invalid_email: 'invalidEmail',
  user_disabled: 'userDisabled',
  password_required: 'passwordRequired',
  session_expired: 'sessionExpired',
  account_locked: 'accountLocked',
  oauth_not_configured: 'oauthNotConfigured',
  oauth_state_mismatch: 'oauthStateMismatch',
  oauth_failed: 'oauthFailed',
  oauth_no_email: 'oauthNoEmail',
  api_key_not_found: 'apiKeyNotFound',
  api_key_invalid_scope: 'apiKeyInvalidScope',
  api_key_expired: 'apiKeyExpired',
  api_key_revoked: 'apiKeyRevoked',
  api_key_name_required: 'apiKeyNameRequired',
  role_already_exists: 'roleAlreadyExists',
  group_already_exists: 'groupAlreadyExists',
  builtin_role: 'builtinRole',
  unknown_permission: 'unknownPermission',
  invalid_grant: 'invalidGrant',

  // Catalogue and registry. `invalid_status_transition` is a resource status;
  // `invalid_state_transition` below is a task state — two codes, two keys.
  // The wire spells the duplicate as resource_already_exists; its copy key is
  // the older one, so the sentence did not have to move.
  resource_not_found: 'resourceNotFound',
  resource_already_exists: 'resourceExists',
  invalid_kind: 'invalidKind',
  invalid_kind_config: 'invalidKindConfig',
  invalid_health: 'invalidHealth',
  invalid_status_transition: 'invalidStatusTransition',
  invalid_namespace: 'invalidNamespace',
  invalid_entry: 'invalidEntry',
  invalid_transport: 'invalidTransport',
  invalid_visibility: 'invalidVisibility',
  invalid_registry_source: 'invalidRegistrySource',
  registry_sync_in_flight: 'registrySyncInFlight',
  upstream_unreachable: 'upstreamUnreachable',
  upstream_malformed: 'upstreamMalformed',
  upstream_credentials_missing: 'upstreamCredentialsMissing',

  task_not_found: 'taskNotFound',
  task_not_cancelable: 'taskNotCancelable',
  task_not_resumable: 'taskNotResumable',
  invalid_state_transition: 'invalidStateTransition',
  push_notification_not_supported: 'pushNotificationNotSupported',

  // Dispatching a task, and the A2A refusals that arrive through the same
  // response: the caller has to tell "no agent can take this" from "the agent
  // we picked said no".
  no_resource_available: 'noResourceAvailable',
  invalid_flow: 'invalidFlow',
  a2a_remote_error: 'a2aRemoteError',
  a2a_insufficient_scope: 'a2aInsufficientScope',
  invalid_params: 'invalidParams',
  method_not_found: 'methodNotFound',
  invalid_request: 'invalidRequest',
  parse_error: 'parseError',
  unsupported_operation: 'unsupportedOperation',

  // Not emitted by agenthub any more (a missing thread is plain not_found); it
  // stays because the batch-delete branch reads it as "already gone".
  thread_not_found: 'threadNotFound',
  empty_message: 'emptyMessage',

  // Channels, connectors and speech — added for agentbuddy.
  channel_disabled: 'channelDisabled',
  channel_not_found: 'channelNotFound',
  channel_signature_missing: 'channelSignatureMissing',
  channel_signature_invalid: 'channelSignatureInvalid',
  channel_timestamp_expired: 'channelTimestampExpired',
  channel_payload_invalid: 'channelPayloadInvalid',
  delivery_failed: 'deliveryFailed',
  // A retry only means something for one outbound receipt that never left.
  delivery_not_found: 'deliveryNotFound',
  delivery_not_retryable: 'deliveryNotRetryable',
  connector_not_found: 'connectorNotFound',
  connector_action_denied: 'connectorActionDenied',
  connector_policy_off: 'connectorPolicyOff',
  // The approval queue: "gone" and "already decided" are different answers.
  connector_approval_not_found: 'connectorApprovalNotFound',
  connector_approval_closed: 'connectorApprovalClosed',

  // Shared files. files_disabled is a configuration, not a fault; the rest
  // describe what went wrong once a backend is configured.
  files_disabled: 'filesDisabled',
  file_not_found: 'fileNotFound',
  file_too_large: 'fileTooLarge',
  file_unsupported: 'fileUnsupported',
  file_store_error: 'fileStoreError',
  audio_too_large: 'audioTooLarge',
  audio_unsupported: 'audioUnsupported',
  audio_transcribe_failed: 'audioTranscribeFailed',
  speech_disabled: 'speechDisabled',

  // Backup and restore. No workbench screen drives them yet; they are mapped so
  // the table mirrors the wire rather than the current set of screens.
  backups_disabled: 'backupsDisabled',
  backup_not_found: 'backupNotFound',
  backup_in_progress: 'backupInProgress',
  backup_interrupted: 'backupInterrupted',
  backup_engine_unavailable: 'backupEngineUnavailable',
  backup_engine_failed: 'backupEngineFailed',
  backup_checksum_mismatch: 'backupChecksumMismatch',
  backup_schema_mismatch: 'backupSchemaMismatch',
  backup_schedule_invalid: 'backupScheduleInvalid',
  backup_invalid_archive: 'backupInvalidArchive',
  backup_table_guarded: 'backupTableGuarded',
  backup_failed: 'backupFailed',
  restore_confirm_required: 'restoreConfirmRequired',
  restore_busy: 'restoreBusy',
  restore_in_progress: 'restoreInProgress',
  restore_failed: 'restoreFailed',

  // Computers, schedules and knowledge — agent capabilities (F10-F16).
  computer_not_found: 'computerNotFound',
  schedule_not_found: 'scheduleNotFound',
  schedule_invalid: 'scheduleInvalid',
  knowledge_not_found: 'knowledgeNotFound',
  knowledge_invalid: 'knowledgeInvalid',
  skill_distill_disabled: 'skillDistillDisabled',
  // Single sentinel for any agent-capability endpoint whose backend store is not
  // wired in (computers / schedules / knowledge). Replaces computer_disabled and
  // knowledge_unavailable, which were split by feature.
  feature_unavailable: 'featureUnavailable',

  // Scheduler. Each code names the guardrail that refused the command, so the
  // console can explain rather than apologise.
  router_ticket_not_found: 'routerTicketNotFound',
  router_trigger_not_found: 'routerTriggerNotFound',
  router_thread_not_found: 'routerThreadNotFound',
  router_ticket_closed: 'routerTicketClosed',
  router_handback_exhausted: 'routerHandbackExhausted',
  router_policy_invalid: 'routerPolicyInvalid',
  router_resource_unset: 'routerResourceUnset',

  // Execution environments. sandbox_unsupported is deliberately distinct from
  // sandbox_disabled: the first is "this host cannot run the backend" (install
  // it), the second is "nobody switched the feature on here" (configure it).
  sandbox_disabled: 'sandboxDisabled',
  sandbox_unsupported: 'sandboxUnsupported',
  sandbox_unknown_provider: 'sandboxUnknownProvider',
  sandbox_not_found: 'sandboxNotFound',
  sandbox_policy_denied: 'sandboxPolicyDenied',
  sandbox_timeout: 'sandboxTimeout',
  sandbox_node_offline: 'sandboxNodeOffline',
  sandbox_lease_lost: 'sandboxLeaseLost',
  sandbox_limit_reached: 'sandboxLimitReached',
  // The backend was chosen but cannot do what the profile asked for (a network
  // mode it never claimed to support); the request is refused, not downgraded.
  sandbox_capability_unavailable: 'sandboxCapabilityUnavailable',

  // Agent adapters and connectors: what the far side of a call said, which is
  // not the same as "the record is missing" or "the service is off".
  unknown_kind: 'unknownKind',
  resource_unreachable: 'resourceUnreachable',
  adapter_timeout: 'adapterTimeout',
  cli_command_not_allowed: 'cliCommandNotAllowed',
  model_provider_malformed: 'modelProviderMalformed',
  model_provider_unauthorized: 'modelProviderUnauthorized',
  model_provider_credential_unavailable: 'modelProviderCredentialUnavailable',
  credential_encryption_unavailable: 'credentialEncryptionUnavailable',
}

/** Returns the localised message for a machine readable code. */
export function errorMessage(code) {
  if (!code) return ''
  // A bare HTTP status (a proxy's plain-text 404) is not a server machine code.
  // Returning it would print "404" as if it were a sentence; callers then fall
  // back to their own "unavailable" copy instead.
  if (/^\d+$/.test(String(code))) return ''
  const { t } = useCopy('errors')
  const key = CODE_KEYS[code]
  const message = key ? t(key) : ''
  return message || code
}
