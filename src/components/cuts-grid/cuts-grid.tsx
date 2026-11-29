import { CutsGridClient } from "@/components/cuts-grid/cuts-grid-client";
import { getCookingMethods, getCowMap, getCuts, getCutTiers, getTelegramLink } from "@/lib/data";
import { getCutPriceViews } from "@/lib/price-views";

/** Filters + grid + detail dialog for every cut. Server component: data comes through the getters. */
export async function CutsGrid() {
  const cuts = getCuts();
  const { prices, showSampleTag, minimumOrderKg } = await getCutPriceViews(cuts);

  return (
    <CutsGridClient
      cuts={cuts}
      prices={prices}
      showSampleTag={showSampleTag}
      minimumOrderKg={minimumOrderKg}
      telegramHref={getTelegramLink()}
      parts={getCowMap().parts}
      methods={getCookingMethods()}
      tiers={getCutTiers()}
    />
  );
}
