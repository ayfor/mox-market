// F5's log contract (S5.1d1, S5.1d8): what the client sends, what it gets
// back, and the row the server writes. Types only, so a client component may
// import them (type-only) without pulling in the server path.
import type { ShownFinish } from "@/lib/recommendation/ui-copy";

/**
 * What a result panel asks the server to log: the panel's own query, never
 * a kind, a price or a category (F5 W1: the server recomputes). Mirrors
 * EvaluationQuery.
 */
export interface LogRequest {
  readonly card: string;
  readonly askingPriceCents: number;
  readonly finish: ShownFinish;
  readonly finishFromUrl: boolean;
  readonly printing: string | null;
}

/** The action's answer: the row's id, or null for every non-write (S5.1d12). */
export interface LogResult {
  readonly rowId: string | null;
}

/**
 * The JSON F4's category is stored as (S4.1d12). A type alias, not an
 * interface, so it gets an implicit index signature and is Prisma's
 * InputJsonObject; that lets logPrisma satisfy LogWriteClient with no cast
 * (S0.7d2).
 */
export type LoggedCategory = {
  readonly reservedList: boolean;
  readonly age: string;
  readonly popularity: string;
  readonly formatProfile: string;
  readonly digital: boolean;
};

/**
 * One recommendation_log row as the writer inserts it (S5.1d6): every
 * column the server sets. id, created_at and the disagree columns come from
 * the database defaults.
 */
export interface LogRow {
  readonly cardId: string;
  readonly setCode: string;
  readonly finish: ShownFinish;
  readonly appliedFinish: string | null;
  readonly askingPriceCents: number;
  readonly marketPriceCents: number | null;
  readonly kind: string;
  readonly confidence: string;
  readonly rawKind: string;
  readonly adjustedKind: string | null;
  readonly paramsVersion: string;
  readonly category: LoggedCategory;
}

/** What the Disagree control sends (S5.2d2): the row id and an optional reason. */
export interface DisagreeRequest {
  readonly rowId: string;
  readonly reason: string;
}

/** The disagree route's answer (F5 result shape; C1.62): a value in a 200 body, not an HTTP status. */
export interface DisagreeResult {
  readonly status: "ok" | "rate_limited" | "not_found";
}
