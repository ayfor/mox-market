import "server-only";

// The log writer's own console line (S5.1d5): `[recommendation-log] <event>`
// then, for a failure, the error's name and S0.1d22's codes. Messages, hosts,
// ports and database names are never read, so none is printed.
import { errorCodes } from "@/lib/evaluation/load-market-snapshot";

/** The events the writer logs. */
export type LogEvent =
  | "write_failed"
  | "write_timeout"
  | "detached_failed"
  | "breaker_tripped"
  | "evaluation_failed"
  // S5.2d9: the disagree path's events.
  | "disagree_not_found"
  | "disagree_breaker_tripped"
  | "disagree_failed"
  | "disagree_timeout"
  | "disagree_detached_failed"
  // PR #34 security review, finding 2: at most once per cookieless window.
  | "disagree_cookieless_limited";

/** The events printed with console.warn; every other one is console.error. */
const WARNINGS: ReadonlySet<LogEvent> = new Set<LogEvent>([
  "breaker_tripped",
  "disagree_not_found",
  "disagree_breaker_tripped",
  "disagree_cookieless_limited",
]);

/** A server-side log sink: an event, and the error when there is one. */
export type RecommendationLogSink = (event: LogEvent, error?: unknown) => void;

/** One console line per event: name then codes for a failure. */
export function logLine(event: LogEvent, error?: unknown): string {
  if (error === undefined) return `[recommendation-log] ${event}`;
  const name = error instanceof Error ? error.name : typeof error;
  const codes = errorCodes(error);
  const suffix = codes.length > 0 ? ` [${codes.join(" ")}]` : "";
  return `[recommendation-log] ${event}: ${name}${suffix}`;
}

/** The default sink: console.warn for the breakers and an unknown row, console.error otherwise. */
export const consoleSink: RecommendationLogSink = (event, error) => {
  const line = logLine(event, error);
  if (WARNINGS.has(event)) console.warn(line);
  else console.error(line);
};
