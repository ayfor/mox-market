// S13.1 T9 (AC-6, AC-7): the retailer links block by props.
import { DISCLOSURES_PATH, RETAILER_COPY } from "@/lib/copy/retailers";
import { buildRetailerLinks } from "@/lib/retailers/links";
import {
  NO_AFFILIATES,
  type RetailerCard,
  type RetailerConfig,
} from "@/lib/retailers/types";
import { render, screen, within } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, test } from "vitest";
import { RetailerLinks } from "./retailer-links";

const CARD: RetailerCard = {
  name: "Esper Sentinel",
  set: "mh2",
  collectorNumber: "12",
  finish: "normal",
  tcgplayerId: 240035,
};
const BASE = "https://tcgplayer.pxf.io/c/1234567/7654321/21018";
const BOTH: RetailerConfig = {
  tcgplayerLinkBase: BASE,
  ckPartner: "moxmarket",
};
const ONLY_TCGPLAYER: RetailerConfig = {
  ...NO_AFFILIATES,
  tcgplayerLinkBase: BASE,
};

function renderLinks(config: RetailerConfig, card: RetailerCard = CARD) {
  return render(
    <RetailerLinks
      cardName={card.name}
      links={buildRetailerLinks(card, config)}
    />,
  );
}
const retailerLinks = () =>
  within(screen.getByRole("list")).getAllByRole("link");

describe("RetailerLinks (T9)", () => {
  test("plain links: new tab, rel without sponsored, no marker, no disclosure", () => {
    const { container } = renderLinks(NO_AFFILIATES);
    const links = retailerLinks();
    expect(links.map((a) => a.textContent)).toEqual([
      "TCGplayer",
      "Card Kingdom",
    ]);
    for (const a of links) {
      expect(a).toHaveAttribute("target", "_blank");
      expect(a).toHaveAttribute("rel", "noopener noreferrer");
      expect(a.getAttribute("href")).toMatch(/^https:\/\//);
    }
    expect(screen.queryByText(RETAILER_COPY.paidMarker)).toBeNull();
    expect(container.textContent).not.toMatch(/commission|affiliate|paid/i);
    expect(screen.getAllByRole("link")).toHaveLength(2);
  });

  test("affiliate links: rel sponsored, a visible marker each, the disclosure under them", () => {
    const { container } = renderLinks(BOTH);
    const links = retailerLinks();
    for (const a of links) {
      expect(a).toHaveAttribute("target", "_blank");
      expect(a).toHaveAttribute("rel", "sponsored noopener noreferrer");
    }
    const markers = screen.getAllByText(RETAILER_COPY.paidMarker);
    expect(markers).toHaveLength(2);
    for (const marker of markers) expect(marker).toBeVisible();
    for (const item of screen.getAllByRole("listitem")) {
      expect(within(item).getByText(RETAILER_COPY.paidMarker)).toBeVisible();
    }
    const disclosure = container.querySelector(".mm-retailers-disclosure")!;
    expect(disclosure).toBeVisible();
    expect(disclosure.textContent).toBe(
      `${RETAILER_COPY.disclosure} ${RETAILER_COPY.disclosuresLink}`,
    );
    // After the list, in the same block: the same screen as the links.
    expect(
      screen.getByRole("list").compareDocumentPosition(disclosure) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(disclosure.parentElement).toBe(
      screen.getByRole("list").parentElement,
    );
    const more = screen.getByRole("link", {
      name: RETAILER_COPY.disclosuresLink,
    });
    expect(more).toHaveAttribute("href", DISCLOSURES_PATH);
    expect(more).not.toHaveAttribute("target");
  });

  test("mixed: only the tagged link is sponsored and marked; the disclosure still shows", () => {
    renderLinks(ONLY_TCGPLAYER);
    const [tcgplayer, cardKingdom] = retailerLinks();
    expect(tcgplayer).toHaveAttribute("rel", "sponsored noopener noreferrer");
    expect(cardKingdom).toHaveAttribute("rel", "noopener noreferrer");
    expect(screen.getAllByText(RETAILER_COPY.paidMarker)).toHaveLength(1);
    const [first, second] = screen.getAllByRole("listitem");
    expect(within(first).queryByText(RETAILER_COPY.paidMarker)).not.toBeNull();
    expect(within(second).queryByText(RETAILER_COPY.paidMarker)).toBeNull();
    expect(
      screen.getByText(RETAILER_COPY.disclosure, { exact: false }),
    ).toBeVisible();
  });

  test.each([
    ["plain", NO_AFFILIATES],
    ["affiliate", BOTH],
  ])(
    "%s: every sponsored link has the marker and the disclosure, and no other link is sponsored",
    (_label, config) => {
      const { container } = renderLinks(config);
      const sponsored = container.querySelectorAll('a[rel~="sponsored"]');
      const tagged = buildRetailerLinks(CARD, config).filter(
        (l) => l.affiliate,
      );
      expect(sponsored).toHaveLength(tagged.length);
      expect(container.querySelectorAll(".mm-retailers-paid")).toHaveLength(
        tagged.length,
      );
      expect(
        container.querySelectorAll(".mm-retailers-disclosure"),
      ).toHaveLength(tagged.length > 0 ? 1 : 0);
      for (const a of container.querySelectorAll('a[target="_blank"]')) {
        expect(a.getAttribute("rel")).toContain("noopener");
        expect(a.getAttribute("rel")).toContain("noreferrer");
      }
    },
  );

  test("each link's accessible name starts with its visible text and names the card and the new tab", () => {
    renderLinks(BOTH);
    expect(
      screen.getByRole("link", {
        name: "TCGplayer: Esper Sentinel listing, opens in a new tab",
      }),
    ).toHaveTextContent("TCGplayer");
    expect(
      screen.getByRole("link", {
        name: "Card Kingdom: Esper Sentinel listing, opens in a new tab",
      }),
    ).toHaveTextContent("Card Kingdom");
    expect(
      screen.getByRole("heading", { name: RETAILER_COPY.heading }),
    ).toBeVisible();
  });

  // Critique I2: the marker is each tagged link's accessible description.
  test("a tagged link is described by its own Paid link marker; a plain link has no description", () => {
    const { container } = renderLinks(ONLY_TCGPLAYER);
    const [tcgplayer, cardKingdom] = retailerLinks();
    expect(tcgplayer).toHaveAccessibleDescription(RETAILER_COPY.paidMarker);
    const marker = container.ownerDocument.getElementById(
      tcgplayer.getAttribute("aria-describedby")!,
    )!;
    expect(marker).toHaveClass("mm-retailers-paid");
    expect(marker.closest("li")).toBe(tcgplayer.closest("li"));
    expect(cardKingdom).not.toHaveAttribute("aria-describedby");
    expect(cardKingdom).toHaveAccessibleDescription("");
  });

  test("with both tagged, each link points at its own marker and the ids are unique", () => {
    const { container } = renderLinks(BOTH);
    const ids = retailerLinks().map((a) => a.getAttribute("aria-describedby"));
    expect(ids.every((id) => typeof id === "string" && id !== "")).toBe(true);
    expect(new Set(ids).size).toBe(2);
    for (const a of retailerLinks()) {
      expect(a).toHaveAccessibleDescription(RETAILER_COPY.paidMarker);
    }
    const all = [...container.querySelectorAll("[id]")].map((el) => el.id);
    expect(new Set(all).size).toBe(all.length);
    // The name itself is unchanged copy.
    expect(
      screen.getByRole("link", {
        name: "TCGplayer: Esper Sentinel listing, opens in a new tab",
      }),
    ).toBeVisible();
  });

  test("no plain link carries aria-describedby", () => {
    const { container } = renderLinks(NO_AFFILIATES);
    expect(container.querySelector("[aria-describedby]")).toBeNull();
    expect(container.querySelector("[id]")).toBeNull();
  });

  test("a card name holding a placeholder is not substituted twice", () => {
    render(
      <RetailerLinks
        cardName="{retailer} {card}"
        links={buildRetailerLinks(CARD, NO_AFFILIATES)}
      />,
    );
    expect(
      screen.getByRole("link", {
        name: "TCGplayer: {retailer} {card} listing, opens in a new tab",
      }),
    ).toBeVisible();
  });

  test("a hostile card name is text in the name and encoded in the href", () => {
    const name = '"><script>alert(1)</script>';
    const html = renderToStaticMarkup(
      <RetailerLinks
        cardName={name}
        links={buildRetailerLinks({ ...CARD, name, tcgplayerId: null }, BOTH)}
      />,
    );
    expect(html).not.toContain("<script>");
    expect(html).not.toMatch(/href="(?!https:\/\/|\/disclosures")/);
  });

  test("no link, no block: nothing is rendered", () => {
    const { container } = render(
      <RetailerLinks cardName="Esper Sentinel" links={[]} />,
    );
    expect(container).toBeEmptyDOMElement();
    expect(renderToStaticMarkup(<RetailerLinks cardName="" links={[]} />)).toBe(
      "",
    );
    const none = renderLinks(BOTH, { ...CARD, name: "", tcgplayerId: null });
    expect(none.container).toBeEmptyDOMElement();
  });

  test("nothing in the block is hidden or needs a click to show", () => {
    const { container } = renderLinks(BOTH);
    for (const selector of [
      "details",
      "summary",
      "dialog",
      "button",
      "[hidden]",
      "[aria-hidden]",
      "[title]",
      "[popover]",
      "[role=tooltip]",
      "[style]",
    ]) {
      expect(container.querySelector(selector), selector).toBeNull();
    }
  });

  test("it ships in the server HTML", () => {
    const html = renderToStaticMarkup(
      <RetailerLinks
        cardName={CARD.name}
        links={buildRetailerLinks(CARD, BOTH)}
      />,
    );
    expect(html).toContain(
      'href="https://tcgplayer.pxf.io/c/1234567/7654321/21018?u=https%3A%2F%2Fwww.tcgplayer.com%2Fproduct%2F240035"',
    );
    expect(html).toContain(RETAILER_COPY.disclosure);
  });
});
