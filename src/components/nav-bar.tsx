"use client";

import { NAV_LABELS } from "@/lib/copy/entry-points";
import { UI_COPY } from "@/lib/recommendation/ui-copy";
import { CloseButton } from "@headlessui/react";
import Link from "next/link";
import { CurrencySelect, CurrencyToggles } from "./currency-select";
import "./nav-bar.css";
import { NavMenu } from "./nav-menu";

/** The one section with a page today; Import and About are "soon" (C1.45 = B). */
type NavSection = "evaluate";

type NavBarProps = {
  /** Which top-level section this page belongs to. Drives the active-tab highlight. */
  active?: NavSection;
};

/**
 * A tab with no page yet (S2.4d11, AC-14): a span, not a link, so it has no
 * href, takes no focus, never navigates and is never prefetched.
 */
function SoonTab({
  label,
  inTablist = true,
}: {
  label: string;
  inTablist?: boolean;
}) {
  return (
    <span
      className="mm-nav-link mm-nav-link--soon"
      // Outside the tablist a generic span cannot carry aria-disabled, so
      // the sheet's items are disabled links with no href and no tabindex
      // (critique A11Y-4): announced as unavailable, still never focused.
      role={inTablist ? "tab" : "link"}
      aria-disabled="true"
      aria-selected={inTablist ? "false" : undefined}
    >
      {label}
      <span className="mm-nav-soon">{UI_COPY.navSoon}</span>
    </span>
  );
}

/**
 * Canonical Mox Market navbar.
 *
 * Layout (full-width banner with internal padding, 1fr/auto/1fr grid):
 *   - Brand mark (logo + wordmark) on the left, links to /
 *   - Segmented `Evaluate / Import / About` pill in the center,
 *     active section gets a Ruby-tinted glass background (state indicator);
 *     Import and About are disabled "soon" segments until they exist
 *   - Solid Ruby `+ New Listing Analysis` CTA on the right (action)
 *
 * Below 768 px (S2.5 AC-7, S2.5d6) CSS makes it a 56 px top bar: the
 * tablist hides, the CTA shows its short text (its accessible name is
 * unchanged), and a menu button opens a sheet with the same three sections.
 * Both presentations render; CSS shows one (S2.5d3).
 *
 * S2.9 (S2.9d14): inside a CurrencyProvider the right group gains the
 * currency selector before the CTA (768 px and up), and the menu sheet a
 * "Currency" group under the sections (below 768 px). Without a provider
 * (the error page) neither renders.
 *
 * Per the design grammar in `software--mox-market-design-language.md`:
 *   solid = action, glass with tint = state. The CTA is solid Ruby; the
 *   active tab is glass with Ruby tint. Don't deviate without revisiting
 *   the grammar in that note. Every string comes from a copy module (C1.54).
 */
export function NavBar({ active = "evaluate" }: NavBarProps) {
  return (
    <nav className="mm-nav">
      <Link className="mm-brand" href="/" aria-label={NAV_LABELS.brandHome}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/assets/logo-mark.png" width={48} height={48} alt="" />
        <span className="mm-brand-text">{NAV_LABELS.brand}</span>
      </Link>

      <div className="mm-nav-links" role="tablist">
        <Link
          // Whole class strings: prettier-plugin-tailwindcss trims the space
          // off a " on" fragment in a template literal, which glued it into
          // "mm-nav-linkon" (S2.4 ADV-1).
          className={active === "evaluate" ? "mm-nav-link on" : "mm-nav-link"}
          href="/evaluate"
          role="tab"
          aria-selected={active === "evaluate"}
        >
          {NAV_LABELS.evaluate}
        </Link>
        <SoonTab label={NAV_LABELS.import} />
        <SoonTab label={NAV_LABELS.about} />
      </div>

      <div className="mm-nav-end">
        <CurrencySelect />
        <Link className="mm-nav-cta" href="/" aria-label={NAV_LABELS.ctaName}>
          <span className="mm-nav-cta-ico" aria-hidden="true">
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M12 4.5v15m7.5-7.5h-15" />
            </svg>
          </span>
          <span className="mm-nav-cta-long">{NAV_LABELS.cta}</span>
          <span className="mm-nav-cta-short">{NAV_LABELS.ctaShort}</span>
        </Link>
      </div>

      <NavMenu>
        <ul className="mm-nav-sheet-list">
          <li>
            <CloseButton
              as={Link}
              className={
                active === "evaluate"
                  ? "mm-nav-sheet-link on"
                  : "mm-nav-sheet-link"
              }
              href="/evaluate"
              aria-current={active === "evaluate" ? "page" : undefined}
            >
              {NAV_LABELS.evaluate}
            </CloseButton>
          </li>
          <li>
            <SoonTab label={NAV_LABELS.import} inTablist={false} />
          </li>
          <li>
            <SoonTab label={NAV_LABELS.about} inTablist={false} />
          </li>
        </ul>
        <CurrencyToggles />
      </NavMenu>
    </nav>
  );
}
