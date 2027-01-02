// S13.1 T9 (AC-6, AC-7): the retailer links block by props. Every link is
// affiliate-tagged (the unset rule is "omit", ruling mox-pr57-unset-rule),
// so every link is sponsored, marked and disclosed.
import { DISCLOSURES_PATH, RETAILER_COPY } from "@/lib/copy/retailers";
import { buildRetailerLinks } from "@/lib/retailers/links";
import {
  NO_AFFILIATES,
  type RetailerCard,
  type RetailerConfig,
  type RetailerLink,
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
// Two links, so the per-link behaviour is tested beyond today's one retailer.
// Built by hand: the registry builds TCGplayer only.
const TWO: RetailerLink[] = [
  ...buildRetailerLinks(CARD, ONLY_TCGPLAYER),
  {
    retailer: "ck",
    name: "Second Retailer",
    href: "https://second.example/search?q=Esper+Sentinel&partner=mox",
  },
];
const renderTwo = () =>
  render(<RetailerLinks cardName={CARD.name} links={TWO} />);
const retailerLinks = () =>
  within(screen.getByRole("list")).getAllByRole("link");

describe("RetailerLinks (T9)", () => {
  test("with no identifier there is nothing: no heading, no link, no text", () => {
    const { container } = renderLinks(NO_AFFILIATES);
    expect(container).toBeEmptyDOMElement();
    expect(screen.queryByRole("heading")).toBeNull();
    expect(screen.queryByText(RETAILER_COPY.heading)).toBeNull();
  });

  test("TCGplayer configured: one link, new tab, rel sponsored, a visible marker, the disclosure under it", () => {
    const { container } = renderLinks(ONLY_TCGPLAYER);
    const links = retailerLinks();
    expect(links.map((a) => a.textContent)).toEqual(["TCGplayer"]);
    expect(links[0]).toHaveAttribute("target", "_blank");
    expect(links[0]).toHaveAttribute("rel", "sponsored noopener noreferrer");
    expect(links[0]).toHaveAttribute(
      "href",
      `${BASE}?u=https%3A%2F%2Fwww.tcgplayer.com%2Fproduct%2F240035`,
    );
    const markers = screen.getAllByText(RETAILER_COPY.paidMarker);
    expect(markers).toHaveLength(1);
    expect(markers[0]).toBeVisible();
    expect(
      within(screen.getByRole("listitem")).getByText(RETAILER_COPY.paidMarker),
    ).toBeVisible();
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
    // The retailer link and the disclosures link, nothing else.
    expect(screen.getAllByRole("link")).toHaveLength(2);
    expect(container.textContent).not.toMatch(/Card Kingdom/);
  });

  // Ruling mox-pr57-card-kingdom = tcg-only.
  test("both identifiers handed in: still TCGplayer only", () => {
    const { container } = renderLinks(BOTH);
    expect(retailerLinks().map((a) => a.textContent)).toEqual(["TCGplayer"]);
    expect(container.innerHTML).not.toMatch(/cardkingdom|Card Kingdom/i);
    expect(container.querySelector('[data-retailer="ck"]')).toBeNull();
  });

  test("every link is sponsored and marked, and there is one disclosure, whatever the count", () => {
    const { container } = renderTwo();
    const links = retailerLinks();
    expect(links).toHaveLength(2);
    expect(container.querySelectorAll('a[rel~="sponsored"]')).toHaveLength(2);
    expect(container.querySelectorAll(".mm-retailers-paid")).toHaveLength(2);
    for (const item of screen.getAllByRole("listitem")) {
      expect(within(item).getByText(RETAILER_COPY.paidMarker)).toBeVisible();
    }
    expect(container.querySelectorAll(".mm-retailers-disclosure")).toHaveLength(
      1,
    );
    for (const a of container.querySelectorAll('a[target="_blank"]')) {
      expect(a).toHaveAttribute("rel", "sponsored noopener noreferrer");
    }
    // No retailer link is ever rendered without the sponsored rel.
    expect(
      container.querySelectorAll(".mm-retailers-link:not([rel~=sponsored])"),
    ).toHaveLength(0);
  });

  test("the link's accessible name starts with its visible text and names the card and the new tab", () => {
    renderTwo();
    expect(
      screen.getByRole("link", {
        name: "TCGplayer: Esper Sentinel listing, opens in a new tab",
      }),
    ).toHaveTextContent("TCGplayer");
    expect(
      screen.getByRole("link", {
        name: "Second Retailer: Esper Sentinel listing, opens in a new tab",
      }),
    ).toHaveTextContent("Second Retailer");
    expect(
      screen.getByRole("heading", { name: RETAILER_COPY.heading }),
    ).toBeVisible();
  });

  // Critique I2: the marker is each link's accessible description.
  test("the link is described by its own Paid link marker", () => {
    const { container } = renderLinks(ONLY_TCGPLAYER);
    const [tcgplayer] = retailerLinks();
    expect(tcgplayer).toHaveAccessibleDescription(RETAILER_COPY.paidMarker);
    const marker = container.ownerDocument.getElementById(
      tcgplayer.getAttribute("aria-describedby")!,
    )!;
    expect(marker).toHaveClass("mm-retailers-paid");
    expect(marker.closest("li")).toBe(tcgplayer.closest("li"));
  });

  test("with two links, each points at its own marker and the ids are unique", () => {
    const { container } = renderTwo();
    const ids = retailerLinks().map((a) => a.getAttribute("aria-describedby"));
    expect(ids.every((id) => typeof id === "string" && id !== "")).toBe(true);
    expect(new Set(ids).size).toBe(2);
    for (const a of retailerLinks()) {
      expect(a).toHaveAccessibleDescription(RETAILER_COPY.paidMarker);
    }
    const all = [...container.querySelectorAll("[id]")].map((el) => el.id);
    expect(new Set(all).size).toBe(all.length);
  });

  test("a card name holding a placeholder is not substituted twice", () => {
    render(
      <RetailerLinks
        cardName="{retailer} {card}"
        links={buildRetailerLinks(CARD, ONLY_TCGPLAYER)}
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
    expect(none.container.innerHTML).not.toContain(RETAILER_COPY.heading);
  });

  test("nothing in the block is hidden or needs a click to show", () => {
    const { container } = renderTwo();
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
