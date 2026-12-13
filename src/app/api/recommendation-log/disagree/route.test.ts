// S5.2 T6's entry-point half and the route's own protections (S5.2d2, S5.2d6;
// Deviation 6, Josh 2026-12-13 "go with (a)"). The bucket key is the
// mm_session cookie's value, issued on the response when absent; the key
// never reaches the request handed on; the route never throws and answers
// { status } only. What a Server Action got for free is checked here: POST
// only (405 elsewhere, nothing read or written), same-origin only (403),
// JSON only (415), a small body (413), and no-store on every answer.
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, test, vi } from "vitest";

type NextRequestInit = ConstructorParameters<typeof NextRequest>[1];

const disagree = vi.hoisted(() => ({ disagreeWith: vi.fn() }));
vi.mock("@/lib/recommendation-log/disagree", () => disagree);

import * as route from "./route";

const URL_ = "http://localhost:3196/api/recommendation-log/disagree";
const ORIGIN = "http://localhost:3196";
const SESSION_A = "3b241101-e2bb-4255-8caf-4136c566a962";
const REQUEST = { rowId: "k3j2h1g0f9e8d7c6b5a4z3y2", reason: "too high" };

function post({
  body = JSON.stringify(REQUEST),
  headers = {},
  cookie,
}: {
  body?: BodyInit | null;
  headers?: Record<string, string | null>;
  cookie?: string;
} = {}): NextRequest {
  const h: Record<string, string> = {
    host: "localhost:3196",
    origin: ORIGIN,
    "sec-fetch-site": "same-origin",
    "content-type": "application/json",
  };
  for (const [k, v] of Object.entries(headers)) {
    if (v === null) delete h[k];
    else h[k] = v;
  }
  if (cookie !== undefined) h.cookie = cookie;
  return new NextRequest(URL_, {
    method: "POST",
    headers: h,
    body,
    // Node's fetch needs this for a streamed body.
    ...(body instanceof ReadableStream ? { duplex: "half" } : {}),
  } as NextRequestInit);
}

beforeEach(() => {
  disagree.disagreeWith.mockReset();
  disagree.disagreeWith.mockResolvedValue({ status: "ok" });
});

describe("POST: the session key and the answer (T6)", () => {
  test("the key passed to disagreeWith is the cookie's value; no cookie is set", async () => {
    const res = await route.POST(post({ cookie: `mm_session=${SESSION_A}` }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "ok" });
    expect(disagree.disagreeWith).toHaveBeenCalledWith(REQUEST, {
      sessionKey: SESSION_A,
      freshSession: false,
    });
    expect(res.headers.get("set-cookie")).toBeNull();
    expect(res.headers.get("cache-control")).toBe("no-store");
  });

  test("no cookie: one is issued on the response, its value is the key, with F5's attributes", async () => {
    const res = await route.POST(post());
    const cookie = res.cookies.get("mm_session");
    expect(cookie).toBeDefined();
    expect(cookie).toMatchObject({
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 86400,
    });
    expect(res.headers.getSetCookie()).toHaveLength(1);
    expect(disagree.disagreeWith.mock.calls[0][1]).toEqual({
      sessionKey: cookie!.value,
      // No valid cookie came in: the cookieless budget applies (finding 2).
      freshSession: true,
    });
    // The request handed on is the client's own: the key is not in it.
    expect(disagree.disagreeWith.mock.calls[0][0]).toEqual(REQUEST);
  });

  test("a malformed cookie is reissued, and the request counts as cookieless", async () => {
    const res = await route.POST(post({ cookie: "mm_session=abc" }));
    expect(disagree.disagreeWith.mock.calls[0][1].freshSession).toBe(true);
    expect(res.cookies.get("mm_session")?.value).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
  });

  test.each(["rate_limited", "not_found"] as const)(
    "%s is answered as a 200 value, nothing else in the body",
    async (status) => {
      disagree.disagreeWith.mockResolvedValue({ status, reason: "leak" });
      const res = await route.POST(post());
      expect(res.status).toBe(200);
      expect(await res.json()).toStrictEqual({ status });
    },
  );

  test("a failure anywhere answers not_found and never throws", async () => {
    disagree.disagreeWith.mockRejectedValue(new Error("boom"));
    const res = await route.POST(post());
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "not_found" });
  });

  test("malformed JSON is a malformed request: disagreeWith gets null (no query there, T2)", async () => {
    disagree.disagreeWith.mockResolvedValue({ status: "not_found" });
    const res = await route.POST(post({ body: "{not json" }));
    expect(res.status).toBe(200);
    expect(disagree.disagreeWith.mock.calls[0][0]).toBeNull();
  });
});

describe("POST only: every other method is 405 and touches nothing", () => {
  test.each(["GET", "HEAD", "PUT", "PATCH", "DELETE", "OPTIONS"] as const)(
    "%s",
    async (method) => {
      const handler = route[method];
      const res = await handler();
      expect(res.status).toBe(405);
      expect(res.headers.get("allow")).toBe("POST");
      expect(res.headers.get("cache-control")).toBe("no-store");
      expect(res.headers.get("set-cookie")).toBeNull();
      expect(disagree.disagreeWith).not.toHaveBeenCalled();
    },
  );

  test("the route is dynamic, never prerendered or cached", () => {
    expect(route.dynamic).toBe("force-dynamic");
  });
});

describe("same origin only (the CSRF check a Server Action had built in)", () => {
  test.each<[string, Record<string, string | null>]>([
    ["another Origin", { origin: "https://evil.example" }],
    ["an Origin on another port", { origin: "http://localhost:3000" }],
    ["no Origin", { origin: null }],
    ["Origin null", { origin: "null" }],
    ["Sec-Fetch-Site cross-site", { "sec-fetch-site": "cross-site" }],
    ["Sec-Fetch-Site same-site", { "sec-fetch-site": "same-site" }],
    ["Sec-Fetch-Site none", { "sec-fetch-site": "none" }],
    [
      "x-forwarded-host differs from the Origin",
      { "x-forwarded-host": "mox-market.vercel.app" },
    ],
  ])("%s: 403, nothing called, no cookie", async (_, headers) => {
    const res = await route.POST(post({ headers }));
    expect(res.status).toBe(403);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("set-cookie")).toBeNull();
    expect(disagree.disagreeWith).not.toHaveBeenCalled();
  });

  test("x-forwarded-host is the host when present (Vercel)", async () => {
    const res = await route.POST(
      post({
        headers: {
          origin: "https://mox-market.vercel.app",
          "x-forwarded-host": "mox-market.vercel.app",
        },
      }),
    );
    expect(res.status).toBe(200);
  });

  test("no Sec-Fetch-Site (an older browser) with a matching Origin is accepted", async () => {
    const res = await route.POST(post({ headers: { "sec-fetch-site": null } }));
    expect(res.status).toBe(200);
  });
});

describe("JSON only, and small", () => {
  test.each([
    ["text/plain;charset=UTF-8"],
    ["application/x-www-form-urlencoded"],
    ["multipart/form-data; boundary=x"],
    ["application/jsonp"],
  ])("content type %s: 415", async (type) => {
    const res = await route.POST(post({ headers: { "content-type": type } }));
    expect(res.status).toBe(415);
    expect(disagree.disagreeWith).not.toHaveBeenCalled();
  });

  test("application/json with a charset is accepted", async () => {
    const res = await route.POST(
      post({ headers: { "content-type": "application/json; charset=utf-8" } }),
    );
    expect(res.status).toBe(200);
  });

  // PR #34 security review, finding 3: the declared length is refused before
  // the body stream is touched.
  test("a declared Content-Length over the limit: 413, and the body stream is never read", async () => {
    const pull = vi.fn((controller: ReadableStreamDefaultController) => {
      controller.enqueue(new TextEncoder().encode("{}"));
      controller.close();
    });
    // highWaterMark 0: pull runs only when someone reads.
    const stream = new ReadableStream<Uint8Array>(
      { pull },
      { highWaterMark: 0 },
    );
    const request = post({
      body: stream,
      headers: { "content-length": String(route.DISAGREE_BODY_MAX_BYTES + 1) },
    });
    expect(request.headers.get("content-length")).toBe(
      String(route.DISAGREE_BODY_MAX_BYTES + 1),
    );
    const res = await route.POST(request);
    expect(res.status).toBe(413);
    expect(pull).not.toHaveBeenCalled();
    expect(disagree.disagreeWith).not.toHaveBeenCalled();
  });

  test("a streamed body over the limit with no Content-Length: 413", async () => {
    const chunk = new TextEncoder().encode("a".repeat(1024));
    let sent = 0;
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (sent++ < 8) controller.enqueue(chunk);
        else controller.close();
      },
    });
    const res = await route.POST(post({ body: stream }));
    expect(res.status).toBe(413);
    expect(disagree.disagreeWith).not.toHaveBeenCalled();
  });

  /** A JSON request body of exactly `bytes` bytes. */
  const sized = (bytes: number) => {
    const shell = JSON.stringify({ rowId: REQUEST.rowId, reason: "" });
    const body = JSON.stringify({
      rowId: REQUEST.rowId,
      reason: "a".repeat(bytes - shell.length),
    });
    expect(new TextEncoder().encode(body).byteLength).toBe(bytes);
    return body;
  };

  test("a body of exactly DISAGREE_BODY_MAX_BYTES is read; one byte more is 413", async () => {
    expect(route.DISAGREE_BODY_MAX_BYTES).toBe(4096);
    const at = await route.POST(post({ body: sized(4096) }));
    expect(at.status).toBe(200);
    expect(disagree.disagreeWith).toHaveBeenCalledTimes(1);
    const over = await route.POST(post({ body: sized(4097) }));
    expect(over.status).toBe(413);
    expect(disagree.disagreeWith).toHaveBeenCalledTimes(1);
  });
});
