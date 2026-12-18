"use client";

// Card search (S2.1d15, C1.30): a Headless UI combobox over free text. The
// typed text is the form's card value; picking a suggestion replaces it.
// Suggestions come from GET /api/cards/autocomplete, 150 ms after the last
// keystroke at 2 or more trimmed characters; a newer keystroke aborts the
// older request, and any failure just shows no suggestions.
//
// Free text stays free (AC-20, ADV-2), without echoing the typed text as an
// option (Josh, Vercel comment PO9B-kBupXLo, 2026-12-13): the list shows
// only the suggestions, so one equal to the typed text shows once. Headless
// UI 2.2 still makes the first option active whenever the list opens
// (openCombobox sets defaultToFirstOption, and the activeOptionIndex
// selector returns the first option while nothing else is active), and its
// Enter and Tab handlers then select that option. So the field tracks
// whether the user has moved to an option: an arrow, Page key, or Home or
// End without Shift while the list is open with suggestions, or a real
// pointer move over an option. Typing, a new list, an arrow on the closed
// list and blur clear it; when the pointer leaves the list, Headless UI
// itself clears its active option, so Enter keeps the text again. Until the user
// moves, no option is shown as active, the input carries no
// aria-activedescendant, and Enter or Tab keep the typed text: Headless
// UI's pick of its default option is ignored, the search stops, onCommit
// gets the text, and Enter submits the form. The first arrow on a list goes
// to its first (Down) or last (Up) suggestion, by handing Headless UI Home
// or End, since its own arrow moves from whatever option it holds active.
// That also covers an arrow pressed before the list arrived, which
// clears Headless UI's default option. Once the user has moved, Enter or
// Tab picks the highlighted suggestion; a click always picks.
//
// After an ambiguous miss the form sets suggestOnFocus (S2.4 ADV-7): focusing
// the field searches for the text already in it and opens the list, so "Pick
// from the suggestions" has suggestions to pick from without a keystroke.
//
// The landing form uses it too (UI patch 2026-10-30): it passes its own
// input and list classes (whole strings), a name, placeholder and
// accessible name in place of a visible label. onCommit tells either form that the field settled on a name, when
// a suggestion is picked or the field loses focus, so the Set picker can
// look that name's printings up.
//
// S2.7 (AC-1, AC-6, S2.7d7): while a search request is in flight the field
// shows the LoadingIndicator at its end, revealed after 300 ms by CSS. It
// is set when the fetch starts and cleared in cancel() (a newer keystroke,
// text under 2 characters, a pick, unmount) and when the newest request
// settles, whatever the answer. It is aria-hidden and the input takes no
// aria-busy (review UI-3); the announcement waits on Josh (Deviation 1).
// S2.12 (AC-1, AC-2; S2.12d1): it mounts inside an always-present slot that
// clips, so Chrome bounds its animated layer there. Without that clip each
// mount and unmount moved the landing's outlined gem in or out of a
// composited layer, and the gem flickered between two rasters while typing.
import {
  AUTOCOMPLETE_DEBOUNCE_MS,
  AUTOCOMPLETE_MIN_CHARS,
  CARD_PARAM_MAX_CHARS,
} from "@/lib/evaluation/consts";
import {
  Combobox,
  ComboboxInput,
  ComboboxOption,
  ComboboxOptions,
} from "@headlessui/react";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ComponentPropsWithRef,
  type MouseEvent as ReactMouseEvent,
} from "react";
import "./card-combobox.css";
import { LoadingIndicator } from "./loading-indicator";

export interface CardComboboxProps {
  readonly id: string;
  readonly value: string;
  readonly onChange: (card: string) => void;
  readonly autoFocus?: boolean;
  /** The form rejected the card: aria-invalid, pointing at the message. */
  readonly invalid?: boolean;
  readonly errorMessageId?: string;
  /** Search for the current text on focus and open the list (ADV-7). */
  readonly suggestOnFocus?: boolean;
  /** The input's whole class string. */
  readonly inputClassName?: string;
  /** The suggestion list's whole class string. */
  readonly optionsClassName?: string;
  readonly name?: string;
  readonly placeholder?: string;
  /** The accessible name, for a form with no visible label. */
  readonly ariaLabel?: string;
  /** The field settled on `card`: a suggestion was picked, or it blurred. */
  readonly onCommit?: (card: string) => void;
}

/** Keys that move Headless UI's active option while the list is open. */
const NAVIGATION_KEYS = new Set([
  "ArrowDown",
  "ArrowUp",
  "Home",
  "End",
  "PageUp",
  "PageDown",
]);

/**
 * The input Headless UI renders, minus aria-activedescendant until the user
 * has moved to an option: before that no option is active for them.
 */
function FreeTextInput({
  showActive,
  "aria-activedescendant": activeDescendant,
  ...props
}: ComponentPropsWithRef<"input"> & { readonly showActive: boolean }) {
  return (
    <input
      {...props}
      aria-activedescendant={showActive ? activeDescendant : undefined}
    />
  );
}

/** The route's names, or [] for anything that is not a string array. */
function suggestionsOf(body: unknown): string[] {
  const data = (body as { data?: unknown } | null)?.data;
  return Array.isArray(data) && data.every((name) => typeof name === "string")
    ? data
    : [];
}

export function CardCombobox({
  id,
  value,
  onChange,
  autoFocus = false,
  invalid = false,
  errorMessageId,
  suggestOnFocus = false,
  inputClassName = "mm-input",
  optionsClassName = "mm-combobox-options",
  name,
  placeholder,
  ariaLabel,
  onCommit,
}: CardComboboxProps) {
  const [suggestions, setSuggestions] = useState<string[]>([]);
  /** A search request is in flight (S2.7). */
  const [searching, setSearching] = useState(false);
  /**
   * The user moved to an option since the list last changed (ADV-2). A ref
   * for the key handlers, which can run twice before a render; state for
   * what the render shows.
   */
  const [navigated, setNavigatedState] = useState(false);
  const navigatedRef = useRef(false);
  const setNavigated = useCallback((next: boolean) => {
    navigatedRef.current = next;
    setNavigatedState(next);
  }, []);
  /** Ignore the pick Headless UI makes in this Enter or Tab (ADV-2). */
  const ignorePick = useRef(false);
  /** The pointer's last screen position over an option, as Headless UI tracks it. */
  const pointerAt = useRef<readonly [number, number]>([-1, -1]);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inFlight = useRef<AbortController | null>(null);
  /** Bumped on every keystroke, so only the newest request may answer. */
  const generation = useRef(0);

  const cancel = useCallback(() => {
    generation.current += 1;
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
    inFlight.current?.abort();
    inFlight.current = null;
    setSearching(false);
  }, []);

  useEffect(() => () => cancel(), [cancel]);

  const search = (text: string) => {
    cancel();
    const query = text.trim();
    if ([...query].length < AUTOCOMPLETE_MIN_CHARS) {
      setSuggestions([]);
      return;
    }
    const mine = generation.current;
    timer.current = setTimeout(() => {
      timer.current = null;
      const controller = new AbortController();
      inFlight.current = controller;
      setSearching(true);
      // Built inside the chain, so a fetch that throws still settles the
      // search and clears the indicator (AC-6).
      Promise.resolve()
        .then(() =>
          fetch(`/api/cards/autocomplete?q=${encodeURIComponent(query)}`, {
            signal: controller.signal,
          }),
        )
        .then(async (res) => (res.ok ? suggestionsOf(await res.json()) : []))
        .catch(() => [])
        .then((names) => {
          if (mine !== generation.current) return;
          inFlight.current = null;
          setSuggestions(names);
          // A new list: nothing in it is the user's choice yet.
          setNavigated(false);
          setSearching(false);
        });
    }, AUTOCOMPLETE_DEBOUNCE_MS);
  };

  /** Headless UI's pick in this event is its default, not the user's. */
  const ignoreThisPick = () => {
    ignorePick.current = true;
    // Headless UI picks synchronously, in the same keydown, or not at all.
    queueMicrotask(() => {
      ignorePick.current = false;
    });
  };

  // A real pointer move, as Headless UI's own check (useTrackedPointer):
  // an option rendered under a resting pointer is not a move.
  const pointerEntered = (event: ReactMouseEvent) => {
    pointerAt.current = [event.screenX, event.screenY];
  };
  const pointerMoved = (event: ReactMouseEvent) => {
    const [x, y] = pointerAt.current;
    if (x === event.screenX && y === event.screenY) return;
    pointerAt.current = [event.screenX, event.screenY];
    if (!navigatedRef.current) setNavigated(true);
  };

  return (
    <Combobox
      value={value}
      // Opens the list on focus; the search below fills it.
      immediate={suggestOnFocus}
      onChange={(picked: string | null) => {
        if (picked === null || ignorePick.current) return;
        cancel();
        setSuggestions([]);
        onChange(picked);
        onCommit?.(picked);
      }}
    >
      {({ open, activeOption }: { open: boolean; activeOption: unknown }) => {
        const showActive = open && navigated;
        return (
          <>
            <span className="mm-combobox-field">
              <ComboboxInput
                as={FreeTextInput}
                showActive={showActive}
                id={id}
                className={inputClassName}
                name={name}
                placeholder={placeholder}
                aria-label={ariaLabel}
                autoComplete="off"
                autoFocus={autoFocus}
                maxLength={CARD_PARAM_MAX_CHARS}
                aria-invalid={invalid || undefined}
                aria-errormessage={invalid ? errorMessageId : undefined}
                // Server-rendered HTML carries the prefilled card before hydration.
                defaultValue={value}
                displayValue={(card: string | null) => card ?? ""}
                onChange={(event) => {
                  setNavigated(false);
                  onChange(event.target.value);
                  search(event.target.value);
                }}
                onFocus={() => {
                  if (suggestOnFocus && suggestions.length === 0) search(value);
                }}
                onBlur={(event) => {
                  setNavigated(false);
                  onCommit?.(event.currentTarget.value);
                }}
                onKeyDown={(event) => {
                  // Runs before Headless UI's handler (theirs first in its
                  // mergeProps), which skips itself when this one prevents
                  // the event's default.
                  if (event.nativeEvent.isComposing) return;
                  if (NAVIGATION_KEYS.has(event.key)) {
                    // Headless UI ignores Home and End with Shift held (the
                    // input selects text) and while the list is closed.
                    const isHomeEnd =
                      event.key === "Home" || event.key === "End";
                    if (isHomeEnd && (event.shiftKey || !open)) return;
                    // Closed: ArrowDown or ArrowUp only opens the list, and
                    // nothing in it is the user's choice yet.
                    if (!open) return setNavigated(false);
                    // Open with nothing listed yet: nothing to move to.
                    if (suggestions.length === 0) return;
                    const first =
                      !navigatedRef.current || activeOption === null;
                    if (first && event.key.startsWith("Arrow")) {
                      // The first arrow on a list goes to its first (Down) or
                      // last (Up) suggestion. Headless UI's own arrow moves
                      // from the option it holds active: its default first
                      // one, one left over from an earlier list, or none (an
                      // arrow before the list arrived clears its default),
                      // and from none its ArrowDown lands on the second. So
                      // this hands it Home or End instead.
                      event.preventDefault();
                      event.currentTarget.dispatchEvent(
                        new KeyboardEvent("keydown", {
                          key: event.key === "ArrowDown" ? "Home" : "End",
                          bubbles: true,
                          cancelable: true,
                        }),
                      );
                      return;
                    }
                    setNavigated(true);
                    return;
                  }
                  if (event.key !== "Enter" && event.key !== "Tab") return;
                  if (!open) return; // closed: the browser submits or tabs
                  const picking =
                    navigatedRef.current &&
                    activeOption !== null &&
                    activeOption !== value;
                  // A suggestion the user moved to: Headless UI fills it in.
                  if (picking) return;
                  // Otherwise the typed text stays: ignore Headless UI's pick
                  // of its default option, settle the field as a pick would
                  // (no search left running; the Set picker looks the text
                  // up), and on Enter submit the form. Headless UI then closes
                  // the list and cancels the browser's own submit, so the
                  // form submits once.
                  ignoreThisPick();
                  if (event.key === "Enter")
                    event.currentTarget.form?.requestSubmit();
                  cancel();
                  setSuggestions([]);
                  setNavigated(false);
                  onCommit?.(value);
                }}
              />
              {/* S2.12d1: an always-present clipping slot, so the
                  indicator's spinning layer has a 16 px clipping ancestor
                  and its mount never re-layers what paints after the form
                  (the landing's outlined gem, AC-1). */}
              <span className="mm-combobox-indicator-slot" aria-hidden="true">
                {searching && <LoadingIndicator />}
              </span>
            </span>
            {suggestions.length > 0 && (
              <ComboboxOptions className={optionsClassName}>
                {suggestions.map((name) => (
                  <ComboboxOption
                    key={name}
                    value={name}
                    className={
                      showActive && name === activeOption
                        ? "mm-combobox-option mm-combobox-option--active"
                        : "mm-combobox-option"
                    }
                    onPointerEnter={pointerEntered}
                    onMouseEnter={pointerEntered}
                    onPointerMove={pointerMoved}
                    onMouseMove={pointerMoved}
                  >
                    {name}
                  </ComboboxOption>
                ))}
              </ComboboxOptions>
            )}
          </>
        );
      }}
    </Combobox>
  );
}
