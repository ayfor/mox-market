// S12.1 T5 (AC-10, brief point e; S12.1d5): F12's rate limit, pure with an
// injected clock. 30 calls per rolling minute on one instance, a spend held
// while now - t <= 60,000 ms, as the Disagree bucket holds its tokens.
import { describe, expect, test } from "vitest";
import { MCP_CALL_WINDOW_MS, MCP_CALLS_PER_MINUTE } from "./limits";
import * as budgetModule from "./mcp-call-budget";
import { createMcpCallBudget, instanceMcpCallBudget } from "./mcp-call-budget";

function clocked(options: { limit?: number; windowMs?: number } = {}) {
  let at = 0;
  const budget = createMcpCallBudget({ ...options, now: () => at });
  return { budget, set: (t: number) => (at = t) };
}

describe("createMcpCallBudget (T5)", () => {
  test("30 at t = 0 pass, the 31st is refused", () => {
    const { budget } = clocked();
    for (let i = 0; i < 30; i++)
      expect(budget.take(), `call ${i + 1}`).toBe(true);
    expect(budget.take()).toBe(false);
  });

  test("a spend is held through t = 60,000 and released at 60,001", () => {
    const { budget, set } = clocked();
    for (let i = 0; i < 30; i++) budget.take();
    set(60_000);
    expect(budget.take()).toBe(false);
    set(60_001);
    // All 30 were spent at t = 0, so all 30 are free again.
    for (let i = 0; i < 30; i++) expect(budget.take()).toBe(true);
    expect(budget.take()).toBe(false);
  });

  test("spends one a second refill one a second", () => {
    const { budget, set } = clocked();
    for (let i = 0; i < 30; i++) {
      set(i * 1_000);
      expect(budget.take()).toBe(true);
    }
    set(30_000);
    expect(budget.take()).toBe(false);
    for (let s = 0; s < 5; s++) {
      set(60_001 + s * 1_000);
      expect(budget.take(), `second ${s}`).toBe(true);
      expect(budget.take(), `second ${s}, again`).toBe(false);
    }
  });

  test("a refusal spends nothing", () => {
    const { budget, set } = clocked({ limit: 1 });
    expect(budget.take()).toBe(true);
    set(30_000);
    expect(budget.take()).toBe(false);
    set(60_001);
    expect(budget.take()).toBe(true);
  });

  test("limit and windowMs are overridable", () => {
    const { budget, set } = clocked({ limit: 2, windowMs: 10 });
    expect(budget.take()).toBe(true);
    expect(budget.take()).toBe(true);
    expect(budget.take()).toBe(false);
    set(11);
    expect(budget.take()).toBe(true);
  });

  test("the defaults are MCP_CALLS_PER_MINUTE per MCP_CALL_WINDOW_MS", () => {
    expect(MCP_CALLS_PER_MINUTE).toBe(30);
    expect(MCP_CALL_WINDOW_MS).toBe(60_000);
  });

  test("instanceMcpCallBudget is a module singleton", async () => {
    const again = await import("./mcp-call-budget");
    expect(again.instanceMcpCallBudget).toBe(instanceMcpCallBudget);
    expect(budgetModule.instanceMcpCallBudget).toBe(instanceMcpCallBudget);
    expect(typeof instanceMcpCallBudget.take).toBe("function");
  });
});
