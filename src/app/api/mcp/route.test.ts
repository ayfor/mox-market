// S12.1 T2 (AC-1, AC-2): the route file. Next route files may export only
// method handlers and segment config, so it exports exactly the seven
// methods, all the one guarded handler, plus runtime and dynamic. With
// MCP_ENABLED unset every export answers 404 and nothing is fetched.
import { afterEach, describe, expect, test, vi } from "vitest";
import * as route from "./route";

const METHODS = ["DELETE", "GET", "HEAD", "OPTIONS", "PATCH", "POST", "PUT"];
const saved = process.env.MCP_ENABLED;

afterEach(() => {
  vi.unstubAllGlobals();
  if (saved === undefined) delete process.env.MCP_ENABLED;
  else process.env.MCP_ENABLED = saved;
});

describe("src/app/api/mcp/route.ts (T2)", () => {
  test("exports exactly the seven methods, runtime and dynamic", () => {
    expect(Object.keys(route).sort()).toEqual(
      [...METHODS, "dynamic", "runtime"].sort(),
    );
    expect(route.runtime).toBe("nodejs");
    expect(route.dynamic).toBe("force-dynamic");
  });

  test("every method is the same handler", () => {
    const handlers = new Set(
      METHODS.map((m) => (route as Record<string, unknown>)[m]),
    );
    expect(handlers.size).toBe(1);
    expect(typeof [...handlers][0]).toBe("function");
  });

  test("with MCP_ENABLED unset, every export answers 404 and fetch is never called", async () => {
    delete process.env.MCP_ENABLED;
    const fetchSpy = vi.fn<typeof fetch>();
    vi.stubGlobal("fetch", fetchSpy);
    for (const method of METHODS) {
      const handler = (route as Record<string, unknown>)[method] as (
        r: Request,
      ) => Promise<Response>;
      const response = await handler(
        new Request("http://localhost:3000/api/mcp", {
          method,
          ...(method === "POST" || method === "PUT" || method === "PATCH"
            ? { body: "{}" }
            : {}),
        }),
      );
      expect(response.status, method).toBe(404);
    }
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
