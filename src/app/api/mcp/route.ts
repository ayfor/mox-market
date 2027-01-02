// /api/mcp (S12.1; Design F12, Draft): a remote, read-only MCP server with
// evaluate_price and find_printings, over Streamable HTTP for 2026-07-28 and
// 2025-era clients. Off unless MCP_ENABLED is exactly "1": every method
// answers 404 first (AC-2). A present Origin other than the live site or
// localhost is 403 (AC-11); a body over 64 KiB is 413. Nothing is written:
// no database row, no cookie, no recommendation log (AC-8). The merge is
// held on Josh's three gates: the new dependencies, open access (D2) and the
// market price in the result (D4).
import { defaultMcpDeps } from "@/lib/mcp/deps";
import { createMcpRoute } from "@/lib/mcp/route-guard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const route = createMcpRoute(defaultMcpDeps);

export {
  route as DELETE,
  route as GET,
  route as HEAD,
  route as OPTIONS,
  route as PATCH,
  route as POST,
  route as PUT,
};
