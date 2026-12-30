// One source for the `GET /api/resources?q` search contract shared by the
// deterministic stub and the live cross-repo contract. Published agenthub
// v1.28.0 (`1d9b734`) added `DisplayName` to `registry.matches()`; capabilities
// are rendered but deliberately never searched.
//
// The probe resource must have a display_name differing from `name` by more
// than case or punctuation, plus a capability token that appears nowhere else
// in its searchable fields. That is the only shape that catches a matcher which
// still searches only `name` or which accidentally joined `capabilities`.

/** Searchable fields of registry.matches() as published in agenthub v1.28.0. */
export const RESOURCE_SEARCH_FIELDS = [
  'id', 'name', 'display_name', 'description', 'endpoint',
]

export const RESOURCE_SEARCH_CONTRACT = {
  // Stub fixture `resource-2`: name `refund-skill`, display_name `Refund skill`,
  // tags `['ledger']`, capabilities `['refund']`.
  stub: {
    displayNameQuery: 'Refund skill',
    displayNameId: 'resource-2',
    // `archive` appears only in `resource-3`'s capabilities and triggers.
    capabilityQuery: 'archive',
  },
  /** Query pair for a live temporary resource created with a unique `token`. */
  live: (token) => ({
    displayName: `${token} Shown Name`,
    capability: `${token}capability`,
  }),
}

/** `GET /api/resources` answers either `{ resources }` or a bare array. */
export function resourceIds(body) {
  const rows = Array.isArray(body) ? body : (body?.resources || [])
  return rows.map((row) => row.id)
}
