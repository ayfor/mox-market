// The Disagree control's transport (S5.2d2, Deviation 6 as ruled by Josh on
// 2026-12-13, "go with (a)"): a same-origin fetch to the POST route handler,
// so no Server Action, no router refresh and no re-render of the result page.
// Resolves the route's { status }; rejects on a network failure, a non-200
// answer or an unexpected body, which the control treats as the action's
// rejection did (the form reopens with its text, Deviation 15).
import type {
  DisagreeRequest,
  DisagreeResult,
} from "@/lib/recommendation-log/types";

/** The route handler's path (src/app/api/recommendation-log/disagree/route.ts). */
export const DISAGREE_PATH = "/api/recommendation-log/disagree";

const STATUSES: ReadonlySet<string> = new Set([
  "ok",
  "rate_limited",
  "not_found",
]);

/** Posts one disagree and answers its { status }. */
export async function postDisagree(
  request: DisagreeRequest,
): Promise<DisagreeResult> {
  const response = await fetch(DISAGREE_PATH, {
    method: "POST",
    credentials: "same-origin",
    cache: "no-store",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ rowId: request.rowId, reason: request.reason }),
  });
  if (response.status !== 200) throw new Error("disagree_http");
  const body: unknown = await response.json();
  const status = (body as { status?: unknown } | null)?.status;
  if (typeof status !== "string" || !STATUSES.has(status)) {
    throw new Error("disagree_body");
  }
  return { status: status as DisagreeResult["status"] };
}
