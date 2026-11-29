// For Business page (/business): offers, steps, reasons and the inquiry form's choices.
// Wording lives in messages (forBusiness.*, forms.*). CLAUDE.md section 12: only the 72-hour
// chilling point is stated as fact here. The V2 copy deck's starred services carry
// "Details being confirmed" (shown when `verify` is set) until the team confirms them.

export type BusinessIcon = "warehouse" | "scissors" | "handshake";

export type OfferId = "wholesale" | "customCuts" | "partnerships";

export const OFFERS: { id: OfferId; icon: BusinessIcon; verify: string | null }[] = [
  // "From 10 kg per cut" (owner's change list, G10: minimum order) without a note. Still
  // TODO-VERIFY internally: volumes and schedules.
  { id: "wholesale", icon: "warehouse", verify: null },
  { id: "customCuts", icon: "scissors", verify: "TODO-VERIFY: which bespoke cuts and portioning can be offered." },
  { id: "partnerships", icon: "handshake", verify: "TODO-VERIFY: what a chef partnership includes." },
];

export type StepId = "enquiry" | "discuss" | "samples" | "supply";

export const STEPS: { id: StepId; verify: string | null }[] = [
  { id: "enquiry", verify: null },
  { id: "discuss", verify: null },
  { id: "samples", verify: "TODO-VERIFY: whether samples are offered, and how quotations are prepared." },
  { id: "supply", verify: "TODO-VERIFY: supply schedule, delivery areas and cold-chain (not confirmed)." },
];

export type WhyId = "chilled" | "consistentCuts" | "yourMenu" | "directLine";

/** `fact: true` only for verified claims (CLAUDE.md section 12). */
export const WHY_POINTS: { id: WhyId; fact: boolean; verify: string | null }[] = [
  { id: "chilled", fact: true, verify: null },
  { id: "consistentCuts", fact: false, verify: "TODO-VERIFY: the cut specification and consistency standard." },
  { id: "yourMenu", fact: false, verify: null },
  // Starred in the V2 copy deck: shows the quiet "Details being confirmed" note.
  { id: "directLine", fact: false, verify: "TODO-VERIFY: who handles business orders and how they are contacted." },
];

export const BUSINESS_TYPES = ["restaurant", "hotel", "cafe", "catering", "retail", "other"] as const;
export type BusinessType = (typeof BUSINESS_TYPES)[number];

/**
 * Broad ranges only: a conversation starter, not a promise of capacity. The first range starts at
 * the minimum order (10 kg per cut, cut-prices.ts). Both ends are inclusive and the ranges never
 * overlap (each starts one kg after the one before ends). `toKg: null` is open-ended ("100 kg or
 * more"). Labels are built from the numbers (forms.fields.volume.range / over).
 */
export const WEEKLY_VOLUMES = [
  { id: "10to19", fromKg: 10, toKg: 19 },
  { id: "20to49", fromKg: 20, toKg: 49 },
  { id: "50to99", fromKg: 50, toKg: 99 },
  { id: "from100", fromKg: 100, toKg: null },
] as const satisfies readonly { id: string; fromKg: number; toKg: number | null }[];
export type WeeklyVolume = (typeof WEEKLY_VOLUMES)[number];
export type WeeklyVolumeId = WeeklyVolume["id"];
