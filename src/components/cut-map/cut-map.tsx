import { CutMapClient } from "@/components/cut-map/cut-map-client";
import { getCowMap, getCutsByPart, getTelegramLink } from "@/lib/data";
import { getCutPriceViews } from "@/lib/price-views";

/**
 * The interactive cut map. Server component: it reads the data through the getters and hands
 * plain props to the client component, which owns selection and interaction.
 * On both maps (Our Cuts and Home's compact map) the panel lists the selected part's cuts with their
 * wholesale and retail prices and an "Order on Telegram" button (CLAUDE.md section 12).
 */
export async function CutMap({ compact = false, preload = false }: { compact?: boolean; preload?: boolean }) {
  // parts: only the parts with cuts (selectable); emptyRegions: drawn on the steer only.
  const { image, silhouette, parts, emptyRegions } = getCowMap();
  const cutsByPart = Object.fromEntries(parts.map((p) => [p.id, getCutsByPart(p.id)]));
  // The panel reserves the height of the tallest list, so switching parts never moves the page.
  const maxCuts = Math.max(1, ...Object.values(cutsByPart).map((c) => c.length));
  const { prices, minimumOrderKg } = await getCutPriceViews(Object.values(cutsByPart).flat());

  return (
    <CutMapClient
      parts={parts}
      emptyRegions={emptyRegions}
      cutsByPart={cutsByPart}
      maxCuts={maxCuts}
      prices={prices}
      minimumOrderKg={minimumOrderKg}
      telegramHref={getTelegramLink()}
      silhouette={silhouette}
      image={image}
      compact={compact}
      preload={preload}
    />
  );
}
