import crypto from 'node:crypto';
import { isValidIdentifier } from './security.ts';

export type IsolatedMemoryScope = 'global' | 'project' | 'agent' | 'application' | 'session';

export interface ScopedMemoryRecord {
  id: string;
  scope: IsolatedMemoryScope;
  /** Required scope key: '*' for global, projectId/agentId/applicationId/sessionId otherwise. */
  scopeOwnerId: string;
  title: string;
  content: string;
  tags: string[];
  createdAt: string;
  updatedAt: string;
  createdBy: string;
}

export interface MemoryCallerContext {
  operatorId: string;
  projectId?: string;
  agentId?: string;
  applicationId?: string;
  sessionId?: string;
  /** Restricts project-scoped reads/writes when provided (e.g., for specialist agents). */
  allowedProjectIds?: readonly string[];
  allowGlobalWrite?: boolean;
}

export interface CreateScopedMemoryInput {
  scope: IsolatedMemoryScope;
  scopeOwnerId?: string;
  title: string;
  content: string;
  tags?: string[];
}

export interface MemoryRepository {
  listByScope(scope: IsolatedMemoryScope, scopeOwnerId: string): Promise<ScopedMemoryRecord[]>;
  getById(id: string): Promise<ScopedMemoryRecord | null>;
  insert(record: ScopedMemoryRecord): Promise<void>;
  delete(id: string): Promise<boolean>;
}

export class MemoryIsolationError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'MemoryIsolationError';
    this.status = status;
    this.code = code;
  }
}

const VALID_SCOPES = new Set<IsolatedMemoryScope>([
  'global',
  'project',
  'agent',
  'application',
  'session',
]);

export function isValidMemoryScope(value: unknown): value is IsolatedMemoryScope {
  return typeof value === 'string' && VALID_SCOPES.has(value as IsolatedMemoryScope);
}

/**
 * In-memory scoped repository for safe preview execution and unit testing.
 * Replace with a SQLite-backed implementation on the Fedora-native Tauri 2 host
 * without changing MemoryIsolationService or API route contracts.
 */
export class InMemoryScopedMemoryRepository implements MemoryRepository {
  private readonly records = new Map<string, ScopedMemoryRecord>();

  async listByScope(scope: IsolatedMemoryScope, scopeOwnerId: string): Promise<ScopedMemoryRecord[]> {
    const out: ScopedMemoryRecord[] = [];
    for (const record of this.records.values()) {
      if (record.scope === scope && record.scopeOwnerId === scopeOwnerId) {
        out.push({ ...record, tags: [...record.tags] });
      }
    }
    return out.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async getById(id: string): Promise<ScopedMemoryRecord | null> {
    const found = this.records.get(id);
    return found ? { ...found, tags: [...found.tags] } : null;
  }

  async insert(record: ScopedMemoryRecord): Promise<void> {
    this.records.set(record.id, { ...record, tags: [...record.tags] });
  }

  async delete(id: string): Promise<boolean> {
    return this.records.delete(id);
  }
}

/**
 * Enforces strict backend memory isolation across global, project, agent,
 * application (APK), and session scopes.
 */
export class MemoryIsolationService {
  constructor(private readonly repo: MemoryRepository) {}

  private resolveAuthorizedOwner(
    scope: IsolatedMemoryScope,
    requestedOwnerId: string | undefined,
    caller: MemoryCallerContext,
    mode: 'read' | 'write',
  ): string {
    if (scope === 'global') {
      if (mode === 'write' && caller.allowGlobalWrite === false) {
        throw new MemoryIsolationError(
          403,
          'MEMORY_SCOPE_DENIED',
          'Caller is not permitted to modify global memory.',
        );
      }
      return '*';
    }

    if (scope === 'project') {
      const target = requestedOwnerId ?? caller.projectId;
      if (!target || !isValidIdentifier(target)) {
        throw new MemoryIsolationError(400, 'INVALID_SCOPE_OWNER', 'A valid projectId is required for project memory.');
      }
      if (caller.projectId && caller.projectId !== target) {
        throw new MemoryIsolationError(
          403,
          'MEMORY_SCOPE_DENIED',
          'Cross-project memory access is blocked by backend isolation policy.',
        );
      }
      if (caller.allowedProjectIds && !caller.allowedProjectIds.includes(target)) {
        throw new MemoryIsolationError(
          403,
          'MEMORY_SCOPE_DENIED',
          'Caller does not have access to the requested project memory partition.',
        );
      }
      return target;
    }

    if (scope === 'agent') {
      const target = requestedOwnerId ?? caller.agentId;
      if (!target || !isValidIdentifier(target)) {
        throw new MemoryIsolationError(400, 'INVALID_SCOPE_OWNER', 'A valid agentId is required for agent memory.');
      }
      if (caller.agentId && caller.agentId !== target) {
        throw new MemoryIsolationError(
          403,
          'MEMORY_SCOPE_DENIED',
          'Cross-agent memory access is blocked by backend isolation policy.',
        );
      }
      return target;
    }

    if (scope === 'application') {
      const target = requestedOwnerId ?? caller.applicationId;
      if (!target || !isValidIdentifier(target)) {
        throw new MemoryIsolationError(
          400,
          'INVALID_SCOPE_OWNER',
          'A valid applicationId (APK artifact ID) is required for application memory.',
        );
      }
      if (caller.applicationId && caller.applicationId !== target) {
        throw new MemoryIsolationError(
          403,
          'MEMORY_SCOPE_DENIED',
          'Cross-application memory access is blocked by backend isolation policy.',
        );
      }
      return target;
    }

    // Session scope
    const target = requestedOwnerId ?? caller.sessionId;
    if (!target || !isValidIdentifier(target)) {
      throw new MemoryIsolationError(400, 'INVALID_SCOPE_OWNER', 'A valid sessionId is required for session memory.');
    }
    if (caller.sessionId && caller.sessionId !== target) {
      throw new MemoryIsolationError(
        403,
        'MEMORY_SCOPE_DENIED',
        'Cross-session memory access is blocked by backend isolation policy.',
      );
    }
    return target;
  }

  async list(
    scope: IsolatedMemoryScope,
    requestedOwnerId: string | undefined,
    caller: MemoryCallerContext,
  ): Promise<ScopedMemoryRecord[]> {
    const ownerId = this.resolveAuthorizedOwner(scope, requestedOwnerId, caller, 'read');
    return this.repo.listByScope(scope, ownerId);
  }

  async create(
    input: CreateScopedMemoryInput,
    caller: MemoryCallerContext,
    nowIso = new Date().toISOString(),
  ): Promise<ScopedMemoryRecord> {
    if (!isValidMemoryScope(input.scope)) {
      throw new MemoryIsolationError(400, 'INVALID_SCOPE', 'Unsupported memory scope.');
    }
    const title = typeof input.title === 'string' ? input.title.trim() : '';
    const content = typeof input.content === 'string' ? input.content.trim() : '';
    if (!title || title.length > 160) {
      throw new MemoryIsolationError(400, 'INVALID_REQUEST', 'Memory title must be 1–160 characters.');
    }
    if (!content || content.length > 8000) {
      throw new MemoryIsolationError(400, 'INVALID_REQUEST', 'Memory content must be 1–8,000 characters.');
    }

    const ownerId = this.resolveAuthorizedOwner(input.scope, input.scopeOwnerId, caller, 'write');
    const tags = Array.isArray(input.tags)
      ? input.tags
          .filter((t): t is string => typeof t === 'string')
          .map((t) => t.trim().slice(0, 40))
          .filter(Boolean)
          .slice(0, 12)
      : [];

    const record: ScopedMemoryRecord = {
      id: `mem-${crypto.randomUUID()}`,
      scope: input.scope,
      scopeOwnerId: ownerId,
      title,
      content,
      tags,
      createdAt: nowIso,
      updatedAt: nowIso,
      createdBy: caller.operatorId,
    };
    await this.repo.insert(record);
    return record;
  }

  async remove(id: string, caller: MemoryCallerContext): Promise<void> {
    if (!isValidIdentifier(id)) {
      throw new MemoryIsolationError(400, 'INVALID_REQUEST', 'Invalid memory entry ID.');
    }
    const existing = await this.repo.getById(id);
    if (!existing) {
      throw new MemoryIsolationError(404, 'NOT_FOUND', 'Memory entry not found.');
    }
    this.resolveAuthorizedOwner(existing.scope, existing.scopeOwnerId, caller, 'write');
    await this.repo.delete(id);
  }
}

/**
 * Target SQLite schema & safe backup/migration blueprint for future Fedora-native storage.
 * No live localStorage migration is executed automatically in browser preview.
 */
export const SQLITE_MIGRATION_BLUEPRINT = {
  targetVersion: 1,
  legacyBrowserStorageKey: 'phantom_workspace_v1',
  recommendedEngine: 'SQLite (WAL mode, per-project foreign keys, parameterized queries only)',
  tables: {
    global_memory: `CREATE TABLE IF NOT EXISTS global_memory (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  content TEXT NOT NULL,
  tags_json TEXT NOT NULL DEFAULT '[]',
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);`,
    project_memory: `CREATE TABLE IF NOT EXISTS project_memory (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  title TEXT NOT NULL,
  content TEXT NOT NULL,
  tags_json TEXT NOT NULL DEFAULT '[]',
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);`,
    agent_memory: `CREATE TABLE IF NOT EXISTS agent_memory (
  id TEXT PRIMARY KEY,
  agent_id TEXT NOT NULL,
  title TEXT NOT NULL,
  content TEXT NOT NULL,
  tags_json TEXT NOT NULL DEFAULT '[]',
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);`,
    application_memory: `CREATE TABLE IF NOT EXISTS application_memory (
  id TEXT PRIMARY KEY,
  application_id TEXT NOT NULL,
  sha256 TEXT,
  title TEXT NOT NULL,
  content TEXT NOT NULL,
  tags_json TEXT NOT NULL DEFAULT '[]',
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);`,
    session_memory: `CREATE TABLE IF NOT EXISTS session_memory (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL,
  title TEXT NOT NULL,
  content TEXT NOT NULL,
  tags_json TEXT NOT NULL DEFAULT '[]',
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT,
  updated_at TEXT NOT NULL
);`,
  },
  migrationSteps: [
    '1. Export an immutable timestamped JSON backup of localStorage key phantom_workspace_v1 with SHA-256 checksum.',
    '2. Validate backup schema and verify all project/agent/application foreign IDs.',
    '3. Run SQLite migrations inside a single transaction with WAL mode enabled.',
    '4. Verify row counts and per-scope isolation tests before switching runtime read path.',
    '5. Retain the original JSON backup until operator explicitly confirms rollback window complete.',
  ],
} as const;
