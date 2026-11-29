"use client";

import * as m from "motion/react-m";
import { useLocale, useTranslations } from "next-intl";
import { forwardRef } from "react";
import { BuyOnTelegram } from "@/components/cuts-grid/buy-on-telegram";
import { preloadCutDetail } from "@/components/cuts-grid/cut-detail-lazy";
import { CutCode } from "@/components/cuts-grid/cut-code";
import { CutImage } from "@/components/cuts-grid/cut-image";
import { TierPrice, WholesaleLabel } from "@/components/cuts-grid/wholesale-price";
import { TiltCard } from "@/components/motion/tilt-card";
import { useFallbackLang } from "@/i18n/use-fallback-lang";
import type { Cut } from "@/lib/data/cuts";
import type { CutPriceView } from "@/lib/prices";

type CutCardProps = {
  cut: Cut;
  /** Wholesale prices (Our Cuts only), formatted on the server. */
  price?: CutPriceView;
  /** Show the small "Sample" tag in the price block (the prices are still samples). */
  showSampleTag?: boolean;
  /** The Telegram chat link for "Buy on Telegram"; null hides the button. */
  telegramHref?: string | null;
  /** Shared-element id for the image, or undefined when motion is reduced. */
  imageLayoutId?: string;
  onOpen: () => void;
};

/**
 * One cut in the grid. The top of the card (photo, code, names, methods) is a button that opens
 * the detail dialog. Below it, outside that button (a button cannot hold other controls): the
 * quantity choice with its price, and "Buy on Telegram". The price area sits at the bottom of the
 * card, so the prices line up across a grid row.
 */
export const CutCard = forwardRef<HTMLButtonElement, CutCardProps>(function CutCard(
  { cut, price, showSampleTag, telegramHref, imageLayoutId, onOpen },
  ref,
) {
  const tm = useTranslations("cutOptions.methods");
  const lang = useFallbackLang();
  const locale = useLocale();
  const pageName = locale === "km" && cut.nameKm ? cut.nameKm : cut.nameEn;

  return (
    <TiltCard className="flex h-full flex-col rounded-2xl bg-card">
      <button
        ref={ref}
        type="button"
        aria-haspopup="dialog"
        onClick={onOpen}
        // Start loading the detail dialog on the first sign of intent.
        onPointerEnter={preloadCutDetail}
        onFocus={preloadCutDetail}
        onPointerDown={preloadCutDetail}
        data-cursor="view"
        data-cut-open=""
        className="flex w-full flex-1 cursor-pointer flex-col text-left"
      >
        <m.span layoutId={imageLayoutId} className="relative block aspect-[4/3] w-full overflow-hidden">
          <CutImage
            cut={cut}
            alt="" /* decorative: the card text next to it names the cut */
            sizes="(min-width: 1280px) 22vw, (min-width: 768px) 30vw, (min-width: 480px) 45vw, 92vw"
          />
        </m.span>
        <span className="flex flex-col gap-1 p-5 pb-0">
          {/* Our own cut code ("005"): every cut has one. */}
          <CutCode code={cut.code} />
          <span lang="en" className="title-md text-[1.375rem]! leading-tight!">
            {cut.nameEn}
          </span>
          {cut.nameKm && (
            <span lang="km" className="font-khmer text-[1.0625rem] leading-[1.7] text-muted-foreground">
              {cut.nameKm}
            </span>
          )}
          <span className="mt-3 flex flex-wrap gap-1.5">
            {cut.methods.map((method) => (
              <span
                key={method}
                lang={lang(`cutOptions.methods.${method}`)}
                className="rounded-full border border-border px-2.5 py-0.5 text-xs font-medium text-muted-foreground"
              >
                {tm(method)}
              </span>
            ))}
          </span>
        </span>
      </button>
      {price ? (
        <div data-card-order="" className="flex flex-col gap-3 p-5 pt-5">
          <div className="flex flex-col gap-2.5 border-t border-border pt-4">
            <WholesaleLabel showSampleTag={showSampleTag} />
            <TierPrice cutId={cut.id} cutName={pageName} price={price} />
          </div>
          {telegramHref && <BuyOnTelegram cut={cut} price={price} telegramHref={telegramHref} className="w-full" />}
        </div>
      ) : (
        <div className="pb-5" />
      )}
    </TiltCard>
  );
});
