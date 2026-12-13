"use server";

// F5's one write entry point (S5.1d8; AGENTS.md Writes, C1.28): a Server
// Action, posted by the result panel's logger after a submit or a switch.
// Never called by a render or a GET handler, and never throws to the client.
import { logRecommendationWith } from "@/lib/recommendation-log/log-recommendation";
import type { LogRequest, LogResult } from "@/lib/recommendation-log/types";

/** Logs one recommendation; resolves { rowId } or { rowId: null }. */
export async function logRecommendation(
  request: LogRequest,
): Promise<LogResult> {
  return logRecommendationWith(request);
}
