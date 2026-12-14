// S6.1 T21 (AC-12; S6.1d18): the list's constants live outside
// RECOMMENDATION_PARAMS, so PARAMS_VERSION does not move.
import { RECOMMENDATION_PARAMS } from "@/lib/recommendation/params";
import { describe, expect, test } from "vitest";
import * as consts from "./consts";

describe("list constants (T21)", () => {
  test("the values", () => {
    expect(consts.LIST_STORAGE_KEY).toBe("mox-list-v1");
    expect(consts.LIST_VERSION).toBe(1);
    expect(consts.LIST_CAP).toBe(100);
    expect(consts.LIST_STALE_HOURS).toBe(24);
  });

  test("none is a RECOMMENDATION_PARAMS key", () => {
    const keys = Object.keys(RECOMMENDATION_PARAMS);
    for (const name of [
      "LIST_STORAGE_KEY",
      "LIST_VERSION",
      "LIST_CAP",
      "LIST_STALE_HOURS",
      "listCap",
      "listStaleHours",
    ]) {
      expect(keys).not.toContain(name);
    }
    expect(JSON.stringify(RECOMMENDATION_PARAMS)).not.toMatch(/list/i);
  });
});
