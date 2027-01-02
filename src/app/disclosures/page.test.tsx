// S13.1 T11 (AC-9): the /disclosures page.
import { RETAILER_COPY } from "@/lib/copy/retailers";
import { NO_AFFILIATES, type RetailerConfig } from "@/lib/retailers/types";
import { render, screen, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, test, vi } from "vitest";
import DisclosuresPage, { generateMetadata } from "./page";

const config = vi.hoisted(() => ({ current: null as RetailerConfig | null }));
vi.mock("@/lib/retailers/config", () => ({
  readRetailerConfig: () => config.current,
}));

const BASE = "https://tcgplayer.pxf.io/c/1234567/7654321/21018";

beforeEach(() => {
  config.current = NO_AFFILIATES;
});

describe("/disclosures (T11)", () => {
  // Ruling mox-pr57-unset-rule = omit: with nothing configured the site has
  // no retailer links, so the page must not say they are "plain links".
  test("with no program configured: the heading and the independence line only; no commission sentence, no claim about links", () => {
    const { container } = render(<DisclosuresPage />);
    expect(
      screen.getByRole("heading", {
        level: 1,
        name: RETAILER_COPY.pageHeading,
      }),
    ).toBeVisible();
    expect(screen.queryByText(RETAILER_COPY.disclosure)).toBeNull();
    expect(screen.getByRole("main").textContent).not.toMatch(/commission/i);
    expect(screen.getByText(RETAILER_COPY.independence)).toBeVisible();
    expect(screen.getByRole("main").textContent).not.toMatch(
      /plain links?|affiliate program/i,
    );
    expect(
      [...container.querySelectorAll(".mm-disclosures-text")].map(
        (p) => p.textContent,
      ),
    ).toEqual([RETAILER_COPY.independence]);
    expect(screen.queryByText(RETAILER_COPY.programsIntro)).toBeNull();
    expect(screen.queryByRole("list")).toBeNull();
    expect(screen.getByRole("main").textContent).not.toMatch(
      /TCGplayer|Card Kingdom/,
    );
  });

  test("names only the configured programs", () => {
    config.current = { ...NO_AFFILIATES, tcgplayerLinkBase: BASE };
    render(<DisclosuresPage />);
    expect(screen.getByText(RETAILER_COPY.disclosure)).toBeVisible();
    expect(screen.getByText(RETAILER_COPY.independence)).toBeVisible();
    expect(screen.getByText(RETAILER_COPY.programsIntro)).toBeVisible();
    expect(
      within(screen.getByRole("list"))
        .getAllByRole("listitem")
        .map((li) => li.textContent),
    ).toEqual(["TCGplayer"]);
  });

  // Ruling mox-pr57-card-kingdom = tcg-only: never nameable as configured.
  test("Card Kingdom is not named, even with a valid partner name in the configuration", () => {
    config.current = { tcgplayerLinkBase: BASE, ckPartner: "mox" };
    const both = render(<DisclosuresPage />);
    expect(
      within(screen.getByRole("list"))
        .getAllByRole("listitem")
        .map((li) => li.textContent),
    ).toEqual(["TCGplayer"]);
    expect(both.container.innerHTML).not.toMatch(/Card Kingdom|cardkingdom/i);
    both.unmount();

    config.current = { tcgplayerLinkBase: null, ckPartner: "mox" };
    const alone = render(<DisclosuresPage />);
    expect(screen.queryByRole("list")).toBeNull();
    expect(screen.queryByText(RETAILER_COPY.disclosure)).toBeNull();
    expect(alone.container.innerHTML).not.toMatch(/Card Kingdom|cardkingdom/i);
    expect(JSON.stringify(generateMetadata())).not.toMatch(
      /commission|Card Kingdom/i,
    );
  });

  test("a malformed identifier names no program", () => {
    config.current = {
      tcgplayerLinkBase: "https://evil.example/c/1/2/3",
      ckPartner: "replace-me",
    };
    render(<DisclosuresPage />);
    expect(screen.queryByRole("list")).toBeNull();
    expect(screen.queryByText(RETAILER_COPY.disclosure)).toBeNull();
    expect(screen.getByRole("main").textContent).not.toMatch(
      /commission|TCGplayer|plain links?/i,
    );
  });

  test("the only link goes home; no retailer link on this page", () => {
    config.current = { tcgplayerLinkBase: BASE, ckPartner: "mox" };
    render(<DisclosuresPage />);
    const links = screen.getAllByRole("link");
    expect(links).toHaveLength(1);
    expect(links[0]).toHaveTextContent(RETAILER_COPY.home);
    expect(links[0]).toHaveAttribute("href", "/");
  });

  test("plain visible text: nothing hidden, nothing to expand", () => {
    const { container } = render(<DisclosuresPage />);
    for (const selector of [
      "details",
      "summary",
      "dialog",
      "button",
      "[hidden]",
      "[aria-hidden]",
      "[title]",
      "[popover]",
      "[style]",
    ]) {
      expect(container.querySelector(selector), selector).toBeNull();
    }
  });

  // Critique I1: the description follows the same configuration as the
  // body, so the unconfigured page makes no commission claim anywhere.
  test("metadata, no program configured: the independence line as description, no commission or plain-link claim", () => {
    const meta = generateMetadata();
    expect(meta.title).toBe(RETAILER_COPY.pageHeading);
    expect(meta.description).toBe(RETAILER_COPY.independence);
    expect(JSON.stringify(meta)).not.toMatch(/commission|plain links?/i);
  });

  test("metadata, a program configured: the disclosure as description", () => {
    config.current = { ...NO_AFFILIATES, tcgplayerLinkBase: BASE };
    const meta = generateMetadata();
    expect(meta.title).toBe(RETAILER_COPY.pageHeading);
    expect(meta.description).toBe(RETAILER_COPY.disclosure);
  });

  test("metadata, a malformed identifier: still no commission claim", () => {
    config.current = {
      tcgplayerLinkBase: "https://evil.example/c/1/2/3",
      ckPartner: "replace-me",
    };
    expect(JSON.stringify(generateMetadata())).not.toMatch(/commission/i);
  });

  // Critique M2: no metadataBase exists, so no relative canonical.
  test.each([null, BASE])(
    "metadata sets no canonical (link base %s)",
    (base) => {
      config.current = { ...NO_AFFILIATES, tcgplayerLinkBase: base };
      const meta = generateMetadata();
      expect(meta.alternates).toBeUndefined();
      expect(JSON.stringify(meta)).not.toMatch(/canonical/i);
    },
  );

  test("page.tsx is a server component that reads no database and no cookie", () => {
    const source = readFileSync(path.join(__dirname, "page.tsx"), "utf8");
    expect(source).not.toMatch(/["']use client["']/);
    expect(source).not.toMatch(/prisma|cookies\(|headers\(|currency-rate/);
  });
});
