// The one reader of the affiliate identifiers (S13.1d1, AC-4). Server-only:
// the variables have no NEXT_PUBLIC_ prefix and this module never reaches a
// client bundle. Read per call, so nothing is cached across a config change.
import "server-only";
import { parseRetailerConfig } from "./links";
import type { RetailerConfig } from "./types";

export function readRetailerConfig(): RetailerConfig {
  return parseRetailerConfig(process.env);
}
