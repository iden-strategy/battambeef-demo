"use client";

import { useTranslations } from "next-intl";
import { useFallbackLang } from "@/i18n/use-fallback-lang";
import type { CutPriceView } from "@/lib/prices";
import { cn } from "@/lib/utils";

const KEY = "beefCuts.grid.price";

/** The small label over the prices: "Wholesale · 10 kg+ per cut" (the size from the data). */
export function WholesaleLabel({ minimumOrderKg, className }: { minimumOrderKg: number; className?: string }) {
  const t = useTranslations(KEY);
  const lang = useFallbackLang();
  return (
    <span data-price-label="" className={cn("label block text-label", className)} lang={lang(`${KEY}.label`)}>
      {t("label", { kg: minimumOrderKg })}
    </span>
  );
}

/**
 * A cut's prices on its card and in its dialog (owner's price list, Round C): the wholesale price
 * per kg, big, and under it the retail price per kg, small and muted ("Retail price: $24.00 / kg";
 * never struck through, no quantity range, no saving). Every cut has both prices.
 * Screen readers hear one phrase per price ("per kg" spelled out); the visual lines are hidden
 * from them.
 */
export function PriceBlock({ price, className }: { price: CutPriceView; className?: string }) {
  const t = useTranslations(KEY);
  const lang = useFallbackLang();

  return (
    <div data-cut-price="" className={cn("grid min-w-0 gap-1", className)}>
      <p aria-hidden="true" data-price-wholesale="" className="price-main" lang={lang(`${KEY}.perKg`)}>
        {t("perKg", { perKg: price.wholesale })}
      </p>
      <p aria-hidden="true" data-price-retail="" className="price-retail" lang={lang(`${KEY}.retail`)}>
        {t("retail", { perKg: price.retail })}
      </p>
      <span data-price-sr="" className="sr-only">
        <span lang={lang(`${KEY}.srWholesale`)}>{t("srWholesale", { perKg: price.wholesale })}</span>
        {". "}
        <span lang={lang(`${KEY}.srRetail`)}>{t("srRetail", { perKg: price.retail })}</span>
      </span>
    </div>
  );
}

/** The cut-map panel's compact line: the wholesale price per kg. */
export function EntryPrice({ price }: { price: CutPriceView }) {
  const t = useTranslations(KEY);
  const lang = useFallbackLang();
  return (
    <span data-cut-price="" className="block min-w-0">
      <span aria-hidden="true" data-price-entry="" className="price-line block" lang={lang(`${KEY}.perKg`)}>
        {t("perKg", { perKg: price.wholesale })}
      </span>
      <span data-price-sr="" className="sr-only" lang={lang(`${KEY}.srWholesale`)}>
        {t("srWholesale", { perKg: price.wholesale })}
      </span>
    </span>
  );
}
