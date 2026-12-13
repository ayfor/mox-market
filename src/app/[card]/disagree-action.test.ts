// S5.2 T6's action half (S5.2d2, S5.2d6): the bucket key is the mm_session
// cookie's value, issued when absent; the key never reaches the request or
// the row; the action never throws.
import { beforeEach, describe, expect, test, vi } from "vitest";

const jar = vi.hoisted(() => ({
  value: undefined as string | undefined,
  set: vi.fn(),
  fail: false,
}));
vi.mock("next/headers", () => ({
  cookies: async () => {
    if (jar.fail) throw new Error("outside a request scope");
    return {
      get: (name: string) =>
        name === "mm_session" && jar.value !== undefined
          ? { value: jar.value }
          : undefined,
      set: jar.set,
    };
  },
}));
const disagree = vi.hoisted(() => ({ disagreeWith: vi.fn() }));
vi.mock("@/lib/recommendation-log/disagree", () => disagree);

import { disagreeRecommendation } from "./disagree-action";

const SESSION_A = "3b241101-e2bb-4255-8caf-4136c566a962";
const REQUEST = { rowId: "k3j2h1g0f9e8d7c6b5a4z3y2", reason: "too high" };

beforeEach(() => {
  jar.value = undefined;
  jar.fail = false;
  jar.set.mockReset();
  disagree.disagreeWith.mockReset();
  disagree.disagreeWith.mockResolvedValue({ status: "ok" });
});

describe("disagreeRecommendation (T6)", () => {
  test("the key passed to disagreeWith is the cookie's value", async () => {
    jar.value = SESSION_A;
    expect(await disagreeRecommendation(REQUEST)).toEqual({ status: "ok" });
    expect(disagree.disagreeWith).toHaveBeenCalledWith(REQUEST, {
      sessionKey: SESSION_A,
    });
    expect(jar.set).not.toHaveBeenCalled();
  });

  test("no cookie: one is issued and its value is the key", async () => {
    await disagreeRecommendation(REQUEST);
    expect(jar.set).toHaveBeenCalledTimes(1);
    const [name, value] = jar.set.mock.calls[0];
    expect(name).toBe("mm_session");
    expect(disagree.disagreeWith.mock.calls[0][1]).toEqual({
      sessionKey: value,
    });
    // The request handed on is the client's own: the key is not in it.
    expect(disagree.disagreeWith.mock.calls[0][0]).toBe(REQUEST);
  });

  test("a failure anywhere answers not_found and never throws", async () => {
    disagree.disagreeWith.mockRejectedValue(new Error("boom"));
    expect(await disagreeRecommendation(REQUEST)).toEqual({
      status: "not_found",
    });
    jar.fail = true;
    expect(await disagreeRecommendation(REQUEST)).toEqual({
      status: "not_found",
    });
  });
});
