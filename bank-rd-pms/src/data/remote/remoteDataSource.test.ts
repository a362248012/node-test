import { describe, expect, it, vi } from 'vitest';
import { createDataSource, DataSourceConfigError } from '../index';
import { createRemoteDataSource } from './remoteDataSource';
import type { SessionContext } from '../contracts';

function fakeResponse(status: number, body: unknown) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as unknown as Response;
}

const dummyCtx = {
  sessionId: 'sess-x',
  userId: 'u-pm',
  displayName: '陈产品',
  roleCodes: ['product_manager'],
  roleNames: ['产品经理'],
  permissions: [],
  dataScope: 'project',
  home: '/workbench',
  demo: true,
  accessibleProjectIds: [],
  accessibleProjectSetIds: [],
} as SessionContext;

describe('远程数据源适配层', () => {
  it('登录保存 token，后续请求携带 Authorization 头，查询参数按数组重复传递', async () => {
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    const fetchImpl = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      calls.push({ url, ...(init ? { init } : {}) });
      if (url.endsWith('/auth/login')) {
        return fakeResponse(200, {
          token: 'remote-token-123',
          session: { ...dummyCtx, sessionId: 'sess-remote' },
        });
      }
      return fakeResponse(200, { items: [], total: 0, page: 1, pageSize: 10 });
    }) as unknown as typeof fetch;

    const ds = createRemoteDataSource({ baseUrl: 'http://api.test/base/', fetchImpl });
    const session = await ds.auth.login('u-pm');
    expect(session.sessionId).toBe('sess-remote');
    expect(session.token).toBe('remote-token-123');

    await ds.projects.list(dummyCtx, { page: 1, pageSize: 10, status: ['in_progress', 'paused'] });
    const loginCall = calls[0]!;
    expect(loginCall.url).toBe('http://api.test/base/auth/login');
    expect(loginCall.init?.method).toBe('POST');
    const listCall = calls[1]!;
    expect(listCall.url).toContain('/projects?');
    expect(listCall.url).toContain('page=1');
    expect(listCall.url).toContain('status=in_progress');
    expect(listCall.url).toContain('status=paused');
    expect((listCall.init?.headers as Record<string, string>).Authorization).toBe('Bearer remote-token-123');
    expect(listCall.url).not.toContain('remote-token-123');
  });

  it('错误码与 HTTP 状态映射一致', async () => {
    const cases: Array<[number, string]> = [
      [401, 'UNAUTHENTICATED'],
      [403, 'FORBIDDEN'],
      [404, 'NOT_FOUND'],
      [409, 'CONFLICT'],
      [422, 'VALIDATION_FAILED'],
      [503, 'SERVICE_UNAVAILABLE'],
    ];
    for (const [status, code] of cases) {
      const fetchImpl = vi.fn(async () =>
        fakeResponse(status, { error: { code, message: `错误 ${code}`, fieldErrors: status === 422 ? { title: '必填' } : undefined } }),
      ) as unknown as typeof fetch;
      const ds = createRemoteDataSource({ baseUrl: 'http://api.test', fetchImpl });
      await expect(ds.projects.list(dummyCtx, {})).rejects.toMatchObject({
        code,
        status,
        message: `错误 ${code}`,
      });
    }
  });

  it('网络异常、超时与非法响应统一为 SERVICE_UNAVAILABLE，不静默回退', async () => {
    const networkFetch = vi.fn(async () => {
      throw new TypeError('Failed to fetch');
    }) as unknown as typeof fetch;
    const ds = createRemoteDataSource({ baseUrl: 'http://api.test', fetchImpl: networkFetch });
    await expect(ds.projects.list(dummyCtx, {})).rejects.toMatchObject({ code: 'SERVICE_UNAVAILABLE' });
    expect(networkFetch).toHaveBeenCalledTimes(1);

    const invalidJsonFetch = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => {
        throw new Error('bad json');
      },
    })) as unknown as typeof fetch;
    const ds2 = createRemoteDataSource({ baseUrl: 'http://api.test', fetchImpl: invalidJsonFetch });
    await expect(ds2.projects.list(dummyCtx, {})).rejects.toMatchObject({ code: 'SERVICE_UNAVAILABLE' });

    // getSession 遇 401 返回 null，遇 503 明确抛出而不回退
    const unauthorizedFetch = vi.fn(async () => fakeResponse(401, { error: { code: 'UNAUTHENTICATED', message: '未登录' } })) as unknown as typeof fetch;
    const ds3 = createRemoteDataSource({ baseUrl: 'http://api.test', fetchImpl: unauthorizedFetch });
    expect(await ds3.auth.getSession({ sessionId: 's', userId: 'u-pm' })).toBeNull();

    const unavailableFetch = vi.fn(async () => fakeResponse(503, { error: { code: 'SERVICE_UNAVAILABLE', message: '不可用' } })) as unknown as typeof fetch;
    const ds4 = createRemoteDataSource({ baseUrl: 'http://api.test', fetchImpl: unavailableFetch });
    await expect(ds4.auth.getSession({ sessionId: 's', userId: 'u-pm' })).rejects.toMatchObject({
      code: 'SERVICE_UNAVAILABLE',
    });
  });

  it('createDataSource 按配置切换 mock/remote，非法配置直接报错', async () => {
    const mockDs = createDataSource({ dataSource: 'mock', mockLatencyMs: 0, demoDate: '2026-03-01' });
    expect(mockDs.mode).toBe('mock');

    const rejectingFetch = vi.fn(async () => {
      throw new TypeError('Failed to fetch');
    }) as unknown as typeof fetch;
    const remoteDs = createDataSource({
      dataSource: 'remote',
      apiBaseUrl: 'http://api.test',
      fetchImpl: rejectingFetch,
    });
    expect(remoteDs.mode).toBe('remote');
    await expect(remoteDs.projects.list(dummyCtx, {})).rejects.toMatchObject({ code: 'SERVICE_UNAVAILABLE' });
    expect(rejectingFetch).toHaveBeenCalledTimes(1);

    expect(() => createDataSource({ dataSource: 'invalid-mode' })).toThrow(DataSourceConfigError);
  });
});
