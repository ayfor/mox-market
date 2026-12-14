// The result route's link preview (S7.1d7, S7.1d8; F7 W2; C4.09 ruling 5 =
// A): text only. The title is the Scryfall-resolved card name and the
// asking price in its typed currency; the description is the fixed
// sentence; the route stays noindex. No image, no kind, no delta. It runs no
// evaluation, no history read, no rate read and no preference read: the
// price is shown as typed in its own currency, so nothing converts. Any
// invalid param or any lookup throw is the generic title. Reads only.
import { SHARE_COPY } from "@/lib/copy/share";
import { formatMoney } from "@/lib/currency/format";
import {
  parseResultParams,
  type ResultSearchParams,
} from "@/lib/evaluation/result-params";
import { fillTemplate } from "@/lib/recommendation/copy";
import type { ScryfallCard } from "@/types/scryfall";
import type { Metadata } from "next";

/** The named lookup the preview resolves the card with. */
export type NamedLookup = (name: string) => Promise<Pick<ScryfallCard, "name">>;

/** The metadata for `title`: the same text in the tab, Open Graph and Twitter. */
function metadataFor(title: string): Metadata {
  const description = SHARE_COPY.ogDescription;
  return {
    // Absolute: the ruled title carries its own "| Mox Market" (Deviation 3).
    title: { absolute: title },
    description,
    openGraph: { title, description },
    twitter: { card: "summary", title, description },
    robots: { index: false, follow: false },
  };
}

/**
 * The preview for `/[card]?search`: the ruled title when the params are a
 * valid query and the name resolves, else the generic title.
 */
export async function shareMetadata(
  cardSegment: string,
  search: ResultSearchParams,
  lookup: NamedLookup,
): Promise<Metadata> {
  const parsed = parseResultParams(cardSegment, search, null);
  if (parsed.kind !== "ok") return metadataFor(SHARE_COPY.ogTitleGeneric);
  let name: unknown;
  try {
    name = (await lookup(parsed.card)).name;
  } catch {
    return metadataFor(SHARE_COPY.ogTitleGeneric);
  }
  if (typeof name !== "string" || name.trim() === "") {
    return metadataFor(SHARE_COPY.ogTitleGeneric);
  }
  return metadataFor(
    fillTemplate(SHARE_COPY.ogTitle, {
      card: name,
      price: formatMoney(parsed.askingPriceCents, parsed.priceCurrency),
    }),
  );
}
