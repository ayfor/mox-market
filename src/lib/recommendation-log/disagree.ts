import "server-only";

// F5 W2's server half (S5.2d3 to S5.2d9; AC-1 to AC-5, AC-8; C1.15 = A,
// C1.62). One bounded, fail-soft chain on logPrisma: look the row up, spend a
// token from the session's bucket, then one transaction behind an advisory
// lock that checks DISAGREE_DAILY_CAP and flips the row with one updateMany.
//   ok            the row was flipped now
//   already       the row was disagreed before, or a concurrent repeat won;
//                 nothing written, no token spent (AC-3)
//   rate_limited  the bucket refused; nothing written (AC-4)
//   not_found     no such row; disagree_not_found warned, no token, one miss
//                 from the session's miss budget; once that is spent, no
//                 lookup and no warning (PR #34 review, S52-ABUSE-2)
//   malformed     the request failed its shape check; no query, no log line
//   capped        the breaker said no; nothing written (Deviation 2). The
//                 token is kept, and the instance answers capped with no
//                 query for DISAGREE_BREAKER_TRIP_MS (PR #34 security
//                 review, finding 1)
//   failed        the chain rejected; disagree_failed
//   timeout       the budget passed first; disagree_timeout, and the same
//                 pending chain goes to detach (after()) with a catch, never
//                 re-issued (Deviation 4)
// toDisagreeResult is the one serializer: { status } only, never the reason
// (AC-5). No log line carries a row id, a reason or a session key. The
// session key is only the bucket's map key; it never reaches a column.
// A request that arrived without a valid mm_session cookie (freshSession)
// first spends from the instance's cookieless budget; past it the answer is
// rate_limited with no query and nothing stored (security review, finding 2).
// Every limit here but DISAGREE_DAILY_CAP is per serverless instance and
// resets on a cold start; only the daily cap, counted in the database, is
// global.
import {
  DISAGREE_BREAKER_TRIP_MS,
  DISAGREE_COOKIELESS_WINDOW_MS,
  DISAGREE_DAILY_CAP,
  DISAGREE_WRITE_BUDGET_MS,
} from "@/lib/ops/limits";
import { after } from "next/server";
import { BREAKER_WINDOW_MS, type BreakerState } from "./breaker";
import {
  COOKIELESS_KEY,
  instanceCookielessBudget,
  instanceDisagreeBucket,
  instanceDisagreeMissBucket,
  type DisagreeBucket,
} from "./disagree-bucket";
import { consoleSink, type RecommendationLogSink } from "./log";
import { sanitizeReason } from "./sanitize-reason";
import type { DisagreeResult } from "./types";
import type { Detach } from "./write";

/** S5.1's row id: a cuid2 of 24 lower-case characters (S5.2d4). */
export const ROW_ID_SHAPE = /^[a-z][a-z0-9]{23}$/;

/** Serialises the breaker's count and the update across instances ("S5.2"). */
export const DISAGREE_LOCK_KEY = 5200001;

/** The columns the update sets. Typed loosely so the reason column is named only in the call. */
export interface DisagreeUpdateData {
  readonly disagreed: true;
  readonly disagreedAt: Date;
  readonly [column: string]: unknown;
}

/** The queries the transaction issues. */
export interface DisagreeTx {
  readonly recommendationLog: {
    count(args: { where: { disagreedAt: { gte: Date } } }): PromiseLike<number>;
    updateMany(args: {
      where: { id: string; disagreed: false };
      data: DisagreeUpdateData;
    }): PromiseLike<{ count: number }>;
  };
  $executeRaw(
    query: TemplateStringsArray,
    ...values: unknown[]
  ): PromiseLike<number>;
}

/** logPrisma as the disagree path uses it. */
export interface DisagreeClient {
  readonly recommendationLog: {
    findUnique(args: {
      where: { id: string };
      select: { disagreed: true };
    }): PromiseLike<{ disagreed: boolean } | null>;
  };
  $transaction<T>(fn: (tx: DisagreeTx) => Promise<T>): Promise<T>;
}

export type DisagreeClientGetter = () => Promise<DisagreeClient>;

/** logPrisma, imported lazily, so importing this module reads no env. */
export const defaultDisagreeClient: DisagreeClientGetter = () =>
  import("@/lib/prisma").then((m) => m.logPrisma as unknown as DisagreeClient);

export type DisagreeOutcome = {
  readonly status:
    | "ok"
    | "already"
    | "rate_limited"
    | "not_found"
    | "malformed"
    | "capped"
    | "failed"
    | "timeout";
};

export interface DisagreeDeps {
  /** The anonymous session's key: the bucket's map key, nothing else. */
  readonly sessionKey: string;
  readonly client?: DisagreeClientGetter;
  readonly bucket?: DisagreeBucket;
  /** Unknown-id lookups per session (S52-ABUSE-2). */
  readonly missBucket?: DisagreeBucket;
  readonly now?: () => Date;
  readonly log?: RecommendationLogSink;
  readonly budgetMs?: number;
  readonly cap?: number;
  readonly detach?: Detach;
  readonly breakerState?: DisagreeBreakerState;
  /** True when the request carried no valid mm_session cookie (the route issued one). */
  readonly freshSession?: boolean;
  /** The instance's cookieless budget (security review, finding 2). */
  readonly cookielessBudget?: DisagreeBucket;
  readonly cookielessState?: CookielessState;
  /** How long a tripped breaker skips every query (finding 1). */
  readonly tripMs?: number;
}

/** The disagree breaker's per-instance state: one warning, and the trip. */
export interface DisagreeBreakerState extends BreakerState {
  /** Epoch ms until which every disagree answers capped with no query. */
  trippedUntil: number;
}

/** This instance's disagree breaker state (one warning per instance). */
export const instanceDisagreeBreakerState: DisagreeBreakerState = {
  warned: false,
  trippedUntil: 0,
};

/** When disagree_cookieless_limited was last logged (once per window at most). */
export interface CookielessState {
  warnedAt: number;
}

export const instanceCookielessState: CookielessState = {
  warnedAt: Number.NEGATIVE_INFINITY,
};

/**
 * The one serializer (AC-5): ok, already, capped and timeout answer ok;
 * not_found, malformed and failed answer not_found. Nothing else rides along.
 */
export function toDisagreeResult(outcome: DisagreeOutcome): DisagreeResult {
  switch (outcome.status) {
    case "rate_limited":
      return { status: "rate_limited" };
    case "not_found":
    case "malformed":
    case "failed":
      return { status: "not_found" };
    default:
      return { status: "ok" };
  }
}

/** The request's row id and raw reason, or null when the id fails its shape. */
export function parseDisagreeRequest(
  request: unknown,
): { rowId: string; reason: string } | null {
  if (request === null || typeof request !== "object") return null;
  const { rowId, reason } = request as Record<string, unknown>;
  if (typeof rowId !== "string" || !ROW_ID_SHAPE.test(rowId)) return null;
  // A reason that is not a string is the flag alone.
  return { rowId, reason: typeof reason === "string" ? reason : "" };
}

/**
 * True when a disagree may be written: fewer than `cap` rows disagreed since
 * now − 24 h. At the cap it warns disagree_breaker_tripped once per `state`.
 */
export async function disagreeBreakerAllows(
  tx: Pick<DisagreeTx, "recommendationLog">,
  {
    now,
    cap = DISAGREE_DAILY_CAP,
    log,
    state = instanceDisagreeBreakerState,
  }: {
    now: Date;
    cap?: number;
    log: RecommendationLogSink;
    state?: BreakerState;
  },
): Promise<boolean> {
  const since = new Date(now.getTime() - BREAKER_WINDOW_MS);
  const count = await tx.recommendationLog.count({
    where: { disagreedAt: { gte: since } },
  });
  if (count < cap) return true;
  if (!state.warned) {
    state.warned = true;
    log("disagree_breaker_tripped");
  }
  return false;
}

const TIMED_OUT = Symbol("timed out");

/** Runs one disagree, bounded by `budgetMs`. Never rejects. */
export async function runDisagree(
  request: unknown,
  {
    sessionKey,
    client = defaultDisagreeClient,
    bucket = instanceDisagreeBucket,
    missBucket = instanceDisagreeMissBucket,
    now = () => new Date(),
    log = consoleSink,
    budgetMs = DISAGREE_WRITE_BUDGET_MS,
    cap = DISAGREE_DAILY_CAP,
    detach = after,
    breakerState = instanceDisagreeBreakerState,
    freshSession = false,
    cookielessBudget = instanceCookielessBudget,
    cookielessState = instanceCookielessState,
    tripMs = DISAGREE_BREAKER_TRIP_MS,
  }: DisagreeDeps,
): Promise<DisagreeOutcome> {
  let parsed: { rowId: string; reason: string | null };
  try {
    const shaped = parseDisagreeRequest(request);
    if (shaped === null) return { status: "malformed" };
    parsed = { rowId: shaped.rowId, reason: sanitizeReason(shaped.reason) };
  } catch {
    return { status: "malformed" };
  }
  const { rowId: id, reason } = parsed;
  const startedAt = now();
  const at = startedAt.getTime();
  // No valid cookie: the instance's cookieless budget, before any query and
  // before any per-session entry is stored (finding 2).
  if (freshSession && !cookielessBudget.take(COOKIELESS_KEY)) {
    if (at - cookielessState.warnedAt >= DISAGREE_COOKIELESS_WINDOW_MS) {
      cookielessState.warnedAt = at;
      log("disagree_cookieless_limited");
    }
    return { status: "rate_limited" };
  }
  // The daily cap was found reached a moment ago: no query at all (finding 1).
  if (breakerState.trippedUntil > at) return { status: "capped" };
  // A session that has spent its misses gets no lookup (and no log line).
  if (missBucket.full(sessionKey)) return { status: "not_found" };

  const chain: Promise<DisagreeOutcome> = (async () => {
    const db = await client();
    const row = await db.recommendationLog.findUnique({
      where: { id },
      select: { disagreed: true },
    });
    if (row === null) {
      // A cookieless key never comes back, so it is not stored (finding 2);
      // the cookieless budget bounds those lookups instead.
      if (!freshSession) missBucket.take(sessionKey);
      log("disagree_not_found");
      return { status: "not_found" };
    }
    if (row.disagreed) return { status: "already" };
    if (!bucket.take(sessionKey)) return { status: "rate_limited" };
    let outcome: DisagreeOutcome;
    try {
      outcome = await db.$transaction(async (tx): Promise<DisagreeOutcome> => {
        // The literal is DISAGREE_LOCK_KEY; the lock ends with the transaction.
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(5200001)`;
        const allowed = await disagreeBreakerAllows(tx, {
          now: startedAt,
          cap,
          log,
          state: breakerState,
        });
        if (!allowed) return { status: "capped" };
        const { count } = await tx.recommendationLog.updateMany({
          where: { id, disagreed: false },
          data: {
            disagreed: true,
            disagreedAt: startedAt,
            disagreeReason: reason,
          },
        });
        return count === 1 ? { status: "ok" } : { status: "already" };
      });
    } catch (error) {
      bucket.refund(sessionKey);
      throw error;
    }
    // A concurrent repeat won: nothing written, the token goes back. At the
    // cap the token is kept and the instance trips (finding 1), so a looping
    // client meets its hourly limit and, before that, no transaction.
    if (outcome.status === "already") bucket.refund(sessionKey);
    if (outcome.status === "capped") {
      breakerState.trippedUntil = Math.max(
        breakerState.trippedUntil,
        at + tripMs,
      );
    }
    return outcome;
  })();

  let timer: ReturnType<typeof setTimeout> | undefined;
  const budget = new Promise<typeof TIMED_OUT>((resolve) => {
    timer = setTimeout(() => resolve(TIMED_OUT), budgetMs);
  });
  let settled: DisagreeOutcome | typeof TIMED_OUT;
  try {
    settled = await Promise.race([chain, budget]);
  } catch (error) {
    log("disagree_failed", error);
    return { status: "failed" };
  } finally {
    clearTimeout(timer);
  }
  if (settled !== TIMED_OUT) return settled;

  // Indeterminate: the update may still commit (F5 Decisions baked in).
  log("disagree_timeout");
  const detached = chain.then(
    () => undefined,
    (error: unknown) => log("disagree_detached_failed", error),
  );
  try {
    detach(detached);
  } catch (error) {
    // after() outside a request scope throws; the chain still settles.
    log("disagree_detached_failed", error);
  }
  return { status: "timeout" };
}

/** Disagrees with one logged recommendation; resolves { status } only. */
export async function disagreeWith(
  request: unknown,
  deps: DisagreeDeps,
): Promise<DisagreeResult> {
  return toDisagreeResult(await runDisagree(request, deps));
}
