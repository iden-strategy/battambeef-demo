// "How to order" (Home and About, #how-to-order): the four steps from a Telegram order to cold
// delivery. All wording lives in messages (howToOrder.*); this file holds order and images.
//
// CLAUDE.md section 12: the copy uses only verified facts (Round C, owner's price list): order on
// Telegram 3-5 days in advance, the minimum order (from cut-prices.ts, never hard-coded), an
// invoice with payment due within 3 days, cut to the customer's spec, vacuum-packed, a trusted
// slaughterhouse partner (never named), chilled for 72 hours after slaughter, delivered cold.
//
// The photos are AI-generated illustrations (alt text "Illustration: …"), made by
// kit/scripts/convert-steps.mjs from originals kept outside the repo. Every file in
// public/images/steps/ is listed here (e2e/how-to-order.spec.ts checks that none is unused).

export type OrderStepId = "order" | "payment" | "packing" | "delivery";

export type OrderStep = {
  id: OrderStepId;
  /** 3:2 WebP in public/images/steps/, 1536 x 1024. */
  image: { src: string; width: number; height: number };
};

const image = (name: string) => ({ src: `/images/steps/${name}.webp`, width: 1536, height: 1024 });

export const ORDER_STEPS: OrderStep[] = [
  { id: "order", image: image("order") },
  { id: "payment", image: image("payment") },
  { id: "packing", image: image("packing") },
  { id: "delivery", image: image("delivery") },
];
