import { createSeedDb, SCHEMA_VERSION, SEED_VERSION } from '../seed';
import type { AuditEvent, MockDb } from '../../domain/types';

export const STORAGE_KEY = 'bank-rd-pms.mock.v1';
export const FAILURE_STORAGE_KEY = 'bank-rd-pms.mockFail';

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export class MemoryStorage implements StorageLike {
  private map = new Map<string, string>();

  getItem(key: string): string | null {
    return this.map.has(key) ? (this.map.get(key) as string) : null;
  }

  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }

  removeItem(key: string): void {
    this.map.delete(key);
  }

  clear(): void {
    this.map.clear();
  }
}

export function deepClone<T>(value: T): T {
  if (typeof structuredClone === 'function') return structuredClone(value);
  return JSON.parse(JSON.stringify(value)) as T;
}

export function localDateString(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function localIsoString(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${localDateString(date)}T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

export function nextIdFrom(prefix: string, existingIds: string[], width = 3): string {
  let max = 0;
  const pattern = new RegExp(`^${prefix}-(\\d+)$`);
  for (const id of existingIds) {
    const match = pattern.exec(id);
    if (match) {
      const value = Number(match[1]);
      if (Number.isFinite(value) && value > max) max = value;
    }
  }
  return `${prefix}-${String(max + 1).padStart(width, '0')}`;
}

export function nextAuditId(db: MockDb): string {
  return nextIdFrom('AUD', db.auditEvents.map((e) => e.id), 4);
}

export function appendAuditToDb(db: MockDb, event: Omit<AuditEvent, 'id'>): AuditEvent {
  const full: AuditEvent = { ...event, id: nextAuditId(db) };
  db.auditEvents.push(full);
  return full;
}

export interface MockStoreOptions {
  storage?: StorageLike;
  now?: () => Date;
  baseDate?: string;
}

export class MockStore {
  readonly now: () => Date;
  storage: StorageLike;
  db: MockDb;
  reinitialized = false;

  constructor(options: MockStoreOptions = {}) {
    this.storage = options.storage ?? MemoryStorageFactory.create();
    this.now = options.now ?? (() => new Date());
    const rawBefore = this.storage.getItem(STORAGE_KEY);
    const stored = rawBefore ? this.loadFromStorage() : null;
    if (stored) {
      this.db = stored;
    } else {
      const baseDate = options.baseDate ?? localDateString(this.now());
      this.db = createSeedDb(baseDate);
      this.persist();
      this.reinitialized = rawBefore !== null;
    }
  }

  private loadFromStorage(): MockDb | null {
    const raw = this.storage.getItem(STORAGE_KEY);
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw) as Partial<MockDb>;
      if (!parsed || typeof parsed !== 'object' || !parsed.meta || !Array.isArray(parsed.users)) {
        return null;
      }
      if (parsed.meta.schemaVersion !== SCHEMA_VERSION || parsed.meta.seedVersion !== SEED_VERSION) {
        return null;
      }
      const required: Array<keyof MockDb> = [
        'users',
        'roles',
        'sodRules',
        'orgs',
        'projectSets',
        'projects',
        'projectMembers',
        'requirements',
        'plans',
        'tasks',
        'defects',
        'testCases',
        'testExecutions',
        'releases',
        'approvalTasks',
        'auditEvents',
        'auditExports',
        'sessions',
      ];
      for (const key of required) {
        if (!Array.isArray(parsed[key])) return null;
      }
      return parsed as MockDb;
    } catch {
      return null;
    }
  }

  persist(): void {
    try {
      this.storage.setItem(STORAGE_KEY, JSON.stringify(this.db));
    } catch {
      // 存储不可用时仍保留内存数据；演示环境降级为单页会话内有效。
    }
  }

  transact<T>(fn: (db: MockDb) => T): T {
    const draft = deepClone(this.db);
    const result = fn(draft);
    this.db = draft;
    this.persist();
    return result;
  }

  appendAudit(event: Omit<AuditEvent, 'id'>): AuditEvent {
    const full = appendAuditToDb(this.db, event);
    this.persist();
    return full;
  }

  reset(actor?: { id: string; name: string; role: string }): void {
    const baseDate = this.db.meta.baseDate;
    const db = createSeedDb(baseDate);
    db.sessions = [];
    db.meta.lastResetAt = localIsoString(this.now());
    if (actor) {
      db.meta.lastResetActor = actor.id;
      const roleName = actor.role || '—';
      appendAuditToDb(db, {
        at: localIsoString(this.now()),
        actorId: actor.id,
        actorName: actor.name,
        actorRole: roleName,
        action: 'demo.reset',
        objectType: 'demo',
        objectId: 'seed',
        objectLabel: '演示数据',
        result: 'success',
        summary: `重置演示数据（执行前身份：${actor.name}）`,
      });
    }
    this.db = db;
    this.persist();
  }
}

export const MemoryStorageFactory = {
  create(): StorageLike {
    return new MemoryStorage();
  },
};

export function getDefaultStorage(): StorageLike {
  try {
    if (typeof window !== 'undefined' && window.localStorage) return window.localStorage;
  } catch {
    // fall through
  }
  return new MemoryStorage();
}

export function getDefaultSessionStorage(): StorageLike {
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) return window.sessionStorage;
  } catch {
    // fall through
  }
  return new MemoryStorage();
}
