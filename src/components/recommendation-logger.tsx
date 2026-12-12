"use client";

// F5 W1 and W2's browser half (S5.1d9, S5.1d10, S5.1d12; C1.28 = A,
// C2-B.1, C2-B.10). Rendered around every ok panel, insufficient_data
// included. On mount it sends the panel's LogRequest to the Server Action
// exactly once, and only when this page was reached by a user action:
//   a switch   the selectors parked a log for this page (W2), or
//   a submit   an entry form left its one-shot marker for this URL (W1),
//              which is removed before the action is called.
// A reload, Back or Forward, a prefetch, a shared link or a direct GET finds
// neither and sends nothing. It renders nothing of its own, never delays the
// panel, and gives the row id (or null) to useLogRowId() for S5.2's control.
// The id lives only in client state, never in the server-rendered HTML.
//
// Both triggers are always consumed together, and LogTriggerHandoff consumes
// them on the panels that cannot log, so no trigger outlives the navigation
// it belongs to (PR #28 review, S51-UNHAPPY-1).
import { consumerMarkerKey } from "@/lib/entry-submit";
import type { LogRequest, LogResult } from "@/lib/recommendation-log/types";
import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useResultNavigation } from "./result-navigation";

const LogRowIdContext = createContext<string | null>(null);

/** This panel's recommendation_log row id; null until (and unless) one is written. */
export function useLogRowId(): string | null {
  return useContext(LogRowIdContext);
}

/** The Server Action's shape (logRecommendation in src/app/[card]/actions.ts). */
export type LogAction = (request: LogRequest) => Promise<LogResult>;

export interface RecommendationLoggerProps {
  /** The panel's own query, as the server validated it. */
  readonly request: LogRequest;
  /** The Server Action, passed down by the server component. */
  readonly action: LogAction;
  readonly children?: ReactNode;
}

/**
 * Removes this URL's submit marker and returns true when there was one.
 * Storage that is blocked, missing or throws returns false: no marker, no
 * log, and nothing thrown.
 */
function takeSubmitMarker(): boolean {
  try {
    const storage = window.sessionStorage;
    const key = consumerMarkerKey(window.location);
    if (storage.getItem(key) === null) return false;
    storage.removeItem(key);
    return true;
  } catch {
    return false;
  }
}

export function RecommendationLogger({
  request,
  action,
  children,
}: RecommendationLoggerProps) {
  const { takeSwitchLog } = useResultNavigation();
  const [rowId, setRowId] = useState<string | null>(null);
  // Strict Mode mounts twice; the log goes out once.
  const sent = useRef(false);

  useEffect(() => {
    if (sent.current) return;
    const href = window.location.pathname + window.location.search;
    // Both are taken, so neither is left for a later visit (S51-UNHAPPY-1).
    const switched = takeSwitchLog(href);
    const submitted = takeSubmitMarker();
    if (!switched && !submitted) return;
    sent.current = true;
    Promise.resolve()
      .then(() => action(request))
      .then(
        (result) =>
          setRowId(typeof result?.rowId === "string" ? result.rowId : null),
        () => undefined,
      );
    // One log per mount: a new query remounts the keyed panel.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <LogRowIdContext.Provider value={rowId}>
      {children}
    </LogRowIdContext.Provider>
  );
}

/**
 * Rendered by the panels that cannot log (S51-UNHAPPY-1): the error panel
 * (`retryable`) and a lookup miss or validation message. On mount it takes
 * this page's parked switch log and submit marker, so neither logs a later
 * reload, Back or Forward. The error panel parks them again, in memory only,
 * for its Retry: the retry's ok panel logs once (F5 counts an explicit
 * re-evaluate), while a reload loses them. Renders nothing; writes nothing.
 */
export function LogTriggerHandoff({ retryable }: { retryable: boolean }) {
  const { takeSwitchLog, logSwitch } = useResultNavigation();
  useEffect(() => {
    const href = window.location.pathname + window.location.search;
    const switched = takeSwitchLog(href);
    const submitted = takeSubmitMarker();
    if (retryable && (switched || submitted)) logSwitch(href);
    // Once per mount, like the logger.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return null;
}
