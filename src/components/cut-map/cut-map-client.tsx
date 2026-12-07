"use client";

import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { ChipRow } from "@/components/chip-row";
import { CutMapSvg, type TextLang } from "@/components/cut-map/cut-map-svg";
import { CutPanel } from "@/components/cut-map/cut-panel";
import {
  DEFAULT_PART,
  getHash,
  getServerHash,
  partFromHash,
  selectCowPart,
  subscribeHash,
} from "@/components/cut-map/cut-selection";
import { useFallbackLang } from "@/i18n/use-fallback-lang";
import type { CowEmptyRegion, CowPartGeometry, CowPartId } from "@/lib/data/cow-map";
import type { Cut } from "@/lib/data/cuts";
import type { CutPriceView } from "@/lib/prices";

export type CutMapClientProps = {
  /** The parts with cuts: badges, chips and the selectable hash ids. */
  parts: CowPartGeometry[];
  /** Regions without cuts: drawn on the steer, not selectable (no badge, no chip). */
  emptyRegions: CowEmptyRegion[];
  /** Cuts of each part, keyed by part id. */
  cutsByPart: Record<string, Cut[]>;
  /** The most cuts any one part has (counted on the server from the data). */
  maxCuts: number;
  /** Wholesale and retail price per cut id (formatted on the server; every cut has one). */
  prices: Record<string, CutPriceView>;
  /** The smallest order per cut, in kg: the panel's "Wholesale · 10 kg+ per cut" and its Telegram message. */
  minimumOrderKg: number;
  /** The Telegram chat link (site.ts) for the panel's "Order on Telegram"; null hides the button. */
  telegramHref: string | null;
  silhouette: string;
  image: { src: string; width: number; height: number };
  /** The photo is the page's LCP image: preload it and fetch it at high priority. */
  preload?: boolean;
  /**
   * Compact (Home): starts on Rib, keeps the selection in local state (never touches the URL hash),
   * rows are not clickable (no dialog on Home) and the panel links to Our Cuts.
   * Full (Our Cuts): the selection is the URL hash (#loin), none by default; it also filters the cut list.
   */
  compact?: boolean;
};

export function CutMapClient({ parts, emptyRegions, cutsByPart, maxCuts, prices, minimumOrderKg, telegramHref, silhouette, image, preload, compact = false }: CutMapClientProps) {
  const t = useTranslations("cutMap");
  const locale = useLocale();
  const lang = useFallbackLang();
  const rootRef = useRef<HTMLDivElement>(null);
  const ids = useMemo(() => parts.map((p) => p.id), [parts]);

  // Full map: the selection lives in the URL hash; no hash (or an unknown one) = no part selected.
  // Compact map: plain local state, starting on Rib.
  const hash = useSyncExternalStore(subscribeHash, getHash, getServerHash);
  const [local, setLocal] = useState<CowPartId>(DEFAULT_PART);
  const selectedId = compact ? local : partFromHash(hash, ids);
  const select = useCallback((id: CowPartId) => (compact ? setLocal(id) : selectCowPart(id)), [compact]);

  // Opening a shared link (#loin): bring the map into view once.
  useEffect(() => {
    if (compact) return;
    if (partFromHash(window.location.hash.slice(1), ids)) {
      rootRef.current?.scrollIntoView({ block: "start" });
    }
  }, [compact, ids]);

  const names = useMemo(() => Object.fromEntries(parts.map((p) => [p.id, t(`parts.${p.id}`)])), [parts, t]);
  // "en" when the Khmer text is still missing and English is shown; "km" for real Khmer text.
  const langs = useMemo(
    () =>
      Object.fromEntries(
        parts.map((p): [string, TextLang] => [
          p.id,
          lang(`cutMap.parts.${p.id}`) ?? (locale === "km" ? "km" : undefined),
        ]),
      ),
    [parts, lang, locale],
  );
  const part = parts.find((p) => p.id === selectedId) ?? null;
  const chips = parts.map((p) => ({
    id: p.id,
    prefix: p.number,
    label: names[p.id],
    lang: lang(`cutMap.parts.${p.id}`),
  }));

  return (
    <div ref={rootRef} className="@container/cutmap scroll-mt-[calc(var(--header-h)+1rem)]">
      <div className="grid gap-6 @5xl/cutmap:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] @5xl/cutmap:items-start @5xl/cutmap:gap-10">
        <div className="min-w-0">
          <CutMapSvg
            parts={parts}
            emptyRegions={emptyRegions}
            names={names}
            langs={langs}
            selectedId={selectedId}
            onSelect={select}
            image={image}
            silhouette={silhouette}
            preload={preload}
          />
          <div className="mt-3">
            <ChipRow items={chips} value={selectedId} onChange={select} label={t("chipsLabel")} />
          </div>
        </div>
        <div className="min-w-0">
          <CutPanel
            part={part}
            total={parts.length}
            cuts={part ? (cutsByPart[part.id] ?? []) : []}
            maxCuts={maxCuts}
            prices={prices}
            minimumOrderKg={minimumOrderKg}
            telegramHref={telegramHref}
            compact={compact}
          />
        </div>
      </div>
    </div>
  );
}
