// POST /api/recommendation-log/disagree: F5 W2's entry point (S5.2d2; AGENTS.md
// Writes, C1.28). A plain POST route handler, not a Server Action, by Josh's
// ruling of 2026-12-13 ("go with (a)", S5.2 Deviation 6, Risk 1): a Server
// Action that sets the mm_session cookie makes the router re-render the result
// page, and a Scryfall failure in that re-render replaced the panel and its
// confirmation with the error panel. A fetch to this route re-renders nothing.
//
// What the action got for free is done here: POST only (every other method is
// 405 and writes nothing), same-origin only (Origin must name this host and
// Sec-Fetch-Site, when sent, must be same-origin; 403 otherwise), JSON only
// (415), a small body (413), Cache-Control: no-store on every answer, never
// cached or prerendered. A request that passes those checks gets 200 and
// { status } only, as the action answered (C1.62): disagreeWith validates the
// row id before any query, cleans and caps the reason, and is bounded and
// fail-soft. The session cookie is read from the request and, when absent or
// malformed, issued on this response (S5.2d6). Only the session cookie and
// the four request headers above are read; no IP, user agent or forwarded-for.
import { disagreeWith } from "@/lib/recommendation-log/disagree";
import type { DisagreeResult } from "@/lib/recommendation-log/types";
import {
  sessionKey,
  type SessionCookieOptions,
} from "@/lib/session/anonymous-session";
import { NextResponse, type NextRequest } from "next/server";

export const dynamic = "force-dynamic";

/** The largest body accepted, in bytes: a row id and a 200-character reason fit many times over. */
export const DISAGREE_BODY_MAX_BYTES = 4096;

const NO_STORE = { "Cache-Control": "no-store" } as const;

function refuse(status: number, extra: Record<string, string> = {}) {
  return new NextResponse(null, { status, headers: { ...NO_STORE, ...extra } });
}

/** True when the request comes from a page on this host (Server Actions' own check). */
function sameOrigin(request: NextRequest): boolean {
  const site = request.headers.get("sec-fetch-site");
  if (site !== null && site !== "same-origin") return false;
  const origin = request.headers.get("origin");
  if (origin === null) return false;
  const host =
    request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  if (host === null) return false;
  try {
    return new URL(origin).host === host.split(",")[0].trim();
  } catch {
    return false;
  }
}

const isJson = (request: NextRequest) =>
  /^application\/json\s*(;|$)/i.test(request.headers.get("content-type") ?? "");

/** The body as text, or null past the limit (Content-Length or the bytes read). */
async function cappedText(request: NextRequest): Promise<string | null> {
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > DISAGREE_BODY_MAX_BYTES) return null;
  if (request.body === null) return "";
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > DISAGREE_BODY_MAX_BYTES) {
      await reader.cancel().catch(() => {});
      return null;
    }
    chunks.push(value);
  }
  return new TextDecoder().decode(Buffer.concat(chunks));
}

/** Flags one logged recommendation as disagreed with. */
export async function POST(request: NextRequest): Promise<NextResponse> {
  if (!sameOrigin(request)) return refuse(403);
  if (!isJson(request)) return refuse(415);
  const text = await cappedText(request).catch(() => null);
  if (text === null) return refuse(413);

  let body: unknown = null;
  try {
    body = JSON.parse(text);
  } catch {
    // Malformed JSON is a malformed request: disagreeWith answers not_found
    // with no query (T2).
  }

  const issued: [string, string, SessionCookieOptions][] = [];
  let result: DisagreeResult;
  try {
    const key = sessionKey({
      get: (name) => request.cookies.get(name),
      set: (name, value, options) => issued.push([name, value, options]),
    });
    // No valid cookie came in when sessionKey issued one (finding 2).
    result = await disagreeWith(body, {
      sessionKey: key,
      freshSession: issued.length > 0,
    });
  } catch {
    result = { status: "not_found" };
  }
  const response = NextResponse.json(
    { status: result.status },
    { headers: NO_STORE },
  );
  for (const [name, value, options] of issued) {
    response.cookies.set(name, value, options);
  }
  return response;
}

const notAllowed = () => refuse(405, { Allow: "POST" });

/** Every other method: 405, nothing read or written (AGENTS.md Writes). */
export {
  notAllowed as DELETE,
  notAllowed as GET,
  notAllowed as HEAD,
  notAllowed as OPTIONS,
  notAllowed as PATCH,
  notAllowed as PUT,
};
