import { readFileSync } from "node:fs";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { getCowMap, getCuts, getCutsByPart, getMinimumOrderKg, type CowPartId } from "@/lib/data";
import { CUT_PRICING, QUANTITY_TIERS } from "@/lib/data/cut-prices";
import { formatPriceAmount, priceNumberLocale, showsSampleLabel, toCutPriceView } from "@/lib/prices";
import { escapeRegExp, FONT_SWAP_BUDGET, readLayoutShifts, waitForMotionReady, watchLayoutShifts } from "./helpers";

// Wholesale prices on Our Cuts (CLAUDE.md section 12; owner's change list G9, G10, C2, C4, C7):
// three quantity tiers (10 kg, 20 kg, above 20 kg), each with a price per kg. Cut cards and the cut
// dialog show the quantity options as the headline (a segmented choice) and the chosen option's
// price as the line under it; the cut-map panel rows stay compact ("From $x / kg") and open the
// dialog. The prices are samples, so they are labelled as such. No other page shows a price.

const en = JSON.parse(readFileSync("messages/en.json", "utf8"));
const km = JSON.parse(readFileSync("messages/km.json", "utf8"));
const LOCALES = ["en", "km"] as const;
type Locale = (typeof LOCALES)[number];
const P = { en: en.beefCuts.grid.price, km: km.beefCuts.grid.price } as Record<Locale, Record<string, string>>;
const PART_NAMES = { en: en.cutMap.parts, km: km.cutMap.parts } as Record<Locale, Record<string, string>>;

const cards = (page: Page) => page.locator("#all-cuts ul.grid > li");
const panelRows = (page: Page) => page.locator("#cut-map [data-panel-cut]");
const chip = (page: Page, locale: Locale, part: CowPartId) =>
  page.locator("#cut-map [aria-pressed]").filter({ hasText: new RegExp(`^\\d+\\s*${escapeRegExp(PART_NAMES[locale][part])}$`) });

/** Fills {name} placeholders (the simple strings only; no ICU). */
const fill = (template: string, values: Record<string, string | number>) =>
  template.replace(/\{(\w+)\}/g, (_, k: string) => String(values[k]));

/** What each tier of a cut's price block must read, in a locale (Khmer pages format amounts the Khmer way). */
function expectedTiers(cutId: string, locale: Locale) {
  const prices = CUT_PRICING.prices[cutId];
  return QUANTITY_TIERS.map((tier) => {
    const price = prices[tier.id];
    const perKg = formatPriceAmount(price, locale);
    if (tier.kind === "above") {
      return {
        id: tier.id,
        label: fill(P[locale].tierAbove, { kg: tier.kg }),
        line: fill(P[locale].lineAbove, { perKg }),
        sr: fill(P[locale].srAbove, { perKg, kg: tier.kg }),
      };
    }
    const total = formatPriceAmount({ ...price, amount: Math.round(price.amount * tier.kg * 100) / 100 }, locale);
    return {
      id: tier.id,
      label: fill(P[locale].tierExact, { kg: tier.kg }),
      line: fill(P[locale].lineExact, { perKg, total }),
      sr: fill(P[locale].srExact, { perKg, total, kg: tier.kg }),
    };
  });
}

/** The cut's entry price: the first tier's price per kg at that tier's kg (the minimum order), formatted. */
function expectedEntry(cutId: string, locale: Locale) {
  const first = QUANTITY_TIERS[0];
  const perKg = formatPriceAmount(CUT_PRICING.prices[cutId][first.id], locale);
  const vars = { perKg, kg: String(first.kg) };
  return { line: fill(P[locale].lineEntry, vars), sr: fill(P[locale].srEntry, vars) };
}

/** A card's or the dialog's price block: the three options, the default (first) chosen, its line and spoken text. */
async function expectTierBlock(block: Locator, cutId: string, locale: Locale) {
  const tiers = expectedTiers(cutId, locale);
  await expect(block, cutId).toHaveCount(1);
  await expect(block.locator("label[data-tier]"), cutId).toHaveText(tiers.map((t) => t.label));
  const radios = block.getByRole("radio");
  await expect(radios, cutId).toHaveCount(3);
  await expect(radios.first(), cutId).toBeChecked();
  await expect(block.getByRole("radio", { checked: true }), cutId).toHaveCount(1);
  // The three lines are all in the page (one cell), only the chosen one is visible.
  await expect(block.locator("[data-tier-line]"), cutId).toHaveText(tiers.map((t) => t.line));
  await expect(block.locator("[data-tier-line][data-active]"), cutId).toHaveText(tiers[0].line);
  await expect(block.locator("[data-tier-line][data-active]"), cutId).toBeVisible();
  // Screen readers hear one phrase through a polite live region; the visual lines are hidden from them.
  const sr = block.locator("[data-price-sr]");
  await expect(sr, cutId).toHaveText(tiers[0].sr);
  await expect(sr, cutId).toHaveClass(/sr-only/);
  await expect(sr, cutId).toHaveAttribute("aria-live", "polite");
  expect(await block.locator(".tier-lines").getAttribute("aria-hidden"), cutId).toBe("true");
  // The group is labelled for screen readers ("Quantity for <cut>").
  await expect(block.getByRole("group"), cutId).toHaveAccessibleName(new RegExp(`^${escapeRegExp(P[locale].groupLabel.split("{cut}")[0])}`));
}

/**
 * Sizes and contrast of a price block, measured in the page. Colours are normalised through a
 * 1×1 canvas (any CSS colour format), the background is the nearest opaque one behind the text,
 * with any translucent layers in between blended over it. `quantity` / `price` are selectors
 * inside the block.
 */
function measure(block: Locator, sel: { quantities?: string; price: string }) {
  return block.evaluate((el, s) => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 1;
    const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
    const rgba = (css: string) => {
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = "#000";
      ctx.fillStyle = css;
      ctx.fillRect(0, 0, 1, 1);
      const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
      return [r, g, b, css === "transparent" || /,\s*0\)$/.test(css) ? 0 : a / 255] as const;
    };
    const blend = (top: readonly number[], bottom: readonly number[]) =>
      [0, 1, 2].map((i) => top[i] * top[3] + bottom[i] * (1 - top[3])).concat(1);
    const lum = (c: readonly number[]) => {
      const [r, g, b] = c.slice(0, 3).map((v) => {
        const x = v / 255;
        return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const background = (node: Element) => {
      const layers: (readonly number[])[] = [];
      for (let n: Element | null = node; n; n = n.parentElement) {
        const c = rgba(getComputedStyle(n).backgroundColor);
        if (c[3] > 0) layers.push(c);
        if (c[3] >= 1) break;
      }
      if (!layers.length || layers.at(-1)![3] < 1) layers.push([255, 255, 255, 1]);
      return layers.reverse().reduce((bottom, top) => blend(top, bottom));
    };
    const contrast = (node: Element) => {
      const bg = background(node);
      const fg = blend(rgba(getComputedStyle(node).color), bg);
      const [hi, lo] = [lum(fg), lum(bg)].sort((a, b) => b - a);
      return (hi + 0.05) / (lo + 0.05);
    };
    const price = el.querySelector(s.price)!;
    const quantities = s.quantities ? [...el.querySelectorAll(s.quantities)] : [];
    return {
      priceSize: parseFloat(getComputedStyle(price).fontSize),
      priceContrast: contrast(price),
      quantitySizes: quantities.map((q) => parseFloat(getComputedStyle(q).fontSize)),
      quantityContrasts: quantities.map((q) => contrast(q)),
    };
  }, sel);
}

/** Card and dialog: every option (chosen or not) larger than the price; price ≥ 14px; all ≥ 4.5:1. */
async function expectReadable(block: Locator, what: string) {
  const m = await measure(block, { quantities: "label[data-tier] [data-price-quantity]", price: "[data-tier-line][data-active]" });
  expect(m.quantitySizes, what).toHaveLength(3);
  for (const size of m.quantitySizes) expect(size, `${what}: option larger than price`).toBeGreaterThan(m.priceSize);
  expect(m.priceSize, `${what}: price at least 14px`).toBeGreaterThanOrEqual(14);
  expect(m.priceContrast, `${what}: price contrast`).toBeGreaterThanOrEqual(4.5);
  for (const c of m.quantityContrasts) expect(c, `${what}: option contrast`).toBeGreaterThanOrEqual(4.5);
}

test.describe("wholesale prices: data and logic (no browser)", () => {
  test("three quantity tiers from the data: 10 kg, 20 kg, above 20 kg; minimum order 10 kg per cut", () => {
    expect(QUANTITY_TIERS).toEqual([
      { id: "kg10", kg: 10, kind: "exact" },
      { id: "kg20", kg: 20, kind: "exact" },
      { id: "above20", kg: 20, kind: "above" },
    ]);
    expect(getMinimumOrderKg()).toBe(10);
    expect(CUT_PRICING.minimumOrderKg).toBe(10);
    // No tier is smaller than the minimum, and the smallest tier is the minimum.
    for (const tier of QUANTITY_TIERS) expect(tier.kg, tier.id).toBeGreaterThanOrEqual(getMinimumOrderKg());
    expect(Math.min(...QUANTITY_TIERS.map((t) => t.kg))).toBe(getMinimumOrderKg());
  });

  test("every cut has the three tiers, per-kg amounts > 0 that never rise from tier to tier, one valid currency", () => {
    expect(Object.keys(CUT_PRICING.prices).sort()).toEqual(getCuts().map((c) => c.id).sort());
    for (const [id, prices] of Object.entries(CUT_PRICING.prices)) {
      expect(Object.keys(prices), id).toEqual(QUANTITY_TIERS.map((t) => t.id));
      const list = QUANTITY_TIERS.map((t) => prices[t.id]);
      for (const price of list) {
        expect(Object.keys(price).sort(), id).toEqual(["amount", "currency"]);
        expect(price.amount, id).toBeGreaterThan(0);
        expect(price.currency, id).toMatch(/^[A-Z]{3}$/);
        expect(Intl.supportedValuesOf("currency"), id).toContain(price.currency);
      }
      expect(new Set(list.map((p) => p.currency)).size, `${id}: one currency`).toBe(1);
      for (let i = 1; i < list.length; i++) {
        expect(list[i].amount, `${id}: ${QUANTITY_TIERS[i].id} not dearer per kg than ${QUANTITY_TIERS[i - 1].id}`).toBeLessThanOrEqual(list[i - 1].amount);
      }
    }
  });

  test("the file is marked TODO-VERIFY and is still a sample", () => {
    expect(readFileSync("src/lib/data/cut-prices.ts", "utf8")).toContain("TODO-VERIFY");
    expect(CUT_PRICING.status).toBe("sample");
  });

  test("amounts use the currency's own format; totals and the lowest price come from the data", () => {
    expect(formatPriceAmount({ amount: 560, currency: "USD" }, "en")).toBe("$560");
    expect(formatPriceAmount({ amount: 9.5, currency: "USD" }, "en")).toBe("$9.50");
    expect(formatPriceAmount({ amount: 560, currency: "USD" }, "km")).toBe("560$");
    // KHR later: no component change, the currency field drives the format.
    expect(formatPriceAmount({ amount: 48000, currency: "KHR" }, "km")).toBe("48,000៛");

    const usd = (amount: number) => ({ amount, currency: "USD" });
    expect(toCutPriceView({ kg10: usd(11), kg20: usd(10), above20: usd(9.5) }, QUANTITY_TIERS, "en")).toEqual({
      tiers: [
        { id: "kg10", kind: "exact", kg: 10, perKg: "$11", total: "$110" },
        { id: "kg20", kind: "exact", kg: 20, perKg: "$10", total: "$200" },
        { id: "above20", kind: "above", kg: 20, perKg: "$9.50", total: undefined },
      ],
      entry: { perKg: "$11", kg: 10 },
    });
    // Totals are rounded to cents (no floating-point noise), and sizes come from the tiers.
    const odd = toCutPriceView({ kg10: usd(0.1), kg20: usd(0.07), above20: usd(0.05) }, [{ id: "kg10", kg: 30, kind: "exact" }, ...QUANTITY_TIERS.slice(1)], "en")!;
    expect(odd.tiers[0].total).toBe("$3");
    expect(odd.tiers[1].total).toBe("$1.40");
    // Entry price: always the first tier (the minimum order), even when a later tier is cheaper or dearer.
    expect(toCutPriceView({ kg10: usd(5), kg20: usd(10), above20: usd(9) }, QUANTITY_TIERS, "en")!.entry).toEqual({ perKg: "$5", kg: 10 });
    // A cut without a price for every tier shows no price block at all.
    expect(toCutPriceView({ kg10: usd(5) }, QUANTITY_TIERS, "en")).toBeUndefined();
    expect(toCutPriceView(undefined, QUANTITY_TIERS, "en")).toBeUndefined();
    // The price components' code (comments aside) never hard-codes a quantity.
    for (const file of ["src/components/cuts-grid/wholesale-price.tsx", "src/components/cuts-grid/buy-on-telegram.tsx", "src/lib/prices.ts", "src/lib/price-views.ts"]) {
      const code = readFileSync(file, "utf8").replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
      expect(code, file).not.toMatch(/\b(10|20)\b/);
    }
  });

  test("the sample label shows only while the status is sample", () => {
    expect(showsSampleLabel("sample")).toBe(true);
    expect(showsSampleLabel("verified")).toBe(false);
  });

  test("one switch for the number format: the page locale only when every price string is translated", () => {
    const allEnglish = () => "en" as const;
    const allTranslated = () => undefined;
    const onlyLineTranslated = (key: string) => (key.endsWith(".lineExact") ? undefined : ("en" as const));
    expect(priceNumberLocale("km", allEnglish)).toBe("en");
    expect(priceNumberLocale("km", onlyLineTranslated)).toBe("en");
    expect(priceNumberLocale("km", allTranslated)).toBe("km");
    expect(priceNumberLocale("en", allTranslated)).toBe("en");
  });
});

test.describe("wholesale prices: cut cards", () => {
  for (const locale of LOCALES) {
    test(`${locale}: every card shows Wholesale, Sample, the three quantity options (10 kg chosen) and its price line`, async ({ page }) => {
      await page.goto(`/${locale}/business/cuts`);
      await page.locator("#all-cuts").scrollIntoViewIfNeeded();
      await expect(cards(page)).toHaveCount(20);
      await expect(page.locator("#all-cuts [data-cut-price]")).toHaveCount(20);
      const byName = new Map(getCuts().map((c) => [c.nameEn, c.id]));
      for (const card of await cards(page).all()) {
        const name = (await card.locator("span[lang=en]").first().textContent())!;
        const id = byName.get(name)!;
        const block = card.locator("[data-cut-price]");
        await expectTierBlock(block, id, locale);
        await expect(card.locator("[data-price-label]"), name).toHaveText(P[locale].label);
        // The status is "sample": every card carries the small tag beside the label.
        await expect(card.locator("[data-sample-tag]"), name).toHaveText(P[locale].sampleTag);
        // One button opens the dialog; the choice and Buy on Telegram sit outside it.
        await expect(card.getByRole("button"), name).toHaveCount(1);
        expect(await block.evaluate((el) => !!el.closest("button")), name).toBe(false);
        await expect(card.locator("[data-buy-telegram]"), name).toHaveCount(1);
        if (locale === "km") {
          // Translated text is not marked as English.
          for (const sel of ["[data-price-label]", "[data-sample-tag]", "[data-price-sr]", "[data-tier-line][data-active]"]) {
            expect(await card.locator(sel).getAttribute("lang"), `${name} ${sel}`).toBeNull();
          }
          for (const lang of await block.locator("[data-price-quantity]").evaluateAll((els) => els.map((e) => e.getAttribute("lang")))) {
            expect(lang, name).toBeNull();
          }
        }
      }
    });
  }

  test("card: every option is larger than the price; price at least 14px; 4.5:1 contrast", async ({ page }) => {
    for (const { width, height } of [
      { width: 390, height: 844 },
      { width: 1440, height: 900 },
    ]) {
      await page.setViewportSize({ width, height });
      await page.goto("/en/business/cuts");
      const card = cards(page).filter({ hasText: "Tenderloin" });
      await card.scrollIntoViewIfNeeded();
      await expectReadable(card.locator("[data-cut-price]"), `card ${width}px`);
    }
  });

  for (const locale of LOCALES) {
    test(`${locale}: "Minimum order: 10 kg per cut" is clearly visible above the cut list; one sample note`, async ({ page }) => {
      await page.goto(`/${locale}/business/cuts`);
      const minimum = page.locator("[data-price-note] [data-minimum-order]");
      await minimum.scrollIntoViewIfNeeded();
      await expect(minimum).toHaveText(fill(P[locale].minimumOrder, { kg: getMinimumOrderKg() }));
      await expect(minimum).toBeVisible();
      // Above the cards.
      const [note, firstCard] = [await minimum.boundingBox(), await cards(page).first().boundingBox()];
      expect(note!.y + note!.height).toBeLessThan(firstCard!.y);
      // Readable: at least 16px, kraft on charcoal (accent text) at 4.5:1 or more.
      const m = await measure(page.locator("[data-price-note]"), { price: "[data-minimum-order]" });
      expect(m.priceSize).toBeGreaterThanOrEqual(16);
      expect(m.priceContrast).toBeGreaterThanOrEqual(4.5);
      await expect(page.locator("[data-sample-note]")).toHaveCount(1);
      await expect(page.locator("[data-sample-note]")).toHaveText(P[locale].sampleNote);
      if (locale === "km") expect(await minimum.getAttribute("lang")).toBeNull();
    });
  }

  test("the volumes link goes to the inquiry form", async ({ page }) => {
    await page.goto("/en/business/cuts");
    const link = page.locator("[data-price-note]").getByRole("link", { name: "Larger volumes? Request a proposal" });
    await expect(link).toHaveAttribute("href", "/en/business#enquiry");
    await waitForMotionReady(page); // client-side navigation needs the page hydrated
    await link.click();
    await expect(page).toHaveURL(/\/en\/business#enquiry$/);
    await expect(page.locator("#enquiry")).toBeVisible();
  });

  test("volumes link works when clicked just as the 'All cuts' heading starts its reveal", async ({ page }) => {
    // Scrolling to the link brings the heading above it into view, and its letters start their
    // rise 0.6em below their place. Before Round B they rose over the top of the link, and under
    // load clicks landed on those letters and nothing happened. The minimum-order line now sits
    // between the heading and the link; each round holds the letters at the first frame of their
    // reveal (the riskiest moment, letters at their lowest), checks that they stay at least 8px
    // clear of the link, and that the click still navigates.
    const pieces = "#all-cuts-heading [data-piece]";
    for (let round = 1; round <= 5; round++) {
      await page.goto("/en/business/cuts");
      await waitForMotionReady(page);
      const link = page.locator("[data-price-note]").getByRole("link", { name: "Larger volumes? Request a proposal" });
      await link.evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" }));
      await page.waitForFunction((sel) => [...document.querySelectorAll(sel)].some((p) => p.getAnimations().length > 0), pieces);
      await page.evaluate((sel) => {
        for (const p of document.querySelectorAll(sel))
          for (const a of p.getAnimations()) {
            a.pause();
            a.currentTime = Number(a.effect?.getTiming().delay ?? 0);
          }
      }, pieces);
      // Smallest distance between any letter box and the link box (0 when they touch or overlap).
      const gap = await page.evaluate((sel) => {
        const l = document.querySelector("[data-price-note] a")!.getBoundingClientRect();
        const pieceBoxes = [...document.querySelectorAll(sel)].map((p) => p.getBoundingClientRect());
        return Math.min(
          ...pieceBoxes.map((r) => {
            const dx = Math.max(l.left - r.right, r.left - l.right, 0);
            const dy = Math.max(l.top - r.bottom, r.top - l.bottom, 0);
            return Math.hypot(dx, dy);
          }),
        );
      }, pieces);
      expect(gap, `round ${round}: letters at the first frame of their reveal are at least 8px from the link`).toBeGreaterThanOrEqual(8);
      await link.click();
      await expect(page, `round ${round}`).toHaveURL(/\/en\/business#enquiry$/);
      await expect(page.locator("#enquiry-heading"), `round ${round}`).toBeInViewport();
    }
  });

  test("client payload: the price blocks' strings only; sample note and volumes link stay on the server", async ({ request }) => {
    const html = await (await request.get("/en/business/cuts")).text();
    for (const key of ["tierExact", "lineExact", "lineEntry", "srExact", "sampleTag", "orderMessage", "minimumOrder"]) {
      expect(html, key).toContain(`\\"${key}\\"`);
    }
    expect(html).not.toContain('\\"sampleNote\\"');
    expect(html).not.toContain('\\"businessLink\\"');
    // The retired single-price strings are gone.
    expect(html).not.toContain('\\"srLabel\\"');
    expect(html).not.toContain('\\"moreAria\\"');
  });

  test("Khmer page: the sample note and the volumes link are Khmer", async ({ page }) => {
    await page.goto("/km/business/cuts");
    await expect(page.locator("[data-sample-note]")).toHaveCount(1);
    await expect(page.locator("[data-sample-note]")).toHaveText(P.km.sampleNote);
    await expect(page.locator("[data-price-note] a")).toHaveText(P.km.businessLink);
    await expect(page.locator("[data-price-note] a")).toHaveAttribute("href", "/km/business#enquiry");
  });
});

test.describe("wholesale prices: cut-map panel (compact rows)", () => {
  for (const locale of LOCALES) {
    test(`${locale}: every part lists exactly its cuts, each with its entry price ("<price> / kg at <minimum> kg") and no controls inside the row`, async ({ page }) => {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(`/${locale}/business/cuts`);
      for (const part of getCowMap().parts) {
        await chip(page, locale, part.id).click();
        await expect(page.locator("#cut-map h3")).toHaveText(PART_NAMES[locale][part.id]);
        const cuts = getCutsByPart(part.id);
        await expect(panelRows(page)).toHaveCount(cuts.length);
        expect(await panelRows(page).evaluateAll((els) => els.map((e) => e.getAttribute("data-panel-cut"))), part.id).toEqual(cuts.map((c) => c.id));
        // Shown once for the list: the "Wholesale" label and the "Sample" tag.
        await expect(page.locator("#cut-map [data-price-label]")).toHaveText(P[locale].label);
        await expect(page.locator("#cut-map [data-sample-tag]")).toHaveText(P[locale].sampleTag);
        for (const cut of cuts) {
          const row = page.locator(`#cut-map [data-panel-cut="${cut.id}"]`);
          // Cut name in the page's language (English while a Khmer name is missing).
          const name = locale === "km" && cut.nameKm ? cut.nameKm : cut.nameEn;
          await expect(row.locator("[data-cut-name]"), cut.id).toHaveText(name);
          await expect(row.locator("[data-cut-name]"), cut.id).toHaveAttribute("lang", locale === "km" && cut.nameKm ? "km" : "en");
          const from = expectedEntry(cut.id, locale);
          await expect(row.locator("[data-price-entry]"), cut.id).toHaveText(from.line);
          await expect(row.locator("[data-price-sr]"), cut.id).toHaveText(from.sr);
          expect(await row.locator("[data-price-entry]").evaluate((el) => !!el.closest("[aria-hidden=true]")), cut.id).toBe(true);
          await expect(row.getByRole("button"), cut.id).toHaveCount(1);
          await expect(row.getByRole("button"), cut.id).toHaveAttribute("aria-haspopup", "dialog");
          // Compact: no quantity choice and no Buy button in the row (they are in the dialog).
          await expect(row.locator("input, a, [data-tier-line]"), cut.id).toHaveCount(0);
        }
      }
      // The panel buttons keep their V2 wording.
      if (locale === "en") {
        await chip(page, locale, "rib").click();
        await expect(page.getByRole("link", { name: "Request a proposal for Rib cuts" })).toHaveAttribute("href", "/en/contact?part=rib");
        await expect(page.getByRole("button", { name: "View all Rib cuts" })).toBeVisible();
      }
    });
  }

  test("panel row: the From price is at least 14px with 4.5:1 contrast", async ({ page }) => {
    for (const { width, height } of [
      { width: 390, height: 844 },
      { width: 1440, height: 900 },
    ]) {
      await page.setViewportSize({ width, height });
      await page.goto("/en/business/cuts#rib");
      const row = page.locator('#cut-map [data-panel-cut="ribeye"]');
      await row.scrollIntoViewIfNeeded();
      const m = await measure(row, { price: "[data-price-entry]" });
      expect(m.priceSize, `${width}px`).toBeGreaterThanOrEqual(14);
      expect(m.priceContrast, `${width}px`).toBeGreaterThanOrEqual(4.5);
    }
  });

  for (const locale of LOCALES) {
    for (const { width, height } of [
      { width: 390, height: 844 },
      { width: 1440, height: 900 },
    ]) {
      test(`${locale} ${width}px: every row is exactly the reserved row height; the list keeps one height for every part`, async ({ page }) => {
        await page.setViewportSize({ width, height });
        await page.goto(`/${locale}/business/cuts`);
        await waitForMotionReady(page);
        const maxCuts = Math.max(...getCowMap().parts.map((p) => getCutsByPart(p.id).length));
        const heights = new Set<number>();
        for (const part of getCowMap().parts) {
          await chip(page, locale, part.id).click();
          await expect(panelRows(page)).toHaveCount(getCutsByPart(part.id).length);
          await expect(page.locator("#cut-map h3")).toHaveText(PART_NAMES[locale][part.id]);
          const r = await page.locator("#cut-map [data-panel-cuts]").evaluate((list) => {
            const rowH = parseFloat(getComputedStyle(list).getPropertyValue("--cut-row-h")) * parseFloat(getComputedStyle(document.documentElement).fontSize);
            const rows = [...list.querySelectorAll<HTMLElement>("[data-panel-cut]")];
            return {
              rowH,
              listH: list.getBoundingClientRect().height,
              rowHeights: rows.map((row) => row.getBoundingClientRect().height),
              // Nothing spills out of a row (a name on two lines, Khmer text).
              overflow: rows.filter((row) => row.scrollHeight > row.clientHeight + 0.5 || row.scrollWidth > row.clientWidth + 0.5).map((row) => row.dataset.panelCut),
            };
          });
          for (const h of r.rowHeights) expect(Math.abs(h - r.rowH), `${part.id}: row height`).toBeLessThan(0.5);
          expect(r.overflow, part.id).toEqual([]);
          // The list reserves exactly the tallest part's rows (plus 1px dividers).
          expect(Math.abs(r.listH - (maxCuts * (r.rowH + 1) + 1)), `${part.id}: list height`).toBeLessThan(0.5);
          heights.add(Math.round(r.listH));
        }
        expect(heights.size).toBe(1);
      });
    }
  }

  test("a row opens its cut's dialog with the full quantity choice and Buy on Telegram; focus returns to the row", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/en/business/cuts#loin");
    await waitForMotionReady(page);
    const dialog = page.getByRole("dialog");
    for (const cut of getCutsByPart("loin")) {
      const row = page.locator(`#cut-map [data-panel-cut="${cut.id}"] button`);
      await row.click();
      await expect(dialog.getByRole("heading", { name: cut.nameEn })).toBeVisible();
      await expectTierBlock(dialog.locator("[data-cut-price]"), cut.id, "en");
      await expect(dialog.locator("[data-sample-tag]")).toHaveText("Sample");
      await expect(dialog.locator(`[data-buy-telegram="${cut.id}"]`)).toHaveCount(1);
      await page.keyboard.press("Escape");
      await expect(dialog).toHaveCount(0);
      await expect(row).toBeFocused();
    }
    // Keyboard: Enter on a row opens it too.
    const first = page.locator("#cut-map [data-panel-cut] button").first();
    await first.focus();
    await page.keyboard.press("Enter");
    await expect(dialog).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(first).toBeFocused();
  });

  test("keyboard order: selected chip → cut rows → Request a proposal → View all", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/en/business/cuts#round");
    await waitForMotionReady(page);
    // The hash selects Round after hydration: wait until the panel has swapped from the default part.
    await expect(page.locator("#cut-map h3")).toHaveText("Round");
    await expect(panelRows(page)).toHaveCount(getCutsByPart("round").length);
    await page.locator("#cut-map [aria-pressed='true']").focus();
    const order: string[] = [];
    for (let i = 0; i < getCutsByPart("round").length + 2; i++) {
      await page.keyboard.press("Tab");
      order.push(
        await page.evaluate(() => {
          const el = document.activeElement as HTMLElement;
          return el.closest("[data-panel-cut]")?.getAttribute("data-panel-cut") ?? el.textContent?.trim() ?? "";
        }),
      );
    }
    expect(order).toEqual([...getCutsByPart("round").map((c) => c.id), "Request a proposal for Round cuts", "View all Round cuts"]);
  });
});

test.describe("wholesale prices: cut dialog", () => {
  for (const locale of LOCALES) {
    test(`${locale}: the dialog shows Wholesale, Sample, the quantity choice, the minimum order and Buy on Telegram first`, async ({ page }) => {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(`/${locale}/business/cuts`);
      const card = cards(page).filter({ hasText: "Ribeye" }).getByRole("button");
      await card.scrollIntoViewIfNeeded();
      await card.click();
      const dialog = page.getByRole("dialog");
      await expect(dialog).toBeVisible();
      await expectTierBlock(dialog.locator("[data-cut-price]"), "ribeye", locale);
      await expect(dialog.locator("[data-price-label]")).toHaveText(P[locale].label);
      await expect(dialog.locator("[data-sample-tag]")).toHaveText(P[locale].sampleTag);
      const minimum = dialog.locator("[data-minimum-order]");
      await expect(minimum).toHaveText(fill(P[locale].minimumOrder, { kg: getMinimumOrderKg() }));
      await expect(minimum).toBeVisible();
      // The action row: Buy on Telegram (filled), then Request a proposal, then Show on the cow.
      const actions = dialog.locator("a, button");
      const names = await actions.evaluateAll((els) => els.map((e) => e.getAttribute("data-buy-telegram") ?? e.textContent?.trim()));
      expect(names.slice(-3)).toEqual(["ribeye", locale === "en" ? "Request a proposal" : km.beefCuts.detail.requestQuote, locale === "en" ? "Show on the cow" : km.beefCuts.detail.showOnCow]);
      await expect(dialog.locator("[data-buy-telegram]")).toHaveAttribute("data-variant", "default");
    });
  }

  test("dialog: every option larger than the price; price at least 14px; 4.5:1 contrast", async ({ page }) => {
    for (const { width, height } of [
      { width: 390, height: 844 },
      { width: 1440, height: 900 },
    ]) {
      await page.setViewportSize({ width, height });
      await page.goto("/en/business/cuts");
      const card = cards(page).filter({ hasText: "Striploin" }).getByRole("button");
      await card.scrollIntoViewIfNeeded();
      await card.click();
      const block = page.getByRole("dialog").locator("[data-cut-price]");
      await expect(block).toBeVisible();
      // Let the dialog's fade-in finish before reading colours.
      await expect.poll(() => page.getByRole("dialog").evaluate((el) => getComputedStyle(el).opacity)).toBe("1");
      await expectReadable(block, `dialog ${width}px`);
    }
  });
});

test.describe("wholesale prices: layout", () => {
  for (const locale of LOCALES) {
    test(`360px (${locale}): no sideways scroll; every price block and option fits its card or row`, async ({ page }) => {
      await page.setViewportSize({ width: 360, height: 800 });
      await page.goto(`/${locale}/business/cuts#round`);
      await page.locator("#all-cuts").scrollIntoViewIfNeeded();
      await expect(page.locator("#all-cuts [data-cut-price]")).toHaveCount(20);
      await expect(panelRows(page)).toHaveCount(getCutsByPart("round").length);
      const problems = await page.locator("[data-cut-price]").evaluateAll((els) =>
        els.flatMap((el) => {
          const box = el.closest("li")!.getBoundingClientRect();
          const r = el.getBoundingClientRect();
          const inside = r.left >= box.left - 0.5 && r.right <= box.right + 0.5;
          const spill = [...el.querySelectorAll<HTMLElement>(".tier-segment, [data-tier-line], [data-price-entry]")].some(
            (s) => s.scrollWidth > s.clientWidth + 0.5,
          );
          return inside && !spill && el.scrollWidth <= el.clientWidth ? [] : [el.textContent];
        }),
      );
      expect(problems).toEqual([]);
      // Touch targets: every option and Buy button at least 44px tall.
      const small = await page.locator("#all-cuts .tier-segment, #all-cuts [data-buy-telegram]").evaluateAll((els) =>
        els.filter((e) => e.getBoundingClientRect().height < 44).map((e) => e.textContent),
      );
      expect(small).toEqual([]);
      const note = await page.locator("[data-price-note]").evaluate((el) => el.scrollWidth <= el.clientWidth);
      expect(note).toBe(true);
      const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(over).toBeLessThanOrEqual(0);
    });
  }

  for (const { width, height } of [
    { width: 390, height: 844 },
    { width: 1440, height: 900 },
  ]) {
    test(`${width}px: CLS 0 while loading and scrolling through the cut cards`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await page.addInitScript(watchLayoutShifts);
      await page.goto("/en/business/cuts", { waitUntil: "load" });
      // Scroll down one screen at a time to the end of the grid, letting each step paint.
      const end = await page.locator("#all-cuts").evaluate((el) => el.getBoundingClientRect().bottom + window.scrollY);
      for (let y = 0; y < end; y += height * 0.8) {
        await page.evaluate((top) => window.scrollTo({ top, behavior: "instant" }), y);
        await page.waitForTimeout(100);
      }
      await page.waitForTimeout(500);
      const { cls, fontSwap, shifts } = await readLayoutShifts(page);
      expect(cls, shifts.join("\n")).toBe(0);
      expect(fontSwap, shifts.join("\n")).toBeLessThanOrEqual(FONT_SWAP_BUDGET);
    });

    test(`${width}px: CLS 0 while opening parts and the cut dialog`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await page.addInitScript(watchLayoutShifts);
      await page.goto("/en/business/cuts", { waitUntil: "load" });
      await waitForMotionReady(page);
      await page.locator("#cut-map [aria-pressed]").first().scrollIntoViewIfNeeded();
      const dialog = page.getByRole("dialog");
      for (const part of ["round", "neck", "loin", "chuck"] as const) {
        await chip(page, "en", part).click();
        await expect(panelRows(page)).toHaveCount(getCutsByPart(part).length);
        await page.waitForTimeout(600); // the panel's swap animation has settled
      }
      // The dialog from a panel row, then from a card.
      await page.locator("#cut-map [data-panel-cut] button").first().click();
      await expect(dialog).toBeVisible();
      await page.waitForTimeout(600);
      await page.keyboard.press("Escape");
      await expect(dialog).toHaveCount(0);
      await page.waitForTimeout(600);
      const card = cards(page).filter({ hasText: "Ribeye" }).getByRole("button");
      await card.scrollIntoViewIfNeeded();
      await page.waitForTimeout(300);
      await card.click();
      await expect(dialog).toBeVisible();
      await page.waitForTimeout(600);
      await page.keyboard.press("Escape");
      await expect(dialog).toHaveCount(0);
      await page.waitForTimeout(600);
      const { cls, fontSwap, shifts } = await readLayoutShifts(page);
      expect(cls, shifts.join("\n")).toBe(0);
      expect(fontSwap, shifts.join("\n")).toBeLessThanOrEqual(FONT_SWAP_BUDGET);
    });
  }
});

test.describe("wholesale prices: nowhere else", () => {
  for (const locale of LOCALES) {
    for (const path of ["", "/business", "/business/knowledge", "/about", "/contact", "/no-such-page"]) {
      test(`/${locale}${path || " (home)"} shows no prices`, async ({ page }) => {
        await page.goto(`/${locale}${path}`);
        await expect(
          page.locator("[data-cut-price], [data-price-label], [data-price-note], [data-sample-note], [data-sample-tag], [data-tier-line], [data-buy-telegram]"),
        ).toHaveCount(0);
        // Visible page text only (the message payload in <script> tags is not shown).
        const text = await page.evaluate(() => {
          const body = document.body.cloneNode(true) as HTMLElement;
          body.querySelectorAll("script, style, template, noscript").forEach((el) => el.remove());
          return body.textContent ?? "";
        });
        expect(text).not.toMatch(/Retail price|Sample prices|\$\s?\d|\d\s?\$|\bUSD\b|៛|\/\s?kg\b/);
        expect(text).not.toContain(P.km.sampleNote);
      });
    }
  }

  test("Home's compact cut map ships no prices to the browser", async ({ request }) => {
    for (const locale of LOCALES) {
      const html = await (await request.get(`/${locale}`)).text();
      for (const marker of ["perKg", "data-cut-price", "data-price-entry"]) expect(html, `${locale}: ${marker}`).not.toContain(marker);
    }
  });

  test("the price UI strings reach the browser on Our Cuts only, not in other pages' payloads", async ({ request }) => {
    const keys = ["tierExact", "tierAbove", "lineExact", "lineEntry", "srExact", "srEntry", "sampleTag", "orderMessage", "buyFor"];
    for (const locale of LOCALES) {
      for (const path of ["", "/about", "/business", "/business/knowledge", "/contact"]) {
        const html = await (await request.get(`/${locale}${path}`)).text();
        expect(html, `${locale}${path}: label`).not.toContain(`\\"label\\":\\"${P[locale].label}\\"`);
        for (const key of keys) expect(html, `${locale}${path}: ${key}`).not.toContain(`\\"${key}\\"`);
      }
      // Positive control: Our Cuts does carry them.
      const cuts = await (await request.get(`/${locale}/business/cuts`)).text();
      for (const key of keys) expect(cuts, `${locale}: ${key}`).toContain(`\\"${key}\\"`);
    }
  });

  test("Our Cuts meta description names the minimum order from the data (en and km)", async ({ request }) => {
    const kg = String(getMinimumOrderKg());
    for (const locale of LOCALES) {
      const html = await (await request.get(`/${locale}/business/cuts`)).text();
      const want = (locale === "en" ? en : km).meta.descriptions.beefCuts.replace("{kg}", kg);
      expect(html, locale).toContain(`<meta name="description" content="${want}"`);
    }
  });
});
