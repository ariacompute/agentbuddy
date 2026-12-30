// The two shared contract tables under e2e/contract/ are inside the desktop
// scripts 100% coverage gate. Pin their pure helpers here so a refactor cannot
// quietly leave the client-payload or display_name-search guard inert.
import { describe, expect, it } from 'vitest'
import {
  RESUME_NESTED_FIELDS, SERVER_WRITE_FIELDS, unknownFields, writeContractKey,
} from '../e2e/contract/client-payload-contract.mjs'
import {
  RESOURCE_SEARCH_CONTRACT, RESOURCE_SEARCH_FIELDS, resourceIds,
} from '../e2e/contract/resource-search-contract.mjs'

describe('client payload contract helpers', () => {
  it('exposes the published TaskResumeParams fields and nested message shapes', () => {
    expect(SERVER_WRITE_FIELDS['POST /api/tasks/{id}/resume'])
      .toEqual(['id', 'taskId', 'message', 'metadata'])
    expect(RESUME_NESTED_FIELDS.message).toContain('parts')
    expect(RESUME_NESTED_FIELDS.part).toContain('file')
    expect(RESUME_NESTED_FIELDS.file).toEqual(['name', 'mimeType', 'bytes', 'uri'])
  })

  it('resolves concrete paths to their contract key, ignoring query strings', () => {
    expect(writeContractKey('POST', '/api/tasks/task-2/resume')).toBe('POST /api/tasks/{id}/resume')
    expect(writeContractKey('PUT', '/api/resources/r-1?force=1')).toBe('PUT /api/resources/{id}')
    expect(writeContractKey('GET', '/api/tasks/task-2/resume')).toBeNull()
    expect(writeContractKey('POST', '/api/does-not-exist')).toBeNull()
  })

  it('reports unknown top-level keys and non-object bodies', () => {
    expect(unknownFields({ message: {}, answer: 'approved' }, ['id', 'message'])).toEqual(['answer'])
    expect(unknownFields({ message: {} }, ['id', 'message'])).toEqual([])
    expect(unknownFields(null, ['id'])).toEqual(['<non-object>'])
    expect(unknownFields(['id'], ['id'])).toEqual(['<non-object>'])
  })
})

describe('resource search contract helpers', () => {
  it('mirrors agenthub v1.28.0 matches() fields', () => {
    expect(RESOURCE_SEARCH_FIELDS).toEqual(['id', 'name', 'display_name', 'description', 'endpoint'])
    expect(RESOURCE_SEARCH_CONTRACT.stub.displayNameQuery).toBe('Refund skill')
    expect(RESOURCE_SEARCH_CONTRACT.stub.capabilityQuery).toBe('archive')
  })

  it('builds unique live query tokens and reads both response shapes', () => {
    const live = RESOURCE_SEARCH_CONTRACT.live('e2e-dn-1')
    expect(live.displayName).toBe('e2e-dn-1 Shown Name')
    expect(live.capability).toBe('e2e-dn-1capability')
    expect(resourceIds({ resources: [{ id: 'r1' }, { id: 'r2' }] })).toEqual(['r1', 'r2'])
    expect(resourceIds([{ id: 'r3' }])).toEqual(['r3'])
    expect(resourceIds(null)).toEqual([])
  })
})
