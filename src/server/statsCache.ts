import { seoulToday, type StatsReport } from '../features/stats/model';
import type { Scope } from './analytics';

const fresh = 5 * 60_000;
const maxAge = 15 * 60_000;
const maxBytes = 16 * 1024 * 1024;

type Snapshot = { report: StatsReport; updatedAt: number };
type Entry = Snapshot & { bytes: number; retryAt: number };
type Identity = { viewerId: string; postId?: string };

// Per-process only. The API authenticates and verifies ownership before every read.
export function createStatsCache(load: (scope: Scope) => Promise<StatsReport>, now = Date.now) {
  const entries = new Map<string, Entry>();
  const pending = new Map<string, Promise<Snapshot>>();
  let bytes = 0;

  function remove(key: string) {
    bytes -= entries.get(key)?.bytes ?? 0;
    entries.delete(key);
  }

  return async function read(identity: Identity, scope: Scope): Promise<Snapshot> {
    const key = JSON.stringify([identity.viewerId, identity.postId, scope.username, scope.slug,
      scope.view, scope.days, scope.startDate, scope.endDate ?? seoulToday(now())]);
    const cached = entries.get(key);
    const age = cached ? now() - cached.updatedAt : Infinity;
    if (cached) {
      entries.delete(key);
      entries.set(key, cached);
      if (age < fresh || (age < maxAge && cached.retryAt > now())) return cached;
    }
    let request = pending.get(key);
    if (!request) {
      request = load(scope).then(report => {
        const item = { report, updatedAt: now(), retryAt: 0, bytes: Buffer.byteLength(JSON.stringify(report)) };
        remove(key);
        if (item.bytes <= maxBytes) {
          while (entries.size >= 500 || bytes + item.bytes > maxBytes) remove(entries.keys().next().value!);
          entries.set(key, item);
          bytes += item.bytes;
        }
        return item;
      }).finally(() => pending.delete(key));
      pending.set(key, request);
    }
    if (cached && age < maxAge) {
      void request.catch(() => { cached.retryAt = now() + 30_000; });
      return cached;
    }
    return request;
  };
}
