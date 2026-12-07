"use client";

import type React from "react";
import { AnimatePresence } from "motion/react";
import * as m from "motion/react-m";
import { useLocale, useTranslations } from "next-intl";
import { EASE_OUT_EXPO } from "@/components/motion/tokens";
import { useMotionPrefs } from "@/components/motion/use-motion-prefs";
import { requestOpenCut } from "@/components/cut-map/cut-events";
import { preloadCutDetail } from "@/components/cuts-grid/cut-detail-lazy";
import { CutCode } from "@/components/cuts-grid/cut-code";
import { CutImage } from "@/components/cuts-grid/cut-image";
import { PriceBlock, WholesaleLabel } from "@/components/cuts-grid/wholesale-price";
import { Button } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { useFallbackLang } from "@/i18n/use-fallback-lang";
import type { CowPartGeometry } from "@/lib/data/cow-map";
import type { Cut } from "@/lib/data/cuts";
import type { CutPriceView } from "@/lib/prices";
import { telegramTextHref } from "@/lib/telegram-link";
import { cn } from "@/lib/utils";

const PRICE_KEY = "beefCuts.grid.price";

type CutPanelProps = {
  /** The selected part; null = none selected yet (Our Cuts): the panel asks the visitor to choose one. */
  part: CowPartGeometry | null;
  total: number;
  cuts: Cut[];
  /** The most cuts any one part has (counted on the server): the list reserves that height. */
  maxCuts: number;
  /** Wholesale and retail price per cut id (formatted on the server; every cut has one). */
  prices: Record<string, CutPriceView>;
  /** The smallest order per cut, in kg (from the data). */
  minimumOrderKg: number;
  /** The Telegram chat link (site.ts); null hides "Order on Telegram". */
  telegramHref: string | null;
  compact?: boolean;
};

/**
 * The selected part: its name, then its cuts, each with a thumbnail, name, code, the wholesale
 * price per kg (big) and the retail price per kg (small), then one "Order on Telegram" button with
 * the part's order typed in. The same panel on Home (compact) and Our Cuts. On Our Cuts each row
 * opens the cut's detail dialog; Home has no dialog, so its rows are plain and the panel links to Our Cuts.
 */
export function CutPanel({ part, total, cuts, maxCuts, prices, minimumOrderKg, telegramHref, compact = false }: CutPanelProps) {
  const t = useTranslations("cutMap");
  const lang = useFallbackLang();
  const { reduced } = useMotionPrefs();
  const partName = part ? t(`parts.${part.id}`) : null;

  return (
    <div data-cut-panel="" className={cn("rounded-2xl bg-card", compact ? "p-5" : "p-6 md:p-8")}>
      {/* Screen readers hear the new part (or the prompt) when the selection changes (the map itself is hidden from them). */}
      {part ? (
        <p role="status" className="sr-only" lang={lang("cutMap.partOf")}>
          {t("partOf", { n: part.number, total })}: <span lang={lang(`cutMap.parts.${part.id}`)}>{partName}</span>
        </p>
      ) : (
        <p role="status" className="sr-only" lang={lang("cutMap.selectPrompt")}>
          {t("selectPrompt")}
        </p>
      )}

      <AnimatePresence mode="wait" initial={false}>
        <m.div
          key={part?.id ?? "none"}
          initial={reduced ? false : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0 }}
          transition={reduced ? { duration: 0 } : { duration: 0.25, ease: EASE_OUT_EXPO }}
        >
          {part && partName ? (
            <>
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
              <WholesaleLabel minimumOrderKg={minimumOrderKg} className="mt-5" />
              <ul
                data-panel-cuts=""
                style={{ "--cut-rows": maxCuts } as React.CSSProperties}
                className="cut-list mt-3 divide-y divide-border border-y border-border"
              >
                {cuts.map((cut) => (
                  <CutRow key={cut.id} cut={cut} price={prices[cut.id]} interactive={!compact} />
                ))}
              </ul>

              <div className="mt-6 flex flex-col items-stretch gap-3">
                {telegramHref && (
                  <PanelOrder part={part} partName={partName} cuts={cuts} minimumOrderKg={minimumOrderKg} telegramHref={telegramHref} />
                )}
                {compact && (
                  <Button asChild variant="link" size="sm" className="self-start px-0">
                    <Link href={`/business/cuts#${part.id}`} lang={lang("cutMap.exploreAll")}>
                      {t("exploreAll")}
                    </Link>
                  </Button>
                )}
              </div>
            </>
          ) : (
            // No part yet: the prompt, centred over an invisible copy of the panel's frame (label,
            // title, price label, the reserved list and the button), so the panel is exactly as tall
            // as with a part selected and choosing one never moves the content below it.
            <div className="grid *:[grid-area:1/1]">
              <div aria-hidden="true" className="invisible">
                <p className="label" lang={lang("cutMap.partOf")}>&nbsp;</p>
                <p className="title-md mt-2">&nbsp;</p>
                <span className="label mt-5 block" lang={lang(`${PRICE_KEY}.label`)}>&nbsp;</span>
                <div style={{ "--cut-rows": maxCuts } as React.CSSProperties} className="cut-list mt-3 border-y" />
                {telegramHref && <div className="mt-6 h-12" />}
              </div>
              <div data-panel-prompt="" className="flex flex-col items-center justify-center gap-3 px-2 text-center">
                <p className="label text-label" lang={lang("cutMap.chipsLabel")}>
                  {t("chipsLabel")}
                </p>
                <p className="title-md max-w-[16ch] text-balance" lang={lang("cutMap.selectPrompt")}>
                  {t("selectPrompt")}
                </p>
              </div>
            </div>
          )}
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
 * One cut: thumbnail, name and code, then its wholesale price (big) and retail price (small).
 * Interactive (Our Cuts): the whole row is a button that opens the cut's detail dialog (with Buy on Telegram).
 */
function CutRow({ cut, price, interactive }: { cut: Cut; price: CutPriceView; interactive: boolean }) {
  const content = (
    <>
      {/* Decorative: the cut's name sits right beside it. Fixed size, so nothing shifts as it loads. */}
      <span className="relative block size-16 shrink-0 overflow-hidden rounded-xl bg-[var(--charcoal-deep)] xs:size-[72px]">
        <CutImage cut={cut} alt="" sizes="72px" thumb />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-1.5">
        <span className="flex items-baseline justify-between gap-4">
          <CutName cut={cut} />
          <CutCode code={cut.code} className="shrink-0" />
        </span>
        <PriceBlock price={price} size="row" inline />
      </span>
    </>
  );

  return (
    <li data-panel-cut={cut.id} className="cut-row">
      {interactive ? (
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
          {content}
          {/* Drawn with borders, not an icon: the map's photo overlay stays the panel's only SVG. */}
          <span aria-hidden className="mr-1 size-2 shrink-0 rotate-45 border-t-2 border-r-2 border-muted-foreground transition-transform group-hover:translate-x-0.5" />
        </button>
      ) : (
        <div className="flex h-full w-full items-center gap-3">{content}</div>
      )}
    </li>
  );
}

type PanelOrderProps = {
  part: CowPartGeometry;
  partName: string;
  cuts: Cut[];
  minimumOrderKg: number;
  telegramHref: string;
};

/**
 * "Order on Telegram" for the selected part: opens our Telegram chat in a new tab with the order
 * typed in, e.g. "Hello Best Beef, I'd like to order Loin cuts: Striploin and Tenderloin. 10 kg or
 * more per cut." Built only from our data (part and cut names, the minimum order) and the
 * translations, never from anything a visitor typed.
 */
function PanelOrder({ part, partName, cuts, minimumOrderKg, telegramHref }: PanelOrderProps) {
  const t = useTranslations(PRICE_KEY);
  const tA11y = useTranslations("a11y");
  const lang = useFallbackLang();
  const locale = useLocale();

  // Khmer names in a Khmer message (a cut's English name while its Khmer name is missing). The part
  // name is the page's own: while the message falls back to English on a Khmer page (it has a
  // Khmer draft, so not today), the part would be named in Khmer inside the English sentence.
  const khmerMessage = locale === "km" && lang(`${PRICE_KEY}.panelOrderMessage`) !== "en";
  const cutNames = cuts.map((c) => (khmerMessage && c.nameKm ? c.nameKm : c.nameEn));
  const list = new Intl.ListFormat(khmerMessage ? "km" : "en", { type: "conjunction" }).format(cutNames);
  const message = t("panelOrderMessage", { part: partName, cuts: list, kg: minimumOrderKg });

  return (
    <Button asChild className="h-12 w-full">
      <a href={telegramTextHref(telegramHref, message)} target="_blank" rel="noopener noreferrer" data-panel-telegram={part.id}>
        {/* The Send icon as a CSS mask (globals.css): the steer overlay stays the cut map's only SVG. */}
        <span aria-hidden="true" className="icon-send" />
        <span lang={lang(`${PRICE_KEY}.panelOrder`)}>{t("panelOrder")}</span>
        <span className="sr-only">
          {" "}
          <span lang={lang(`${PRICE_KEY}.panelOrderFor`)}>{t("panelOrderFor", { part: partName })}</span>{" "}
          <span lang={lang("a11y.newTab")}>{tA11y("newTab")}</span>
        </span>
      </a>
    </Button>
  );
}
