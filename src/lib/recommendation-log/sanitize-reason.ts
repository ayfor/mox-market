// F5's disagree reason, as stored (S5.2d5, S5.2 Deviation 9; AC-2, C1-E.6):
// plain text, trimmed, markup and control characters stripped, at most 200
// characters. Pure, no dependency: script and style elements go with their
// content, comments go, then any `<` followed by a letter, `/` or `!` through
// the next `>` goes; a bare `<` stays text and entities are not decoded.
// Control characters are Unicode Cc (C0, DEL, C1), removed without a
// replacement. The cap counts code points, as Postgres varchar(200) counts
// characters, so an emoji is never split. The client's maxLength is a hint.

/** Raw input is cut to this many UTF-16 units before any pattern runs. */
export const REASON_RAW_MAX = 10_000;

/** The reason column's width: varchar(200) in 0002_recommendation_log. */
export const REASON_MAX_CHARS = 200;

const CONTROL = /[\u0000-\u001F\u007F-\u009F]/g;
const SCRIPT_OR_STYLE = /<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi;
const UNCLOSED_SCRIPT_OR_STYLE = /<(script|style)\b[\s\S]*$/i;
const COMMENT = /<!--[\s\S]*?(?:-->|$)/g;
const TAG = /<[a-zA-Z/!][^>]*(?:>|$)/g;

/** The reason to store, or null when nothing is left (the flag alone is signal). */
export function sanitizeReason(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const text = raw
    .slice(0, REASON_RAW_MAX)
    .replace(CONTROL, "")
    .replace(SCRIPT_OR_STYLE, "")
    .replace(UNCLOSED_SCRIPT_OR_STYLE, "")
    .replace(COMMENT, "")
    .replace(TAG, "")
    .trim();
  const capped = Array.from(text).slice(0, REASON_MAX_CHARS).join("").trim();
  return capped === "" ? null : capped;
}
