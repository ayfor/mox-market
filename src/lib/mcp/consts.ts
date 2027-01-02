// F12's MCP server constants (S12.1). Imports nothing.

/** The server name clients see in serverInfo (S12.1d17). */
export const MCP_SERVER_NAME = "mox-market";

/**
 * The origin every result URL is built on (S12.1d7; Design F12): the live
 * site, also on previews and locally, so a link an assistant shares always
 * opens the page that reproduces the evaluation.
 */
export const MCP_SITE_ORIGIN = "https://mox-market.vercel.app";

/** The live site's hostname: the one non-local Origin allowed (S12.1d9). */
export const MCP_SITE_HOSTNAME = "mox-market.vercel.app";

/** The two tools' names, in tools/list order (AC-1). */
export const MCP_TOOL_NAMES = Object.freeze({
  evaluatePrice: "evaluate_price",
  findPrintings: "find_printings",
} as const);
