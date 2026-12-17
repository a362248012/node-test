import { render, type RenderResult } from '@testing-library/react';
import App from '../App';
import type { DataSource, SessionContext } from '../data/contracts';
import { MockDataSource } from '../data/mock/mockDataSource';
import { MemoryStorage } from '../data/mock/store';
import { writeStoredSession } from '../session/sessionStorage';

export const BASE_DATE = '2026-03-01';

export function fixedNow(): Date {
  return new Date(2026, 2, 10, 9, 0, 0);
}

export function fixedNowIso(): string {
  return '2026-03-10T09:00:00';
}

export interface TestDataSourceOptions {
  storage?: MemoryStorage;
  failureStorage?: MemoryStorage;
  now?: () => Date;
  baseDate?: string;
}

export function createTestDataSource(options: TestDataSourceOptions = {}): MockDataSource {
  return new MockDataSource({
    storage: options.storage ?? new MemoryStorage(),
    failureStorage: options.failureStorage ?? new MemoryStorage(),
    now: options.now ?? fixedNow,
    baseDate: options.baseDate ?? BASE_DATE,
    latencyMs: 0,
  });
}

export function seedSession(session: SessionContext): void {
  writeStoredSession({ sessionId: session.sessionId, userId: session.userId, token: session.token });
}

export async function loginAs(dataSource: DataSource, userId: string): Promise<SessionContext> {
  return dataSource.auth.login(userId);
}

export function renderAppAt(path: string, dataSource: DataSource): RenderResult {
  window.location.hash = path.startsWith('#') ? path : `#${path}`;
  return render(<App dataSource={dataSource} />);
}

export async function renderAppAs(
  dataSource: DataSource,
  userId: string,
  path: string,
): Promise<{ ctx: SessionContext; utils: RenderResult }> {
  const ctx = await dataSource.auth.login(userId);
  seedSession(ctx);
  const utils = renderAppAt(path, dataSource);
  return { ctx, utils };
}
