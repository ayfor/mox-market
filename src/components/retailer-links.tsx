// The retailer links block (S13.1; AC-5 to AC-8): a server component with no
// hooks, so the links ship in the first HTML. It reads only the built links
// and the card's name. It takes no recommendation, so its output cannot vary
// with Buy, Fair or Wait (S13.1d5).
//
// Every link here is affiliate-tagged: a retailer with no valid identifier
// gets no link (Josh's ruling mox-pr57-unset-rule = omit, 2027-01-02). So
// every link carries rel="sponsored" and a visible "Paid link" marker, and
// the disclosure sentence sits directly under the links: same screen, no
// click to reveal (pack A.3). The marker is also the link's accessible
// description (aria-describedby), so assistive technology announces it with
// the link, before activation. No link, no block, and no heading.
//
// Nothing here imports from src/lib/recommendation (links.test.ts checks the
// specifiers), so the name template is filled by a local formatter.
import { DISCLOSURES_PATH, RETAILER_COPY } from "@/lib/copy/retailers";
import type { RetailerId, RetailerLink } from "@/lib/retailers/types";
import Link from "next/link";
import "./retailer-links.css";

const REL = "sponsored noopener noreferrer";

/**
 * A link's accessible name from RETAILER_COPY.linkName. One pass, so a card
 * name that itself holds "{retailer}" is never substituted again.
 */
function linkName(retailer: string, card: string): string {
  const values: Readonly<Record<string, string>> = { retailer, card };
  return RETAILER_COPY.linkName.replace(
    /\{(\w+)\}/g,
    (placeholder, key: string) =>
      Object.hasOwn(values, key) ? values[key] : placeholder,
  );
}

/** The marker's id: one block per page and one link per retailer, so unique. */
const markerId = (retailer: RetailerId) => `mm-retailers-paid-${retailer}`;

export function RetailerLinks({
  links,
  cardName,
}: {
  readonly links: readonly RetailerLink[];
  readonly cardName: string;
}) {
  if (links.length === 0) return null;
  return (
    <div className="mm-retailers">
      <h2 className="mm-retailers-heading">{RETAILER_COPY.heading}</h2>
      <ul className="mm-retailers-list">
        {links.map((link) => (
          <li
            key={link.retailer}
            className="mm-retailers-item"
            data-retailer={link.retailer}
          >
            <a
              className="mm-retailers-link"
              href={link.href}
              target="_blank"
              rel={REL}
              aria-label={linkName(link.name, cardName)}
              aria-describedby={markerId(link.retailer)}
            >
              {link.name}
            </a>
            <span className="mm-retailers-paid" id={markerId(link.retailer)}>
              {RETAILER_COPY.paidMarker}
            </span>
          </li>
        ))}
      </ul>
      <p className="mm-retailers-disclosure">
        {RETAILER_COPY.disclosure}{" "}
        <Link className="mm-retailers-more" href={DISCLOSURES_PATH}>
          {RETAILER_COPY.disclosuresLink}
        </Link>
      </p>
    </div>
  );
}
