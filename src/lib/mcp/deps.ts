import "server-only";

// Everything F12's route and tools reach outside themselves (S12.1d1,
// S12.1d5, S12.1d6), injectable so every test runs without Scryfall, the
// database or the clock. Production uses the result page's own default
// evaluation deps (reader, clock, rate, log), with the default Scryfall
// client wrapped so every call carries MCP_MAX_QUEUE_MS and the request's
// abort signal (AC-9). Not the page's namedLookup: its cache cannot take a
// signal, and its hour-long reuse serves link unfurls (S12.1d6).
import {
  defaultEvaluationDeps,
  type EvaluationDeps,
} from "@/lib/evaluation/build-evaluation";
import {
  consoleLog,
  type EvaluationLog,
} from "@/lib/evaluation/load-market-snapshot";
import {
  instanceMcpCallBudget,
  type McpCallBudget,
} from "@/lib/ops/mcp-call-budget";
import type { PrintingsClient } from "@/lib/printing-choices";
import {
  getAllPrintings,
  getCardByName,
  type RequestLimits,
} from "@/lib/scryfall";

export interface McpDeps {
  /** The kill switch (S12.1d1): read on every request, never cached. */
  readonly enabled: () => boolean;
  /** The per-instance call budget (S12.1d5). */
  readonly budget: McpCallBudget;
  /** buildEvaluation's deps for one call, Scryfall limited by `limits`. */
  readonly evaluation: (limits: RequestLimits) => EvaluationDeps;
  /** find_printings' Scryfall calls; `limits` is passed per call. */
  readonly printings: PrintingsClient;
  /** One line per failure: an event name and safe codes (AC-13). */
  readonly log: EvaluationLog;
}

/** MCP_ENABLED exactly "1"; anything else, unset included, is off (AC-2). */
export const mcpEnabledFromEnv = (): boolean => process.env.MCP_ENABLED === "1";

/** The default Scryfall client with `limits` on every call (S12.1d6). */
export function limitedScryfall(
  limits: RequestLimits,
): EvaluationDeps["scryfall"] {
  return {
    getCardByName: (name, fuzzy) => getCardByName(name, fuzzy, limits),
    getAllPrintings: (card) => getAllPrintings(card, limits),
  };
}

export const defaultMcpDeps: McpDeps = Object.freeze({
  enabled: mcpEnabledFromEnv,
  budget: instanceMcpCallBudget,
  evaluation: (limits: RequestLimits): EvaluationDeps => ({
    ...defaultEvaluationDeps,
    scryfall: limitedScryfall(limits),
  }),
  printings: { getCardByName, getAllPrintings },
  log: consoleLog,
});
