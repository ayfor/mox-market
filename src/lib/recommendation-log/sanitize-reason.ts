// F5's disagree reason, as stored (S5.2d5, S5.2 Deviation 9; AC-2, C1-E.6):
// plain text, trimmed, markup and control characters stripped, at most 200
// characters. Pure, no dependency: script and style elements go with their
// content, comments go, then any `<` followed by a letter, `/` or `!` through
// the next `>` goes; a bare `<` stays text and entities are not decoded.
// The passes repeat until nothing changes, so a split or nested tag
// (`<<b>script>`) cannot be put back together (PR #34 review, S52-ABUSE-1).
// Past STRIP_PASSES, if a tag could still form, every `<` and `>` goes. A
// `<` with no later `>` is text, never a tag to the end (S52-ABUSE-3).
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
const TAG = /<[a-zA-Z/!][^>]*>/g;
const TAG_OPEN = /<[a-zA-Z/!]/;

/** Most strip passes before the `<` and `>` scrub (each pass is linear). */
export const STRIP_PASSES = 16;

/**
 * Tags removed from the text before its last `>` only: every `<` start there
 * has a `>` ahead, so no match attempt scans to the end and fails (linear).
 */
function stripTags(text: string): string {
  const end = text.lastIndexOf(">") + 1;
  return text.slice(0, end).replace(TAG, "") + text.slice(end);
}

function stripPass(text: string): string {
  return stripTags(
    text
      .replace(SCRIPT_OR_STYLE, "")
      .replace(UNCLOSED_SCRIPT_OR_STYLE, "")
      .replace(COMMENT, ""),
  );
}

/** True when a `<` followed by a letter, `/` or `!` has a `>` after it. */
function couldHoldTag(text: string): boolean {
  const open = text.search(TAG_OPEN);
  return open !== -1 && text.lastIndexOf(">") > open;
}

/** The reason to store, or null when nothing is left (the flag alone is signal). */
export function sanitizeReason(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  let text = raw.slice(0, REASON_RAW_MAX).replace(CONTROL, "");
  for (let pass = 0; pass < STRIP_PASSES; pass++) {
    const next = stripPass(text);
    if (next === text) break;
    text = next;
  }
  if (couldHoldTag(text)) text = text.replace(/[<>]/g, "");
  text = text.trim();
  const capped = Array.from(text).slice(0, REASON_MAX_CHARS).join("").trim();
  return capped === "" ? null : capped;
}
