// Validated reads (S6.1d3; F6 §Store; C4.23): nothing from localStorage is
// trusted. Every entry passes parseListEntry or is dropped and counted;
// unknown keys are stripped, so they are never stored back. A stored value
// that is not JSON, not an object or not version 1 reads as an empty list
// with `known: false`, and the store never writes over it on a read.
// Client-safe: constants and types only.
import { isScryfallId } from "@/lib/scryfall-id";
import { LIST_CAP, LIST_VERSION } from "./consts";
import { sameTuple, type ListEntry } from "./types";

/** The engine's asking price bounds, in cents (F1 validation). */
const MIN_CENTS = 1;
const MAX_CENTS = 10_000_000;
/** Generous bounds for display strings. */
const MAX_NAME = 200;
const MAX_SHORT = 100;

const REQUESTED = ["normal", "foil"] as const;
const APPLIED = ["normal", "foil", "etched"] as const;
const CURRENCIES = ["usd", "cad"] as const;
const KINDS = ["buy", "fair", "wait", "insufficient_data"] as const;
const CONFIDENCES = ["high", "medium", "low"] as const;

/** An ISO 8601 UTC instant as Date.toISOString writes it. */
const ISO_UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function oneOf<T extends string>(
  value: unknown,
  allowed: readonly T[],
): value is T {
  return (
    typeof value === "string" && (allowed as readonly string[]).includes(value)
  );
}

const isText = (value: unknown, max: number): value is string =>
  typeof value === "string" && value.trim() !== "" && value.length <= max;

const isCents = (value: unknown): value is number =>
  Number.isSafeInteger(value) &&
  (value as number) >= MIN_CENTS &&
  (value as number) <= MAX_CENTS;

const isInstant = (value: unknown): value is string =>
  typeof value === "string" &&
  ISO_UTC.test(value) &&
  !Number.isNaN(Date.parse(value));

/**
 * A same-origin result path (S6.1d3): "/" not followed by "/" or "\", that
 * parses against a dummy origin to that origin, with one path segment other
 * than "list" and a `price` parameter.
 */
export function isResultHref(value: unknown): value is string {
  if (typeof value !== "string" || value.length > 2_000) return false;
  if (!/^\/[^/\\]/.test(value)) return false;
  let url: URL;
  try {
    url = new URL(value, "https://list.invalid");
  } catch {
    return false;
  }
  if (url.origin !== "https://list.invalid") return false;
  const segments = url.pathname.split("/").slice(1);
  if (segments.length !== 1 || segments[0] === "") return false;
  if (segments[0] === "list") return false;
  return url.searchParams.has("price");
}

/** One stored value as an entry with exactly F6's sixteen fields, or null. */
export function parseListEntry(value: unknown): ListEntry | null {
  if (!isRecord(value)) return null;
  const v = value;
  if (!isScryfallId(v.printingId)) return null;
  if (!isText(v.cardName, MAX_NAME)) return null;
  if (!isText(v.setCode, MAX_SHORT)) return null;
  if (!isText(v.setName, MAX_NAME)) return null;
  if (!isText(v.collectorNumber, MAX_SHORT)) return null;
  if (!oneOf(v.requestedFinish, REQUESTED)) return null;
  if (!oneOf(v.appliedFinish, APPLIED)) return null;
  if (!isCents(v.askingPriceCents)) return null;
  if (!isCents(v.typedAmountCents)) return null;
  if (!oneOf(v.typedCurrency, CURRENCIES)) return null;
  // A USD-typed entry's typed cents are the engine's cents.
  if (v.typedCurrency === "usd" && v.typedAmountCents !== v.askingPriceCents) {
    return null;
  }
  if (!oneOf(v.kind, KINDS)) return null;
  if (!oneOf(v.confidence, CONFIDENCES)) return null;
  if (v.deltaBp !== null && !Number.isSafeInteger(v.deltaBp)) return null;
  if (
    v.marketPriceCents !== null &&
    !(
      Number.isSafeInteger(v.marketPriceCents) &&
      (v.marketPriceCents as number) > 0
    )
  ) {
    return null;
  }
  if (!isInstant(v.evaluatedAt)) return null;
  if (!isResultHref(v.href)) return null;
  return {
    printingId: v.printingId,
    cardName: v.cardName,
    setCode: v.setCode,
    setName: v.setName,
    collectorNumber: v.collectorNumber,
    requestedFinish: v.requestedFinish,
    appliedFinish: v.appliedFinish,
    askingPriceCents: v.askingPriceCents,
    typedAmountCents: v.typedAmountCents,
    typedCurrency: v.typedCurrency,
    kind: v.kind,
    confidence: v.confidence,
    deltaBp: v.deltaBp as number | null,
    marketPriceCents: v.marketPriceCents as number | null,
    evaluatedAt: v.evaluatedAt,
    href: v.href,
  };
}

export interface ParsedList {
  /** The valid entries, in stored order, at most LIST_CAP. */
  readonly entries: readonly ListEntry[];
  /** Entries dropped: invalid, a repeated tuple, or past the cap. */
  readonly dropped: number;
  /** False when the stored value is not a version-1 list (never overwritten by a read). */
  readonly known: boolean;
}

const EMPTY_KNOWN: ParsedList = Object.freeze({
  entries: Object.freeze([]) as readonly ListEntry[],
  dropped: 0,
  known: true,
});
const EMPTY_UNKNOWN: ParsedList = Object.freeze({
  entries: Object.freeze([]) as readonly ListEntry[],
  dropped: 0,
  known: false,
});

/** The raw stored string (null when absent) as a validated list. Never throws. */
export function parseListState(raw: string | null): ParsedList {
  if (raw === null) return EMPTY_KNOWN;
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return EMPTY_UNKNOWN;
  }
  if (
    !isRecord(value) ||
    value.version !== LIST_VERSION ||
    !Array.isArray(value.entries)
  ) {
    return EMPTY_UNKNOWN;
  }
  const entries: ListEntry[] = [];
  let dropped = 0;
  for (const item of value.entries) {
    const entry = parseListEntry(item);
    if (
      entry === null ||
      entries.length >= LIST_CAP ||
      entries.some((kept) => sameTuple(kept, entry))
    ) {
      dropped += 1;
      continue;
    }
    entries.push(entry);
  }
  return { entries, dropped, known: true };
}

/** The value the store writes. */
export function serializeList(entries: readonly ListEntry[]): string {
  return JSON.stringify({ version: LIST_VERSION, entries });
}
