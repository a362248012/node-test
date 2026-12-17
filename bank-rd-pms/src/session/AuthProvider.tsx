import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type { DemoIdentity, SessionContext } from '../data/contracts';
import { useDataSource } from '../data/DataSourceContext';
import { ApiError, toSafeMessage } from '../data/errors';
import { clearStoredSession, readStoredSession, writeStoredSession } from './sessionStorage';

interface AuthContextValue {
  ctx: SessionContext | null;
  identities: DemoIdentity[];
  loading: boolean;
  bootstrapError: string | null;
  login: (userId: string) => Promise<SessionContext>;
  logout: () => Promise<void>;
  switchIdentity: (targetUserId: string) => Promise<SessionContext>;
  resetDemo: () => Promise<void>;
  retryBootstrap: () => void;
  refreshIdentities: () => Promise<void>;
  handleUnauthenticated: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const dataSource = useDataSource();
  const [ctx, setCtx] = useState<SessionContext | null>(null);
  const [identities, setIdentities] = useState<DemoIdentity[]>([]);
  const [loading, setLoading] = useState(true);
  const [bootstrapError, setBootstrapError] = useState<string | null>(null);
  const [bootNonce, setBootNonce] = useState(0);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setBootstrapError(null);
    const stored = readStoredSession();

    const identitiesPromise = dataSource.auth.listDemoIdentities().catch(() => []);
    const sessionPromise = stored
      ? dataSource.auth.getSession(stored).catch((error: unknown) => {
          if (error instanceof ApiError && error.code === 'UNAUTHENTICATED') return null;
          if (error instanceof ApiError && error.code === 'FORBIDDEN') return null;
          throw error;
        })
      : Promise.resolve(null);

    Promise.all([identitiesPromise, sessionPromise])
      .then(([ids, session]) => {
        if (!alive) return;
        setIdentities(ids);
        if (session) {
          setCtx(session);
          writeStoredSession({
            sessionId: session.sessionId,
            userId: session.userId,
            token: session.token,
          });
        } else {
          clearStoredSession();
          setCtx(null);
        }
        setLoading(false);
      })
      .catch((error: unknown) => {
        if (!alive) return;
        setBootstrapError(toSafeMessage(error));
        setLoading(false);
      });

    return () => {
      alive = false;
    };
  }, [dataSource, bootNonce]);

  const login = useCallback(
    async (userId: string) => {
      const session = await dataSource.auth.login(userId);
      writeStoredSession({
        sessionId: session.sessionId,
        userId: session.userId,
        token: session.token,
      });
      setCtx(session);
      return session;
    },
    [dataSource],
  );

  const logout = useCallback(async () => {
    if (ctx) await dataSource.auth.logout(ctx);
    clearStoredSession();
    setCtx(null);
  }, [ctx, dataSource]);

  const switchIdentity = useCallback(
    async (targetUserId: string) => {
      if (!ctx) throw new ApiError('UNAUTHENTICATED', '请先登录');
      const session = await dataSource.auth.switchIdentity(ctx, targetUserId);
      writeStoredSession({
        sessionId: session.sessionId,
        userId: session.userId,
        token: session.token,
      });
      setCtx(session);
      return session;
    },
    [ctx, dataSource],
  );

  const resetDemo = useCallback(async () => {
    if (ctx) await dataSource.demo.reset(ctx);
    clearStoredSession();
    setCtx(null);
  }, [ctx, dataSource]);

  const retryBootstrap = useCallback(() => setBootNonce((n) => n + 1), []);

  const refreshIdentities = useCallback(async () => {
    try {
      const ids = await dataSource.auth.listDemoIdentities();
      setIdentities(ids);
    } catch {
      // 保留既有身份列表；登录页会显示错误信息
    }
  }, [dataSource]);

  const handleUnauthenticated = useCallback(() => {
    clearStoredSession();
    setCtx(null);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      ctx,
      identities,
      loading,
      bootstrapError,
      login,
      logout,
      switchIdentity,
      resetDemo,
      retryBootstrap,
      refreshIdentities,
      handleUnauthenticated,
    }),
    [
      ctx,
      identities,
      loading,
      bootstrapError,
      login,
      logout,
      switchIdentity,
      resetDemo,
      retryBootstrap,
      refreshIdentities,
      handleUnauthenticated,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error('AuthProvider 未初始化');
  return value;
}
