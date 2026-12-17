import { useCallback, useEffect, useRef, useState } from 'react';
import type { ApiError } from '../data/errors';
import { toApiError } from '../data/errors';
import { useAuth } from '../session/AuthProvider';
import { useResources } from './ResourceProvider';

export interface ResourceState<T> {
  data: T | undefined;
  loading: boolean;
  error: ApiError | null;
  reload: () => void;
}

/**
 * 统一资源读取 hook：按依赖、数据版本与会话隔离；切换身份或写操作后自动重取。
 * 旧会话的请求结果会被丢弃，避免上一身份数据残留。
 */
export function useResource<T>(loader: () => Promise<T>, deps: unknown[]): ResourceState<T> {
  const { ctx, handleUnauthenticated } = useAuth();
  const { version } = useResources();
  const [nonce, setNonce] = useState(0);
  const [state, setState] = useState<{ data: T | undefined; loading: boolean; error: ApiError | null }>({
    data: undefined,
    loading: true,
    error: null,
  });
  const loaderRef = useRef(loader);
  loaderRef.current = loader;
  const depKey = JSON.stringify(deps) ?? '';
  const sessionId = ctx?.sessionId ?? 'anon';

  useEffect(() => {
    let alive = true;
    if (!ctx) {
      setState({ data: undefined, loading: false, error: null });
      return () => {
        alive = false;
      };
    }
    setState((prev) => ({ data: prev.data, loading: true, error: null }));
    Promise.resolve()
      .then(() => loaderRef.current())
      .then((data) => {
        if (alive) setState({ data, loading: false, error: null });
      })
      .catch((error: unknown) => {
        if (!alive) return;
        const apiError = toApiError(error);
        if (apiError.code === 'UNAUTHENTICATED') handleUnauthenticated();
        setState((prev) => ({ data: prev.data, loading: false, error: apiError }));
      });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [depKey, version, nonce, sessionId]);

  const reload = useCallback(() => setNonce((n) => n + 1), []);

  return { ...state, reload };
}
