// A row's printing line, filled in the browser (S6.1d13): UI_COPY's
// printingOption with the entry's set name, upper-cased set code and
// collector number. The engine's fillTemplate lives in a module client code
// may not import, so this is the list's own filler of that one template.
// Client-safe: copy and types only.
import { UI_COPY } from "@/lib/recommendation/ui-copy";
import type { ListEntry } from "./types";

/** "{set_name} ({SET}) · #{collector_number}" filled for `entry`. */
export function printingLineOf(
  entry: Pick<ListEntry, "setName" | "setCode" | "collectorNumber">,
): string {
  const values: Record<string, string> = {
    set_name: entry.setName,
    SET: entry.setCode.toUpperCase(),
    collector_number: entry.collectorNumber,
  };
  return UI_COPY.printingOption.replace(/\{(\w+)\}/g, (match, name: string) =>
    name in values ? values[name] : match,
  );
}

/** A `{name}` template filled with `values`, for LIST_COPY's templates. */
export function fillListCopy(
  template: string,
  values: Readonly<Record<string, string | number>>,
): string {
  return template.replace(/\{(\w+)\}/g, (match, name: string) =>
    name in values ? String(values[name]) : match,
  );
}
