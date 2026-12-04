import { expect, test } from "@playwright/test";
import { assertValidCutPricing, CUT_PRICING, type CutPricing } from "../src/lib/data/cut-prices";

// The data-level price guard (fails the build on bad prices). Pure checks, no browser.

const usd = (amount: number) => ({ amount, currency: "USD" });
const one = (wholesale: number, retail: number, retailCurrency = "USD"): CutPricing => ({
  minimumOrderKg: 10,
  prices: { test: { wholesale: usd(wholesale), retail: { amount: retail, currency: retailCurrency } } },
});

test("the real price list passes", () => {
  expect(() => assertValidCutPricing(CUT_PRICING)).not.toThrow();
});

test("wholesale must be lower than retail", () => {
  expect(() => assertValidCutPricing(one(12, 12))).toThrow(/lower than the retail/);
  expect(() => assertValidCutPricing(one(13, 12))).toThrow(/lower than the retail/);
  expect(() => assertValidCutPricing(one(11, 12))).not.toThrow();
});

test("prices must be above 0 and finite", () => {
  expect(() => assertValidCutPricing(one(0, 12))).toThrow(/invalid wholesale/);
  expect(() => assertValidCutPricing(one(-1, 12))).toThrow(/invalid wholesale/);
  expect(() => assertValidCutPricing(one(11, 0))).toThrow(/invalid retail/);
  expect(() => assertValidCutPricing(one(11, Number.NaN))).toThrow(/invalid retail/);
});

test("both prices use the same currency", () => {
  expect(() => assertValidCutPricing(one(11, 12, "KHR"))).toThrow(/mixes currencies/);
});
