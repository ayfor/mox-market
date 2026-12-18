// The server's instructions (S12.1d17; AC-12): F12's description, a blank
// line, then the site's three footer lines, imported from legal.ts and
// never retyped. Returned on server/discover and on a 2025-era initialize.
// Kept out of src/lib/copy because it holds newlines, which copy hygiene
// refuses in a copy string (S12.1 Deviation 7).
import { SITE_FOOTER_LINES } from "@/lib/copy/legal";
import { MCP_COPY } from "@/lib/copy/mcp";

export const MCP_INSTRUCTIONS =
  MCP_COPY.serverDescription + "\n\n" + SITE_FOOTER_LINES.join("\n");
