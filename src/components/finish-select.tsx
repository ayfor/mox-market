"use client";

// FinishSelect (S2.3d6; AC-4, AC-9, AC-11; C2-B.12): a Headless UI Listbox
// over the shown printing's offered finishes, normal before foil; etched is
// never offered (C1.08 = A). Its value is the requested finish even when the
// printing does not offer it (AC-9: "Normal" shown, "Foil" offered), and
// with no offered finish it is disabled. Names come from FINISH_LABELS.
// Presentational, like PrintingSelect.
//
// S2.5 (AC-9, S2.5d8): beside the Listbox, a group of toggle buttons, one
// per offered finish in FINISH order, which CSS shows below 768 px and hides
// the Listbox there (and the reverse at 768 px and up). In the AC-9 state the
// requested finish is a pressed, disabled toggle in its place. A toggle
// commits on click (Enter and Space are native clicks), never on an arrow
// key, and the pressed one commits nothing.
import {
  FINISH_LABELS,
  UI_COPY,
  type ShownFinish,
} from "@/lib/recommendation/ui-copy";
import {
  Field,
  Label,
  Listbox,
  ListboxButton,
  ListboxOption,
  ListboxOptions,
} from "@headlessui/react";
import type { Ref } from "react";
import { SelectChevron } from "./select-chevron";

export interface FinishSelectProps {
  /** The shown printing's offered finishes. */
  readonly options: readonly ShownFinish[];
  /** The requested finish. */
  readonly value: ShownFinish;
  /** Called once per commit (Enter or a click), never on arrow keys. */
  readonly onCommit: (finish: ShownFinish) => void;
  readonly buttonRef?: Ref<HTMLButtonElement>;
  /** The toggle group, so a switch can focus its pressed toggle (S2.5d8). */
  readonly toggleGroupRef?: Ref<HTMLDivElement>;
}

/** FINISH order: the toggles render normal before foil. */
const FINISH_ORDER = Object.keys(FINISH_LABELS) as ShownFinish[];

/** Only the finishes FINISH_LABELS names, so etched never renders. */
const isShownFinish = (finish: string): finish is ShownFinish =>
  Object.hasOwn(FINISH_LABELS, finish);

export function FinishSelect({
  options,
  value,
  onCommit,
  buttonRef,
  toggleGroupRef,
}: FinishSelectProps) {
  const offered = options.filter(isShownFinish);
  const toggles = FINISH_ORDER.filter(
    (finish) => offered.includes(finish) || finish === value,
  );
  return (
    <Field className="mm-selector mm-selector--finish">
      <div
        ref={toggleGroupRef}
        className="mm-finish-toggles"
        role="group"
        aria-label={UI_COPY.finishLabel}
      >
        {toggles.map((finish) => {
          const pressed = finish === value;
          const enabled = offered.includes(finish);
          return (
            <button
              key={finish}
              type="button"
              className="mm-finish-toggle"
              aria-pressed={pressed}
              disabled={!enabled}
              onClick={() => {
                if (!pressed && enabled) onCommit(finish);
              }}
            >
              {FINISH_LABELS[finish]}
            </button>
          );
        })}
      </div>
      <Label className="mm-selector-label">{UI_COPY.finishLabel}</Label>
      <Listbox
        value={value}
        onChange={onCommit}
        disabled={offered.length === 0}
      >
        <ListboxButton ref={buttonRef} className="mm-selector-button">
          <span className="mm-selector-value">{FINISH_LABELS[value]}</span>
          <SelectChevron />
        </ListboxButton>
        <ListboxOptions modal={false} className="mm-selector-options">
          {offered.map((finish) => (
            <ListboxOption
              key={finish}
              value={finish}
              className="mm-selector-option"
            >
              {FINISH_LABELS[finish]}
            </ListboxOption>
          ))}
        </ListboxOptions>
      </Listbox>
    </Field>
  );
}
