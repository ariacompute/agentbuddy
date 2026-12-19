// The refusals the abilities screen has to tell apart, pinned once.
//
// The stub, the stub contract spec and the live cross-repo contract all read
// this table, so "the stub is a stand-in for agenthub" is not a comment that
// can drift: a route and the assertion that checks it cannot disagree about a
// status or a machine code. Real agenthub's distribution handler is the source
// of truth (`internal/handlers/distribution.go`): an unknown/unauthorized id is
// 404 `not_found`, while a real record of the wrong kind is 400
// `invalid_kind` — answering "not found" there would send an operator hunting
// for a typo that is not there.
export const ERROR_CONTRACT = {
  invalidKind: {
    status: 400,
    code: 'invalid_kind',
    why: 'a real record whose kind cannot carry bindings',
  },
  notFound: {
    status: 404,
    code: 'not_found',
    why: 'no record with that id',
  },
  // The code agenthub uses when a create repeats an id. It used to be spelled
  // `resource_exists` in this console's table, so "already exists" reached the
  // operator as a machine spelling and nothing failed; this entry is what keeps
  // the two spellings from diverging again.
  duplicate: {
    status: 400,
    code: 'resource_already_exists',
    why: 'a record with that id is already in the catalogue',
  },
  invalidKindConfig: {
    status: 400,
    code: 'invalid_kind_config',
    why: 'a model credential combination the registry refuses before saving',
  },
  invalidEntry: {
    status: 400,
    code: 'invalid_entry',
    why: 'a resource write without a name (agenthub checks this before validateModel)',
  },
}
