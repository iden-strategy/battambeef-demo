import { CutsGridClient } from "@/components/cuts-grid/cuts-grid-client";
import { getCowMap, getCuts, getTelegramLink } from "@/lib/data";
import { getCutPriceViews } from "@/lib/price-views";

/** Grid + detail dialog for every cut, filtered by the cut map's part. Server component: data comes through the getters. */
export async function CutsGrid() {
  const cuts = getCuts();
  const { prices, minimumOrderKg } = await getCutPriceViews(cuts);

  return (
    <CutsGridClient
      cuts={cuts}
      prices={prices}
      minimumOrderKg={minimumOrderKg}
      telegramHref={getTelegramLink()}
      parts={getCowMap().parts}
    />
  );
}
