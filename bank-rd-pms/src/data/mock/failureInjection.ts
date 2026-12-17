import type { MockFailureTarget } from '../contracts';
import { FAILURE_STORAGE_KEY, getDefaultSessionStorage, type StorageLike } from './store';

export class FailureInjector {
  private counts = new Map<string, number>();
  private storage: StorageLike;

  constructor(storage?: StorageLike) {
    this.storage = storage ?? getDefaultSessionStorage();
    this.load();
  }

  private load(): void {
    try {
      const raw = this.storage.getItem(FAILURE_STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as Record<string, number>;
      if (parsed && typeof parsed === 'object') {
        for (const [key, value] of Object.entries(parsed)) {
          if (typeof value === 'number' && value > 0) this.counts.set(key, Math.floor(value));
        }
      }
    } catch {
      // 忽略损坏的故障注入配置
    }
  }

  private persist(): void {
    try {
      const obj: Record<string, number> = {};
      for (const [key, value] of this.counts.entries()) {
        if (value > 0) obj[key] = value;
      }
      if (Object.keys(obj).length === 0) this.storage.removeItem(FAILURE_STORAGE_KEY);
      else this.storage.setItem(FAILURE_STORAGE_KEY, JSON.stringify(obj));
    } catch {
      // 忽略存储失败
    }
  }

  inject(target: MockFailureTarget | string): void {
    const key = target === 'random' ? 'random' : target;
    this.counts.set(key, (this.counts.get(key) ?? 0) + 1);
    this.persist();
  }

  /** 消费一次故障注入；返回 true 表示本次调用应失败。 */
  consume(target: string, aliases: string[] = []): boolean {
    const candidates = [target, ...aliases, 'random'];
    for (const candidate of candidates) {
      const current = this.counts.get(candidate) ?? 0;
      if (current > 0) {
        if (current === 1) this.counts.delete(candidate);
        else this.counts.set(candidate, current - 1);
        this.persist();
        return true;
      }
    }
    return false;
  }

  clear(): void {
    this.counts.clear();
    this.persist();
  }
}
