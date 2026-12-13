// F5's abuse guard (S5.2d7; C1.15 = A, C1-E.3; S5.2 Deviation 8): five
// disagrees per anonymous session per rolling hour, in memory, per serverless
// instance and best-effort: a cold start or another instance starts empty. Each spent token is held for exactly windowMs and then
// returned, so a sixth disagree inside an hour is refused (AC-4). At most
// maxKeys sessions are held; the least recently used is evicted first (a
// Map's insertion order, refreshed on every take and refund). Pure: the clock
// is injected.
import {
  DISAGREE_BUCKET_MAX_KEYS,
  DISAGREE_COOKIELESS_LIMIT,
  DISAGREE_COOKIELESS_WINDOW_MS,
  DISAGREE_HOURLY_LIMIT,
} from "@/lib/ops/limits";

export const DISAGREE_WINDOW_MS = 60 * 60 * 1000;

export interface DisagreeBucket {
  /** Spends one token for `key`; false when `limit` are already held this window. */
  take(key: string): boolean;
  /** Returns `key`'s newest token (a write that turned out not to happen). */
  refund(key: string): void;
  /** Tokens `key` holds now. */
  spent(key: string): number;
  /** True when `key` holds `limit` tokens now (a take would be refused). */
  full(key: string): boolean;
  /** Keys held. */
  size(): number;
}

export interface DisagreeBucketOptions {
  readonly limit?: number;
  readonly windowMs?: number;
  readonly maxKeys?: number;
  readonly now?: () => number;
}

export function createDisagreeBucket({
  limit = DISAGREE_HOURLY_LIMIT,
  windowMs = DISAGREE_WINDOW_MS,
  maxKeys = DISAGREE_BUCKET_MAX_KEYS,
  now = Date.now,
}: DisagreeBucketOptions = {}): DisagreeBucket {
  const spends = new Map<string, number[]>();

  /** `key`'s live spend times, with the key moved to most recently used. */
  const live = (key: string, at: number): number[] => {
    const times = (spends.get(key) ?? []).filter((t) => at - t <= windowMs);
    spends.delete(key);
    return times;
  };
  const keep = (key: string, times: number[]) => {
    if (times.length === 0) return;
    while (spends.size >= maxKeys) {
      const oldest = spends.keys().next().value;
      if (oldest === undefined) break;
      spends.delete(oldest);
    }
    spends.set(key, times);
  };

  return {
    take(key) {
      const at = now();
      const times = live(key, at);
      if (times.length >= limit) {
        keep(key, times);
        return false;
      }
      times.push(at);
      keep(key, times);
      return true;
    },
    refund(key) {
      const times = live(key, now());
      times.pop();
      keep(key, times);
    },
    spent(key) {
      const at = now();
      return (spends.get(key) ?? []).filter((t) => at - t <= windowMs).length;
    },
    full(key) {
      return this.spent(key) >= limit;
    },
    size: () => spends.size,
  };
}

/** This instance's bucket (a module singleton; S5.2d7). */
export const instanceDisagreeBucket: DisagreeBucket = createDisagreeBucket();

/**
 * This instance's unknown-id budget (PR #34 review, S52-ABUSE-2): one token
 * per lookup that found no row, DISAGREE_HOURLY_LIMIT per session per rolling
 * hour. A full session's requests skip the lookup and the warning. Kept apart
 * from the disagree bucket, so F5's order (unknown id before the bucket, no
 * token spent) holds for every session that has not been guessing ids.
 */
export const instanceDisagreeMissBucket: DisagreeBucket =
  createDisagreeBucket();

/** The cookieless budget's one key: the whole instance shares it. */
export const COOKIELESS_KEY = "cookieless";

/**
 * This instance's budget for disagrees that arrive without a valid mm_session
 * cookie (PR #34 security review, finding 2): DISAGREE_COOKIELESS_LIMIT per
 * rolling DISAGREE_COOKIELESS_WINDOW_MS, one shared key, so a cookieless
 * flood cannot mint unbounded session keys or lookups on this instance.
 * Per instance and reset on a cold start, like every bucket here.
 */
export const instanceCookielessBudget: DisagreeBucket = createDisagreeBucket({
  limit: DISAGREE_COOKIELESS_LIMIT,
  windowMs: DISAGREE_COOKIELESS_WINDOW_MS,
  maxKeys: 1,
});
