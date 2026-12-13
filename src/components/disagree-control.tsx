"use client";

// F5 W2's browser half (S5.2d10, S5.2d11; AC-4, AC-6, AC-7). Rendered as the
// reason line's next sibling in every ok panel. It follows the panel's log:
//   none or unlogged   nothing (AC-7: no row id, no control)
//   pending            an empty, aria-hidden slot that reserves the
//                      control's line, so the id's arrival shifts nothing
//                      (S5.2 Deviation 10)
//   logged             the control, in the same slot
// The control is a quiet text button; it opens an inline field and a solid
// submit (no modal). ok and not_found show the thanks and disable the
// trigger; rate_limited shows the rate-limit line and keeps the form; a
// rejected action reopens the form with no message (Deviations 14, 15).
// The status line is one live region, rendered empty with the control, so
// its text is announced when it changes; after a submit that ends the form,
// focus moves to it (PR #34 review, S52-IAC-3, S52-IAC-4).
// Every string comes from the copy module. While Josh has not worded the
// field label and the submit (DISAGREE_FORM_COPY, Deviation 1) it renders
// nothing at all.
import type {
  DisagreeRequest,
  DisagreeResult,
} from "@/lib/recommendation-log/types";
import {
  DISAGREE_FORM_COPY,
  UI_COPY,
  type DisagreeFormCopy,
} from "@/lib/recommendation/ui-copy";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import "./disagree-control.css";
import { LoadingIndicator } from "./loading-indicator";
import { useLogRowId, useLogState } from "./recommendation-logger";

/** The Server Action's shape (disagreeRecommendation in src/app/[card]/disagree-action.ts). */
export type DisagreeAction = (
  request: DisagreeRequest,
) => Promise<DisagreeResult>;

/** The client's hint; the server caps at 200 code points (S5.2d5). */
const REASON_MAX_LENGTH = 200;

type Phase = "closed" | "open" | "pending" | "rate_limited" | "done";

export interface DisagreeControlProps {
  readonly action: DisagreeAction;
  /** The held strings; DISAGREE_FORM_COPY by default (Deviation 1). */
  readonly formCopy?: DisagreeFormCopy;
}

export function DisagreeControl({
  action,
  formCopy = DISAGREE_FORM_COPY,
}: DisagreeControlProps) {
  const state = useLogState();
  const rowId = useLogRowId();
  const { fieldLabel, submit } = formCopy;
  if (fieldLabel === null || submit === null) return null;
  if (state === "none" || state === "unlogged") return null;
  const pending = state === "pending" || rowId === null;
  return (
    <div
      className="mm-disagree"
      data-disagree-slot=""
      data-state={pending ? "pending" : "ready"}
      aria-hidden={pending ? true : undefined}
    >
      {pending ? null : (
        <DisagreeForm
          action={action}
          rowId={rowId}
          fieldLabel={fieldLabel}
          submit={submit}
        />
      )}
    </div>
  );
}

function DisagreeForm({
  action,
  rowId,
  fieldLabel,
  submit,
}: {
  readonly action: DisagreeAction;
  readonly rowId: string;
  readonly fieldLabel: string;
  readonly submit: string;
}) {
  const [phase, setPhase] = useState<Phase>("closed");
  const [reason, setReason] = useState("");
  const inFlight = useRef(false);
  const input = useRef<HTMLInputElement>(null);
  const status = useRef<HTMLParagraphElement>(null);
  const fieldId = useId();

  useEffect(() => {
    if (phase === "open") input.current?.focus();
    // The form is gone and the trigger disabled: keep focus in the control.
    if (phase === "done") status.current?.focus();
  }, [phase]);

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (inFlight.current) return;
    inFlight.current = true;
    setPhase("pending");
    Promise.resolve()
      .then(() => action({ rowId, reason }))
      .then(
        (result) =>
          setPhase(result?.status === "rate_limited" ? "rate_limited" : "done"),
        () => setPhase("open"),
      )
      .finally(() => {
        inFlight.current = false;
      });
  };

  const done = phase === "done";
  const formShown =
    phase === "open" || phase === "pending" || phase === "rate_limited";
  return (
    <>
      <button
        type="button"
        className="mm-disagree-trigger"
        disabled={done || formShown}
        onClick={() => setPhase("open")}
      >
        {UI_COPY.disagreePrompt}
      </button>
      {formShown ? (
        <form className="mm-disagree-form" onSubmit={onSubmit}>
          <label className="mm-disagree-label" htmlFor={fieldId}>
            {fieldLabel}
          </label>
          <input
            ref={input}
            id={fieldId}
            className="mm-disagree-input"
            type="text"
            maxLength={REASON_MAX_LENGTH}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
          <button
            type="submit"
            className="mm-disagree-submit"
            disabled={phase === "pending"}
          >
            {phase === "pending" ? <LoadingIndicator /> : null}
            {submit}
          </button>
        </form>
      ) : null}
      <p
        ref={status}
        className="mm-disagree-status"
        role="status"
        tabIndex={-1}
      >
        {done
          ? UI_COPY.disagreeThanks
          : phase === "rate_limited"
            ? UI_COPY.disagreeRateLimited
            : null}
      </p>
    </>
  );
}
