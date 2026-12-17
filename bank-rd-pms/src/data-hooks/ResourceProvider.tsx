import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useAuth } from '../session/AuthProvider';

interface ResourceContextValue {
  version: number;
  invalidateAll: () => void;
}

const ResourceContext = createContext<ResourceContextValue | null>(null);

export function ResourceProvider({ children }: { children: ReactNode }) {
  const { ctx } = useAuth();
  const [version, setVersion] = useState(0);
  const lastSession = useRef<string | null>(null);

  useEffect(() => {
    const sessionId = ctx?.sessionId ?? null;
    if (lastSession.current !== null && lastSession.current !== sessionId) {
      setVersion((v) => v + 1);
    }
    lastSession.current = sessionId;
  }, [ctx?.sessionId]);

  const invalidateAll = useCallback(() => setVersion((v) => v + 1), []);
  const value = useMemo(() => ({ version, invalidateAll }), [version, invalidateAll]);

  return <ResourceContext.Provider value={value}>{children}</ResourceContext.Provider>;
}

export function useResources(): ResourceContextValue {
  const value = useContext(ResourceContext);
  if (!value) throw new Error('ResourceProvider 未初始化');
  return value;
}
