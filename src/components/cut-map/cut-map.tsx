import { CutMapClient } from "@/components/cut-map/cut-map-client";
import { getCowMap, getCutsByPart } from "@/lib/data";
import { getCutPriceViews } from "@/lib/price-views";

/**
 * The interactive cut map. Server component: it reads the data through the getters and hands
 * plain props to the client component, which owns selection and interaction.
 * Full map (Our Cuts): the panel lists each part's cuts with their wholesale prices.
 * Compact map (Home): cut names only; no prices are read or sent (CLAUDE.md section 12).
 */
export async function CutMap({ compact = false, preload = false }: { compact?: boolean; preload?: boolean }) {
  const { image, silhouette, parts } = getCowMap();
  const cutsByPart = Object.fromEntries(parts.map((p) => [p.id, getCutsByPart(p.id)]));
  // The panel reserves the height of the tallest list, so switching parts never moves the page.
  const maxCuts = Math.max(1, ...Object.values(cutsByPart).map((c) => c.length));
  const pricing = compact ? undefined : await getCutPriceViews(Object.values(cutsByPart).flat());

  return (
    <CutMapClient
      parts={parts}
      cutsByPart={cutsByPart}
      maxCuts={maxCuts}
      prices={pricing?.prices}
      showSampleTag={pricing?.showSampleTag}
      silhouette={silhouette}
      image={image}
      compact={compact}
      preload={preload}
    />
  );
}
