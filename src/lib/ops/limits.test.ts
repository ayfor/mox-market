// S5.1 T9's unit half (AC-7; S5.1d5, Deviation 2): the log's operational
// limits are plain consts outside RECOMMENDATION_PARAMS, so neither moves
// PARAMS_VERSION, and they live in src/lib/ops, not beside the engine's
// input bounds.
import {
  PARAMS_VERSION,
  RECOMMENDATION_PARAMS,
} from "@/lib/recommendation/params";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";
import {
  DISAGREE_BREAKER_TRIP_MS,
  DISAGREE_BUCKET_MAX_KEYS,
  DISAGREE_COOKIELESS_LIMIT,
  DISAGREE_COOKIELESS_WINDOW_MS,
  DISAGREE_DAILY_CAP,
  DISAGREE_HOURLY_LIMIT,
  DISAGREE_WRITE_BUDGET_MS,
  LOG_DAILY_CAP,
  LOG_WRITE_BUDGET_MS,
  MCP_CALL_WINDOW_MS,
  MCP_CALLS_PER_MINUTE,
  MCP_MAX_BODY_BYTES,
} from "./limits";

const ROOT = path.resolve(__dirname, "..", "..", "..");

describe("src/lib/ops/limits.ts (T9)", () => {
  test("LOG_DAILY_CAP is 5000 and LOG_WRITE_BUDGET_MS is 300", () => {
    expect(LOG_DAILY_CAP).toBe(5_000);
    expect(LOG_WRITE_BUDGET_MS).toBe(300);
  });

  test("neither is a RECOMMENDATION_PARAMS key, and PARAMS_VERSION stays d722f7b5", () => {
    const keys = Object.keys(RECOMMENDATION_PARAMS);
    expect(keys).not.toContain("LOG_DAILY_CAP");
    expect(keys).not.toContain("LOG_WRITE_BUDGET_MS");
    expect(PARAMS_VERSION).toBe("d722f7b5");
  });

  test("the module is src/lib/ops/limits.ts, not the engine's src/lib/recommendation/limits.ts", () => {
    expect(existsSync(path.join(ROOT, "src/lib/ops/limits.ts"))).toBe(true);
    const engineLimits = readFileSync(
      path.join(ROOT, "src/lib/recommendation/limits.ts"),
      "utf8",
    );
    expect(engineLimits).not.toMatch(/LOG_DAILY_CAP|LOG_WRITE_BUDGET_MS/);
  });

  // S5.2 T10 (AC-8; S5.2d7 to S5.2d9, Deviation 3).
  test("the disagree limits: cap 1000, five an hour, 10,000 keys, 300 ms; LOG_DAILY_CAP stays 5000", () => {
    expect(DISAGREE_DAILY_CAP).toBe(1_000);
    expect(DISAGREE_HOURLY_LIMIT).toBe(5);
    expect(DISAGREE_BUCKET_MAX_KEYS).toBe(10_000);
    expect(DISAGREE_WRITE_BUDGET_MS).toBe(300);
    expect(LOG_DAILY_CAP).toBe(5_000);
  });

  // PR #34 security review, findings 1 and 2.
  test("the breaker trip is 60 s; the cookieless budget is 30 a minute", () => {
    expect(DISAGREE_BREAKER_TRIP_MS).toBe(60_000);
    expect(DISAGREE_COOKIELESS_LIMIT).toBe(30);
    expect(DISAGREE_COOKIELESS_WINDOW_MS).toBe(60_000);
  });

  test("no disagree limit is a RECOMMENDATION_PARAMS key, and PARAMS_VERSION stays d722f7b5", () => {
    const keys = Object.keys(RECOMMENDATION_PARAMS);
    for (const name of [
      "DISAGREE_DAILY_CAP",
      "DISAGREE_HOURLY_LIMIT",
      "DISAGREE_BUCKET_MAX_KEYS",
      "DISAGREE_WRITE_BUDGET_MS",
      "DISAGREE_BREAKER_TRIP_MS",
      "DISAGREE_COOKIELESS_LIMIT",
      "DISAGREE_COOKIELESS_WINDOW_MS",
    ]) {
      expect(keys).not.toContain(name);
    }
    expect(PARAMS_VERSION).toBe("d722f7b5");
  });

  // S12.1 T5 (AC-10; S12.1d5, Deviation 6): F12's per-instance limits.
  test("the MCP limits: 30 calls a rolling minute, a 64 KiB body", () => {
    expect(MCP_CALLS_PER_MINUTE).toBe(30);
    expect(MCP_CALL_WINDOW_MS).toBe(60_000);
    expect(MCP_MAX_BODY_BYTES).toBe(65_536);
  });

  test("no MCP limit is a RECOMMENDATION_PARAMS key, and PARAMS_VERSION stays d722f7b5", () => {
    const keys = Object.keys(RECOMMENDATION_PARAMS);
    for (const name of [
      "MCP_CALLS_PER_MINUTE",
      "MCP_CALL_WINDOW_MS",
      "MCP_MAX_BODY_BYTES",
    ]) {
      expect(keys).not.toContain(name);
    }
    expect(PARAMS_VERSION).toBe("d722f7b5");
  });
});
