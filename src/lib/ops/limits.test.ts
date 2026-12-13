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
import { LOG_DAILY_CAP, LOG_WRITE_BUDGET_MS } from "./limits";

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
});
