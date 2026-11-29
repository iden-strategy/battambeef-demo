import { getLocale } from "next-intl/server";
import { getFallbackLang } from "@/i18n/get-fallback-lang";
import { getCutPricingStatus, getCutTierPrices, getMinimumOrderKg, getQuantityTiers, type Cut } from "@/lib/data";
import { priceNumberLocale, showsSampleLabel, toCutPriceView, type CutPriceView } from "@/lib/prices";

export type CutPriceViews = {
  prices: Record<string, CutPriceView>;
  showSampleTag: boolean;
  /** The smallest order per cut, in kg (from the data). */
  minimumOrderKg: number;
};

/**
 * Server only (cut cards, the cut map's panel and the cut dialog on Our Cuts). Prices are
 * formatted here, on the server: the browser's number formatting can differ from Node's, which
 * would break hydration. One switch (priceNumberLocale) decides the number format from all the
 * price strings together, so amount and words always agree.
 */
export async function getCutPriceViews(cuts: Cut[]): Promise<CutPriceViews> {
  const lang = await getFallbackLang();
  const locale = priceNumberLocale(await getLocale(), lang);
  const tiers = getQuantityTiers();
  const prices: Record<string, CutPriceView> = {};
  for (const cut of cuts) {
    const view = toCutPriceView(getCutTierPrices(cut.id), tiers, locale);
    if (view) prices[cut.id] = view;
  }
  return { prices, showSampleTag: showsSampleLabel(getCutPricingStatus()), minimumOrderKg: getMinimumOrderKg() };
}
