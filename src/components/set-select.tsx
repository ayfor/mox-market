"use client";

// The entry forms' optional Set picker (UI patch 2026-10-30): a Headless UI
// Listbox like the result page's PrintingSelect, with its classes and
// chevron, so arrow keys move the active option and only Enter or a click
// commits, and its visible label names it (the label's for= reaches the
// button). Its first option, "Any set" (value ""), is the default and leaves
// the printing to the result page. Until the card field holds a name the
// printings route resolved it is aria-disabled, not disabled (review UI-3):
// Tab still reaches it and its state ("Loading sets", "Sets unavailable")
// is announced through its name (no aria-busy: the result page reserves
// that for its skeleton), while Headless UI ignores clicks and keys on it. Enter on
// the closed button opens the list rather than submitting the form (UI-7).
//
// useCardPrintings fetches GET /api/cards/printings when the user picks a
// suggestion, leaves the card field or focuses the picker, after a short
// debounce; a newer request aborts the older one, only the newest may
// answer, and unmounting aborts it. A name the card guard rejects (a lone
// surrogate, a control character) is never sent and never sits on "Loading
// sets" (PS-2). Results are keyed by the trimmed name they answer, so the
// picker only ever shows the printings of the name now in the field, and
// the forms key the chosen printing by trimmed card text the same way.
//
// S2.7 (AC-2, S2.7d8): while the lookup's fetch is in flight the button also
// holds the LoadingIndicator before its chevron, revealed 300 ms after the
// fetch starts by CSS; during the debounce it reads "Loading sets" alone.
// It is aria-hidden: the button's name ("Set Loading sets") announces it.
//
// S2.12 (AC-4 to AC-6; S2.12d6 to S2.12d10): while the trimmed card text is
// empty the picker needs a card. Its wrapper carries data-needs-card, which
// dims the button, and a tooltip, UI_COPY.setNeedsCard, sits in the picker's
// own Field as a Headless UI Description, so it is also the button's
// accessible description. CSS shows it on hover and focus, so the server
// HTML and the hydrated page agree; Escape hides it until the pointer leaves
// or focus moves (WCAG 1.4.13), from inside the picker or, while the pointer
// is over it, from any field (critique A11Y-2). On touch it lets taps through
// (critique A11Y-1), and the button clips its own content so S2.7's Set
// indicator never re-layers the landing gem (critique S212-FLICKER-1). Capture-phase guards keep the list shut and
// Enter from submitting. While the button is aria-disabled Headless UI
// prevents every key's default, Tab included, so the wrapper lets Tab pass
// to the browser instead and focus moves on (S2.12 Deviation 6).
import { SET_PICKER_LABELS } from "@/lib/copy/result-labels";
import { PRINTINGS_LOOKUP_DEBOUNCE_MS } from "@/lib/evaluation/consts";
import { parseCardParam } from "@/lib/evaluation/result-params";
import { UI_COPY } from "@/lib/recommendation/ui-copy";
import {
  Description,
  Field,
  Label,
  Listbox,
  ListboxButton,
  ListboxOption,
  ListboxOptions,
} from "@headlessui/react";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type SyntheticEvent,
} from "react";
import { LoadingIndicator } from "./loading-indicator";
import { SelectChevron } from "./select-chevron";
import "./selection-controls.css";
import "./set-select.css";

/** One printing as the route sends it. */
export interface PrintingChoice {
  readonly id: string;
  readonly setName: string;
  readonly setCode: string;
  readonly collectorNumber: string;
  readonly label: string;
}

/** The printings lookup for one trimmed name. */
export type PrintingsLookup =
  | {
      readonly name: string;
      readonly status: "loading";
      /** The fetch is out: the debounce has run (critique S27-SPEC-1). */
      readonly fetching?: true;
    }
  | {
      readonly name: string;
      readonly status: "ready";
      readonly printings: readonly PrintingChoice[];
    }
  /** No such card (404), or a name the route rejects (400). */
  | { readonly name: string; readonly status: "missing" }
  /** The route or Scryfall failed. */
  | { readonly name: string; readonly status: "error" };

/** A chosen printing, tied to the trimmed card text it was chosen under. */
export interface SetChoice {
  readonly card: string;
  readonly printing: string;
}

/** No set chosen. */
export const ANY_SET: SetChoice = Object.freeze({ card: "", printing: "" });

/** The choice of `printing` under `card`, keyed by the trimmed text (UI-8). */
export function setChoiceFor(card: string, printing: string): SetChoice {
  return { card: card.trim(), printing };
}

/** The chosen printing id while the trimmed card text is unchanged, else "". */
export function chosenPrinting(choice: SetChoice, card: string): string {
  return choice.card === card.trim() ? choice.printing : "";
}

const isChoice = (value: unknown): value is PrintingChoice => {
  if (value === null || typeof value !== "object") return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.id === "string" &&
    typeof v.setName === "string" &&
    typeof v.setCode === "string" &&
    typeof v.collectorNumber === "string" &&
    typeof v.label === "string"
  );
};

/** The route's printings, or null for a body that is not a choice array. */
function choicesOf(body: unknown): PrintingChoice[] | null {
  const data = (body as { data?: unknown } | null)?.data;
  return Array.isArray(data) && data.every(isChoice) ? data : null;
}

export function useCardPrintings() {
  const [lookup, setLookup] = useState<PrintingsLookup | null>(null);
  const current = useRef<PrintingsLookup | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inFlight = useRef<AbortController | null>(null);
  /** Bumped on every request, so only the newest may answer. */
  const generation = useRef(0);

  const show = useCallback((next: PrintingsLookup) => {
    current.current = next;
    setLookup(next);
  }, []);

  const cancel = useCallback(() => {
    generation.current += 1;
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
    inFlight.current?.abort();
    inFlight.current = null;
  }, []);

  useEffect(() => () => cancel(), [cancel]);

  /** Look up `card`'s printings, unless that name is loading or loaded. */
  const request = useCallback(
    (card: string) => {
      const trimmed = card.trim();
      if (trimmed === "") return;
      const known = current.current;
      if (known?.name === trimmed && known.status !== "error") return;
      cancel();
      // A name the card guard rejects is never sent (PS-2).
      const name = parseCardParam(trimmed);
      if (name === null) {
        show({ name: trimmed, status: "missing" });
        return;
      }
      const mine = generation.current;
      show({ name, status: "loading" });
      timer.current = setTimeout(() => {
        timer.current = null;
        const controller = new AbortController();
        inFlight.current = controller;
        show({ name, status: "loading", fetching: true });
        // Built inside the chain, so any throw ends in the error state.
        Promise.resolve()
          .then(() =>
            fetch(`/api/cards/printings?name=${encodeURIComponent(name)}`, {
              signal: controller.signal,
            }),
          )
          .then(async (res): Promise<PrintingsLookup> => {
            if (res.status === 404 || res.status === 400) {
              return { name, status: "missing" };
            }
            const printings = res.ok ? choicesOf(await res.json()) : null;
            return printings === null
              ? { name, status: "error" }
              : { name, status: "ready", printings };
          })
          .catch((): PrintingsLookup => ({ name, status: "error" }))
          .then((next) => {
            if (mine !== generation.current) return;
            inFlight.current = null;
            show(next);
          });
      }, PRINTINGS_LOOKUP_DEBOUNCE_MS);
    },
    [cancel, show],
  );

  return { lookup, request };
}

/** The keys that open a closed Listbox, or submit the form (UI-7). */
const OPENING_KEYS = new Set([" ", "Enter", "ArrowDown", "ArrowUp"]);

export interface SetSelectProps {
  /** The card field's text now. */
  readonly card: string;
  readonly lookup: PrintingsLookup | null;
  /** The chosen printing id, or "" for any set. */
  readonly value: string;
  readonly onChange: (printing: string) => void;
  /** The picker was focused: look the card's printings up (UI-3). */
  readonly onRequest?: () => void;
  /** The wrapper's whole class string. */
  readonly className: string;
  /** The visible label's whole class string. */
  readonly labelClassName: string;
  /** The open list's whole class string. */
  readonly optionsClassName?: string;
}

export function SetSelect({
  card,
  lookup,
  value,
  onChange,
  onRequest,
  className,
  labelClassName,
  optionsClassName = "mm-selector-options mm-set-options",
}: SetSelectProps) {
  // Only a lookup for the name in the field counts.
  const shown = lookup !== null && lookup.name === card.trim() ? lookup : null;
  const printings = shown?.status === "ready" ? shown.printings : [];
  const unavailable = printings.length === 0;
  const loading = shown?.status === "loading";
  // The indicator's reveal counts from the fetch, not the debounce, so an
  // answer inside 300 ms of its request never paints it (S27-SPEC-1).
  const fetching = shown?.status === "loading" && shown.fetching === true;
  const anyLabel = loading
    ? SET_PICKER_LABELS.loading
    : shown?.status === "error"
      ? SET_PICKER_LABELS.unavailable
      : SET_PICKER_LABELS.any;
  const selected = printings.find((p) => p.id === value);
  // S2.12d6: whitespace alone is no card, as chosenPrinting and request() hold.
  const needsCard = card.trim() === "";
  const [dismissed, setDismissed] = useState(false);
  if (!needsCard && dismissed) setDismissed(false);
  // Critique A11Y-2: a tooltip shown by hover while focus is in another
  // field is dismissed by Escape too, so Escape is heard on the document
  // while the pointer is over the picker (WCAG 1.4.13).
  const [hovered, setHovered] = useState(false);
  useEffect(() => {
    if (!needsCard || !hovered) return;
    const onEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setDismissed(true);
    };
    document.addEventListener("keydown", onEscape);
    return () => document.removeEventListener("keydown", onEscape);
  }, [needsCard, hovered]);

  // S2.12d7: while it needs a card nothing reaches Headless UI's handlers.
  const block = (event: SyntheticEvent) => {
    if (!needsCard) return;
    event.preventDefault();
    event.stopPropagation();
  };
  const onKeyDownCapture = (event: ReactKeyboardEvent) => {
    if (event.key === "Tab") {
      // Headless UI cancels every key on an aria-disabled button; Tab goes
      // to the browser, so focus moves on (S2.12 Deviation 6).
      if (unavailable) event.stopPropagation();
      return;
    }
    if (!needsCard) return;
    if (event.key === "Escape") {
      setDismissed(true);
      return;
    }
    if (OPENING_KEYS.has(event.key)) block(event);
  };

  return (
    <Field
      className={className}
      data-needs-card={needsCard || undefined}
      data-tooltip-dismissed={(needsCard && dismissed) || undefined}
      onPointerDownCapture={block}
      onMouseDownCapture={block}
      onClickCapture={block}
      onKeyDownCapture={onKeyDownCapture}
      onKeyUpCapture={(event) => {
        if (OPENING_KEYS.has(event.key)) block(event);
      }}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => {
        setHovered(false);
        setDismissed(false);
      }}
      onBlur={() => setDismissed(false)}
    >
      <Label className={labelClassName}>{SET_PICKER_LABELS.label}</Label>
      {needsCard && (
        <Description as="span" role="tooltip" className="mm-set-tooltip">
          {UI_COPY.setNeedsCard}
        </Description>
      )}
      <Listbox value={selected?.id ?? ""} onChange={onChange}>
        {({ open }: { open: boolean }) => (
          <>
            <ListboxButton
              className="mm-selector-button mm-set-button"
              aria-disabled={unavailable || undefined}
              onFocus={() => onRequest?.()}
              onKeyDown={(event) => {
                // Headless UI submits the form on Enter; open the list
                // instead, as ArrowDown does (UI-7).
                if (event.key !== "Enter" || open) return;
                event.preventDefault();
                event.currentTarget.dispatchEvent(
                  new KeyboardEvent("keydown", {
                    key: "ArrowDown",
                    bubbles: true,
                    cancelable: true,
                  }),
                );
              }}
            >
              <span className="mm-selector-value">
                {selected?.label ?? anyLabel}
              </span>
              {fetching && <LoadingIndicator />}
              <SelectChevron />
            </ListboxButton>
            <ListboxOptions modal={false} className={optionsClassName}>
              <ListboxOption value="" className="mm-selector-option">
                {SET_PICKER_LABELS.any}
              </ListboxOption>
              {printings.map((printing) => (
                <ListboxOption
                  key={printing.id}
                  value={printing.id}
                  className="mm-selector-option"
                >
                  {printing.label}
                </ListboxOption>
              ))}
            </ListboxOptions>
          </>
        )}
      </Listbox>
    </Field>
  );
}
