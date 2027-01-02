// S2.14 T22 (Codex review on PR #51): the 404 page's dynamic wrapper, with
// next/dynamic not mocked. It renders the view once the view's module loads,
// passing the currency props through to the provider.
import { render, screen } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";
import { NotFoundLazy } from "./not-found-lazy";

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    refresh: vi.fn(),
    prefetch: vi.fn(),
  }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/no/such-page",
}));

describe("the 404 page's dynamic wrapper (S2.14 T22)", () => {
  test("loads the view: heading, link to /evaluate and the nav, in the given currency", async () => {
    const { container } = render(
      <NotFoundLazy
        currency="cad"
        rate={{ rateE4: 14371, date: "2026-12-11" }}
        rateNotice={false}
      />,
    );
    const heading = await screen.findByRole("heading", { level: 1 });
    expect(heading).toHaveTextContent(/^Page not found$/);
    expect(container.querySelector("main a")).toHaveAttribute(
      "href",
      "/evaluate",
    );
    expect(container.querySelector("nav.mm-nav")).not.toBeNull();
    expect(screen.getByRole("button", { name: /^Currency/ }).textContent).toBe(
      "CAD",
    );
  });
});
