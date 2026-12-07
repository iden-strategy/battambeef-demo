import { readFileSync } from "node:fs";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { getCowMap, getCutById, getCuts, getCutsByPart, getMinimumOrderKg, getTelegramLink, type CowPartId } from "@/lib/data";
import { CUT_PRICING } from "@/lib/data/cut-prices";
import { formatPriceAmount, priceNumberLocale, toCutPriceView } from "@/lib/prices";
import { telegramTextHref } from "@/lib/telegram-link";
import { escapeRegExp, FONT_SWAP_BUDGET, readLayoutShifts, waitForMotionReady, watchLayoutShifts } from "./helpers";

// Prices (CLAUDE.md section 12; owner's price list, Round C): one wholesale price per kg for
// orders of the minimum order (10 kg) or more, shown big, and under it the retail price per kg,
// small and muted, labelled "Retail price" only. The owner's list is final: every one of our 15
// cuts is on it, so there is no "Price on request" any more. The prices are real: no "Sample" tag
// or note. Shown on Our Cuts (cards, dialog, cut-map panel) and in Home's cut-map panel (Round D:
// the panel rows show both prices, and the panel has "Order on Telegram"). Nowhere else.

const en = JSON.parse(readFileSync("messages/en.json", "utf8"));
const km = JSON.parse(readFileSync("messages/km.json", "utf8"));
const LOCALES = ["en", "km"] as const;
type Locale = (typeof LOCALES)[number];
const P = { en: en.beefCuts.grid.price, km: km.beefCuts.grid.price } as Record<Locale, Record<string, string>>;
const PART_NAMES = { en: en.cutMap.parts, km: km.cutMap.parts } as Record<Locale, Record<string, string>>;

/**
 * The owner's price list, written out here exactly as he sent it (retail, wholesale, US dollars per
 * kg), keyed by our cut id, so a typo in cut-prices.ts fails a test.
 */
const OWNER_LIST: Record<string, { retail: number; wholesale: number }> = {
  ribeye: { retail: 26.5, wholesale: 22 },
  striploin: { retail: 24, wholesale: 20 },
  tenderloin: { retail: 32.5, wholesale: 27 },
  rump: { retail: 19.5, wholesale: 16 },
  "oyster-blade": { retail: 19.5, wholesale: 16 },
  topside: { retail: 15, wholesale: 12.5 },
  silverside: { retail: 14.5, wholesale: 12 },
  "eye-round": { retail: 14.5, wholesale: 12 },
  "neck-chuck": { retail: 17, wholesale: 14 },
  "shoulder-clod": { retail: 17, wholesale: 14 },
  brisket: { retail: 14.5, wholesale: 12 },
  "short-plate": { retail: 14.5, wholesale: 12 },
  "thin-flank": { retail: 14.5, wholesale: 12 },
  "heel-muscle": { retail: 17, wholesale: 14 },
  "trimmings-mince": { retail: 13, wholesale: 11 }, // "Mince" on the list
};

const cards = (page: Page) => page.locator("#all-cuts ul.grid > li");
const panelRows = (page: Page) => page.locator("#cut-map [data-panel-cut]");
const chip = (page: Page, locale: Locale, part: CowPartId) =>
  page.locator("#cut-map [aria-pressed]").filter({ hasText: new RegExp(`^\\d+\\s*${escapeRegExp(PART_NAMES[locale][part])}$`) });

/** Fills {name} placeholders (the simple strings only; no ICU). */
const fill = (template: string, values: Record<string, string | number>) =>
  template.replace(/\{(\w+)\}/g, (_, k: string) => String(values[k]));

/** What a cut's price block must read in a locale (Khmer pages format amounts the Khmer way). */
function expectedPrice(cutId: string, locale: Locale) {
  const price = CUT_PRICING.prices[cutId];
  if (!price) throw new Error(`${cutId} has no price`);
  const wholesale = formatPriceAmount(price.wholesale, locale);
  const retail = formatPriceAmount(price.retail, locale);
  return {
    wholesale: fill(P[locale].perKg, { perKg: wholesale }),
    retail: fill(P[locale].retail, { perKg: retail }),
    srWholesale: fill(P[locale].srWholesale, { perKg: wholesale }),
    sr: `${fill(P[locale].srWholesale, { perKg: wholesale })}. ${fill(P[locale].srRetail, { perKg: retail })}`,
  };
}

/** A card's or the dialog's price block: always the wholesale and retail lines; never a quantity choice. */
async function expectPriceBlock(scope: Locator, cutId: string, locale: Locale) {
  const block = scope.locator("[data-cut-price]");
  await expect(block, cutId).toHaveCount(1);
  await expect(scope.locator("[data-price-label]"), cutId).toHaveText(fill(P[locale].label, { kg: getMinimumOrderKg() }));
  // The tier choice is gone: no radios, no tier options or lines.
  await expect(block.getByRole("radio"), cutId).toHaveCount(0);
  await expect(scope.locator("[data-tier], [data-tier-line], [data-tier-choice]"), cutId).toHaveCount(0);
  const want = expectedPrice(cutId, locale);
  await expect(block.locator("[data-price-wholesale]"), cutId).toHaveText(want.wholesale);
  await expect(block.locator("[data-price-retail]"), cutId).toHaveText(want.retail);
  await expect(block.locator("[data-price-wholesale]"), cutId).toBeVisible();
  await expect(block.locator("[data-price-retail]"), cutId).toBeVisible();
  await expect(block.locator("[data-price-on-request]"), cutId).toHaveCount(0);
  // Screen readers hear one phrase ("per kg" spelled out); the visual lines are hidden from them.
  const sr = block.locator("[data-price-sr]");
  await expect(sr, cutId).toHaveText(want.sr);
  await expect(sr, cutId).toHaveClass(/sr-only/);
  for (const sel of ["[data-price-wholesale]", "[data-price-retail]"]) {
    expect(await block.locator(sel).getAttribute("aria-hidden"), `${cutId} ${sel}`).toBe("true");
  }
  // The retail line is the price and its label only: no quantity range, no saving.
  expect(await block.locator("[data-price-retail]").textContent(), cutId).not.toMatch(/1\s*-\s*9|save|%|១-៩/i);
}

/**
 * Sizes, contrast and decoration of elements in a block, measured in the page. Colours are
 * normalised through a 1×1 canvas (any CSS colour format), the background is the nearest opaque
 * one behind the text, with any translucent layers in between blended over it.
 */
function measure(block: Locator, selectors: string[]) {
  return block.evaluate((el, sels) => {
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
    return sels.map((s) => {
      const node = el.querySelector(s)!;
      const style = getComputedStyle(node);
      return { size: parseFloat(style.fontSize), contrast: contrast(node), decoration: style.textDecorationLine };
    });
  }, selectors);
}

/** Card and dialog: the wholesale price visibly larger than the retail line; retail ≥ 14px; both ≥ 4.5:1; no strikethrough. */
async function expectReadable(block: Locator, what: string) {
  const [wholesale, retail] = await measure(block, ["[data-price-wholesale]", "[data-price-retail]"]);
  expect(wholesale.size, `${what}: wholesale larger than retail`).toBeGreaterThan(retail.size * 1.5);
  expect(retail.size, `${what}: retail at least 14px`).toBeGreaterThanOrEqual(14);
  expect(wholesale.contrast, `${what}: wholesale contrast`).toBeGreaterThanOrEqual(4.5);
  expect(retail.contrast, `${what}: retail contrast`).toBeGreaterThanOrEqual(4.5);
  expect(retail.decoration, `${what}: retail not struck through`).toBe("none");
  expect(wholesale.decoration, `${what}: wholesale not struck through`).toBe("none");
}

/** The page's visible text (the message payload in <script> tags is not shown). */
const visibleText = (page: Page) =>
  page.evaluate(() => {
    const body = document.body.cloneNode(true) as HTMLElement;
    body.querySelectorAll("script, style, template, noscript").forEach((el) => el.remove());
    return body.textContent ?? "";
  });

test.describe("prices: data and logic (no browser)", () => {
  test("the prices are the owner's list exactly: wholesale and retail per kg in USD; minimum order 10 kg per cut", () => {
    expect(getMinimumOrderKg()).toBe(10);
    expect(CUT_PRICING.minimumOrderKg).toBe(10);
    const fromData = Object.fromEntries(
      Object.entries(CUT_PRICING.prices).map(([id, p]) => [id, { retail: p!.retail.amount, wholesale: p!.wholesale.amount }]),
    );
    expect(fromData).toEqual(OWNER_LIST);
    for (const [id, p] of Object.entries(CUT_PRICING.prices)) {
      expect(getCutById(id), `${id} is one of our cuts`).toBeDefined();
      expect(Object.keys(p!).sort(), id).toEqual(["retail", "wholesale"]);
      for (const price of [p!.wholesale, p!.retail]) {
        expect(Object.keys(price).sort(), id).toEqual(["amount", "currency"]);
        expect(price.currency, id).toBe("USD");
      }
      expect(p!.wholesale.amount, `${id}: wholesale below retail`).toBeLessThan(p!.retail.amount);
    }
  });

  test("the owner's list is final: our cuts are exactly the 15 cuts on it, each with a price", () => {
    expect(getCuts()).toHaveLength(15);
    expect(getCuts().map((c) => c.id).sort()).toEqual(Object.keys(OWNER_LIST).sort());
    for (const cut of getCuts()) expect(CUT_PRICING.prices[cut.id], cut.id).toBeDefined();
    // "Mince" on the owner's list is our trimmings-mince, now named Mince (confirmed, no guess left).
    expect(getCutById("trimmings-mince")?.nameEn).toBe("Mince");
  });

  test("the price file has no sample status and no unconfirmed match left", () => {
    const file = readFileSync("src/lib/data/cut-prices.ts", "utf8");
    expect(file).not.toMatch(/\bsample\b|status/i);
    expect(file).not.toMatch(/TODO-VERIFY|Price on request/);
    expect(file).toMatch(/"trimmings-mince": usd\(13, 11\), \/\/ list: Mince$/m);
    expect(CUT_PRICING).not.toHaveProperty("status");
  });

  test("amounts use the currency's own format, US dollars always with cents", () => {
    expect(formatPriceAmount({ amount: 20, currency: "USD" }, "en")).toBe("$20.00");
    expect(formatPriceAmount({ amount: 12.5, currency: "USD" }, "en")).toBe("$12.50");
    expect(formatPriceAmount({ amount: 20, currency: "USD" }, "km")).toBe("20.00$");
    // KHR later: no component change, the currency field drives the format (whole riel).
    expect(formatPriceAmount({ amount: 48000, currency: "KHR" }, "km")).toBe("48,000៛");

    const usd = (amount: number) => ({ amount, currency: "USD" });
    expect(toCutPriceView({ wholesale: usd(20), retail: usd(24) }, "en")).toEqual({ wholesale: "$20.00", retail: "$24.00" });
    expect(toCutPriceView({ wholesale: usd(12.5), retail: usd(15) }, "km")).toEqual({ wholesale: "12.50$", retail: "15.00$" });
    // The price components' code (comments aside) never hard-codes a quantity.
    for (const file of ["src/components/cuts-grid/wholesale-price.tsx", "src/components/cuts-grid/buy-on-telegram.tsx", "src/components/cut-map/cut-panel.tsx", "src/lib/prices.ts", "src/lib/price-views.ts"]) {
      const code = readFileSync(file, "utf8").replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
      expect(code, file).not.toMatch(/\b(10|20)\b/);
    }
  });

  test("the retired Sample, tier and Price on request strings are gone from both message files", () => {
    for (const messages of [en, km]) {
      const keys = Object.keys(messages.beefCuts.grid.price);
      for (const gone of ["sampleTag", "sampleNote", "tierExact", "tierAbove", "lineExact", "lineAbove", "lineEntry", "srExact", "srAbove", "srEntry", "groupLabel", "onRequest"]) {
        expect(keys, gone).not.toContain(gone);
      }
    }
  });

  test("one switch for the number format: the page locale only when every price string is translated", () => {
    const allEnglish = () => "en" as const;
    const allTranslated = () => undefined;
    const onlyPerKgTranslated = (key: string) => (key.endsWith(".perKg") ? undefined : ("en" as const));
    expect(priceNumberLocale("km", allEnglish)).toBe("en");
    expect(priceNumberLocale("km", onlyPerKgTranslated)).toBe("en");
    expect(priceNumberLocale("km", allTranslated)).toBe("km");
    expect(priceNumberLocale("en", allTranslated)).toBe("en");
  });
});

test.describe("prices: cut cards", () => {
  for (const locale of LOCALES) {
    test(`${locale}: every card shows the label, then its wholesale and retail price; Buy on Telegram on every card`, async ({ page }) => {
      await page.goto(`/${locale}/business/cuts`);
      await page.locator("#all-cuts").scrollIntoViewIfNeeded();
      await expect(cards(page)).toHaveCount(15);
      await expect(page.locator("#all-cuts [data-cut-price]")).toHaveCount(15);
      await expect(page.locator("#all-cuts [data-price-wholesale]")).toHaveCount(15);
      await expect(page.locator("#all-cuts [data-price-retail]")).toHaveCount(15);
      await expect(page.locator("[data-price-on-request]")).toHaveCount(0);
      const byName = new Map(getCuts().map((c) => [c.nameEn, c.id]));
      for (const card of await cards(page).all()) {
        const name = (await card.locator("span[lang=en]").first().textContent())!;
        const id = byName.get(name)!;
        await expectPriceBlock(card, id, locale);
        // One button opens the dialog; the prices and Buy on Telegram sit outside it.
        await expect(card.getByRole("button"), name).toHaveCount(1);
        expect(await card.locator("[data-cut-price]").evaluate((el) => !!el.closest("button")), name).toBe(false);
        await expect(card.locator("[data-buy-telegram]"), name).toHaveCount(1);
        if (locale === "km") {
          // Translated text is not marked as English.
          for (const sel of ["[data-price-label]", "[data-price-sr] > span", "[data-price-wholesale]", "[data-price-retail]"]) {
            for (const lang of await card.locator(sel).evaluateAll((els) => els.map((e) => e.getAttribute("lang")))) {
              expect(lang, `${name} ${sel}`).toBeNull();
            }
          }
        }
      }
    });
  }

  test("card: the wholesale price is visibly larger than the retail line; retail at least 14px; 4.5:1; no strikethrough", async ({ page }) => {
    for (const { width, height } of [
      { width: 390, height: 844 },
      { width: 1440, height: 900 },
    ]) {
      await page.setViewportSize({ width, height });
      await page.goto("/en/business/cuts");
      for (const name of ["Tenderloin", "Topside"]) {
        const card = cards(page).filter({ hasText: name });
        await card.scrollIntoViewIfNeeded();
        await expectReadable(card.locator("[data-cut-price]"), `card ${name} ${width}px`);
      }
    }
  });

  for (const locale of LOCALES) {
    test(`${locale}: "Minimum order: 10 kg per cut" is clearly visible above the cut list, with the price terms`, async ({ page }) => {
      await page.goto(`/${locale}/business/cuts`);
      const minimum = page.locator("[data-price-note] [data-minimum-order]");
      await minimum.scrollIntoViewIfNeeded();
      await expect(minimum).toHaveText(fill(P[locale].minimumOrder, { kg: getMinimumOrderKg() }));
      await expect(minimum).toBeVisible();
      // Above the cards.
      const [note, firstCard] = [await minimum.boundingBox(), await cards(page).first().boundingBox()];
      expect(note!.y + note!.height).toBeLessThan(firstCard!.y);
      // Readable: at least 16px, kraft on charcoal (accent text) at 4.5:1 or more.
      const [m] = await measure(page.locator("[data-price-note]"), ["[data-minimum-order]"]);
      expect(m.size).toBeGreaterThanOrEqual(16);
      expect(m.contrast).toBeGreaterThanOrEqual(4.5);
      // "Prices in USD per kg. Prices may change.", once, readable.
      const terms = page.locator("[data-price-terms]");
      await expect(terms).toHaveCount(1);
      await expect(terms).toHaveText(P[locale].priceTerms);
      await expect(terms).toBeVisible();
      const [t] = await measure(page.locator("[data-price-note]"), ["[data-price-terms]"]);
      expect(t.size).toBeGreaterThanOrEqual(14);
      expect(t.contrast).toBeGreaterThanOrEqual(4.5);
      if (locale === "km") {
        expect(await minimum.getAttribute("lang")).toBeNull();
        expect(await terms.getAttribute("lang")).toBeNull();
        await expect(terms).toContainText("តម្លៃអាចប្រែប្រួល");
      }
    });
  }

  for (const locale of LOCALES) {
    test(`${locale}: no "Sample" anywhere on Our Cuts (no tag, no note, no payload strings)`, async ({ page, request }) => {
      await page.goto(`/${locale}/business/cuts`);
      await expect(page.locator("[data-sample-tag], [data-sample-note]")).toHaveCount(0);
      const text = await visibleText(page);
      expect(text).not.toMatch(/\bSample\b|Sample prices|illustration only/i);
      expect(text).not.toContain("តម្លៃគំរូ");
      // The price areas carry no Khmer "sample" word either.
      for (const area of await page.locator("[data-cut-price], [data-price-label], [data-price-note]").allTextContents()) {
        expect(area).not.toContain("គំរូ");
      }
      const html = await (await request.get(`/${locale}/business/cuts`)).text();
      for (const key of ["sampleTag", "sampleNote"]) expect(html, key).not.toContain(`\\"${key}\\"`);
    });
  }

  // Round D: ordering is Telegram-only. The larger-volumes link opens our chat with a message typed in.
  for (const locale of LOCALES) {
    test(`${locale}: the volumes link opens Telegram with a message, in a new tab`, async ({ page }) => {
      const messages = locale === "en" ? en : km;
      await page.goto(`/${locale}/business/cuts`);
      const link = page.locator("[data-price-note] [data-price-telegram]");
      await expect(link).toHaveCount(1);
      await expect(link).toHaveAttribute("href", telegramTextHref(getTelegramLink()!, P[locale].businessMessage));
      await expect(link).toHaveAttribute("target", "_blank");
      await expect(link).toHaveAttribute("rel", "noopener noreferrer");
      await expect(link).toHaveAccessibleName(`${P[locale].businessLink} ${messages.a11y.newTab}`);
      await expect(page.locator("[data-price-note] a[href*='#enquiry'], [data-price-note] a[href*='/contact']")).toHaveCount(0);
    });
  }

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
      const link = page.locator("[data-price-note] [data-price-telegram]");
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
      // The link now opens Telegram in a new tab (Round D): the click must land on the link itself.
      // It is caught before the browser follows it, so no tab opens and Telegram is never reached.
      await page.evaluate(() => {
        const w = window as unknown as { __clicked?: string | null };
        w.__clicked = null;
        document.addEventListener(
          "click",
          (e) => {
            w.__clicked = (e.target as Element).closest("[data-price-telegram]")?.getAttribute("href") ?? "elsewhere";
            e.preventDefault();
          },
          { capture: true, once: true },
        );
      });
      await link.click();
      expect(await page.evaluate(() => (window as unknown as { __clicked?: string | null }).__clicked), `round ${round}`).toBe(await link.getAttribute("href"));
    }
  });

  test("client payload: the price blocks' strings only; the price terms and volumes link stay on the server", async ({ request }) => {
    const html = await (await request.get("/en/business/cuts")).text();
    for (const key of ["label", "perKg", "retail", "srWholesale", "srRetail", "quantity", "orderMessage", "minimumOrder"]) {
      expect(html, key).toContain(`\\"${key}\\"`);
    }
    expect(html).not.toContain('\\"priceTerms\\"');
    expect(html).not.toContain('\\"businessLink\\"');
    expect(html).not.toContain('\\"businessMessage\\"');
    // The retired tier, sample and Price on request strings are gone.
    for (const key of ["tierExact", "lineExact", "srExact", "groupLabel", "sampleTag", "sampleNote", "srLabel", "moreAria", "onRequest"]) {
      expect(html, key).not.toContain(`\\"${key}\\"`);
    }
  });

  test("Khmer page: the price terms and the volumes link are Khmer", async ({ page }) => {
    await page.goto("/km/business/cuts");
    await expect(page.locator("[data-price-terms]")).toHaveText(P.km.priceTerms);
    // The visible words are Khmer; the link opens Telegram with the Khmer message (Round D).
    await expect(page.locator("[data-price-note] a span").first()).toHaveText(P.km.businessLink);
    await expect(page.locator("[data-price-note] a")).toHaveAttribute("href", telegramTextHref(getTelegramLink()!, P.km.businessMessage));
  });
});

test.describe("prices: cut-map panel (Home and Our Cuts)", () => {
  // Round D: the panel is one component on both pages. Each row: thumbnail, name, code, then the
  // wholesale price per kg (big) and the retail price per kg (small, muted), as on the cards.
  for (const { path, name } of [
    { path: "/business/cuts", name: "Our Cuts" },
    { path: "", name: "Home" },
  ]) {
    for (const locale of LOCALES) {
      test(`${name} (${locale}): every part lists exactly its cuts, each with photo, code, wholesale and retail price`, async ({ page }) => {
        await page.setViewportSize({ width: 1440, height: 900 });
        await page.goto(`/${locale}${path}`);
        await waitForMotionReady(page);
        for (const part of getCowMap().parts) {
          await chip(page, locale, part.id).click();
          await expect(page.locator("#cut-map h3")).toHaveText(PART_NAMES[locale][part.id]);
          const cuts = getCutsByPart(part.id);
          await expect(panelRows(page)).toHaveCount(cuts.length);
          expect(await panelRows(page).evaluateAll((els) => els.map((e) => e.getAttribute("data-panel-cut"))), part.id).toEqual(cuts.map((c) => c.id));
          // Shown once for the list: the label, and no "Sample" tag.
          await expect(page.locator("#cut-map [data-price-label]")).toHaveCount(1);
          await expect(page.locator("#cut-map [data-price-label]")).toHaveText(fill(P[locale].label, { kg: getMinimumOrderKg() }));
          await expect(page.locator("#cut-map [data-sample-tag]")).toHaveCount(0);
          for (const cut of cuts) {
            const row = page.locator(`#cut-map [data-panel-cut="${cut.id}"]`);
            // Photo: decorative thumbnail of this cut.
            await expect(row.locator("img"), cut.id).toHaveCount(1);
            await expect(row.locator("img"), cut.id).toHaveAttribute("alt", "");
            await expect(row.locator("img"), cut.id).toHaveAttribute("src", new RegExp(escapeRegExp(encodeURIComponent(cut.image!))));
            // Cut name in the page's language (English while a Khmer name is missing), and its code.
            const cutName = locale === "km" && cut.nameKm ? cut.nameKm : cut.nameEn;
            await expect(row.locator("[data-cut-name]"), cut.id).toHaveText(cutName);
            await expect(row.locator("[data-cut-name]"), cut.id).toHaveAttribute("lang", locale === "km" && cut.nameKm ? "km" : "en");
            await expect(row.locator("[data-cut-code]"), cut.id).toContainText(cut.code);
            // Both prices, exactly as on the card (label shown once above, not per row).
            const want = expectedPrice(cut.id, locale);
            await expect(row.locator("[data-price-wholesale]"), cut.id).toHaveText(want.wholesale);
            await expect(row.locator("[data-price-retail]"), cut.id).toHaveText(want.retail);
            await expect(row.locator("[data-price-wholesale]"), cut.id).toBeVisible();
            await expect(row.locator("[data-price-retail]"), cut.id).toBeVisible();
            await expect(row.locator("[data-price-sr]"), cut.id).toHaveText(want.sr);
            for (const sel of ["[data-price-wholesale]", "[data-price-retail]"]) {
              expect(await row.locator(sel).getAttribute("aria-hidden"), `${cut.id} ${sel}`).toBe("true");
            }
            expect(await row.locator("[data-price-retail]").textContent(), cut.id).not.toMatch(/1\s*-\s*9|save|%|១-៩/i);
            await expect(row.locator("[data-price-on-request], [data-price-label]"), cut.id).toHaveCount(0);
            // Our Cuts: the row is one button that opens the dialog. Home: no dialog, so no control.
            if (path) {
              await expect(row.getByRole("button"), cut.id).toHaveCount(1);
              await expect(row.getByRole("button"), cut.id).toHaveAttribute("aria-haspopup", "dialog");
            } else {
              await expect(row.getByRole("button"), cut.id).toHaveCount(0);
            }
            // No Buy button, input or link inside a row.
            await expect(row.locator("input, a, [data-buy-telegram]"), cut.id).toHaveCount(0);
          }
          // The retired panel buttons are gone: no proposal link, no "View all" button.
          const panel = page.locator("#cut-map [data-cut-panel]");
          await expect(panel.locator("a[href*='/contact']")).toHaveCount(0);
          await expect(panel.getByRole("button", { name: /View all|Request a proposal/ })).toHaveCount(0);
          await expect(panel.getByRole("link", { name: /Request a proposal/ })).toHaveCount(0);
          // The retired Khmer wording ("Request a proposal for … cuts", "View all … cuts").
          await expect(panel).not.toContainText(/ស្នើសុំសំណើសម្រាប់សាច់ផ្នែក|មើលសាច់ផ្នែក.*ទាំងអស់/);
        }
      });
    }

    test(`${name}: panel row prices are readable (wholesale > 1.5 × retail, retail ≥ 14px, both ≥ 4.5:1, no strikethrough)`, async ({ page }) => {
      for (const { width, height } of [
        { width: 390, height: 844 },
        { width: 1440, height: 900 },
      ]) {
        await page.setViewportSize({ width, height });
        await page.goto(`/en${path}`);
        await waitForMotionReady(page);
        await chip(page, "en", "loin").click();
        for (const id of ["striploin", "tenderloin"]) {
          const row = page.locator(`#cut-map [data-panel-cut="${id}"]`);
          await row.scrollIntoViewIfNeeded();
          await expect(row.locator("[data-price-wholesale]")).toBeVisible();
          // Let the panel's swap animation finish before reading colours.
          await expect.poll(() => row.evaluate((el) => getComputedStyle(el.closest("[data-cut-panel] > div")!).opacity)).toBe("1");
          await expectReadable(row.locator("[data-cut-price]"), `${name} ${id} ${width}px`);
        }
      }
    });
  }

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
              // Nothing spills out of a row (a name on two lines, Khmer text, both prices).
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

  test("a row opens its cut's dialog with the price block and Buy on Telegram; focus returns to the row", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/en/business/cuts#loin");
    await waitForMotionReady(page);
    const dialog = page.getByRole("dialog");
    for (const cut of getCutsByPart("loin")) {
      const row = page.locator(`#cut-map [data-panel-cut="${cut.id}"] button`);
      await row.click();
      await expect(dialog.getByRole("heading", { name: cut.nameEn })).toBeVisible();
      await expectPriceBlock(dialog, cut.id, "en");
      await expect(dialog.locator("[data-sample-tag]")).toHaveCount(0);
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

  test("keyboard order: selected chip → cut rows → Order on Telegram", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/en/business/cuts#round");
    await waitForMotionReady(page);
    // The hash selects Round after hydration: wait until the panel shows it.
    await expect(page.locator("#cut-map h3")).toHaveText("Round");
    await expect(panelRows(page)).toHaveCount(getCutsByPart("round").length);
    await page.locator("#cut-map [aria-pressed='true']").focus();
    const order: string[] = [];
    for (let i = 0; i < getCutsByPart("round").length + 1; i++) {
      await page.keyboard.press("Tab");
      order.push(
        await page.evaluate(() => {
          const el = document.activeElement as HTMLElement;
          return el.closest("[data-panel-cut]")?.getAttribute("data-panel-cut") ?? el.getAttribute("data-panel-telegram") ?? el.textContent?.trim() ?? "";
        }),
      );
    }
    expect(order).toEqual([...getCutsByPart("round").map((c) => c.id), "round"]);
  });
});

test.describe("cut-map panel: Order on Telegram", () => {
  /** The cut names of a part, in the message's language (Khmer names on Khmer pages). */
  const cutNames = (locale: Locale, part: CowPartId) => getCutsByPart(part).map((c) => (locale === "km" && c.nameKm ? c.nameKm : c.nameEn));
  /**
   * The panel's message for a part, from the translations and the data (as the panel builds it).
   * `list`: the cut names joined as the page joins them (in the browser test: the browser's own Intl.ListFormat).
   */
  const panelMessage = (locale: Locale, part: CowPartId, list = new Intl.ListFormat(locale, { type: "conjunction" }).format(cutNames(locale, part))) =>
    fill(P[locale].panelOrderMessage, { part: PART_NAMES[locale][part], cuts: list, kg: getMinimumOrderKg() });

  test("the English message reads exactly as the owner asked", () => {
    expect(panelMessage("en", "loin")).toBe("Hello Best Beef, I'd like to order Loin cuts: Striploin and Tenderloin. 10 kg or more per cut.");
    expect(panelMessage("en", "round")).toBe("Hello Best Beef, I'd like to order Round cuts: Topside, Outside / silverside, and Eye round. 10 kg or more per cut.");
  });

  for (const { path, name } of [
    { path: "/business/cuts", name: "Our Cuts" },
    { path: "", name: "Home" },
  ]) {
    for (const locale of LOCALES) {
      test(`${name} (${locale}): the link opens our Telegram chat in a new tab with the part's order typed in`, async ({ page }) => {
        await page.setViewportSize({ width: 1440, height: 900 });
        await page.goto(`/${locale}${path}`);
        await waitForMotionReady(page);
        const telegram = getTelegramLink()!;
        expect(telegram).toBe("https://t.me/Sao_Socheata_Official");
        for (const part of ["loin", "round", "rib"] as const) {
          await chip(page, locale, part).click();
          await expect(page.locator("#cut-map h3")).toHaveText(PART_NAMES[locale][part]);
          const list = await page.evaluate(([l, names]) => new Intl.ListFormat(l, { type: "conjunction" }).format(names), [locale, cutNames(locale, part)] as const);
          const want = panelMessage(locale, part, list);
          const link = page.locator("#cut-map [data-panel-telegram]");
          await expect(link).toHaveCount(1);
          await expect(link).toHaveAttribute("data-panel-telegram", part);
          await expect(link).toHaveAttribute("href", telegramTextHref(telegram, want));
          // Percent-encoded: spaces as %20, no raw spaces or "+".
          const href = (await link.getAttribute("href"))!;
          expect(href.startsWith(`${telegram}?text=`), part).toBe(true);
          expect(href, part).not.toMatch(/[ +]/);
          expect(decodeURIComponent(href.split("?text=")[1]), part).toBe(want);
          await expect(link).toHaveAttribute("target", "_blank");
          await expect(link).toHaveAttribute("rel", "noopener noreferrer");
          // Visible words, then (screen readers) which part and the new tab.
          const T = locale === "en" ? en : km;
          await expect(link).toHaveAccessibleName(
            `${T.beefCuts.grid.price.panelOrder} ${fill(T.beefCuts.grid.price.panelOrderFor, { part: PART_NAMES[locale][part] })} ${T.a11y.newTab}`,
          );
          const box = (await link.boundingBox())!;
          expect(box.height).toBeGreaterThanOrEqual(44);
        }
        if (locale === "en") {
          expect(decodeURIComponent((await page.locator("#cut-map [data-panel-telegram]").getAttribute("href"))!.split("?text=")[1])).toBe(
            "Hello Best Beef, I'd like to order Rib cuts: Ribeye (cube roll). 10 kg or more per cut.",
          );
        }
      });
    }
  }
});

test.describe("prices: cut dialog", () => {
  for (const locale of LOCALES) {
    test(`${locale}: the dialog shows the label, the wholesale and retail price, the minimum order and Buy on Telegram first`, async ({ page }) => {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(`/${locale}/business/cuts`);
      const card = cards(page).filter({ hasText: "Ribeye" }).getByRole("button");
      await card.scrollIntoViewIfNeeded();
      await card.click();
      const dialog = page.getByRole("dialog");
      await expect(dialog).toBeVisible();
      await expectPriceBlock(dialog, "ribeye", locale);
      await expect(dialog.locator("[data-sample-tag]")).toHaveCount(0);
      const minimum = dialog.locator("[data-minimum-order]");
      await expect(minimum).toHaveText(fill(P[locale].minimumOrder, { kg: getMinimumOrderKg() }));
      await expect(minimum).toBeVisible();
      // The action row (Round D): Buy on Telegram (filled), then Show on the cow. No proposal link.
      const actions = dialog.locator("a, button");
      const names = await actions.evaluateAll((els) => els.map((e) => e.getAttribute("data-buy-telegram") ?? e.textContent?.trim()));
      expect(names.slice(-2)).toEqual(["ribeye", locale === "en" ? "Show on the cow" : km.beefCuts.detail.showOnCow]);
      await expect(dialog.locator("[data-buy-telegram]")).toHaveAttribute("data-variant", "default");
      await expect(dialog.getByText(/Request a proposal|ស្នើសុំសំណើ/)).toHaveCount(0);
      await expect(dialog.locator("a[href*='/contact']")).toHaveCount(0);
      expect(en.beefCuts.detail.requestQuote).toBeUndefined();
      expect(km.beefCuts.detail.requestQuote).toBeUndefined();
    });

    test(`${locale}: Mince (the cut not on the map) shows its wholesale and retail price in its dialog, with the minimum order and Buy on Telegram`, async ({ page }) => {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(`/${locale}/business/cuts`);
      const card = cards(page).filter({ has: page.locator("span[lang=en]", { hasText: /^Mince$/ }) }).getByRole("button");
      await card.scrollIntoViewIfNeeded();
      await card.click();
      const dialog = page.getByRole("dialog");
      await expect(dialog).toBeVisible();
      await expectPriceBlock(dialog, "trimmings-mince", locale);
      await expect(dialog.locator("[data-minimum-order]")).toHaveText(fill(P[locale].minimumOrder, { kg: getMinimumOrderKg() }));
      await expect(dialog.locator('[data-buy-telegram="trimmings-mince"]')).toHaveCount(1);
    });
  }

  test("dialog: the wholesale price is visibly larger than the retail line; retail at least 14px; 4.5:1; no strikethrough", async ({ page }) => {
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

test.describe("prices: layout", () => {
  for (const locale of LOCALES) {
    test(`360px (${locale}): no sideways scroll; every price block fits its card or row`, async ({ page }) => {
      await page.setViewportSize({ width: 360, height: 800 });
      // Every price block on the page fits its card or panel row.
      const fits = () =>
        page.locator("[data-cut-price]").evaluateAll((els) =>
          els.flatMap((el) => {
            const box = (el.closest("li") ?? el.closest("[role=dialog]"))!.getBoundingClientRect();
            const r = el.getBoundingClientRect();
            const inside = r.left >= box.left - 0.5 && r.right <= box.right + 0.5;
            const spill = [...el.querySelectorAll<HTMLElement>(".price-main, .price-retail")].some((s) => s.scrollWidth > s.clientWidth + 0.5);
            return inside && !spill && el.scrollWidth <= el.clientWidth ? [] : [el.textContent];
          }),
        );
      // No part selected: all 15 cards.
      await page.goto(`/${locale}/business/cuts`);
      await waitForMotionReady(page);
      await page.locator("#all-cuts").scrollIntoViewIfNeeded();
      await expect(page.locator("#all-cuts [data-cut-price]")).toHaveCount(15);
      expect(await fits()).toEqual([]);
      // Touch targets: every Buy button at least 44px tall (measured before any filtering, while no
      // card is mid-animation).
      const small = await page.locator("#all-cuts [data-buy-telegram]").evaluateAll((els) =>
        els.filter((e) => e.getBoundingClientRect().height < 44).map((e) => e.textContent),
      );
      expect(small).toEqual([]);
      // Round selected (its three rows are the panel's tallest list): panel rows and its cards.
      await page.evaluate(() => {
        history.replaceState(null, "", "#round");
        window.dispatchEvent(new HashChangeEvent("hashchange"));
      });
      await expect(panelRows(page)).toHaveCount(getCutsByPart("round").length);
      await expect(page.locator("#cut-map [data-cut-price]")).toHaveCount(getCutsByPart("round").length);
      expect(await fits()).toEqual([]);
      await page.evaluate(() => {
        history.replaceState(null, "", location.pathname);
        window.dispatchEvent(new HashChangeEvent("hashchange"));
      });
      await expect(page.locator("#all-cuts [data-cut-price]")).toHaveCount(15);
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
      // A card of the selected part (the map filters the grid to Chuck).
      const card = cards(page).filter({ hasText: "Oyster blade" }).getByRole("button");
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

test.describe("prices: nowhere else", () => {
  const PRICE_MARKERS =
    "[data-cut-price], [data-price-label], [data-price-note], [data-price-terms], [data-price-wholesale], [data-price-retail], [data-price-on-request], [data-sample-note], [data-sample-tag], [data-tier-line], [data-buy-telegram], [data-panel-telegram]";
  /** The page's visible text, leaving out the elements matched by `skip`. */
  const visibleTextWithout = (page: Page, skip: string | null) =>
    page.evaluate((sel) => {
      const body = document.body.cloneNode(true) as HTMLElement;
      body.querySelectorAll("script, style, template, noscript").forEach((el) => el.remove());
      if (sel) body.querySelectorAll(sel).forEach((el) => el.remove());
      return body.textContent ?? "";
    }, skip);
  const expectNoPriceText = (text: string) => {
    expect(text).not.toMatch(/Retail price|Price on request|Sample prices|\$\s?\d|\d\s?\$|\bUSD\b|៛|\/\s?kg\b|\/\s?គីឡូ/);
    expect(text).not.toContain(P.km.retail.split("{")[0].trim());
    expect(text).not.toContain("សូមសាកសួរតម្លៃ"); // the retired Khmer "Price on request"
  };

  for (const locale of LOCALES) {
    for (const path of ["/business", "/business/knowledge", "/about", "/contact", "/no-such-page"]) {
      test(`/${locale}${path} shows no prices`, async ({ page }) => {
        await page.goto(`/${locale}${path}`);
        await expect(page.locator(PRICE_MARKERS)).toHaveCount(0);
        expectNoPriceText(await visibleText(page));
      });
    }

    test(`/${locale} (home) shows prices only inside the cow-map panel`, async ({ page }) => {
      await page.goto(`/${locale}`);
      await waitForMotionReady(page);
      const panel = page.locator("#cut-map [data-cut-panel]");
      // Positive control: the panel does show them (Rib is preselected on Home).
      await expect(panel.locator("[data-price-wholesale]")).toHaveCount(getCutsByPart("rib").length);
      await expect(panel.locator("[data-panel-telegram]")).toHaveCount(1);
      // Every price marker on the page is inside the panel; the card-only ones are nowhere.
      const outside = await page.locator(PRICE_MARKERS).evaluateAll((els) => els.filter((e) => !e.closest("#cut-map [data-cut-panel]")).length);
      expect(outside).toBe(0);
      await expect(page.locator("[data-buy-telegram], [data-price-note], [data-price-terms], [data-sample-tag], [data-sample-note]")).toHaveCount(0);
      expectNoPriceText(await visibleTextWithout(page, "#cut-map [data-cut-panel]"));
    });
  }

  test("the price strings reach the browser only where prices are shown", async ({ request }) => {
    // ("quantity" and "retail" are left out: the order forms use those names too, for a field and a
    // business type. srRetail stands for the retail strings.)
    const panelKeys = ["perKg", "srWholesale", "srRetail", "panelOrder", "panelOrderFor", "panelOrderMessage"];
    const cardKeys = ["orderMessage", "buyFor"];
    for (const locale of LOCALES) {
      for (const path of ["/about", "/business", "/business/knowledge", "/contact"]) {
        const html = await (await request.get(`/${locale}${path}`)).text();
        expect(html, `${locale}${path}: label`).not.toContain(`\\"label\\":\\"${P[locale].label}\\"`);
        expect(html, `${locale}${path}: retail`).not.toContain(P[locale].retail);
        for (const key of [...panelKeys, ...cardKeys]) expect(html, `${locale}${path}: ${key}`).not.toContain(`\\"${key}\\"`);
      }
      // Home: the panel's strings only, never the cards' and dialog's.
      const home = await (await request.get(`/${locale}`)).text();
      for (const key of panelKeys) expect(home, `${locale} home: ${key}`).toContain(`\\"${key}\\"`);
      for (const key of cardKeys) expect(home, `${locale} home: ${key}`).not.toContain(`\\"${key}\\"`);
      // Our Cuts carries all of them.
      const cuts = await (await request.get(`/${locale}/business/cuts`)).text();
      for (const key of [...panelKeys, ...cardKeys]) expect(cuts, `${locale}: ${key}`).toContain(`\\"${key}\\"`);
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
