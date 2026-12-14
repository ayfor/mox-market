"use client";

// F7 W1's browser half (S7.1d4 to S7.1d6; C4.20): the Share button. It
// copies the canonical result URL built on the server from the rendered
// evaluation (shareHref, through resultHref), prefixed with this page's
// origin; it never reads location.href. The clipboard is probed only in the
// click handler, so the server render and the first client render are the
// same markup and hydration shifts nothing.
//   success   the polite status region says "Link copied."; focus stays
//   refusal   (a rejected write, or no clipboard: an insecure context, some
//             in-app browsers) a read-only field labelled "Copy this link"
//             holds the URL, focused with all of its text selected, on
//             every refused press, a repeat included (S7.1d19, critique
//             S71-A11Y-1)
// The confirmation is not timed: it stays until the next press or until a
// new evaluation replaces the panel, and asks nothing of the user (S7.1d6).
// The status element is always rendered, empty until used, so its text is
// announced; a repeat press clears it first, so it is announced again. The
// status is the row's mm-rec-action-status and the field's box its
// mm-rec-action-panel, so the row places them after every button (S7.1d18,
// critique S71-LAYOUT-2). No toast, no dependency, no Web Share API. Every string
// comes from SHARE_COPY.
import { SHARE_COPY } from "@/lib/copy/share";
import { useEffect, useId, useRef, useState } from "react";
import { flushSync } from "react-dom";
import "./share-action.css";

export interface ShareActionProps {
  /** The canonical result URL, relative to this origin (shareHref). */
  readonly href: string;
}

export function ShareAction({ href }: ShareActionProps) {
  const [status, setStatus] = useState("");
  const [manualUrl, setManualUrl] = useState<string | null>(null);
  const field = useRef<HTMLInputElement>(null);
  const fieldId = useId();

  // A counter, not the URL, drives the focus: a repeat refusal sets the same
  // URL, which React would skip, so it must still focus and select.
  const [refusals, setRefusals] = useState(0);

  useEffect(() => {
    const input = field.current;
    if (manualUrl === null || input === null) return;
    input.focus();
    input.setSelectionRange(0, manualUrl.length);
  }, [manualUrl, refusals]);

  async function share() {
    // Cleared before the write, so a repeated success is announced again.
    flushSync(() => setStatus(""));
    const url = `${window.location.origin}${href}`;
    const clipboard =
      typeof navigator === "undefined" ? undefined : navigator.clipboard;
    if (clipboard !== undefined && typeof clipboard.writeText === "function") {
      try {
        await clipboard.writeText(url);
        setManualUrl(null);
        setStatus(SHARE_COPY.copied);
        return;
      } catch {
        // Refused: fall through to the field.
      }
    }
    setManualUrl(url);
    setRefusals((count) => count + 1);
  }

  return (
    <div className="mm-rec-action">
      <button type="button" className="mm-share-button" onClick={share}>
        {SHARE_COPY.button}
      </button>
      <p className="mm-rec-action-status" role="status">
        {status}
      </p>
      {manualUrl !== null && (
        <div className="mm-rec-action-panel">
          <label className="mm-share-label" htmlFor={fieldId}>
            {SHARE_COPY.manualLabel}
          </label>
          <input
            ref={field}
            id={fieldId}
            className="mm-share-field"
            type="text"
            readOnly
            value={manualUrl}
            onFocus={(event) => event.currentTarget.select()}
          />
        </div>
      )}
    </div>
  );
}
