import { createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { hasPermission } from '../domain/permissions';
import { useAuth } from '../session/AuthProvider';

export function usePermission(code: string): { allowed: boolean; reason: string } {
  const { ctx } = useAuth();
  const allowed = hasPermission(ctx, code);
  return { allowed, reason: allowed ? '' : '当前身份没有执行该操作的权限' };
}

interface UnsavedContextValue {
  dirtyCount: number;
  setDirty: (id: string, dirty: boolean) => void;
}

const UnsavedContext = createContext<UnsavedContextValue | null>(null);

export function UnsavedChangesProvider({ children }: { children: ReactNode }) {
  const dirtyMap = useRef<Set<string>>(new Set());
  const [dirtyCount, setDirtyCount] = useState(0);

  const setDirty = useCallback((id: string, dirty: boolean) => {
    if (dirty) dirtyMap.current.add(id);
    else dirtyMap.current.delete(id);
    setDirtyCount(dirtyMap.current.size);
  }, []);

  const value = useMemo(() => ({ dirtyCount, setDirty }), [dirtyCount, setDirty]);
  return <UnsavedContext.Provider value={value}>{children}</UnsavedContext.Provider>;
}

export function useUnsavedRegistration(dirty: boolean): void {
  const context = useContext(UnsavedContext);
  const id = useId();
  useEffect(() => {
    if (!context) return;
    context.setDirty(id, dirty);
    return () => context.setDirty(id, false);
  }, [context, dirty, id]);
}

export function useAnyUnsavedChanges(): boolean {
  const context = useContext(UnsavedContext);
  return (context?.dirtyCount ?? 0) > 0;
}
