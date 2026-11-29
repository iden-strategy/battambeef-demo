// TODO-VERIFY: wholesale prices per kg, in three quantity tiers, for the cuts on Our Cuts
// (/business/cuts). Every figure below is a SAMPLE for the investor demo: round illustration
// numbers, not market prices and not Best Beef's real prices. While `status` is "sample" the page
// labels them "Sample prices, for illustration only" and tags each price block "Sample"; set it to
// "verified" once the team has confirmed every price, and the labels disappear.
// Rules (CLAUDE.md section 12): wholesale prices only, shown only on the For Business cut pages
// (cut cards, cut-map panel and cut dialog on /business/cuts). No consumer or retail prices.
// Never put supplier prices, cost prices, quotations or yields here.

export type PriceStatus = "sample" | "verified";

/**
 * The quantity options a business can order per cut (owner's change list, G9 / C4): 10 kg, 20 kg
 * and above 20 kg. `kind: "exact"` is an order of exactly `kg`; `kind: "above"` is any order of
 * more than `kg`. Components read the sizes from here, never a fixed number.
 */
export type QuantityTierId = "kg10" | "kg20" | "above20";
export type QuantityTier = { id: QuantityTierId; kg: number; kind: "exact" | "above" };

export const QUANTITY_TIERS: readonly QuantityTier[] = [
  { id: "kg10", kg: 10, kind: "exact" },
  { id: "kg20", kg: 20, kind: "exact" },
  { id: "above20", kg: 20, kind: "above" },
];

/**
 * A price per kg. `currency` is an ISO 4217 code ("USD" today; "KHR" can be added later without
 * changing any component: the amount is formatted with Intl.NumberFormat).
 */
export type PerKgPrice = { amount: number; currency: string };

export type CutPricing = {
  status: PriceStatus;
  /** The smallest order per cut, in kg (owner's change list, G10). */
  minimumOrderKg: number;
  /** Keyed by cut id (cuts.ts), then by quantity tier: the price per kg at that quantity. */
  prices: Record<string, Record<QuantityTierId, PerKgPrice>>;
};

/** Sample prices per kg at 10 kg, 20 kg and above 20 kg (cheaper per kg as the order grows). */
const usd = (kg10: number, kg20: number, above20: number): Record<QuantityTierId, PerKgPrice> => ({
  kg10: { amount: kg10, currency: "USD" },
  kg20: { amount: kg20, currency: "USD" },
  above20: { amount: above20, currency: "USD" },
});

export const CUT_PRICING: CutPricing = {
  status: "sample",
  minimumOrderKg: 10,
  prices: {
    "neck-chuck": usd(9, 8, 7.5),
    blade: usd(10, 9, 8.5),
    "shoulder-clod": usd(10, 9, 8.5),
    "oyster-blade": usd(16.5, 15, 14),
    ribeye: usd(26.5, 24, 23),
    "short-rib": usd(14.5, 13, 12.5),
    striploin: usd(23, 21, 20),
    tenderloin: usd(31, 28, 26.5),
    rump: usd(13, 12, 11.5),
    topside: usd(12, 11, 10.5),
    silverside: usd(11, 10, 9.5),
    knuckle: usd(11, 10, 9.5),
    "eye-round": usd(12, 11, 10.5),
    brisket: usd(12, 11, 10.5),
    "short-plate": usd(11, 10, 9.5),
    "thin-flank": usd(10, 9, 8.5),
    shin: usd(11, 10, 9.5),
    "heel-muscle": usd(12, 11, 10.5),
    "trimmings-mince": usd(9, 8, 7.5),
    "soup-bones": usd(3.5, 3, 2.5),
  },
};
