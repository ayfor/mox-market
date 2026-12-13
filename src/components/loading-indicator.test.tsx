// S2.7 T1 (AC-1, AC-2, AC-3; S2.7d4, S2.7d5): the one loading indicator is an
// empty, aria-hidden span with no role and no aria-busy, so it never adds a
// visible string or a second announcement.
import { render } from "@testing-library/react";
import { describe, expect, test } from "vitest";
import { LoadingIndicator } from "./loading-indicator";

describe("LoadingIndicator (T1)", () => {
  test("renders exactly the planned markup", () => {
    const { container } = render(<LoadingIndicator />);
    expect(container.innerHTML).toBe(
      '<span class="mm-loading-indicator" aria-hidden="true" data-loading-indicator=""></span>',
    );
  });

  test("aria-hidden, with no text, no role and no aria-busy", () => {
    const { container } = render(<LoadingIndicator />);
    const el = container.querySelector("[data-loading-indicator]")!;
    expect(el).toHaveAttribute("aria-hidden", "true");
    expect(el.textContent).toBe("");
    expect(el.childNodes).toHaveLength(0);
    expect(el).not.toHaveAttribute("role");
    expect(el).not.toHaveAttribute("aria-busy");
    expect(el).not.toHaveAttribute("aria-label");
  });

  test("a passed className is appended after mm-loading-indicator", () => {
    const { container } = render(<LoadingIndicator className="extra" />);
    expect(
      container
        .querySelector("[data-loading-indicator]")!
        .getAttribute("class"),
    ).toBe("mm-loading-indicator extra");
  });

  test("with elapsedMs it resumes a wait: the modifier and the elapsed time, rounded (S27-RACE-1)", () => {
    const { container } = render(<LoadingIndicator elapsedMs={412.6} />);
    expect(container.innerHTML).toBe(
      '<span class="mm-loading-indicator mm-loading-indicator--resumed" style="--loading-indicator-elapsed: 413ms;" aria-hidden="true" data-loading-indicator=""></span>',
    );
  });

  test("elapsedMs 0 is the plain markup", () => {
    const { container } = render(<LoadingIndicator elapsedMs={0} />);
    expect(container.innerHTML).toBe(
      '<span class="mm-loading-indicator" aria-hidden="true" data-loading-indicator=""></span>',
    );
  });
});
