// GET /api/cards/printings?name= (UI patch 2026-10-30): the printings the
// entry forms' optional Set picker offers for one exact card name, proxied
// server-side through scryfall.ts (throttle, User-Agent, timeout). The same
// list and order as the result page's PrintingSelect (selectablePrintings),
// with only what an option needs: id, set name, set code, collector number
// and the printing line built here, so no client module holds template
// code. No prices. Successes are cacheable on the CDN for an hour; every
// failure is no-store. Reads and writes nothing.
//
// Review PS-1: Scryfall calls wait at most PRINTINGS_MAX_QUEUE_MS in the
// throttle queue (autocomplete's cap), so this side traffic never crowds out
// result-page lookups, and they follow the client's abort signal, so a
// client that went away stops the paging. Only `name` is accepted: any other
// parameter is a 400, so a cache-busting `?cb=` cannot reach Scryfall.
import {
  PRINTINGS_CACHE_SECONDS,
  PRINTINGS_MAX_QUEUE_MS,
} from "@/lib/evaluation/consts";
import { parseCardParam } from "@/lib/evaluation/result-params";
import { loadPrintingChoices } from "@/lib/printing-choices";

// S12.1 (Deviation 2): the lookup lives in src/lib/printing-choices.ts,
// shared with F12's find_printings; this route keeps its guard, headers,
// status codes and log lines.
export type { PrintingChoice } from "@/lib/printing-choices";

const NO_STORE = { "Cache-Control": "no-store" } as const;
const CACHED = {
  "Cache-Control": `public, max-age=0, s-maxage=${PRINTINGS_CACHE_SECONDS}`,
} as const;

/**
 * The name, or null unless `name` is the only parameter and holds one value
 * that passes the result route's card guard (parseCardParam: trimmed, 1 to
 * 141 code points, no control character, lone surrogate or dot segment).
 */
function nameOf(url: string): string | null {
  const params = new URL(url).searchParams;
  if ([...params.keys()].some((key) => key !== "name")) return null;
  const values = params.getAll("name");
  return values.length === 1 ? parseCardParam(values[0]) : null;
}

const upstream = (stage: string, error: unknown) => {
  const name = error instanceof Error ? error.name : typeof error;
  console.error(`[printings] ${stage}: ${name}`);
  return Response.json(
    { error: "upstream" },
    { status: 502, headers: NO_STORE },
  );
};

export async function GET(request: Request): Promise<Response> {
  const name = nameOf(request.url);
  if (name === null) {
    return Response.json(
      { error: "invalid_name" },
      { status: 400, headers: NO_STORE },
    );
  }

  const result = await loadPrintingChoices(name, {
    maxQueueMs: PRINTINGS_MAX_QUEUE_MS,
    signal: request.signal,
  });
  switch (result.status) {
    case "not_found":
      return Response.json(
        { error: "not_found" },
        { status: 404, headers: NO_STORE },
      );
    case "upstream":
      return upstream(result.stage, result.error);
    case "ok":
      return Response.json({ data: result.data }, { headers: CACHED });
  }
}
