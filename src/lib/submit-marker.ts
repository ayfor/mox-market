// The one-shot submit marker S5.1 consumes (C1.28 = A: written in the
// browser, never to the server; C2-B.10's key). Split from entry-submit.ts,
// which re-exports it, so client modules that only clear or read a marker
// import nothing else. Client-safe: no imports at all.

/** The sessionStorage key prefix of the submit marker (C2-B.10). */
const MARKER_PREFIX = "mm:submit:";

/** The marker key a submit writes for `href`. */
export function submitMarkerKey(href: string): string {
  return MARKER_PREFIX + href;
}

/**
 * The marker key the result page reads for its own URL (S5.1 imports it):
 * equal to submitMarkerKey(href) once the browser has navigated to href.
 */
export function consumerMarkerKey(
  location: Pick<Location, "pathname" | "search">,
): string {
  return MARKER_PREFIX + location.pathname + location.search;
}

/** Where the marker is written; the browser's by default. */
export interface MarkerEnv {
  readonly storage: () =>
    | Pick<Storage, "setItem" | "removeItem">
    | null
    | undefined;
  readonly uuid: () => string;
}

const browserEnv: MarkerEnv = {
  storage: () => globalThis.sessionStorage,
  uuid: () => globalThis.crypto.randomUUID(),
};

/**
 * Writes a fresh UUID under submitMarkerKey(href) and returns true. Storage
 * that is blocked, full or missing, or a missing crypto.randomUUID (an
 * insecure origin), returns false instead of throwing: the marker is skipped
 * and the navigation still happens.
 */
export function markSubmit(href: string, env: MarkerEnv = browserEnv): boolean {
  try {
    const storage = env.storage();
    if (!storage) return false;
    storage.setItem(submitMarkerKey(href), env.uuid());
    return true;
  } catch {
    return false;
  }
}

/**
 * Removes the marker for `href` and returns true; false instead of a throw
 * when storage is blocked or missing. A form calls it for a submit that a
 * newer one superseded while it was pending (S2.4 ADV-5): that push never
 * lands, so its marker would otherwise wait in the tab for an unrelated
 * visit to the same URL and S5.1 would log that visit as a submit.
 */
export function clearSubmitMarker(
  href: string,
  env: MarkerEnv = browserEnv,
): boolean {
  try {
    const storage = env.storage();
    if (!storage) return false;
    storage.removeItem(submitMarkerKey(href));
    return true;
  } catch {
    return false;
  }
}
