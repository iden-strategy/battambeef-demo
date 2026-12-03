"use client";

import type React from "react";
import { AnimatePresence } from "motion/react";
import * as m from "motion/react-m";
import { useLocale, useTranslations } from "next-intl";
import { EASE_OUT_EXPO } from "@/components/motion/tokens";
import { useMotionPrefs } from "@/components/motion/use-motion-prefs";
import { requestOpenCut, requestPartFilter } from "@/components/cut-map/cut-events";
import { preloadCutDetail } from "@/components/cuts-grid/cut-detail-lazy";
import { CutCode } from "@/components/cuts-grid/cut-code";
import { CutImage } from "@/components/cuts-grid/cut-image";
import { EntryPrice, WholesaleLabel } from "@/components/cuts-grid/wholesale-price";
import { Button } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { useFallbackLang } from "@/i18n/use-fallback-lang";
import type { CowPartGeometry } from "@/lib/data/cow-map";
import type { Cut } from "@/lib/data/cuts";
import type { CutPriceView } from "@/lib/prices";
import { quoteHref } from "@/lib/quote-link";
import { cn } from "@/lib/utils";

type CutPanelProps = {
  part: CowPartGeometry;
  total: number;
  cuts: Cut[];
  /** The most cuts any one part has (counted on the server): the list reserves that height. */
  maxCuts: number;
  /** Wholesale prices per cut id (full map only): each row shows the wholesale price per kg. */
  prices?: Record<string, CutPriceView>;
  /** The smallest order per cut, in kg (full map only). */
  minimumOrderKg?: number;
  compact?: boolean;
};

/**
 * The selected part: its name, then the list of its cuts. Full map (Our Cuts): each row shows the
 * cut's wholesale price per kg ("$20.00 / kg") and opens its detail dialog,
 * which has the retail price and "Buy on Telegram". Compact map (Home): names only.
 */
export function CutPanel({ part, total, cuts, maxCuts, prices, minimumOrderKg, compact = false }: CutPanelProps) {
  const t = useTranslations("cutMap");
  const lang = useFallbackLang();
  const { reduced } = useMotionPrefs();
  const partName = t(`parts.${part.id}`);
  const priced = !compact && prices !== undefined && minimumOrderKg !== undefined;

  return (
    <div className={cn("rounded-2xl bg-card", compact ? "p-5" : "p-6 md:p-8")}>
      {/* Screen readers hear the new part when the selection changes (the map itself is hidden from them). */}
      <p role="status" className="sr-only" lang={lang("cutMap.partOf")}>
        {t("partOf", { n: part.number, total })}: {partName}
      </p>

      <AnimatePresence mode="wait" initial={false}>
        <m.div
          key={part.id}
          initial={reduced ? false : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0 }}
          transition={reduced ? { duration: 0 } : { duration: 0.25, ease: EASE_OUT_EXPO }}
        >
          <p className="label tabular text-label" lang={lang("cutMap.partOf")}>
            {t("partOf", { n: part.number, total })}
          </p>
          <h3 className="title-md mt-2" lang={lang(`cutMap.parts.${part.id}`)}>
            {partName}
          </h3>

          <h4 className="sr-only" lang={lang("cutMap.cutsHeading")}>
            {t("cutsHeading")}
          </h4>
          {/* Shown once for the whole list, not on every row. */}
          {priced && <WholesaleLabel minimumOrderKg={minimumOrderKg} className="mt-5" />}
          <ul
            data-panel-cuts=""
            data-names-only={priced ? undefined : ""}
            style={{ "--cut-rows": maxCuts } as React.CSSProperties}
            className={cn("cut-list", compact ? "mt-4" : priced ? "mt-3" : "mt-6", "divide-y divide-border border-y border-border")}
          >
            {cuts.map((cut) =>
              priced && prices ? (
                <PricedCutRow key={cut.id} cut={cut} price={prices[cut.id]} />
              ) : (
                <li key={cut.id} data-panel-cut={cut.id} className="cut-row flex items-center justify-between gap-4">
                  <CutName cut={cut} />
                  <CutCode code={cut.code} className="shrink-0" />
                </li>
              ),
            )}
          </ul>

          {/* Stacked, with room for a two-line label: the buttons are the same height for every part, and a long
              part name ("Request a proposal for Hind shank") wraps instead of running out of the panel. */}
          <div className={cn("mt-6 flex gap-3", compact ? "flex-wrap items-center" : "flex-col items-stretch")}>
            {compact ? (
              <Button asChild variant="link" size="sm" className="px-0">
                <Link href={`/business/cuts#${part.id}`} lang={lang("cutMap.exploreAll")}>
                  {t("exploreAll")}
                </Link>
              </Button>
            ) : (
              <>
                <Button asChild className="h-auto min-h-14 max-w-full py-2 text-center whitespace-normal">
                  <Link href={quoteHref(part.id)} lang={lang("cutMap.requestQuote")}>
                    {t("requestQuote", { part: partName })}
                  </Link>
                </Button>
                <Button variant="outline" className="h-auto min-h-14 max-w-full py-2 text-center whitespace-normal" onClick={() => requestPartFilter(part.id)} lang={lang("cutMap.seeAll")}>
                  {t("seeAll", { part: partName })}
                </Button>
              </>
            )}
          </div>
        </m.div>
      </AnimatePresence>
    </div>
  );
}

/** The cut's name in the page's language: Khmer on Khmer pages (English while a Khmer name is missing, TODO-KM). */
function CutName({ cut }: { cut: Cut }) {
  const khmer = useLocale() === "km" && !!cut.nameKm;
  return khmer ? (
    <span data-cut-name="" lang="km" className="font-khmer line-clamp-2 block text-[1.0625rem] leading-[1.7] font-medium">
      {cut.nameKm}
    </span>
  ) : (
    <span data-cut-name="" lang="en" className="line-clamp-2 block text-base leading-snug font-semibold">
      {cut.nameEn}
    </span>
  );
}

/**
 * One cut with its wholesale price per kg. The whole row is a button that opens the cut's detail
 * dialog (retail price and Buy on Telegram live there, so the rows stay compact).
 */
function PricedCutRow({ cut, price }: { cut: Cut; price: CutPriceView }) {
  return (
    <li data-panel-cut={cut.id} className="cut-row">
      <button
        type="button"
        aria-haspopup="dialog"
        data-cursor="view"
        onClick={(e) => requestOpenCut(cut.id, e.currentTarget)}
        // Start loading the detail dialog on the first sign of intent.
        onPointerEnter={preloadCutDetail}
        onFocus={preloadCutDetail}
        onPointerDown={preloadCutDetail}
        className="group flex h-full w-full cursor-pointer items-center gap-3 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      >
        {/* Decorative: the cut's name sits right beside it. Fixed size, so nothing shifts as it loads. */}
        <span className="relative block size-16 shrink-0 overflow-hidden rounded-xl bg-[var(--charcoal-deep)] xs:size-[72px]">
          <CutImage cut={cut} alt="" sizes="72px" thumb />
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-1.5">
          <span className="flex items-baseline justify-between gap-4">
            <CutName cut={cut} />
            <CutCode code={cut.code} className="shrink-0" />
          </span>
          <EntryPrice price={price} />
        </span>
        {/* Drawn with borders, not an icon: the map's photo overlay stays the panel's only SVG. */}
        <span aria-hidden className="mr-1 size-2 shrink-0 rotate-45 border-t-2 border-r-2 border-muted-foreground transition-transform group-hover:translate-x-0.5" />
      </button>
    </li>
  );
}
