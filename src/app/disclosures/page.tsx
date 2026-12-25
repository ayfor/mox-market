// The /disclosures page (S13.1 AC-9; pack A.3 item 4): the affiliate
// disclosure as plain, always-visible text with the programs whose
// identifiers are configured (S13.1d8), or, with none configured, one line
// saying so (never a commission sentence beside "no program"), and the
// independence statement. It supplements
// the disclosure beside the links and never replaces it. A server component:
// no client code, no database read, no write.
import { RETAILER_COPY } from "@/lib/copy/retailers";
import { readRetailerConfig } from "@/lib/retailers/config";
import { enrolledPrograms } from "@/lib/retailers/links";
import type { Metadata } from "next";
import Link from "next/link";
// The result page's shell and glass panel (as /list does).
import "../[card]/result.css";
import "./disclosures.css";

// Rendered per request, like the result page, so the program list can never
// lag the links' configuration.
export const dynamic = "force-dynamic";

/**
 * The description follows the same configuration as the body, so with no
 * program configured nothing on the page claims a commission. No canonical:
 * the site sets no metadataBase.
 */
export function generateMetadata(): Metadata {
  const configured = enrolledPrograms(readRetailerConfig()).length > 0;
  return {
    title: RETAILER_COPY.pageHeading,
    description: configured
      ? RETAILER_COPY.disclosure
      : RETAILER_COPY.noPrograms,
  };
}

export default function DisclosuresPage() {
  const programs = enrolledPrograms(readRetailerConfig());
  return (
    <div className="mm-app">
      <main className="mm-stage mm-disclosures-page">
        <section className="mm-disclosures-panel">
          <h1 className="mm-disclosures-heading">
            {RETAILER_COPY.pageHeading}
          </h1>
          {programs.length > 0 ? (
            <>
              <p className="mm-disclosures-text">{RETAILER_COPY.disclosure}</p>
              <p className="mm-disclosures-text">
                {RETAILER_COPY.programsIntro}
              </p>
              <ul className="mm-disclosures-programs">
                {programs.map((name) => (
                  <li key={name}>{name}</li>
                ))}
              </ul>
            </>
          ) : (
            <p className="mm-disclosures-text">{RETAILER_COPY.noPrograms}</p>
          )}
          <p className="mm-disclosures-text">{RETAILER_COPY.independence}</p>
          <Link className="mm-disclosures-home" href="/">
            {RETAILER_COPY.home}
          </Link>
        </section>
      </main>
    </div>
  );
}
