"use client";

// The result page's printing and finish selectors (S2.3d6, S2.3d7; AC-5,
// AC-6, AC-12). One change handler, commitSelection, turns a commit into a
// query-only navigation inside the shared transition: nextSelection decides
// the new selection (a finish switch keeps the shown printing), and
// selectionHref keeps the URL's price and the path segment as they are. A
// switch writes no submit marker: S2.4's marker means a form submit. S5.1
// (C2-B.4, S5.1d10): commitSelection, after navigating, parks the switch's
// one recommendation log for the page it pushed; that page's logger sends it.
// When the selectors mount on the page a switch pushed, focus returns to the
// control that changed.
import type { ShownFinish } from "@/lib/recommendation/ui-copy";
import {
  nextSelection,
  selectionHref,
  type SelectionChange,
} from "@/lib/selection-href";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef } from "react";
import { FinishSelect } from "./finish-select";
import { PrintingSelect } from "./printing-select";
import { useResultNavigation, type FocusTarget } from "./result-navigation";
import "./selection-controls.css";

/** One PrintingSelect option, as the server builds it. */
export interface SelectionOption {
  readonly id: string;
  readonly label: string;
  /** The printing's offered finishes, normal before foil. */
  readonly finishes: readonly ShownFinish[];
}

export interface SelectionControlsProps {
  readonly options: readonly SelectionOption[];
  /** The evaluated printing. */
  readonly printingId: string;
  readonly printingLabel: string;
  /** The evaluated printing's chip label below 768 px, e.g. "MH2 · #12" (S2.5 AC-8). */
  readonly printingChip?: string;
  /** The requested finish (the URL's), which FinishSelect shows. */
  readonly finish: ShownFinish;
  /** The evaluated printing's offered finishes. */
  readonly offeredFinishes: readonly ShownFinish[];
}

export function SelectionControls({
  options,
  printingId,
  printingLabel,
  printingChip,
  finish,
  offeredFinishes,
}: SelectionControlsProps) {
  const navigation = useResultNavigation();
  const searchParams = useSearchParams();
  const printingButton = useRef<HTMLButtonElement>(null);
  const finishButton = useRef<HTMLButtonElement>(null);
  const finishToggles = useRef<HTMLDivElement>(null);
  const { takeFocus } = navigation;

  // A switch unmounted the control just used; this mount takes the request,
  // and focuses the control only on the page that switch pushed (ADV-2): a
  // Back or Forward to another selection takes no focus.
  const shownHref = selectionHref(searchParams, {
    printing: printingId,
    finish,
  });
  // A dock request is left for the price dock (S2.5d9). A finish switch
  // focuses the pressed toggle where the toggles are the shown presentation
  // (below 768 px, S2.5d8), else the Listbox button.
  useEffect(() => {
    const request = takeFocus(["printing", "finish"]);
    if (request === null || request.href !== shownHref) return;
    if (request.target === "printing") {
      printingButton.current?.focus();
      return;
    }
    const group = finishToggles.current;
    const pressed = group?.querySelector<HTMLButtonElement>(
      '[aria-pressed="true"]',
    );
    if (group && pressed && group.getClientRects().length > 0) pressed.focus();
    else finishButton.current?.focus();
  }, [takeFocus, shownHref]);

  /** The single change handler (C2-B.4). */
  const commitSelection = (change: SelectionChange, control: FocusTarget) => {
    const next = nextSelection(
      { printingId, finish, offeredFinishes },
      change,
      options,
    );
    if (next === null) return;
    const nextHref = selectionHref(searchParams, next);
    navigation.navigate(nextHref, { focus: control });
    // A switch is query-only, so the page it pushed keeps this pathname.
    navigation.logSwitch(window.location.pathname + nextHref);
  };

  return (
    <div className="mm-selector-row">
      <PrintingSelect
        buttonRef={printingButton}
        options={options}
        value={printingId}
        valueLabel={printingLabel}
        chipLabel={printingChip}
        onCommit={(id) => commitSelection({ printing: id }, "printing")}
      />
      <FinishSelect
        buttonRef={finishButton}
        toggleGroupRef={finishToggles}
        options={offeredFinishes}
        value={finish}
        onCommit={(next) => commitSelection({ finish: next }, "finish")}
      />
    </div>
  );
}
