"use client";

// Card search (S2.1d15, C1.30): a Headless UI combobox over free text. The
// typed text is the form's card value; picking a suggestion replaces it.
// Suggestions come from GET /api/cards/autocomplete, 150 ms after the last
// keystroke at 2 or more trimmed characters; a newer keystroke aborts the
// older request, and any failure just shows no suggestions.
//
// Free text stays free (AC-20, ADV-2): Headless UI makes the first option
// active as soon as the list opens, and Tab or Enter then selects it. So the
// typed text is always the first option, and Enter on it, or Enter with no
// option shown, keeps the text and submits the form. Enter on a suggestion
// the user moved to fills it in, as before.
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
import { useCallback, useEffect, useRef, useState } from "react";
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
          setSearching(false);
        });
    }, AUTOCOMPLETE_DEBOUNCE_MS);
  };

  // The typed text first, then the suggestions without a duplicate of it.
  const options =
    suggestions.length > 0 && value.trim() !== ""
      ? [value, ...suggestions.filter((name) => name !== value)]
      : suggestions;

  return (
    <Combobox
      value={value}
      // Opens the list on focus; the search below fills it.
      immediate={suggestOnFocus}
      onChange={(picked: string | null) => {
        if (picked === null) return;
        cancel();
        setSuggestions([]);
        onChange(picked);
        onCommit?.(picked);
      }}
    >
      {({ open, activeOption }: { open: boolean; activeOption: unknown }) => (
        <>
          <span className="mm-combobox-field">
            <ComboboxInput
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
                onChange(event.target.value);
                search(event.target.value);
              }}
              onFocus={() => {
                if (suggestOnFocus && suggestions.length === 0) search(value);
              }}
              onBlur={(event) => onCommit?.(event.currentTarget.value)}
              onKeyDown={(event) => {
                // Runs before Headless UI's handler, which then closes the list
                // and cancels the browser's own submit, so the form submits once.
                if (event.key !== "Enter" || event.nativeEvent.isComposing)
                  return;
                if (!open) return; // closed: the browser submits the form
                if (activeOption !== null && activeOption !== value) return;
                event.currentTarget.form?.requestSubmit();
              }}
            />
            {searching && <LoadingIndicator />}
          </span>
          {options.length > 0 && (
            <ComboboxOptions className={optionsClassName}>
              {options.map((name, index) => (
                <ComboboxOption
                  key={index === 0 && name === value ? ":typed" : name}
                  value={name}
                  className="mm-combobox-option"
                >
                  {name}
                </ComboboxOption>
              ))}
            </ComboboxOptions>
          )}
        </>
      )}
    </Combobox>
  );
}
