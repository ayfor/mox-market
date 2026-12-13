"use server";

// F5 W2's entry point (S5.2d2; AGENTS.md Writes, C1.28): a Server Action,
// posted by the Disagree control. Never called by a render or a GET handler,
// and never throws to the client. It reads only the anonymous session cookie
// (issuing it when absent, S5.2d6), and answers { status } only.
import { disagreeWith } from "@/lib/recommendation-log/disagree";
import type {
  DisagreeRequest,
  DisagreeResult,
} from "@/lib/recommendation-log/types";
import { sessionKey } from "@/lib/session/anonymous-session";
import { cookies } from "next/headers";

/** Flags one logged recommendation as disagreed with. */
export async function disagreeRecommendation(
  request: DisagreeRequest,
): Promise<DisagreeResult> {
  try {
    const key = sessionKey(await cookies());
    return await disagreeWith(request, { sessionKey: key });
  } catch {
    return { status: "not_found" };
  }
}
