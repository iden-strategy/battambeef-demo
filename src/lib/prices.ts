// Price helpers for the wholesale prices on Our Cuts. Pure functions (no React, no data imports
// beyond types), so the e2e file checks can test them directly.

import type { CutPrice, PerKgPrice } from "@/lib/data/cut-prices";

/** What a cut's price block shows. All amounts are formatted on the server. */
export type CutPriceView = {
  /** Wholesale price per kg (the main price), e.g. "$20.00" (en) or "20.00$" (km). */
  wholesale: string;
  /** Retail price per kg (small, muted). */
  retail: string;
};

/**
 * The amount in its own currency: "$20.00", "$12.50" (en), "20.00$" (km). US dollars always show
 * cents, as on the owner's price list; riel (KHR, later) shows whole riel only ("48,000៛").
 */
export function formatPriceAmount(price: PerKgPrice, locale: string): string {
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency: price.currency,
    trailingZeroDisplay: price.currency === "KHR" ? "stripIfInteger" : "auto",
  }).format(price.amount);
}

/** Every price string on Our Cuts (keys under `beefCuts.grid.price.`). */
const PRICE_STRING_KEYS = [
  "label",
  "perKg",
  "retail",
  "srWholesale",
  "srRetail",
  "priceTerms",
  "businessLink",
  "minimumOrder",
] as const;

/**
 * THE one switch for how amounts are formatted ("$20.00" in en, "20.00$" in km). The page locale
 * is used only when EVERY price string is translated (none fell back to English); otherwise "en".
 * So the amount and the words around it can never be in different languages: translate all price
 * strings in km.json and the format switches automatically.
 */
export function priceNumberLocale(pageLocale: string, lang: (key: string) => "en" | undefined): string {
  return PRICE_STRING_KEYS.every((key) => lang(`beefCuts.grid.price.${key}`) === undefined) ? pageLocale : "en";
}

/** A price block's view of a cut's prices. */
export function toCutPriceView(price: CutPrice, locale: string): CutPriceView {
  return { wholesale: formatPriceAmount(price.wholesale, locale), retail: formatPriceAmount(price.retail, locale) };
}
