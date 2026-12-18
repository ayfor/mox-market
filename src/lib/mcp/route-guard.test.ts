// S12.1 T1 (AC-2, brief point a), T3 (AC-11) and T4 (Deviation 6): what
// /api/mcp does before the MCP library sees a request. The kill switch
// answers 404 to every method unless MCP_ENABLED is exactly "1", before any
// read, handler, Scryfall, database or budget work; a present Origin that is
// not the live site or localhost is 403 before the body is read; a body over
// 64 KiB is 413 with the SDK's own body shape.
import { MCP_MAX_BODY_BYTES } from "@/lib/ops/limits";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { MCP_URL, modernRequest } from "./__fixtures__/wire";
import { mcpEnabledFromEnv, type McpDeps } from "./deps";
import { createMcpRoute, MCP_ALLOWED_ORIGIN_HOSTNAMES } from "./route-guard";
import { createMoxMcpHandler } from "./server";

const METHODS = [
  "GET",
  "POST",
  "DELETE",
  "PUT",
  "PATCH",
  "OPTIONS",
  "HEAD",
] as const;

/** Deps whose every reach outside is a spy that fails the test if used. */
function spiedDeps(enabled: () => boolean = mcpEnabledFromEnv) {
  const scryfall = {
    getCardByName: vi.fn(async () => {
      throw new Error("Scryfall reached");
    }),
    getAllPrintings: vi.fn(async () => {
      throw new Error("Scryfall reached");
    }),
  };
  const reader = {
    getPriceHistory: vi.fn(async () => {
      throw new Error("reader reached");
    }),
    getHistoryFreshness: vi.fn(async () => {
      throw new Error("reader reached");
    }),
  };
  const rate = vi.fn(async () => {
    throw new Error("rate reached");
  });
  const budget = { take: vi.fn(() => true) };
  const log = vi.fn();
  const evaluation = vi.fn(() => ({
    scryfall,
    reader,
    rate,
    now: () => new Date("2026-10-10T12:00:00.000Z"),
    log,
  }));
  const deps: McpDeps = {
    enabled,
    budget,
    evaluation,
    printings: scryfall,
    log,
  };
  const createHandler = vi.fn(createMoxMcpHandler);
  return {
    route: createMcpRoute({ ...deps, createHandler }),
    createHandler,
    scryfall,
    reader,
    rate,
    budget,
    evaluation,
    log,
  };
}

const errorLog = vi.spyOn(console, "error").mockImplementation(() => {});
const warnLog = vi.spyOn(console, "warn").mockImplementation(() => {});
const infoLog = vi.spyOn(console, "log").mockImplementation(() => {});
const saved = process.env.MCP_ENABLED;

beforeEach(() => {
  errorLog.mockClear();
  warnLog.mockClear();
  infoLog.mockClear();
});

afterEach(() => {
  if (saved === undefined) delete process.env.MCP_ENABLED;
  else process.env.MCP_ENABLED = saved;
});

function requestFor(method: (typeof METHODS)[number]): Request {
  if (method === "POST") return modernRequest("tools/list");
  if (method === "PUT" || method === "PATCH") {
    return new Request(MCP_URL, { method, body: "{}" });
  }
  return new Request(MCP_URL, { method });
}

describe("the kill switch (T1, AC-2)", () => {
  test.each([
    ["unset", undefined],
    ["empty", ""],
    ["0", "0"],
    ["true", "true"],
    ["a leading space", " 1"],
    ["a trailing space", "1 "],
    ["yes", "yes"],
  ])(
    "MCP_ENABLED %s: every method is 404, empty, no-store, before anything runs",
    async (_name, value) => {
      if (value === undefined) delete process.env.MCP_ENABLED;
      else process.env.MCP_ENABLED = value;
      const spies = spiedDeps();
      for (const method of METHODS) {
        const request = requestFor(method);
        const response = await spies.route(request);
        expect(response.status, method).toBe(404);
        expect(response.headers.get("Cache-Control"), method).toBe("no-store");
        expect(await response.text(), method).toBe("");
        expect(request.bodyUsed, method).toBe(false);
      }
      expect(spies.createHandler).not.toHaveBeenCalled();
      expect(spies.evaluation).not.toHaveBeenCalled();
      expect(spies.scryfall.getCardByName).not.toHaveBeenCalled();
      expect(spies.scryfall.getAllPrintings).not.toHaveBeenCalled();
      expect(spies.reader.getPriceHistory).not.toHaveBeenCalled();
      expect(spies.reader.getHistoryFreshness).not.toHaveBeenCalled();
      expect(spies.rate).not.toHaveBeenCalled();
      expect(spies.budget.take).not.toHaveBeenCalled();
      expect(spies.log).not.toHaveBeenCalled();
      expect(errorLog).not.toHaveBeenCalled();
      expect(warnLog).not.toHaveBeenCalled();
      expect(infoLog).not.toHaveBeenCalled();
    },
  );

  test("MCP_ENABLED exactly 1: a modern tools/list is served (200)", async () => {
    process.env.MCP_ENABLED = "1";
    const spies = spiedDeps();
    const response = await spies.route(modernRequest("tools/list"));
    expect(response.status).toBe(200);
    expect(spies.createHandler).toHaveBeenCalledOnce();
  });

  test("the switch is read on every request: one route serves on, then off, then on", async () => {
    const spies = spiedDeps();
    process.env.MCP_ENABLED = "1";
    expect((await spies.route(modernRequest("tools/list"))).status).toBe(200);
    process.env.MCP_ENABLED = "0";
    expect((await spies.route(modernRequest("tools/list"))).status).toBe(404);
    process.env.MCP_ENABLED = "1";
    expect((await spies.route(modernRequest("tools/list"))).status).toBe(200);
    expect(spies.createHandler).toHaveBeenCalledOnce();
  });

  test("switch on, every method but POST reaches the library's 405 with Allow: POST (S12.1d8)", async () => {
    const spies = spiedDeps(() => true);
    for (const method of METHODS.filter((m) => m !== "POST")) {
      const response = await spies.route(requestFor(method));
      expect(response.status, method).toBe(405);
      expect(response.headers.get("Allow"), method).toBe("POST");
    }
  });
});

describe("Origin (T3, AC-11)", () => {
  const withOrigin = (origin: string | null) =>
    modernRequest(
      "tools/list",
      {},
      origin === null ? {} : { headers: { Origin: origin } },
    );

  test("the allowlist is the live site and the SDK's localhost names", () => {
    expect([...MCP_ALLOWED_ORIGIN_HOSTNAMES]).toEqual([
      "mox-market.vercel.app",
      "localhost",
      "127.0.0.1",
      "[::1]",
    ]);
  });

  test.each([
    ["absent", null],
    ["empty", ""],
    ["the live site", "https://mox-market.vercel.app"],
    ["localhost", "http://localhost:3000"],
    ["127.0.0.1", "http://127.0.0.1:3000"],
  ])("%s passes", async (_name, origin) => {
    const spies = spiedDeps(() => true);
    const response = await spies.route(withOrigin(origin));
    expect(response.status).toBe(200);
  });

  test.each([
    ["another site", "https://evil.example"],
    ["the null origin", "null"],
    ["not a URL", "not a url"],
    ["a suffix look-alike", "https://mox-market.vercel.app.evil.example"],
  ])(
    "%s is 403 with a JSON-RPC error and a null id, before the body or the budget",
    async (_name, origin) => {
      const spies = spiedDeps(() => true);
      const request = withOrigin(origin);
      const response = await spies.route(request);
      expect(response.status).toBe(403);
      const body = (await response.json()) as Record<string, unknown>;
      expect(body).toMatchObject({ jsonrpc: "2.0", id: null });
      expect(body.error).toMatchObject({ code: -32000 });
      expect(request.bodyUsed).toBe(false);
      expect(spies.budget.take).not.toHaveBeenCalled();
      expect(spies.createHandler).not.toHaveBeenCalled();
    },
  );
});

describe("the body cap (T4, Deviation 6)", () => {
  const TOO_LARGE = {
    jsonrpc: "2.0",
    error: {
      code: -32000,
      message: "Payload Too Large: Request body must not exceed 65536 bytes",
    },
    id: null,
  };

  /** A modern tools/list body padded in _meta to exactly `bytes` bytes. */
  function paddedToolsList(bytes: number): string {
    const base = (pad: string) =>
      JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/list",
        params: {
          _meta: {
            "io.modelcontextprotocol/protocolVersion": "2026-07-28",
            "io.modelcontextprotocol/clientInfo": {
              name: "s12-1-test",
              version: "1.0.0",
            },
            "io.modelcontextprotocol/clientCapabilities": {},
            "example.com/pad": pad,
          },
        },
      });
    const text = base("x".repeat(bytes - base("").length));
    expect(new TextEncoder().encode(text).byteLength).toBe(bytes);
    return text;
  }

  const modernHeaders = {
    "Content-Type": "application/json",
    Accept: "application/json, text/event-stream",
    "MCP-Protocol-Version": "2026-07-28",
    "Mcp-Method": "tools/list",
  };

  test("MCP_MAX_BODY_BYTES is 64 KiB", () => {
    expect(MCP_MAX_BODY_BYTES).toBe(65_536);
  });

  test("a declared Content-Length of 65,537 is 413 without reading the body", async () => {
    const spies = spiedDeps(() => true);
    const request = new Request(MCP_URL, {
      method: "POST",
      headers: { ...modernHeaders, "Content-Length": "65537" },
      body: paddedToolsList(65_537),
    });
    const response = await spies.route(request);
    expect(response.status).toBe(413);
    expect(await response.json()).toEqual(TOO_LARGE);
    expect(request.bodyUsed).toBe(false);
    expect(spies.createHandler).not.toHaveBeenCalled();
  });

  test("a streamed body of 65,537 bytes with no length header is 413", async () => {
    const spies = spiedDeps(() => true);
    const bytes = new TextEncoder().encode(paddedToolsList(65_537));
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        for (let i = 0; i < bytes.length; i += 4096) {
          controller.enqueue(bytes.slice(i, i + 4096));
        }
        controller.close();
      },
    });
    const request = new Request(MCP_URL, {
      method: "POST",
      headers: modernHeaders,
      body: stream,
      duplex: "half",
    } as RequestInit);
    expect(request.headers.get("content-length")).toBeNull();
    const response = await spies.route(request);
    expect(response.status).toBe(413);
    expect(await response.json()).toEqual(TOO_LARGE);
    expect(spies.createHandler).not.toHaveBeenCalled();
  });

  test("a valid 65,536-byte tools/list is served", async () => {
    const spies = spiedDeps(() => true);
    const response = await spies.route(
      new Request(MCP_URL, {
        method: "POST",
        headers: modernHeaders,
        body: paddedToolsList(65_536),
      }),
    );
    expect(response.status).toBe(200);
  });
});

describe("a failing request stream (review SEC-2, AC-13)", () => {
  /** A POST whose body sends a few bytes and then errors, as a reset would. */
  function brokenRequest(): Request {
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode('{"jsonrpc":'));
        controller.error(new TypeError("terminated"));
      },
    });
    return new Request(MCP_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
        "MCP-Protocol-Version": "2026-07-28",
        "Mcp-Method": "tools/list",
      },
      body: stream,
      duplex: "half",
    } as RequestInit);
  }

  test("a body that errors mid-read is a bare no-store 400, logged once by name", async () => {
    const spies = spiedDeps(() => true);
    const response = await spies.route(brokenRequest());
    expect(response.status).toBe(400);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.text()).toBe("");
    expect(spies.createHandler).not.toHaveBeenCalled();
    expect(spies.log).toHaveBeenCalledOnce();
    expect(spies.log).toHaveBeenCalledWith(
      "mcp_request_failed",
      expect.any(TypeError),
    );
  });

  test("a handler that throws is a bare no-store 500, logged once by name", async () => {
    const log = vi.fn();
    const route = createMcpRoute({
      ...spiedDeps(() => true),
      enabled: () => true,
      budget: { take: () => true },
      evaluation: vi.fn(),
      printings: { getCardByName: vi.fn(), getAllPrintings: vi.fn() },
      log,
      createHandler: () => async () => {
        throw new TypeError("terminated");
      },
    });
    const response = await route(modernRequest("tools/list"));
    expect(response.status).toBe(500);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.text()).toBe("");
    expect(log).toHaveBeenCalledOnce();
    expect(log).toHaveBeenCalledWith(
      "mcp_request_failed",
      expect.any(TypeError),
    );
  });
});
