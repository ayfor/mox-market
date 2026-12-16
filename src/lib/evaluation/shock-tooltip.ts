// F3's shock tooltip for the result page (S3.2d9; F3 §UI, F1 locked copy):
// the locked shock constant filled with signedX, "+" or "−" (U+2212) then
// Math.round(|magnitude|), so half rounds away from zero. Pure formatting
// over the served signals; adds no wording (S3.2d10). Since S3.3 the filled
// sentence is the result page's visible shock line under the reason, not a
// tooltip (S3.3d2). Since S3.4 the constant is SHOCK_NOTICE and n is the
// annotation's spanDays, the real UTC days between the two compared prices;
// this module and its functions keep their names (S3.4d7).
import { fillTemplate, SHOCK_NOTICE } from "@/lib/recommendation/copy";
import type { ShockAnnotation } from "@/lib/recommendation/types";

/** The plus sign for a rise. */
const PLUS = "+";

/** The minus sign for a fall (U+2212, as tiles.ts and copy.ts use). */
const MINUS = "−";

/** signedX for SHOCK_NOTICE: "+45", "−46". */
export function shockSignedX(magnitude: number): string {
  const sign = magnitude < 0 ? MINUS : PLUS;
  return `${sign}${Math.round(Math.abs(magnitude))}`;
}

/** "Price moved +45% over 7 days." for a served shock annotation. */
export function shockTooltip(annotation: ShockAnnotation): string {
  return fillTemplate(SHOCK_NOTICE, {
    signedX: shockSignedX(annotation.magnitude),
    n: annotation.spanDays,
  });
}
