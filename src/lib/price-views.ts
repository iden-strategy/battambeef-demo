import { getLocale } from "next-intl/server";
import { getFallbackLang } from "@/i18n/get-fallback-lang";
import { getCutPrice, getMinimumOrderKg, type Cut } from "@/lib/data";
import { priceNumberLocale, toCutPriceView, type CutPriceView } from "@/lib/prices";

export type CutPriceViews = {
  /** Keyed by cut id; every cut has one. */
  prices: Record<string, CutPriceView>;
  /** The smallest order per cut, in kg (from the data). */
  minimumOrderKg: number;
};

/**
 * Server only (cut cards, the cut map's panel and the cut dialog on Our Cuts). Prices are
 * formatted here, on the server: the browser's number formatting can differ from Node's, which
 * would break hydration. One switch (priceNumberLocale) decides the number format from all the
 * price strings together, so amount and words always agree.
 * Every cut is on the owner's (final) price list: a cut without a price fails the build.
 */
export async function getCutPriceViews(cuts: Cut[]): Promise<CutPriceViews> {
  const lang = await getFallbackLang();
  const locale = priceNumberLocale(await getLocale(), lang);
  const prices: Record<string, CutPriceView> = {};
  for (const cut of cuts) {
    const price = getCutPrice(cut.id);
    if (!price) throw new Error(`Cut "${cut.id}" has no price in cut-prices.ts`);
    prices[cut.id] = toCutPriceView(price, locale);
  }
  return { prices, minimumOrderKg: getMinimumOrderKg() };
}
