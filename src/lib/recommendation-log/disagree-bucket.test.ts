// S5.2 T5's unit half (AC-4; S5.2d7, Deviation 8): five disagrees per session
// per rolling hour, each token held exactly 60 minutes, sessions independent,
// refund returns the newest token, least recently used key evicted first.
import { describe, expect, test } from "vitest";
import { createDisagreeBucket, DISAGREE_WINDOW_MS } from "./disagree-bucket";

const SESSION_A = "3b241101-e2bb-4255-8caf-4136c566a962";
const SESSION_B = "9f1c2a4e-7b3d-4c8e-a1f0-5d6e7f8a9b0c";
const MIN = 60_000;
const T0 = Date.parse("2026-12-12T12:00:00Z");

function clocked() {
  let at = T0;
  const bucket = createDisagreeBucket({ now: () => at });
  return { bucket, set: (t: number) => (at = t) };
}

describe("createDisagreeBucket (T5)", () => {
  test("five per rolling hour; the sixth is refused until the first token is an hour and 1 ms old", () => {
    expect(DISAGREE_WINDOW_MS).toBe(60 * MIN);
    const { bucket, set } = clocked();
    for (let i = 0; i < 5; i++) {
      set(T0 + i * MIN);
      expect(bucket.take(SESSION_A)).toBe(true);
    }
    set(T0 + 5 * MIN);
    expect(bucket.take(SESSION_A)).toBe(false);
    expect(bucket.take(SESSION_B)).toBe(true);
    set(T0 + 60 * MIN);
    expect(bucket.take(SESSION_A)).toBe(false);
    set(T0 + 60 * MIN + 1);
    expect(bucket.take(SESSION_A)).toBe(true);
    expect(bucket.take(SESSION_A)).toBe(false);
    expect(bucket.spent(SESSION_B)).toBe(1);
  });

  test("refund returns the newest token", () => {
    const { bucket, set } = clocked();
    for (let i = 0; i < 5; i++) {
      set(T0 + i * MIN);
      bucket.take(SESSION_A);
    }
    bucket.refund(SESSION_A);
    expect(bucket.spent(SESSION_A)).toBe(4);
    // The t0 token stays, so it frees at t0 + 60 min + 1 ms, not later.
    set(T0 + 10 * MIN);
    expect(bucket.take(SESSION_A)).toBe(true);
    expect(bucket.take(SESSION_A)).toBe(false);
    set(T0 + 60 * MIN + 1);
    expect(bucket.take(SESSION_A)).toBe(true);
  });

  test("with maxKeys 3, a fourth key evicts the least recently used", () => {
    let at = T0;
    const bucket = createDisagreeBucket({ maxKeys: 3, now: () => at });
    bucket.take("k1");
    bucket.take("k2");
    bucket.take("k3");
    at += 1;
    bucket.take("k1"); // k1 is now the most recent; k2 the least
    bucket.take("k4");
    expect(bucket.size()).toBe(3);
    expect(bucket.spent("k2")).toBe(0);
    expect(bucket.spent("k1")).toBe(2);
    expect(bucket.spent("k3")).toBe(1);
    expect(bucket.spent("k4")).toBe(1);
  });
});
