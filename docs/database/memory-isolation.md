# Memory Isolation

**Status:** Implemented (backend-enforced); end-to-end isolation tests pass in Rust unit tests.

## Design

Memory isolation is **enforced on the backend (Rust)**, not only filtered by the frontend. The `MemoryIsolationService` pattern from `server/memoryStore.ts` is preserved in Rust `commands/memory.rs`.

```
Caller context (operator, project, agent, application, session)
      |
      v
resolve_owner() — enforces scope ownership
      |
      v
check_scope_owner() — project/agent/application/session equality
check_global_write() — global memory write gating
      |
      v
Prepared SQL with parameterized owner_id
```

## Scopes

| Scope | Owner column | Isolation rule |
|-------|-------------|----------------|
| global | `created_by` = `*` | Write gated by `allow_global_write` |
| project | `project_id` | Caller's `projectId` must match, or be in `allowed_project_ids` |
| agent | `agent_id` | Caller's `agentId` must match |
| application | `application_id` | Caller's `applicationId` must match |
| session | `session_id` | Caller's `sessionId` must match |

## Security requirements met

- A project agent **cannot** read another project's private memory without an explicit `allowed_project_ids` grant
- An application memory record must belong to its registered project
- An agent **cannot** write into another agent's private memory
- Global memory access follows its own explicit write policy
- Session memory restricted to its associated session

## Enforcement points

Every memory command calls `resolve_owner()` + `check_scope_owner()` **before** any SQL read/write:
- `create_memory_entry` — write isolation
- `get_memory_entry` — read isolation on the record's actual owner
- `list_memory` — read isolation per scope
- `update_memory_entry` — write isolation
- `delete_memory_entry` — write isolation
- `search_memory` — scopes filtered by caller's permitted access

## Cross-project grant

`memory_grants` table supports explicit delegation. `allowed_project_ids` in the caller context grants listed projects.

## Tests

Rust unit tests verify:
- `resolve_owner` blocks cross-project read
- same-project read allowed
- `allowed_project_ids` grant access
- global write denied/allowed per flag
