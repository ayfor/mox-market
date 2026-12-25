import "server-only";

// F5's bounded, fail-soft log write (S5.1d4, S5.1d5; C1.62, C1.65 = A,
// C1.66). One chain, the breaker's count and then the insert, raced to one
// LOG_WRITE_BUDGET_MS budget (S5.1 Deviation 4). The count and the insert
// run in one transaction behind a transaction-scoped advisory lock, so
// concurrent writes on any number of instances never overshoot the cap
// (PR #28 review, S51-UNHAPPY-2); query_timeout bounds the lock wait.
//   ok       the row id, inside the budget
//   capped   the breaker said no; nothing written
//   failed   the chain rejected (missing table, refused, TLS); write_failed
//   timeout  the budget passed first; write_timeout, and the same pending
//            chain is handed to detach (after() by default) with a catch, so
//            it may still commit but is never re-issued
// Never throws, and never waits longer than the budget.
import type { Prisma } from "@/generated/prisma/client";
import { LOG_DAILY_CAP, LOG_WRITE_BUDGET_MS } from "@/lib/ops/limits";
import { after } from "next/server";
import {
  breakerAllows,
  instanceBreakerState,
  type BreakerClient,
  type BreakerState,
} from "./breaker";
import { consoleSink, type RecommendationLogSink } from "./log";
import type { LogRow } from "./types";

type NoneLeft<T extends never> = T;

/**
 * Compile-time only (S0.7 critique TS-1). The structural fit below catches a
 * missing, renamed or retyped column, but TypeScript allows extra properties
 * on a non-literal value, so a column dropped from schema.prisma that LogRow
 * still writes would compile and fail at runtime as write_failed. This names
 * each such column in a compile error here, in shipped code.
 */
export type LogRowColumnsExist = NoneLeft<
  Exclude<keyof LogRow, keyof Prisma.RecommendationLogUncheckedCreateInput>
>;

/** The queries the writer issues inside its transaction. */
export interface LogWriteTx extends BreakerClient {
  readonly recommendationLog: BreakerClient["recommendationLog"] & {
    create(args: {
      data: LogRow;
      select: { id: true };
    }): PromiseLike<{ id: string }>;
  };
  $executeRaw(
    query: TemplateStringsArray,
    ...values: unknown[]
  ): PromiseLike<number>;
}

/** The writer's client, logPrisma in production: one interactive transaction. */
export interface LogWriteClient {
  $transaction<T>(fn: (tx: LogWriteTx) => Promise<T>): Promise<T>;
}

/** Returns the client on first use, so importing the writer reads no env. */
export type LogWriteClientGetter = () => Promise<LogWriteClient>;

/**
 * logPrisma, imported lazily (S5.1d4): its own bounded pool, so a log write
 * never shares historyPrisma's or flips the history reader's isWarm (#26).
 * No cast: the compiler checks the real client against LogWriteClient, so a
 * missing, renamed or retyped column fails to compile here (S0.7d2); a column
 * the schema no longer has fails at LogRowColumnsExist above.
 */
export const defaultLogClient: LogWriteClientGetter = () =>
  import("@/lib/prisma").then((m) => m.logPrisma);

/** Hands a still-pending task to the platform; after() from next/server by default. */
export type Detach = (task: Promise<unknown>) => void;

export type WriteOutcome =
  | { readonly status: "ok"; readonly rowId: string }
  | { readonly status: "capped" }
  | { readonly status: "failed" }
  | { readonly status: "timeout" };

export interface WriteOptions {
  readonly client?: LogWriteClientGetter;
  readonly now?: () => Date;
  readonly log?: RecommendationLogSink;
  readonly budgetMs?: number;
  readonly cap?: number;
  readonly detach?: Detach;
  readonly breakerState?: BreakerState;
}

const TIMED_OUT = Symbol("timed out");

/**
 * Writes `row` once, bounded by `budgetMs`. Resolves within the budget (plus
 * scheduling) whatever the database does, and never rejects.
 */
export async function writeLogRow(
  row: LogRow,
  {
    client = defaultLogClient,
    now = () => new Date(),
    log = consoleSink,
    budgetMs = LOG_WRITE_BUDGET_MS,
    cap = LOG_DAILY_CAP,
    detach = after,
    breakerState = instanceBreakerState,
  }: WriteOptions = {},
): Promise<WriteOutcome> {
  const startedAt = now();
  const chain: Promise<WriteOutcome> = (async () => {
    const db = await client();
    return db.$transaction(async (tx): Promise<WriteOutcome> => {
      // Serialises count-then-insert across every writer (S51-UNHAPPY-2).
      // 5100001 is an arbitrary key ("S5.1"); the lock ends with the
      // transaction.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(5100001)`;
      const allowed = await breakerAllows(tx, {
        now: startedAt,
        cap,
        log,
        state: breakerState,
      });
      if (!allowed) return { status: "capped" };
      const { id } = await tx.recommendationLog.create({
        data: row,
        select: { id: true },
      });
      return { status: "ok", rowId: id };
    });
  })();

  let timer: ReturnType<typeof setTimeout> | undefined;
  const budget = new Promise<typeof TIMED_OUT>((resolve) => {
    timer = setTimeout(() => resolve(TIMED_OUT), budgetMs);
  });
  let settled: WriteOutcome | typeof TIMED_OUT;
  try {
    settled = await Promise.race([chain, budget]);
  } catch (error) {
    log("write_failed", error);
    return { status: "failed" };
  } finally {
    clearTimeout(timer);
  }
  if (settled !== TIMED_OUT) return settled;

  // Indeterminate, never "failed": the insert may still commit (C1.66).
  log("write_timeout");
  const detached = chain.then(
    () => undefined,
    (error: unknown) => log("detached_failed", error),
  );
  try {
    detach(detached);
  } catch (error) {
    // after() outside a request scope throws; the chain still settles.
    log("detached_failed", error);
  }
  return { status: "timeout" };
}
