import "server-only";

// /api/mcp's guard (S12.1d1, S12.1d8, S12.1d9; AC-2, AC-11): what runs
// before the MCP library sees a request, in this order.
//   1. The kill switch: unless MCP_ENABLED is exactly "1", every method
//      answers 404 with an empty body and no-store, before anything is read
//      or created. The env is read per request.
//   2. Origin: a present Origin whose hostname is not the live site or a
//      localhost name is 403, before the body is read (DNS rebinding). The
//      SDK leaves this to the host ("deliberately validation-free").
//   3. POST only: the body is read up to MCP_MAX_BODY_BYTES and answered 413
//      past it, since mcp-handler pre-parses bodies without a bound and the
//      SDK then skips its own limit (Deviation 6). The library gets a
//      rebuilt request with the same URL, method, headers, text and signal.
//   4. The handler, created on the first enabled request. Every other
//      method reaches it too, and it answers 405 (Allow: POST).
// A body stream that fails mid-read (a client reset) is a bare no-store 400,
// and a throw from the library a bare no-store 500, each logged once by
// event name and safe codes, so no stack reaches the logs (review SEC-2,
// AC-13).
import { MCP_COPY } from "@/lib/copy/mcp";
import { MCP_MAX_BODY_BYTES } from "@/lib/ops/limits";
import { fillTemplate } from "@/lib/recommendation/copy";
import {
  localhostAllowedOrigins,
  originValidationResponse,
  readRequestBody,
} from "@modelcontextprotocol/server";
import { MCP_SITE_HOSTNAME } from "./consts";
import type { McpDeps } from "./deps";
import { createMoxMcpHandler, type McpHttpHandler } from "./server";

/** Hostnames a present Origin may name (S12.1d9). */
export const MCP_ALLOWED_ORIGIN_HOSTNAMES: readonly string[] = Object.freeze([
  MCP_SITE_HOSTNAME,
  ...localhostAllowedOrigins(),
]);

/** The JSON-RPC error code the SDK answers its own 413 with. */
const PAYLOAD_TOO_LARGE_CODE = -32000;

export interface McpRouteDeps extends McpDeps {
  /** The MCP handler's factory; the real one unless a test spies on it. */
  readonly createHandler?: (deps: McpDeps) => McpHttpHandler;
}

const bare = (status: number) =>
  new Response(null, { status, headers: { "Cache-Control": "no-store" } });

const notFound = () => bare(404);

const payloadTooLarge = () =>
  Response.json(
    {
      jsonrpc: "2.0",
      error: {
        code: PAYLOAD_TOO_LARGE_CODE,
        message: fillTemplate(MCP_COPY.payloadTooLarge, {
          bytes: MCP_MAX_BODY_BYTES,
        }),
      },
      id: null,
    },
    { status: 413, headers: { "Cache-Control": "no-store" } },
  );

/** The request again, with its body already read as `text`. */
function rebuilt(request: Request, text: string): Request {
  const headers = new Headers(request.headers);
  headers.delete("content-length");
  return new Request(request.url, {
    method: request.method,
    headers,
    body: text,
    signal: request.signal,
  });
}

export function createMcpRoute(deps: McpRouteDeps): McpHttpHandler {
  let handler: McpHttpHandler | null = null;
  return async function mcpRoute(request: Request): Promise<Response> {
    if (!deps.enabled()) return notFound();

    const forbidden = originValidationResponse(request, [
      ...MCP_ALLOWED_ORIGIN_HOSTNAMES,
    ]);
    if (forbidden) return forbidden;

    let forwarded = request;
    if (request.method === "POST") {
      let body: Awaited<ReturnType<typeof readRequestBody>>;
      try {
        body = await readRequestBody(request, MCP_MAX_BODY_BYTES);
      } catch (error) {
        deps.log("mcp_request_failed", error);
        return bare(400);
      }
      if (body.tooLarge) return payloadTooLarge();
      forwarded = rebuilt(request, body.text);
    }

    handler ??= (deps.createHandler ?? createMoxMcpHandler)(deps);
    try {
      return await handler(forwarded);
    } catch (error) {
      deps.log("mcp_request_failed", error);
      return bare(500);
    }
  };
}
