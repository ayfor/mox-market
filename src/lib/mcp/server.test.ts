// S12.1 T23 (AC-1, AC-12) and T24 (AC-1): the server both protocol eras
// see, in process through createMcpHandler. Discovery (modern
// server/discover, legacy initialize) carries the instructions and the
// server name; tools/list is exactly the two tools with their copy,
// annotations and JSON Schemas; then both eras call a tool end to end, and
// the 2026-07-28 header checks and the listen refusal hold.
import { MCP_COPY } from "@/lib/copy/mcp";
import { describe, expect, test, vi } from "vitest";
import { evaluationDepsOf, verdictNamed } from "./__fixtures__/verdicts";
import {
  LEGACY_VERSION,
  legacyCall,
  legacyInitialize,
  legacyRequest,
  modernCall,
  modernRequest,
  readRpc,
  readToolResult,
} from "./__fixtures__/wire";
import type { McpDeps } from "./deps";
import { MCP_INSTRUCTIONS } from "./instructions";
import { createMcpRoute } from "./route-guard";

vi.spyOn(console, "error").mockImplementation(() => {});
vi.spyOn(console, "warn").mockImplementation(() => {});
vi.spyOn(console, "log").mockImplementation(() => {});

const BUY = verdictNamed("BUY");

function route() {
  const deps: McpDeps = {
    enabled: () => true,
    budget: { take: () => true },
    evaluation: () => evaluationDepsOf(BUY),
    printings: {
      getCardByName: vi.fn(async () => {
        throw new Error("not used");
      }),
      getAllPrintings: vi.fn(async () => []),
    },
    log: vi.fn(),
  };
  return createMcpRoute(deps);
}

type Tool = {
  name: string;
  title?: string;
  description?: string;
  annotations?: Record<string, unknown>;
  inputSchema?: { type?: string };
  outputSchema?: { type?: string };
};

function expectTools(tools: Tool[]) {
  expect(tools.map((t) => t.name)).toEqual([
    "evaluate_price",
    "find_printings",
  ]);
  const [evaluate, find] = tools;
  expect(evaluate.title).toBe(MCP_COPY.evaluatePriceTitle);
  expect(evaluate.description).toBe(MCP_COPY.evaluatePriceDescription);
  expect(find.title).toBe(MCP_COPY.findPrintingsTitle);
  expect(find.description).toBe(MCP_COPY.findPrintingsDescription);
  for (const tool of tools) {
    // P3: both tools call Scryfall live, an open world; the spec's
    // default for openWorldHint is true, so it is stated, not left out.
    expect(tool.annotations).toEqual({
      readOnlyHint: true,
      openWorldHint: true,
    });
    expect(tool.inputSchema?.type).toBe("object");
    expect(tool.outputSchema?.type).toBe("object");
  }
}

describe("discovery (T23, AC-1, AC-12)", () => {
  test("modern server/discover: instructions, name, tools only", async () => {
    const response = await route()(modernRequest("server/discover"));
    expect(response.status).toBe(200);
    const { result } = await readRpc(response);
    const r = result as Record<string, unknown>;
    const text = JSON.stringify(r);
    expect(text).toContain(JSON.stringify(MCP_INSTRUCTIONS));
    expect(text).toContain('"name":"mox-market"');
    const capabilities = (r.capabilities ?? {}) as Record<string, unknown>;
    expect(capabilities.tools).toBeDefined();
    // P1: nothing is ever notified (maxSubscriptions 0), so none is offered.
    expect(
      (capabilities.tools as { listChanged?: boolean }).listChanged ?? false,
    ).toBe(false);
    expect(capabilities.prompts).toBeUndefined();
    expect(capabilities.resources).toBeUndefined();
  });

  test("legacy initialize: instructions, name, tools only", async () => {
    const response = await route()(legacyInitialize());
    expect(response.status).toBe(200);
    const result = (await readRpc(response)).result as {
      instructions: string;
      serverInfo: { name: string };
      capabilities: Record<string, unknown>;
    };
    expect(result.instructions).toBe(MCP_INSTRUCTIONS);
    expect(result.serverInfo.name).toBe("mox-market");
    expect(result.capabilities.tools).toBeDefined();
    expect(
      (result.capabilities.tools as { listChanged?: boolean }).listChanged ??
        false,
    ).toBe(false);
    expect(result.capabilities.prompts).toBeUndefined();
    expect(result.capabilities.resources).toBeUndefined();
  });

  test("tools/list in both eras: the two tools, in order, with copy and schemas", async () => {
    const modern = await readRpc(await route()(modernRequest("tools/list")));
    expectTools((modern.result as { tools: Tool[] }).tools);
    const legacy = await readRpc(
      await route()(legacyRequest("tools/list", {}, { initialized: true })),
    );
    expectTools((legacy.result as { tools: Tool[] }).tools);
  });
});

describe("both eras end to end (T24, AC-1)", () => {
  test("modern: discover, list and call answer 200 with BUY's content", async () => {
    const r = route();
    expect((await r(modernRequest("server/discover"))).status).toBe(200);
    expect((await r(modernRequest("tools/list"))).status).toBe(200);
    const response = await r(modernCall("evaluate_price", BUY.args));
    expect(response.status).toBe(200);
    const result = await readToolResult(response);
    expect(result.isError).toBeFalsy();
    expect(result.structuredContent).toMatchObject({
      recommendation: "buy",
      confidence: "high",
      marketPriceCents: 5917,
    });
  });

  test("legacy: initialize is 2025-06-18 with no session id, then list and call with none", async () => {
    const r = route();
    const init = await r(legacyInitialize());
    expect(init.status).toBe(200);
    expect(init.headers.get("mcp-session-id")).toBeNull();
    const result = (await readRpc(init)).result as Record<string, unknown>;
    expect(result.protocolVersion).toBe(LEGACY_VERSION);
    const list = await r(
      legacyRequest("tools/list", {}, { initialized: true }),
    );
    expect(list.status).toBe(200);
    const call = await r(legacyCall("evaluate_price", BUY.args));
    expect(call.status).toBe(200);
    expect((await readToolResult(call)).structuredContent).toMatchObject({
      recommendation: "buy",
    });
  });

  test("a Mcp-Name that differs from the body's name is 400 -32020", async () => {
    const response = await route()(
      modernCall("evaluate_price", BUY.args, { mcpName: "find_printings" }),
    );
    expect(response.status).toBe(400);
    expect((await readRpc(response)).error?.code).toBe(-32020);
  });

  test("an unsupported MCP-Protocol-Version is 400", async () => {
    const response = await route()(
      modernRequest("tools/list", {}, { version: "2099-01-01" }),
    );
    expect(response.status).toBe(400);
  });

  test("subscriptions/listen is refused without a stream", async () => {
    const response = await route()(modernRequest("subscriptions/listen"));
    expect(response.headers.get("content-type") ?? "").not.toContain(
      "text/event-stream",
    );
    const message = await readRpc(response);
    expect(message.error).toBeDefined();
    expect(message.result).toBeUndefined();
  });
});
