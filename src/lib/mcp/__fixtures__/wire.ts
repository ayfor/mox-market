// MCP wire helpers for S12.1's tests: a 2026-07-28 request (headers and the
// _meta envelope), a 2025-era claim-less request, and a reader for a JSON or
// request-scoped SSE response. Test support only: no app code imports it.

export const MODERN_VERSION = "2026-07-28";
export const LEGACY_VERSION = "2025-06-18";
export const MCP_URL = "http://localhost:3000/api/mcp";

const CLIENT_INFO = { name: "s12-1-test", version: "1.0.0" };

let nextId = 1;

export interface WireOptions {
  readonly headers?: Record<string, string>;
  readonly signal?: AbortSignal;
  /** Overrides the Mcp-Name header (a mismatch test). */
  readonly mcpName?: string;
  /** Overrides the MCP-Protocol-Version header. */
  readonly version?: string;
}

/** A 2026-07-28 JSON-RPC request with its headers and _meta envelope. */
export function modernRequest(
  method: string,
  params: Record<string, unknown> = {},
  options: WireOptions = {},
): Request {
  const version = options.version ?? MODERN_VERSION;
  const body = {
    jsonrpc: "2.0",
    id: nextId++,
    method,
    params: {
      ...params,
      _meta: {
        "io.modelcontextprotocol/protocolVersion": version,
        "io.modelcontextprotocol/clientInfo": CLIENT_INFO,
        "io.modelcontextprotocol/clientCapabilities": {},
      },
    },
  };
  const name =
    options.mcpName ??
    (typeof params.name === "string" ? params.name : undefined);
  return new Request(MCP_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      "MCP-Protocol-Version": version,
      "Mcp-Method": method,
      ...(name !== undefined ? { "Mcp-Name": name } : {}),
      ...options.headers,
    },
    body: JSON.stringify(body),
    signal: options.signal,
  });
}

/** A modern tools/call. */
export const modernCall = (
  name: string,
  args: Record<string, unknown>,
  options: WireOptions = {},
) => modernRequest("tools/call", { name, arguments: args }, options);

/** A 2025-era request: no _meta claim; MCP-Protocol-Version only after initialize. */
export function legacyRequest(
  method: string,
  params: Record<string, unknown> = {},
  options: { readonly initialized?: boolean } = {},
): Request {
  return new Request(MCP_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      ...(options.initialized
        ? { "MCP-Protocol-Version": LEGACY_VERSION }
        : {}),
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: nextId++, method, params }),
  });
}

export const legacyInitialize = () =>
  legacyRequest("initialize", {
    protocolVersion: LEGACY_VERSION,
    capabilities: {},
    clientInfo: CLIENT_INFO,
  });

export const legacyCall = (name: string, args: Record<string, unknown>) =>
  legacyRequest("tools/call", { name, arguments: args }, { initialized: true });

/** A JSON-RPC response as the client reads it. */
export interface RpcMessage {
  readonly jsonrpc: "2.0";
  readonly id?: number | string | null;
  readonly result?: Record<string, unknown>;
  readonly error?: { code: number; message: string; data?: unknown };
}

/** The JSON-RPC response in a JSON body or the last data event of an SSE body. */
export async function readRpc(response: Response): Promise<RpcMessage> {
  const type = response.headers.get("content-type") ?? "";
  const text = await response.text();
  if (type.includes("text/event-stream")) {
    const events = text
      .split(/\r?\n/)
      .filter((line) => line.startsWith("data:"))
      .map((line) => line.slice(5).trim())
      .filter((data) => data !== "");
    const last = events.at(-1);
    if (last === undefined) throw new Error("no data event in the stream");
    return JSON.parse(last) as RpcMessage;
  }
  return JSON.parse(text) as RpcMessage;
}

/** A tools/call result's parts. */
export interface ToolResult {
  readonly content: { type: string; text: string }[];
  readonly structuredContent?: Record<string, unknown>;
  readonly isError?: boolean;
}

export async function readToolResult(response: Response): Promise<ToolResult> {
  const message = await readRpc(response);
  if (message.result === undefined) {
    throw new Error(`expected a result, got ${JSON.stringify(message)}`);
  }
  return message.result as unknown as ToolResult;
}
