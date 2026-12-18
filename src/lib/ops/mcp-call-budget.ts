// F12's rate limit (S12.1d5; Design F12 D5, AC-10): MCP_CALLS_PER_MINUTE
// tool calls per rolling MCP_CALL_WINDOW_MS on one instance, across every
// caller. A sliding window of spend times, held while now - t <= windowMs,
// as the Disagree bucket holds its tokens (S5.2d7). In memory, per
// serverless instance and best-effort: a cold start or another instance
// starts empty. Pure: the clock is injected and it imports only ./limits.
import { MCP_CALL_WINDOW_MS, MCP_CALLS_PER_MINUTE } from "./limits";

export interface McpCallBudget {
  /** Spends one call; false when `limit` are already held this window. */
  take(): boolean;
}

export interface McpCallBudgetOptions {
  readonly limit?: number;
  readonly windowMs?: number;
  readonly now?: () => number;
}

export function createMcpCallBudget({
  limit = MCP_CALLS_PER_MINUTE,
  windowMs = MCP_CALL_WINDOW_MS,
  now = Date.now,
}: McpCallBudgetOptions = {}): McpCallBudget {
  let spends: number[] = [];
  return {
    take() {
      const at = now();
      spends = spends.filter((t) => at - t <= windowMs);
      if (spends.length >= limit) return false;
      spends.push(at);
      return true;
    },
  };
}

/** This instance's budget (a module singleton, as instanceDisagreeBucket). */
export const instanceMcpCallBudget: McpCallBudget = createMcpCallBudget();
