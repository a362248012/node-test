import type { DataSource } from './contracts';
import { createMockDataSource, type MockDataSourceOptions } from './mock/mockDataSource';
import { createRemoteDataSource } from './remote/remoteDataSource';

export class DataSourceConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DataSourceConfigError';
  }
}

export interface CreateDataSourceOptions {
  dataSource?: string;
  apiBaseUrl?: string;
  mockLatencyMs?: number;
  demoDate?: string;
  storage?: MockDataSourceOptions['storage'];
  failureStorage?: MockDataSourceOptions['failureStorage'];
  now?: () => Date;
  fetchImpl?: typeof fetch;
}

function readEnv(key: 'VITE_DATA_SOURCE' | 'VITE_API_BASE_URL' | 'VITE_MOCK_LATENCY_MS' | 'VITE_DEMO_DATE'): string | undefined {
  try {
    return import.meta.env?.[key];
  } catch {
    return undefined;
  }
}

export function createDataSource(options: CreateDataSourceOptions = {}): DataSource {
  const rawMode = options.dataSource ?? readEnv('VITE_DATA_SOURCE') ?? 'mock';
  const mode = rawMode.trim() || 'mock';
  if (mode === 'mock') {
    const rawLatency = options.mockLatencyMs ?? Number(readEnv('VITE_MOCK_LATENCY_MS') ?? '200');
    return createMockDataSource({
      storage: options.storage,
      failureStorage: options.failureStorage,
      now: options.now,
      baseDate: options.demoDate ?? (readEnv('VITE_DEMO_DATE')?.trim() || undefined),
      latencyMs: Number.isFinite(rawLatency) && rawLatency >= 0 ? Math.min(rawLatency, 1000) : 200,
    });
  }
  if (mode === 'remote') {
    return createRemoteDataSource({
      baseUrl: options.apiBaseUrl ?? readEnv('VITE_API_BASE_URL') ?? '',
      fetchImpl: options.fetchImpl,
    });
  }
  throw new DataSourceConfigError(
    `数据源配置无效：VITE_DATA_SOURCE=${rawMode}。只允许 mock 或 remote，系统不会静默回退到演示数据。`,
  );
}

export function describeDataSourceConfig(): { mode: string; envSource: string } {
  const envSource = readEnv('VITE_DATA_SOURCE')?.trim() || 'mock（默认）';
  return { mode: envSource === 'remote' ? 'remote' : 'mock', envSource };
}
