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

type PriceBlockProps = {
  price: CutPriceView;
  /** "row": the cut-map panel's rows (a smaller main figure, still well above the retail line). */
  size?: "card" | "row";
  /** Spans instead of a div and paragraphs, for use inside a button (the panel's clickable rows). */
  inline?: boolean;
  className?: string;
};

/**
 * A cut's prices on its card, in its dialog and in the cut-map panel rows (owner's price list,
 * Round C): the wholesale price per kg, big, and under it the retail price per kg, small and muted
 * ("Retail price: $24.00 / kg"; never struck through, no quantity range, no saving). Every cut has
 * both prices. Screen readers hear one phrase per price ("per kg" spelled out); the visual lines
 * are hidden from them.
 */
export function PriceBlock({ price, size = "card", inline = false, className }: PriceBlockProps) {
  const t = useTranslations(KEY);
  const lang = useFallbackLang();
  const Box = inline ? "span" : "div";
  const Line = inline ? "span" : "p";

  return (
    <Box data-cut-price="" className={cn("grid min-w-0", size === "row" ? "gap-0.5" : "gap-1", className)}>
      <Line aria-hidden="true" data-price-wholesale="" className={cn("price-main", size === "row" && "price-main--row", inline && "block")} lang={lang(`${KEY}.perKg`)}>
        {t("perKg", { perKg: price.wholesale })}
      </Line>
      <Line aria-hidden="true" data-price-retail="" className={cn("price-retail", inline && "block")} lang={lang(`${KEY}.retail`)}>
        {t("retail", { perKg: price.retail })}
      </Line>
      <span data-price-sr="" className="sr-only">
        <span lang={lang(`${KEY}.srWholesale`)}>{t("srWholesale", { perKg: price.wholesale })}</span>
        {". "}
        <span lang={lang(`${KEY}.srRetail`)}>{t("srRetail", { perKg: price.retail })}</span>
      </span>
    </Box>
  );
}
