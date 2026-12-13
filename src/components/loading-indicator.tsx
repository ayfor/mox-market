// S2.7 (AC-1 to AC-5, S2.7d4): the one loading indicator, a 16 px ring with
// a quarter arc. It mounts with its request and unmounts when the request
// settles, fails or is aborted; loading-indicator.css keeps it transparent
// for --loading-indicator-delay (300 ms), so a fast answer never paints it
// (S2.7d3). No hooks and no text, so server and client components render it
// alike. Always aria-hidden: the state it shows is announced by the control
// it sits in (the Set picker's name, the skeleton's status), and it adds no
// aria-busy (review UI-3; S2.7d5).
//
// Critique S27-RACE-1: with `elapsedMs` the indicator resumes one that an
// earlier element showed for the same wait. Its reveal and spin count from
// that wait's start, so a remount mid-wait neither blinks off nor jumps.
import type { CSSProperties } from "react";
import "./loading-indicator.css";

export function LoadingIndicator({
  className,
  elapsedMs = 0,
}: {
  /** Appended after mm-loading-indicator. */
  readonly className?: string;
  /** How long the wait it shows has already run, in ms. */
  readonly elapsedMs?: number;
}) {
  const resumed = elapsedMs > 0;
  const classes = [
    "mm-loading-indicator",
    resumed && "mm-loading-indicator--resumed",
    className,
  ].filter(Boolean);
  return (
    <span
      className={classes.join(" ")}
      style={
        resumed
          ? ({
              "--loading-indicator-elapsed": `${Math.round(elapsedMs)}ms`,
            } as CSSProperties)
          : undefined
      }
      aria-hidden="true"
      data-loading-indicator=""
    />
  );
}
