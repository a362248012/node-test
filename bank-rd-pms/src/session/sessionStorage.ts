import type { SessionRef } from '../data/contracts';

/** 会话存储仅保存 sessionId、userId，以及远程模式所需的 token；不保存权限或敏感数据。 */
export const SESSION_STORAGE_KEY = 'bank-rd-pms.session.v1';

export function readStoredSession(): SessionRef | null {
  try {
    if (typeof window === 'undefined') return null;
    const raw = window.localStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SessionRef>;
    if (typeof parsed.sessionId !== 'string' || typeof parsed.userId !== 'string') return null;
    return {
      sessionId: parsed.sessionId,
      userId: parsed.userId,
      ...(typeof parsed.token === 'string' && parsed.token ? { token: parsed.token } : {}),
    };
  } catch {
    return null;
  }
}

export function writeStoredSession(ref: SessionRef): void {
  try {
    if (typeof window === 'undefined') return;
    const payload: SessionRef = {
      sessionId: ref.sessionId,
      userId: ref.userId,
      ...(ref.token ? { token: ref.token } : {}),
    };
    window.localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // 存储不可用时仍在内存会话中工作
  }
}

export function clearStoredSession(): void {
  try {
    if (typeof window === 'undefined') return;
    window.localStorage.removeItem(SESSION_STORAGE_KEY);
  } catch {
    // ignore
  }
}
