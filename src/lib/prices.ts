// Price helpers for the wholesale prices on Our Cuts. Pure functions (no React, no data imports
// beyond types), so the e2e file checks can test them directly.

import type { PerKgPrice, PriceStatus, QuantityTier, QuantityTierId } from "@/lib/data/cut-prices";

/** One quantity option of a cut, as a price block shows it. All amounts are formatted on the server. */
export type TierPriceView = {
  id: QuantityTierId;
  kind: QuantityTier["kind"];
  /** The tier's size in kg (10, 20; "above" tiers: the size it is above). */
  kg: number;
  /** Price per kg, e.g. "$11" (en) or "11$" (km). */
  perKg: string;
  /** Exact tiers only: the price for the whole quantity, e.g. "$110" for 10 kg at $11 / kg. */
  total?: string;
};

/** What the price blocks of one cut show. */
export type CutPriceView = {
  /** One entry per quantity tier, in the data's order (smallest first). */
  tiers: TierPriceView[];
  /** The entry price: the first tier's price per kg and its kg (the cut-map panel's "$9 / kg at 10 kg"). */
  entry: { perKg: string; kg: number };
};

/** The amount in its own currency, e.g. "$560" (en), "560$" (km); cents only when there are any. */
export function formatPriceAmount(price: PerKgPrice, locale: string): string {
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency: price.currency,
    trailingZeroDisplay: "stripIfInteger",
  }).format(price.amount);
}

/** Every price string on Our Cuts (keys under `beefCuts.grid.price.`). */
const PRICE_STRING_KEYS = [
  "label",
  "sampleTag",
  "sampleNote",
  "businessLink",
  "tierExact",
  "tierAbove",
  "lineExact",
  "lineAbove",
  "lineEntry",
  "srExact",
  "srAbove",
  "srEntry",
  "groupLabel",
  "minimumOrder",
] as const;

/**
 * THE one switch for how amounts are formatted ("$560" in en, "560$" in km). The page locale is
 * used only when EVERY price string is translated (none fell back to English); otherwise "en". So
 * the amount and the words around it (quantity, labels) can never be in different languages:
 * translate all price strings in km.json and the format switches automatically.
 */
export function priceNumberLocale(pageLocale: string, lang: (key: string) => "en" | undefined): string {
  return PRICE_STRING_KEYS.every((key) => lang(`beefCuts.grid.price.${key}`) === undefined) ? pageLocale : "en";
}

/** Sample prices carry the "Sample" tag and note; verified prices do not. */
export function showsSampleLabel(status: PriceStatus): boolean {
  return status === "sample";
}

/** Rounded to cents, so 9.5 × 20 is exactly 190 and floating-point noise never shows. */
const cents = (n: number) => Math.round(n * 100) / 100;

/**
 * A price block's view of a cut's prices, or undefined when the cut has no price for some tier
 * (a cut without full prices shows no price block rather than a partial one).
 */
export function toCutPriceView(
  prices: Partial<Record<QuantityTierId, PerKgPrice>> | undefined,
  tiers: readonly QuantityTier[],
  locale: string,
): CutPriceView | undefined {
  if (!prices || tiers.length === 0 || tiers.some((t) => !prices[t.id])) return undefined;
  const views = tiers.map((tier): TierPriceView => {
    const price = prices[tier.id]!;
    return {
      id: tier.id,
      kind: tier.kind,
      kg: tier.kg,
      perKg: formatPriceAmount(price, locale),
      total: tier.kind === "exact" ? formatPriceAmount({ ...price, amount: cents(price.amount * tier.kg) }, locale) : undefined,
    };
  });
  return { tiers: views, entry: { perKg: views[0].perKg, kg: views[0].kg } };
}
