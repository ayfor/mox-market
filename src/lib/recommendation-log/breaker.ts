import "server-only";

// F5's daily breaker (C1.15 = A, S5.1d5): a count(*) of the rows created in
// the rolling last 24 hours, no counter table. At LOG_DAILY_CAP the write is
// skipped. The cutoff comes from the server clock as a parameter, so the
// session TimeZone cannot shift it (S5.1 Deviation 8). breaker_tripped is
// logged once per instance, not once per skipped write.
import type { RecommendationLogSink } from "./log";

/** The rolling window the cap counts over. */
export const BREAKER_WINDOW_MS = 24 * 60 * 60 * 1000;

/** The one query the breaker issues. */
export interface BreakerClient {
  readonly recommendationLog: {
    count(args: { where: { createdAt: { gte: Date } } }): PromiseLike<number>;
  };
}

/** Per-instance state: whether breaker_tripped was logged yet. */
export interface BreakerState {
  warned: boolean;
}

/** This instance's state (a module singleton, so one warning per instance). */
export const instanceBreakerState: BreakerState = { warned: false };

/**
 * True when a row may be written: fewer than `cap` rows since now − 24 h.
 * At the cap it logs breaker_tripped (once per `state`) and returns false.
 * Rejects when the count fails; the writer logs that.
 */
export async function breakerAllows(
  client: BreakerClient,
  {
    now,
    cap,
    log,
    state = instanceBreakerState,
  }: {
    now: Date;
    cap: number;
    log: RecommendationLogSink;
    state?: BreakerState;
  },
): Promise<boolean> {
  const since = new Date(now.getTime() - BREAKER_WINDOW_MS);
  const count = await client.recommendationLog.count({
    where: { createdAt: { gte: since } },
  });
  if (count < cap) return true;
  if (!state.warned) {
    state.warned = true;
    log("breaker_tripped");
  }
  return false;
}
