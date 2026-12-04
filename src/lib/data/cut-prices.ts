// Wholesale prices per kg for the cuts on Our Cuts (/business/cuts), from the owner's official price
// list (Round C). Two prices per cut, both per kg:
// - wholesale: orders of the minimum order or more per cut (10 kg+), the main price;
// - retail: what the owner charges for smaller orders made offline. Shown small and muted, labelled
//   "Retail price" only: never struck through, never "1-9 kg", never "save x%".
// The owner's list is final: every cut in cuts.ts is on it and has an entry here (a cut without one
// fails the build). Rules (CLAUDE.md section 12): shown only on the For Business cut pages. Never
// put supplier prices, cost prices, quotations or yields here.

/**
 * The quantity options of the Order Inquiry form's optional quantity choice (owner's change list,
 * G9 / C4): 10 kg, 20 kg and above 20 kg. `kind: "exact"` is an order of exactly `kg`; `kind:
 * "above"` is any order of more than `kg`. Not used for prices (one wholesale price per cut since
 * Round C). Components read the sizes from here, never a fixed number.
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

/** One cut's prices per kg: wholesale (minimum order or more) and retail (smaller orders, offline). */
export type CutPrice = { wholesale: PerKgPrice; retail: PerKgPrice };

export type CutPricing = {
  /** The smallest order per cut, in kg (owner's change list, G10). */
  minimumOrderKg: number;
  /** Keyed by cut id (cuts.ts). Every cut has an entry. */
  prices: Record<string, CutPrice>;
};

/** Retail and wholesale price per kg in US dollars, in the order of the owner's list. */
const usd = (retail: number, wholesale: number): CutPrice => ({
  wholesale: { amount: wholesale, currency: "USD" },
  retail: { amount: retail, currency: "USD" },
});

/**
 * Data-level guard, run when this module loads (so a bad entry fails the build): every amount is a
 * finite number above 0, wholesale is below retail, and both use the same currency.
 */
export function assertValidCutPricing(pricing: CutPricing): void {
  for (const [id, { wholesale, retail }] of Object.entries(pricing.prices)) {
    for (const [kind, price] of [["wholesale", wholesale], ["retail", retail]] as const) {
      if (!Number.isFinite(price.amount) || price.amount <= 0) {
        throw new Error(`Cut "${id}" has an invalid ${kind} price (${price.amount}) in cut-prices.ts: it must be above 0`);
      }
    }
    if (wholesale.currency !== retail.currency) {
      throw new Error(`Cut "${id}" mixes currencies (${wholesale.currency} and ${retail.currency}) in cut-prices.ts`);
    }
    if (wholesale.amount >= retail.amount) {
      throw new Error(`Cut "${id}": the wholesale price (${wholesale.amount}) must be lower than the retail price (${retail.amount}) in cut-prices.ts`);
    }
  }
}

export const CUT_PRICING: CutPricing = {
  minimumOrderKg: 10,
  prices: {
    "neck-chuck": usd(17, 14), // list: Neck / chuck
    "shoulder-clod": usd(17, 14), // list: Shoulder clod
    "oyster-blade": usd(19.5, 16), // list: Oyster blade
    ribeye: usd(26.5, 22), // list: Ribeye
    striploin: usd(24, 20), // list: Striploin
    tenderloin: usd(32.5, 27), // list: Tenderloin
    rump: usd(19.5, 16), // list: Rump
    topside: usd(15, 12.5), // list: Topside
    silverside: usd(14.5, 12), // list: Silverside
    "eye-round": usd(14.5, 12), // list: Eye round
    brisket: usd(14.5, 12), // list: Brisket
    "short-plate": usd(14.5, 12), // list: Short plate
    "thin-flank": usd(14.5, 12), // list: Thin flank
    "heel-muscle": usd(17, 14), // list: Heel muscle
    "trimmings-mince": usd(13, 11), // list: Mince
  },
};

assertValidCutPricing(CUT_PRICING);
