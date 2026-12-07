"use client";

import { AnimatePresence } from "motion/react";
import * as m from "motion/react-m";
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { OPEN_CUT_EVENT } from "@/components/cut-map/cut-events";
import { clearCowPart, getHash, getServerHash, partFromHash, selectCowPart, subscribeHash } from "@/components/cut-map/cut-selection";
import { CutCard } from "@/components/cuts-grid/cut-card";
import { CutDetail } from "@/components/cuts-grid/cut-detail-lazy";
import { MotionMaxProvider } from "@/components/motion/motion-max-provider";
import { EASE_OUT_EXPO } from "@/components/motion/tokens";
import { useMotionPrefs } from "@/components/motion/use-motion-prefs";
import { Button } from "@/components/ui/button";
import { useFallbackLang } from "@/i18n/use-fallback-lang";
import type { CowPartGeometry, CowPartId } from "@/lib/data/cow-map";
import type { Cut } from "@/lib/data/cuts";
import type { CutPriceView } from "@/lib/prices";

type CutsGridClientProps = {
  cuts: Cut[];
  /** Wholesale and retail prices per cut id, formatted on the server (every cut has one). */
  prices: Record<string, CutPriceView>;
  /** The smallest order per cut, in kg (from the data). */
  minimumOrderKg: number;
  /** The Telegram chat link for "Buy on Telegram" (site.ts); null hides the buttons. */
  telegramHref: string | null;
  /** The parts with cuts (the cut map's selectable parts). */
  parts: CowPartGeometry[];
};

/**
 * Every cut, as cards. The cut map is the only filter: the part selected on the map (the URL hash,
 * cut-selection.ts) narrows the cards to that part's cuts; no part shows all of them.
 */
export function CutsGridClient({ cuts, prices, minimumOrderKg, telegramHref, parts }: CutsGridClientProps) {
  const t = useTranslations("beefCuts.grid");
  const tp = useTranslations("cutMap.parts");
  const tt = useTranslations("cutOptions.tiers");
  const lang = useFallbackLang();
  const locale = useLocale();
  const { reduced } = useMotionPrefs();

  // The same store as the cut map: the server and the first paint show every cut.
  const partIds = useMemo(() => parts.map((p) => p.id), [parts]);
  const hash = useSyncExternalStore(subscribeHash, getHash, getServerHash);
  const part: CowPartId | null = partFromHash(hash, partIds);
  const [openId, setOpenId] = useState<string | null>(null);
  const cardRefs = useRef(new Map<string, HTMLButtonElement>());
  const showOnCowRef = useRef<CowPartId | null>(null);
  // Set while the dialog was opened from the cut map's panel: focus goes back to that row, and the
  // photo does not morph from the card (which may be far off screen or filtered out).
  const [panelOpener, setPanelOpener] = useState<HTMLElement | null>(null);

  const scrollTo = useCallback(
    (id: string) => {
      document.getElementById(id)?.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });
    },
    [reduced],
  );

  // A cut row in the map panel: open that cut's detail dialog.
  useEffect(() => {
    const onOpenCut = (e: Event) => {
      const { cutId, opener } = (e as CustomEvent<{ cutId: string; opener: HTMLElement }>).detail;
      if (!cuts.some((c) => c.id === cutId)) return;
      setPanelOpener(opener);
      setOpenId(cutId);
    };
    window.addEventListener(OPEN_CUT_EVENT, onOpenCut);
    return () => window.removeEventListener(OPEN_CUT_EVENT, onOpenCut);
  }, [cuts]);

  const visible = useMemo(() => (part ? cuts.filter((c) => c.parts.includes(part)) : cuts), [cuts, part]);

  const partsOf = (cut: Cut) => cut.parts.map((id) => parts.find((p) => p.id === id)!);
  // "Fore shank and Hind shank": joined in the language the sentence around it is shown in.
  const listLocale = lang("beefCuts.detail.description") ?? locale;
  const partNames = (cut: Cut) =>
    new Intl.ListFormat(listLocale, { type: "conjunction" }).format(cut.parts.map((id) => tp(id)));
  const openCut = cuts.find((c) => c.id === openId) ?? null;

  // "Show all cuts": clear the map's selection. The button goes away with the filter, so focus moves
  // to the grid heading (a script-only focus target) instead of being lost.
  const showAll = () => {
    clearCowPart();
    document.getElementById("all-cuts-heading")?.focus({ preventScroll: true });
  };

  // After the dialog has gone: focus goes back to the card (or the panel row that opened it), or
  // to the map chip for "Show on the cow".
  const onClosed = () => {
    const part = showOnCowRef.current;
    showOnCowRef.current = null;
    const opener = panelOpener;
    setPanelOpener(null);
    if (part) {
      scrollTo("cut-map");
      document.querySelector<HTMLElement>("#cut-map [aria-pressed='true']")?.focus({ preventScroll: true });
    } else {
      // The first of these that can take focus: the panel row, the card (it may be filtered out),
      // the selected cut-map chip, the grid heading.
      const targets: [HTMLElement | null | undefined, boolean][] = [
        [opener?.isConnected ? opener : null, true],
        [openId ? cardRefs.current.get(openId) : null, false], // the card scrolls into view, as before
        [document.querySelector<HTMLElement>("#cut-map [aria-pressed='true']"), true],
        [document.getElementById("all-cuts-heading"), true],
      ];
      for (const [el, preventScroll] of targets) if (el && tryFocus(el, preventScroll)) break;
    }
  };
  const openCard = (id: string) => {
    setPanelOpener(null);
    setOpenId(id);
  };

  return (
    // Layout animations (card reflow, card → detail photo morph) need Motion's domMax features;
    // the provider loads them as the grid comes near the viewport (cards only animate on filter or open).
    <MotionMaxProvider>
      {/* The count is a polite live region: a change of the map's selection is announced. With a
          part selected it names the part too, so two parts with the same number of cuts still read differently. */}
      <div className="mt-6 flex min-h-11 flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <p role="status" data-cut-count="" className="body-sm tabular text-muted-foreground">
          <span lang={lang("beefCuts.grid.count")}>{t("count", { shown: visible.length, total: cuts.length })}</span>
          {part && (
            <>
              {" · "}
              <span lang={lang(`cutMap.parts.${part}`)}>{tp(part)}</span>
            </>
          )}
        </p>
        {part && (
          <Button type="button" variant="link" size="sm" className="min-h-11 px-0" onClick={showAll} data-show-all="" lang={lang("beefCuts.grid.showAll")}>
            {t("showAll")}
          </Button>
        )}
      </div>

      <ul className="relative mt-2 grid grid-cols-1 gap-4 xs:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        <AnimatePresence mode="popLayout" initial={false}>
          {visible.map((cut) => (
            <m.li
              key={cut.id}
              layout={!reduced}
              initial={reduced ? false : { opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={reduced ? undefined : { opacity: 0, scale: 0.96 }}
              transition={reduced ? { duration: 0 } : { duration: 0.4, ease: EASE_OUT_EXPO }}
            >
              <CutCard
                ref={(el) => {
                  if (el) cardRefs.current.set(cut.id, el);
                  else cardRefs.current.delete(cut.id);
                }}
                cut={cut}
                price={prices[cut.id]}
                minimumOrderKg={minimumOrderKg}
                telegramHref={telegramHref}
                imageLayoutId={reduced ? undefined : `cut-image-${cut.id}`}
                onOpen={() => openCard(cut.id)}
              />
            </m.li>
          ))}
        </AnimatePresence>
      </ul>

      <AnimatePresence>
        {openCut && (
          <CutDetail
            key={openCut.id}
            cut={openCut}
            parts={partsOf(openCut)}
            partNames={partNames(openCut)}
            totalParts={parts.length}
            tierName={tt(openCut.tier)}
            price={prices[openCut.id]}
            minimumOrderKg={minimumOrderKg}
            telegramHref={telegramHref}
            imageLayoutId={reduced || panelOpener ? undefined : `cut-image-${openCut.id}`}
            reduced={reduced}
            onClose={() => setOpenId(null)}
            // A cut that is not on the map (mince) has no "Show on the cow".
            // A cut from two parts shows its first part.
            onShowOnCow={
              openCut.parts.length > 0
                ? () => {
                    const first = openCut.parts[0];
                    showOnCowRef.current = first;
                    selectCowPart(first);
                    setOpenId(null);
                  }
                : undefined
            }
            onClosed={onClosed}
          />
        )}
      </AnimatePresence>
    </MotionMaxProvider>
  );
}

/** Focus an element and report whether it really took focus (a hidden or removed one does not). */
function tryFocus(el: HTMLElement, preventScroll: boolean) {
  el.focus({ preventScroll });
  return document.activeElement === el;
}
