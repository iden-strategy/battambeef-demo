// Best Beef cuts: public-safe data only.
// Contains names, Khmer names, codes, cow parts and cooking uses.
// The list is the owner's final price list (Round C): these 15 cuts are the only cuts we sell.
// Codes are our own, 001-015, in list order with no gaps (owner's change list, Part 8; the numbering
// is a proposal, team to confirm); the standard industry codes are retired. No prices here: the
// owner's prices live in cut-prices.ts. Never costs or yields.
// Order: front to back along the cow (as on the cut map), cuts that are not on the map last.

import type { CowPartId } from "@/lib/data/cow-map";

// Cooking methods: the tags on each cut card and in its dialog ("Good for"), Home's featured cuts and
// The Beef Guide (method tabs, recipes).
export type CookingMethod =
  | "grill" | "pan-sear" | "roast" | "braise" | "stew" | "stir-fry"
  | "lok-lak" | "soup" | "mince" | "smoke" | "thin-slice";

// Tier: the cut dialog's "Tier: …" line. (Neither is a filter: the cut map is Our Cuts' only filter.)
export type CutTier = "premium" | "everyday" | "slow-cook";

export type Cut = {
  id: string;
  /**
   * Where the cut sits on the cut map: usually one part, two for a cut taken from both, none for a
   * cut that is not one place on the cow (mince). A cut with no part is in the grid but not on the
   * map, and has no "Show on the cow".
   */
  parts: CowPartId[];
  /** Our own three-digit code ("005"). Every cut has one. */
  code: string;
  nameEn: string;
  /** null = no checked Khmer name (TODO-KM): show the English name only, never a guess. */
  nameKm: string | null;
  tier: CutTier;
  methods: CookingMethod[];
  image?: string; // /images/cuts/<id>.webp once a photo exists
};

export const CUTS: Cut[] = [
  { id: "neck-chuck", parts: ["neck"], code: "001", nameEn: "Neck / chuck", nameKm: "សាច់ក", tier: "slow-cook", methods: ["stew", "braise", "mince"], image: "/images/cuts/neck-chuck.webp" },

  { id: "shoulder-clod", parts: ["chuck"], code: "002", nameEn: "Shoulder clod", nameKm: "សាច់ស្មា", tier: "everyday", methods: ["braise", "stew", "roast"], image: "/images/cuts/shoulder-clod.webp" },
  { id: "oyster-blade", parts: ["chuck"], code: "003", nameEn: "Oyster blade", nameKm: "សាច់បូក", tier: "premium", methods: ["grill", "pan-sear"], image: "/images/cuts/oyster-blade.webp" },

  { id: "ribeye", parts: ["rib"], code: "004", nameEn: "Ribeye (cube roll)", nameKm: "សាច់ក្បាលចំឡក", tier: "premium", methods: ["grill", "pan-sear", "roast"], image: "/images/cuts/ribeye.webp" },

  { id: "striploin", parts: ["loin"], code: "005", nameEn: "Striploin", nameKm: "សាច់ចំឡកក្រៅ", tier: "premium", methods: ["grill", "pan-sear"], image: "/images/cuts/striploin.webp" },
  { id: "tenderloin", parts: ["loin"], code: "006", nameEn: "Tenderloin", nameKm: "សាច់ចំឡកក្នុង", tier: "premium", methods: ["pan-sear", "roast"], image: "/images/cuts/tenderloin.webp" },

  { id: "rump", parts: ["rump"], code: "007", nameEn: "Rump", nameKm: "សាច់គុម្ពកន្ទុយ", tier: "everyday", methods: ["grill", "lok-lak", "stir-fry"], image: "/images/cuts/rump.webp" },

  { id: "topside", parts: ["round"], code: "008", nameEn: "Topside", nameKm: "សាច់ភ្លៅ", tier: "everyday", methods: ["lok-lak", "stir-fry", "thin-slice", "roast"], image: "/images/cuts/topside.webp" },
  { id: "silverside", parts: ["round"], code: "009", nameEn: "Outside / silverside", nameKm: "សាច់ដុំគល់កក្រោយ", tier: "everyday", methods: ["roast", "thin-slice", "braise"], image: "/images/cuts/silverside.webp" },
  { id: "eye-round", parts: ["round"], code: "010", nameEn: "Eye round", nameKm: "សាច់ដុំភ្លៅមូល", tier: "everyday", methods: ["roast", "thin-slice"], image: "/images/cuts/eye-round.webp" },

  { id: "brisket", parts: ["brisket"], code: "011", nameEn: "Brisket", nameKm: "សាច់ទ្រូង", tier: "slow-cook", methods: ["smoke", "braise", "soup"], image: "/images/cuts/brisket.webp" },

  { id: "short-plate", parts: ["plate"], code: "012", nameEn: "Short plate / navel", nameKm: "សាច់បីជាន់", tier: "slow-cook", methods: ["braise", "grill", "thin-slice"], image: "/images/cuts/short-plate.webp" },

  { id: "thin-flank", parts: ["flank"], code: "013", nameEn: "Thin flank (belly)", nameKm: "សាច់បាតពោះ", tier: "everyday", methods: ["stir-fry", "grill", "mince"], image: "/images/cuts/thin-flank.webp" },

  { id: "heel-muscle", parts: ["hind-shank"], code: "014", nameEn: "Heel muscle", nameKm: "សាច់ដុំកំភួនជើង", tier: "slow-cook", methods: ["soup", "braise"], image: "/images/cuts/heel-muscle.webp" },

  // Not one place on the cow: in the grid, not on the map. (The id and photo keep their old name.)
  { id: "trimmings-mince", parts: [], code: "015", nameEn: "Mince", nameKm: "សាច់កិន", tier: "everyday", methods: ["mince"], image: "/images/cuts/trimmings-mince.webp" },
];
