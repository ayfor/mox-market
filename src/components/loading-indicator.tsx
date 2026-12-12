// S2.7 (AC-1 to AC-5, S2.7d4): the one loading indicator, a 16 px ring with
// a quarter arc. It mounts with its request and unmounts when the request
// settles, fails or is aborted; loading-indicator.css keeps it transparent
// for --loading-indicator-delay (300 ms), so a fast answer never paints it
// (S2.7d3). No hooks and no text, so server and client components render it
// alike. Always aria-hidden: the state it shows is announced by the control
// it sits in (the Set picker's name, the skeleton's status), and it adds no
// aria-busy (review UI-3; S2.7d5).
import "./loading-indicator.css";

export function LoadingIndicator({
  className,
}: {
  /** Appended after mm-loading-indicator. */
  readonly className?: string;
}) {
  return (
    <span
      className={
        className ? `mm-loading-indicator ${className}` : "mm-loading-indicator"
      }
      aria-hidden="true"
      data-loading-indicator=""
    />
  );
}
