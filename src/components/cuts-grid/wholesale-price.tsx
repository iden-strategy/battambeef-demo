"use client";

import { useTranslations } from "next-intl";
import { useId } from "react";
import { useTierChoice } from "@/components/cuts-grid/tier-choice";
import { useFallbackLang } from "@/i18n/use-fallback-lang";
import type { CutPriceView, TierPriceView } from "@/lib/prices";
import { cn } from "@/lib/utils";

const KEY = "beefCuts.grid.price";

/** The small "Wholesale" label, with the "Sample" tag while the prices are samples. */
export function WholesaleLabel({ showSampleTag, className }: { showSampleTag?: boolean; className?: string }) {
  const t = useTranslations(KEY);
  const lang = useFallbackLang();
  return (
    <span className={cn("flex flex-wrap items-center gap-x-2 gap-y-1", className)}>
      <span data-price-label="" className="label text-label" lang={lang(`${KEY}.label`)}>
        {t("label")}
      </span>
      {showSampleTag && (
        <span
          data-sample-tag=""
          className="rounded-full border border-border px-2 py-px text-xs font-medium text-muted-foreground"
          lang={lang(`${KEY}.sampleTag`)}
        >
          {t("sampleTag")}
        </span>
      )}
    </span>
  );
}

/**
 * The words around a tier's numbers: its option label ("10 kg", "Above 20 kg"), its price line
 * ("$11 / kg · $110", "From $9.50 / kg") and what screen readers hear. The sizes come from the
 * data (tier.kg), never a fixed number.
 */
export function useTierText() {
  const t = useTranslations(KEY);
  const lang = useFallbackLang();
  return {
    label: (tier: TierPriceView) =>
      tier.kind === "above"
        ? { text: t("tierAbove", { kg: tier.kg }), lang: lang(`${KEY}.tierAbove`) }
        : { text: t("tierExact", { kg: tier.kg }), lang: lang(`${KEY}.tierExact`) },
    line: (tier: TierPriceView) =>
      tier.kind === "above" || tier.total === undefined
        ? { text: t("lineAbove", { perKg: tier.perKg }), lang: lang(`${KEY}.lineAbove`) }
        : { text: t("lineExact", { perKg: tier.perKg, total: tier.total }), lang: lang(`${KEY}.lineExact`) },
    spoken: (tier: TierPriceView) =>
      tier.kind === "above" || tier.total === undefined
        ? { text: t("srAbove", { perKg: tier.perKg, kg: tier.kg }), lang: lang(`${KEY}.srAbove`) }
        : { text: t("srExact", { perKg: tier.perKg, total: tier.total, kg: tier.kg }), lang: lang(`${KEY}.srExact`) },
  };
}

type TierPriceProps = {
  cutId: string;
  /** The cut's name in the page's language, for the group label ("Quantity for Ribeye"). */
  cutName: string;
  price: CutPriceView;
  className?: string;
};

/**
 * Quantity first (owner's change list, G9 / C4): the three quantity options are the headline, a
 * segmented choice; the price for the chosen option is the line under it. Default: the first
 * option (10 kg).
 *
 * - Native radio buttons (one group per block, named with useId), visually drawn as segments:
 *   arrow keys, Tab and Space work as in any radio group; every segment is at least 44px tall.
 * - The three price lines share one grid cell and only the chosen one is visible, so the cell is
 *   always as tall as the tallest line: switching options never moves anything.
 * - Screen readers hear the new price through a polite live region (the visual lines are hidden
 *   from them, so it is not read twice).
 * - The choice is shared with the cut's other price block (card ↔ dialog), see tier-choice.ts.
 */
export function TierPrice({ cutId, cutName, price, className }: TierPriceProps) {
  const t = useTranslations(KEY);
  const lang = useFallbackLang();
  const text = useTierText();
  const name = useId();
  const [chosenId, choose] = useTierChoice(cutId, price.tiers[0].id);
  const chosen = price.tiers.find((tier) => tier.id === chosenId) ?? price.tiers[0];
  const spoken = text.spoken(chosen);

  return (
    <div data-cut-price="" className={cn("@container/tiers grid min-w-0 gap-2.5", className)}>
      <fieldset data-tier-choice="" className="min-w-0">
        <legend className="sr-only" lang={lang(`${KEY}.groupLabel`)}>
          {t("groupLabel", { cut: cutName })}
        </legend>
        <div className="tier-segments">
          {price.tiers.map((tier) => {
            const label = text.label(tier);
            return (
              <label key={tier.id} data-tier={tier.id} className="tier-segment">
                <input
                  type="radio"
                  name={name}
                  value={tier.id}
                  checked={tier.id === chosen.id}
                  onChange={() => choose(tier.id)}
                  className="sr-only"
                />
                <span data-price-quantity="" lang={label.lang}>
                  {label.text}
                </span>
              </label>
            );
          })}
        </div>
      </fieldset>
      <p aria-hidden="true" className="tier-lines">
        {price.tiers.map((tier) => {
          const line = text.line(tier);
          return (
            <span key={tier.id} data-tier-line={tier.id} data-active={tier.id === chosen.id ? "" : undefined} lang={line.lang}>
              {line.text}
            </span>
          );
        })}
      </p>
      <span data-price-sr="" aria-live="polite" className="sr-only" lang={spoken.lang}>
        {spoken.text}
      </span>
    </div>
  );
}

/** The cut-map panel's compact line: "$9 / kg at 10 kg" (the entry price at the minimum order). */
export function EntryPrice({ price }: { price: CutPriceView }) {
  const t = useTranslations(KEY);
  const lang = useFallbackLang();
  return (
    <span data-cut-price="" className="block min-w-0">
      <span aria-hidden="true" data-price-entry="" className="price-line block" lang={lang(`${KEY}.lineEntry`)}>
        {t("lineEntry", price.entry)}
      </span>
      <span data-price-sr="" className="sr-only" lang={lang(`${KEY}.srEntry`)}>
        {t("srEntry", price.entry)}
      </span>
    </span>
  );
}
