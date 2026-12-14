// T19 (AC-14; C1.45 = B; S2.4d11): Evaluate is a link tab; Import and About
// are disabled "soon" tabs that are not links, take no focus and never
// navigate; the brand and the CTA keep their hrefs; every label comes from
// the copy modules.
import { NAV_LABELS } from "@/lib/copy/entry-points";
import { UI_COPY } from "@/lib/recommendation/ui-copy";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { CurrencyProvider } from "./currency-provider";
import { NavBar } from "./nav-bar";

const router = vi.hoisted(() => ({
  push: vi.fn(),
  refresh: vi.fn(),
  replace: vi.fn(),
  prefetch: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => router,
  usePathname: () => "/evaluate",
  useSearchParams: () => new URLSearchParams(),
}));

beforeEach(() => {
  for (const fn of Object.values(router)) fn.mockReset();
});

const tablist = () => screen.getByRole("tablist");

describe("the nav tabs (T19, AC-14)", () => {
  test("three tabs: Evaluate a link to /evaluate, selected when active", () => {
    render(<NavBar active="evaluate" />);
    const tabs = within(tablist()).getAllByRole("tab");
    expect(tabs).toHaveLength(3);
    const evaluate = tabs[0];
    expect(evaluate.tagName).toBe("A");
    expect(evaluate).toHaveAttribute("href", "/evaluate");
    expect(evaluate).toHaveAttribute("aria-selected", "true");
    expect(evaluate).toHaveTextContent(NAV_LABELS.evaluate);
  });

  test.each([
    ["Import", NAV_LABELS.import],
    ["About", NAV_LABELS.about],
  ])(
    "%s: an aria-disabled soon tab, not a link, not focusable",
    (_name, label) => {
      render(<NavBar />);
      const tab = within(tablist())
        .getAllByRole("tab")
        .find((t) => t.textContent?.startsWith(label))!;
      expect(tab).toBeDefined();
      expect(tab.tagName).not.toBe("A");
      expect(tab).toHaveAttribute("aria-disabled", "true");
      expect(tab).toHaveAttribute("aria-selected", "false");
      expect(tab).not.toHaveAttribute("href");
      expect(tab).not.toHaveAttribute("tabindex");
      expect(tab.closest("a")).toBeNull();
      expect(tab.querySelector("a")).toBeNull();
      expect(tab.textContent).toBe(`${label}${UI_COPY.navSoon}`);
      expect(tab.querySelector(".mm-nav-soon")?.textContent).toBe(
        UI_COPY.navSoon,
      );
      tab.focus();
      expect(document.activeElement).not.toBe(tab);
      const before = window.location.href;
      fireEvent.click(tab);
      fireEvent.keyDown(tab, { key: "Enter" });
      fireEvent.click(tab.querySelector(".mm-nav-soon")!);
      expect(window.location.href).toBe(before);
      expect(router.push).not.toHaveBeenCalled();
      expect(router.replace).not.toHaveBeenCalled();
      expect(router.prefetch).not.toHaveBeenCalled();
    },
  );

  test("classes (ADV-1): Evaluate keeps the base class and gets the .on glass; the soon tabs never do", () => {
    render(<NavBar active="evaluate" />);
    const tabs = within(tablist()).getAllByRole("tab");
    const [evaluate, ...soon] = tabs;
    expect([...evaluate.classList].sort()).toEqual(["mm-nav-link", "on"]);
    expect(soon).toHaveLength(2);
    for (const tab of soon) {
      expect([...tab.classList].sort()).toEqual([
        "mm-nav-link",
        "mm-nav-link--soon",
      ]);
    }
    // The classes the tab carries are the ones the stylesheet styles.
    const css = readFileSync(path.resolve(__dirname, "nav-bar.css"), "utf8");
    expect(css).toMatch(/(^|[\s,}])\.mm-nav-link\s*\{/);
    expect(css).toMatch(/(^|[\s,}])\.mm-nav-link\.on\s*[,{]/);
  });

  test("no anchor in the nav points at /import or /about", () => {
    const { container } = render(<NavBar />);
    const hrefs = [...container.querySelectorAll("a")].map((a) =>
      a.getAttribute("href"),
    );
    expect(hrefs).toEqual(["/", "/evaluate", "/"]);
    expect(
      container.querySelector('[href="/import"], [href="/about"]'),
    ).toBeNull();
  });

  test("the brand and the CTA keep their hrefs and take their labels from NAV_LABELS", () => {
    render(<NavBar />);
    const brand = screen.getByRole("link", { name: NAV_LABELS.brandHome });
    expect(brand).toHaveAttribute("href", "/");
    expect(brand).toHaveTextContent(NAV_LABELS.brand);
    const cta = screen.getByRole("link", { name: NAV_LABELS.ctaName });
    expect(cta).toHaveAttribute("href", "/");
    expect(cta).toHaveTextContent(NAV_LABELS.cta);
  });
});

// S2.5 T8 (AC-7, S2.5d6): the mobile top bar's pieces. Both presentations
// render (CSS shows one), so the desktop tablist tests above hold as they
// are; these find the mobile pieces by their own names.
describe("the mobile top bar and menu (S2.5 T8, AC-7)", () => {
  // hidden: the open Dialog marks the rest of the page inert for assistive tech.
  // The bar's button, not the open sheet's own Menu button (critique A11Y-5).
  const menuButton = () =>
    screen
      .getAllByRole("button", { name: NAV_LABELS.menu, hidden: true })
      .find((b) => b.classList.contains("mm-nav-menu-btn"))!;

  test("the brand link keeps its name; the CTA keeps its name and holds the short text", () => {
    render(<NavBar />);
    expect(
      screen.getByRole("link", { name: NAV_LABELS.brandHome }),
    ).toHaveAttribute("href", "/");
    const cta = screen.getByRole("link", { name: NAV_LABELS.ctaName });
    const short = cta.querySelector(".mm-nav-cta-short");
    expect(short?.tagName).toBe("SPAN");
    expect(short?.textContent).toBe(NAV_LABELS.ctaShort);
    expect(cta.querySelector(".mm-nav-cta-long")?.textContent).toBe(
      NAV_LABELS.cta,
    );
  });

  test("the copy rows: ctaShort is New and menu is Menu, every other label unchanged (T15, AC-14)", () => {
    expect(NAV_LABELS).toStrictEqual({
      brand: "Mox Market",
      brandHome: "Mox Market home",
      evaluate: "Evaluate",
      import: "Import",
      about: "About",
      cta: "New Listing Analysis",
      ctaName: "New listing analysis",
      ctaShort: "New",
      menu: "Menu",
    });
  });

  test("a menu button named Menu: aria-expanded false, then true once clicked", () => {
    render(<NavBar />);
    expect(menuButton()).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(menuButton());
    expect(menuButton()).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  test("the sheet holds Evaluate as a link to /evaluate, and Import and About as soon items that never navigate or take focus", () => {
    render(<NavBar />);
    fireEvent.click(menuButton());
    const sheet = screen.getByRole("dialog");
    const evaluate = within(sheet).getByRole("link", {
      name: NAV_LABELS.evaluate,
    });
    expect(evaluate).toHaveAttribute("href", "/evaluate");
    for (const label of [NAV_LABELS.import, NAV_LABELS.about]) {
      const item = [...sheet.querySelectorAll(".mm-nav-link--soon")].find(
        (el) => el.textContent?.startsWith(label),
      ) as HTMLElement | undefined;
      expect(item, label).toBeDefined();
      expect(item!.tagName).toBe("SPAN");
      // A role that supports aria-disabled, so the state is announced
      // (critique A11Y-4); still no href and no tabindex.
      expect(item).toHaveAttribute("role", "link");
      expect(item).toHaveAttribute("aria-disabled", "true");
      expect(item).not.toHaveAttribute("href");
      expect(item).not.toHaveAttribute("tabindex");
      expect(item!.closest("a")).toBeNull();
      expect(item!.textContent).toBe(`${label}${UI_COPY.navSoon}`);
      item!.focus();
      expect(document.activeElement).not.toBe(item);
      fireEvent.click(item!);
      expect(router.push).not.toHaveBeenCalled();
      expect(router.prefetch).not.toHaveBeenCalled();
    }
    // Only the one link: no /import or /about anywhere in the sheet.
    expect(
      [...sheet.querySelectorAll("a")].map((a) => a.getAttribute("href")),
    ).toEqual(["/evaluate"]);
  });

  test("Escape closes the sheet and focus returns to the menu button", async () => {
    render(<NavBar />);
    menuButton().focus();
    fireEvent.click(menuButton());
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    await act(async () => {
      fireEvent.keyDown(document.activeElement ?? document.body, {
        key: "Escape",
      });
    });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(menuButton()).toHaveAttribute("aria-expanded", "false");
    expect(document.activeElement).toBe(menuButton());
  });

  test("a click outside the sheet (the backdrop) closes it with focus on the menu button", async () => {
    render(<NavBar />);
    menuButton().focus();
    fireEvent.click(menuButton());
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    await act(async () => {
      const outside = document.body;
      fireEvent.pointerDown(outside);
      fireEvent.mouseDown(outside);
      fireEvent.pointerUp(outside);
      fireEvent.mouseUp(outside);
      fireEvent.click(outside);
    });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(menuButton());
  });

  // Critique A11Y-5: a touch screen-reader user has no Escape key and the
  // backdrop is outside the accessibility tree, so the sheet carries its own
  // expanded Menu button that collapses it (no new copy: NAV_LABELS.menu).
  test("inside the sheet an expanded Menu button closes it and returns focus to the bar's menu button", async () => {
    render(<NavBar />);
    menuButton().focus();
    fireEvent.click(menuButton());
    const sheet = screen.getByRole("dialog");
    const close = within(sheet).getByRole("button", { name: NAV_LABELS.menu });
    expect(close).toHaveAttribute("aria-expanded", "true");
    expect(close).not.toBe(menuButton());
    await act(async () => {
      fireEvent.click(close);
    });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(menuButton()).toHaveAttribute("aria-expanded", "false");
    expect(document.activeElement).toBe(menuButton());
  });

  test("closed, the menu adds no link to the bar (the S2.4 href list holds)", () => {
    const { container } = render(<NavBar />);
    expect(
      [...container.querySelectorAll("a")].map((a) => a.getAttribute("href")),
    ).toEqual(["/", "/evaluate", "/"]);
  });
});

// S2.9 T20's markup half (AC-1; S2.9d14): the selector sits in the bar's
// right group, before the CTA; the sheet carries the Currency group; outside
// a provider the bar is today's.
describe("the currency selector in the bar (S2.9)", () => {
  const RATE = { rateE4: 14371, date: "2026-12-11" };

  test("in a provider: the right group holds the selector, then the CTA", () => {
    const { container } = render(
      <CurrencyProvider currency="cad" rate={RATE}>
        <NavBar active="evaluate" />
      </CurrencyProvider>,
    );
    const end = container.querySelector(".mm-nav > .mm-nav-end")!;
    expect([...end.children].map((c) => c.className.split(" ")[0])).toEqual([
      "mm-currency-select",
      "mm-nav-cta",
    ]);
    expect(
      within(end as HTMLElement).getByRole("button", { name: /^Currency/ }),
    ).toHaveTextContent("CAD");
    // The sheet renders its Currency group once the menu opens.
    act(() => {
      fireEvent.click(container.querySelector(".mm-nav-menu-btn")!);
    });
    expect(screen.getByRole("group", { name: "Currency" })).toBeInTheDocument();
  });

  test("outside a provider: no selector and no sheet group", () => {
    const { container } = render(<NavBar active="evaluate" />);
    const end = container.querySelector(".mm-nav > .mm-nav-end")!;
    expect([...end.children].map((c) => c.className)).toEqual(["mm-nav-cta"]);
    expect(container.querySelector(".mm-currency-sheet")).toBeNull();
  });
});
