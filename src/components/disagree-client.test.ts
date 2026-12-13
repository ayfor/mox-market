// S5.2 Deviation 6 (Josh 2026-12-13, "go with (a)"): the control's transport
// is one same-origin JSON POST to the route handler. It resolves the route's
// { status } and rejects on anything else, so the control reopens the form
// as it did for a rejected action (Deviation 15).
import { afterEach, describe, expect, test, vi } from "vitest";
import { DISAGREE_PATH, postDisagree } from "./disagree-client";

const REQUEST = { rowId: "k3j2h1g0f9e8d7c6b5a4z3y2", reason: "too high" };

function stubFetch(impl: () => Promise<Response>) {
  const spy = vi.fn(impl);
  vi.stubGlobal("fetch", spy);
  return spy;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("postDisagree", () => {
  test("one same-origin JSON POST to the route, the request as the body", async () => {
    const spy = stubFetch(async () => Response.json({ status: "ok" }));
    expect(await postDisagree(REQUEST)).toEqual({ status: "ok" });
    expect(spy).toHaveBeenCalledTimes(1);
    const [url, init] = spy.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/recommendation-log/disagree");
    expect(DISAGREE_PATH).toBe(url);
    expect(init).toMatchObject({
      method: "POST",
      credentials: "same-origin",
      cache: "no-store",
      headers: { "Content-Type": "application/json" },
    });
    expect(JSON.parse(init.body as string)).toStrictEqual(REQUEST);
  });

  test.each(["rate_limited", "not_found"] as const)(
    "%s resolves as a value",
    async (status) => {
      stubFetch(async () => Response.json({ status }));
      expect(await postDisagree(REQUEST)).toStrictEqual({ status });
    },
  );

  test("only the row id and the reason are sent", async () => {
    const spy = stubFetch(async () => Response.json({ status: "ok" }));
    await postDisagree({ ...REQUEST, extra: 1 } as typeof REQUEST);
    const init = spy.mock.calls[0] as unknown as [string, RequestInit];
    expect(Object.keys(JSON.parse(init[1].body as string))).toEqual([
      "rowId",
      "reason",
    ]);
  });

  test.each<[string, () => Promise<Response>]>([
    ["a network failure", () => Promise.reject(new TypeError("offline"))],
    ["403", async () => new Response(null, { status: 403 })],
    ["413", async () => new Response(null, { status: 413 })],
    ["500", async () => new Response("x", { status: 500 })],
    ["a body that is not JSON", async () => new Response("<html>")],
    ["an unknown status", async () => Response.json({ status: "maybe" })],
    ["no status", async () => Response.json({})],
  ])("%s rejects", async (_, impl) => {
    stubFetch(impl);
    await expect(postDisagree(REQUEST)).rejects.toThrow();
  });
});
