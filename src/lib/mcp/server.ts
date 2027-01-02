import "server-only";

// F12's MCP handler (S12.1d10, S12.1d16, S12.1d17): mcp-handler 2 over the
// MCP SDK 2, serving the 2026-07-28 revision natively and 2025-era clients
// through the SDK's stateless legacy fallback, from one Web-standard
// handler. The server builds per request, with the two tools only (no
// prompts, no resources). subscriptions/listen is refused without a stream,
// since the server has nothing to notify, and so tools.listChanged is
// declared false: the SDK fills an unset flag with true (review P1). mcp-handler's onEvent and
// verboseLogs stay unset and telemetry is off: its events carry the whole
// request body, card names and prices included (AC-13).
import { createMcpHandler } from "mcp-handler";
import packageJson from "../../../package.json";
import { MCP_SERVER_NAME } from "./consts";
import type { McpDeps } from "./deps";
import { MCP_INSTRUCTIONS } from "./instructions";
import { registerTools } from "./tools";

export type McpHttpHandler = (request: Request) => Promise<Response>;

export function createMoxMcpHandler(deps: McpDeps): McpHttpHandler {
  return createMcpHandler((server) => registerTools(server, deps), {
    serverInfo: { name: MCP_SERVER_NAME, version: packageJson.version },
    instructions: MCP_INSTRUCTIONS,
    capabilities: { tools: { listChanged: false } },
    maxSubscriptions: 0,
    telemetry: false,
  });
}
