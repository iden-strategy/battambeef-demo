import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { getCowMap, getCuts, getCutsByPart, type CowPartId } from "@/lib/data";
import { escapeRegExp, FONT_SWAP_BUDGET, readLayoutShifts, waitForMotionReady, watchLayoutShifts } from "./helpers";

// Round D, session 1: on Our Cuts the cow map is the only filter of "The full collection". No part
// selected (the default): all 15 cards and a prompt in the map panel. A part selected (steer,
// badges or the map's 1-10 chips, or a #part link): only that part's cuts, the count says so, and
// "Show all cuts" clears the selection. The Cow part / Cooking method / Tier chip rows are gone.

const en = JSON.parse(readFileSync("messages/en.json", "utf8"));
const km = JSON.parse(readFileSync("messages/km.json", "utf8"));
const LOCALES = ["en", "km"] as const;
type Locale = (typeof LOCALES)[number];
const M = { en, km } as const;
const MAP = getCowMap();
const TOTAL = getCuts().length;

const cards = (page: Page) => page.locator("#all-cuts ul.grid > li");
const cardIds = (page: Page) => cards(page).locator("[data-buy-telegram]").evaluateAll((els) => els.map((e) => e.getAttribute("data-buy-telegram")));
const count = (page: Page) => page.locator("#all-cuts [data-cut-count]");
const showAll = (page: Page) => page.locator("#all-cuts [data-show-all]");
const selectedChip = (page: Page) => page.locator("#cut-map [aria-pressed='true']");
const chip = (page: Page, locale: Locale, part: CowPartId) =>
  page.locator("#cut-map [aria-pressed]").filter({ hasText: new RegExp(`^\\d+\\s*${escapeRegExp(M[locale].cutMap.parts[part])}$`) });
const fill = (template: string, values: Record<string, string | number>) => template.replace(/\{(\w+)\}/g, (_, k: string) => String(values[k]));
/** The count line: "Showing 2 of 15 cuts · Loin" (the part only while one is selected). */
const countText = (locale: Locale, shown: number, part?: CowPartId) =>
  fill(M[locale].beefCuts.grid.count, { shown, total: TOTAL }) + (part ? ` · ${M[locale].cutMap.parts[part]}` : "");
const ALL_IDS = getCuts().map((c) => c.id);

test.describe("Our Cuts: the cow map is the only filter", () => {
  for (const locale of LOCALES) {
    test(`${locale}: no filter chip rows above the cut list`, async ({ page }) => {
      await page.goto(`/${locale}/business/cuts`);
      await waitForMotionReady(page);
      const grid = page.locator("#all-cuts");
      await expect(grid.locator("[aria-pressed]")).toHaveCount(0);
      await expect(grid.getByRole("group")).toHaveCount(0);
      for (const name of ["Filter the cuts", "Cow part", "Cooking method", "Tier"]) {
        await expect(page.getByRole("group", { name, exact: true }), name).toHaveCount(0);
      }
      // The retired strings are gone from both message files.
      for (const key of ["filtersLabel", "byPart", "byMethod", "byTier", "all", "empty", "clear"]) {
        expect(M[locale].beefCuts.grid, key).not.toHaveProperty(key);
      }
      // The cards themselves are unchanged: method tags, price block and Buy on Telegram on each.
      await expect(cards(page)).toHaveCount(TOTAL);
      await expect(grid.locator("[data-cut-price]")).toHaveCount(TOTAL);
      await expect(grid.locator("[data-buy-telegram]")).toHaveCount(TOTAL);
    });

    test(`${locale}: by default no part is selected, all ${TOTAL} cuts show and the panel asks to choose a part`, async ({ page }) => {
      await page.goto(`/${locale}/business/cuts`);
      await waitForMotionReady(page);
      await expect(cards(page)).toHaveCount(TOTAL);
      expect(await cardIds(page)).toEqual(ALL_IDS);
      await expect(count(page)).toHaveText(countText(locale, TOTAL));
      await expect(count(page)).toHaveAttribute("role", "status");
      await expect(showAll(page)).toHaveCount(0);
      await expect(selectedChip(page)).toHaveCount(0);
      const prompt = page.locator("#cut-map [data-panel-prompt]");
      await expect(prompt).toBeVisible();
      await expect(prompt).toContainText(M[locale].cutMap.selectPrompt);
      // No rows, no prices and no order button in the panel yet.
      await expect(page.locator("#cut-map [data-panel-cut], #cut-map [data-cut-price], #cut-map [data-panel-telegram]")).toHaveCount(0);
      expect(new URL(page.url()).hash).toBe("");
    });
  }

  test("each part's chip shows exactly its cuts, with the right count", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/en/business/cuts");
    await waitForMotionReady(page);
    for (const part of MAP.parts) {
      await chip(page, "en", part.id).click();
      const want = getCutsByPart(part.id).map((c) => c.id);
      await expect(cards(page)).toHaveCount(want.length);
      expect(await cardIds(page), part.id).toEqual(want);
      await expect(count(page)).toHaveText(countText("en", want.length, part.id));
      await expect(page).toHaveURL(new RegExp(`#${part.id}$`));
      await expect(showAll(page)).toBeVisible();
    }
  });

  test("km: the count names the part in Khmer", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/km/business/cuts");
    await waitForMotionReady(page);
    for (const part of ["round", "brisket"] as const) {
      await chip(page, "km", part).click();
      await expect(count(page)).toHaveText(countText("km", getCutsByPart(part).length, part));
      expect(await cardIds(page)).toEqual(getCutsByPart(part).map((c) => c.id));
    }
    await expect(showAll(page)).toHaveText(km.beefCuts.grid.showAll);
  });

  test("selecting on the steer and by keyboard filters too", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/en/business/cuts");
    await waitForMotionReady(page);
    // A badge on the steer (the overlay is mouse/touch only).
    const svg = page.locator("#cut-map svg");
    await svg.evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" }));
    const box = (await svg.boundingBox())!;
    const s = box.width / MAP.image.width;
    const badge = MAP.parts.find((p) => p.id === "round")!.badge;
    await page.mouse.click(box.x + badge.x * s, box.y + badge.y * s);
    await expect(selectedChip(page)).toContainText("Round");
    expect(await cardIds(page)).toEqual(getCutsByPart("round").map((c) => c.id));
    // Keyboard on the chip row: arrow to Chuck, Enter.
    await selectedChip(page).focus();
    await page.keyboard.press("Home");
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("Enter");
    await expect(selectedChip(page)).toContainText("Chuck");
    await expect(count(page)).toHaveText(countText("en", getCutsByPart("chuck").length, "chuck"));
    expect(await cardIds(page)).toEqual(getCutsByPart("chuck").map((c) => c.id));
  });

  test("'Show all cuts' is a real button, at least 44px tall; it shows every cut again and clears the selection", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/en/business/cuts#loin");
    await waitForMotionReady(page);
    await expect(cards(page)).toHaveCount(2);
    const button = page.getByRole("button", { name: "Show all cuts" });
    await expect(button).toHaveCount(1);
    expect(await button.evaluate((el) => el.tagName)).toBe("BUTTON");
    await expect(button).toHaveAttribute("type", "button");
    await button.scrollIntoViewIfNeeded();
    expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    // Next to the count, on the same line at 390px.
    const [b, c] = [(await button.boundingBox())!, (await count(page).boundingBox())!];
    expect(Math.abs(b.y + b.height / 2 - (c.y + c.height / 2))).toBeLessThan(12);

    await button.click();
    await expect(cards(page)).toHaveCount(TOTAL);
    expect(await cardIds(page)).toEqual(ALL_IDS);
    await expect(count(page)).toHaveText(countText("en", TOTAL));
    await expect(button).toHaveCount(0);
    await expect(page.locator("#all-cuts-heading")).toBeFocused();
    expect(new URL(page.url()).hash).toBe("");
    await expect(selectedChip(page)).toHaveCount(0);
    await expect(page.locator("#cut-map [data-panel-prompt]")).toBeVisible();
    // The language switch follows the address bar: no hash any more (the header's switch shows from desktop widths).
    await page.setViewportSize({ width: 1440, height: 900 });
    await expect(page.getByRole("link", { name: "ភាសាខ្មែរ" }).first()).toHaveAttribute("href", "/km/business/cuts");
  });

  for (const hash of ["#%3Cscript%3E", "#__proto__", "#constructor", "#" + "a".repeat(5000)]) {
    const label = hash.length > 30 ? "a 5,000-character hash" : hash;
    test("hostile hash " + label + ": nothing selected, all cuts show, no console errors, no layout shift", async ({ page }) => {
      const errors: string[] = [];
      page.on("console", (msg) => {
        if (msg.type() === "error") errors.push(msg.text());
      });
      page.on("pageerror", (e) => errors.push(String(e)));
      await page.addInitScript(watchLayoutShifts);
      await page.goto("/en/business/cuts" + hash, { waitUntil: "load" });
      await waitForMotionReady(page);
      await expect(cards(page)).toHaveCount(TOTAL);
      expect(await cardIds(page)).toEqual(ALL_IDS);
      await expect(selectedChip(page)).toHaveCount(0);
      await expect(showAll(page)).toHaveCount(0);
      await expect(count(page)).toHaveText(countText("en", TOTAL));
      await page.waitForTimeout(500);
      const { cls, shifts } = await readLayoutShifts(page);
      expect(cls, shifts.join("\n")).toBe(0);
      expect(errors).toEqual([]);
    });
  }

  test("deep links: #part preselects and filters; #all-cuts and an unknown or empty part show everything", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/en/business/cuts#loin");
    await waitForMotionReady(page);
    await expect(selectedChip(page)).toContainText("Loin");
    await expect(page.locator("#cut-map h3")).toHaveText("Loin");
    expect(await cardIds(page)).toEqual(["striploin", "tenderloin"]);
    await expect(count(page)).toHaveText(countText("en", 2, "loin"));

    await page.goto("/km/business/cuts#round");
    await waitForMotionReady(page);
    expect(await cardIds(page)).toEqual(getCutsByPart("round").map((c) => c.id));

    for (const hash of ["#all-cuts", "#fore-shank", "#nope"]) {
      await page.goto(`/en/business/cuts${hash}`);
      await waitForMotionReady(page);
      await expect(cards(page), hash).toHaveCount(TOTAL);
      await expect(selectedChip(page), hash).toHaveCount(0);
      await expect(showAll(page), hash).toHaveCount(0);
    }
  });

  test("no ?method= or ?tier= filtering is left: the query string changes nothing", async ({ page }) => {
    await page.goto("/en/business/cuts?method=roast&tier=premium&part=loin");
    await waitForMotionReady(page);
    await expect(cards(page)).toHaveCount(TOTAL);
    await expect(selectedChip(page)).toHaveCount(0);
  });
});

test.describe("Our Cuts map filter: layout", () => {
  for (const locale of LOCALES) {
    test(`360px (${locale}): no sideways scroll with no part, a part, after reset; Home too`, async ({ page }) => {
      await page.setViewportSize({ width: 360, height: 800 });
      const over = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      await page.goto(`/${locale}/business/cuts`);
      await waitForMotionReady(page);
      expect(await over()).toBeLessThanOrEqual(0);
      for (const part of ["round", "hind-shank", "chuck"] as const) {
        await chip(page, locale, part).click();
        await expect(cards(page)).toHaveCount(getCutsByPart(part).length);
        expect(await over(), part).toBeLessThanOrEqual(0);
        // The count and the reset fit the width (wrap, never spill).
        const spill = await page.locator("#all-cuts [data-cut-count]").evaluate((el) => el.parentElement!.scrollWidth > el.parentElement!.clientWidth);
        expect(spill, part).toBe(false);
      }
      await showAll(page).click();
      await expect(cards(page)).toHaveCount(TOTAL);
      expect(await over()).toBeLessThanOrEqual(0);

      await page.goto(`/${locale}`);
      await waitForMotionReady(page);
      for (const part of ["rib", "round"] as const) {
        await chip(page, locale, part).click();
        await expect(page.locator("#cut-map [data-panel-cut]")).toHaveCount(getCutsByPart(part).length);
        expect(await over(), `home ${part}`).toBeLessThanOrEqual(0);
      }
    });

    for (const width of [390, 1440]) {
      test(`${locale} ${width}px: the prompt panel is exactly as tall as a part's panel`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await page.goto(`/${locale}/business/cuts`);
        await waitForMotionReady(page);
        const panel = page.locator("#cut-map [data-cut-panel]");
        await expect(panel.locator("[data-panel-prompt]")).toBeVisible();
        const prompt = (await panel.boundingBox())!.height;
        for (const part of ["round", "rib"] as const) {
          await chip(page, locale, part).click();
          await expect(page.locator("#cut-map [data-panel-cut]")).toHaveCount(getCutsByPart(part).length);
          expect(Math.abs((await panel.boundingBox())!.height - prompt), part).toBeLessThan(0.5);
        }
      });
    }
  }

  for (const { width, height } of [
    { width: 390, height: 844 },
    { width: 1440, height: 900 },
  ]) {
    test(`${width}px: CLS 0 while the map filters the grid, the reset, and scrolling through the result`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await page.addInitScript(watchLayoutShifts);
      await page.goto("/en/business/cuts", { waitUntil: "load" });
      await waitForMotionReady(page);
      await page.locator("#cut-map [aria-pressed]").first().scrollIntoViewIfNeeded();
      for (const part of ["round", "rib", "loin", "chuck"] as const) {
        await chip(page, "en", part).click();
        await expect(cards(page)).toHaveCount(getCutsByPart(part).length);
        await page.waitForTimeout(600); // the panel swap and the card reflow have settled
      }
      // Down to the (filtered) grid, then the reset, then through the whole list.
      await page.locator("#all-cuts-heading").scrollIntoViewIfNeeded();
      await page.waitForTimeout(300);
      await showAll(page).click();
      await expect(cards(page)).toHaveCount(TOTAL);
      await page.waitForTimeout(600);
      const end = await page.locator("#all-cuts").evaluate((el) => el.getBoundingClientRect().bottom + window.scrollY);
      const from = await page.evaluate(() => window.scrollY);
      for (let y = from; y < end; y += height * 0.8) {
        await page.evaluate((top) => window.scrollTo({ top, behavior: "instant" }), y);
        await page.waitForTimeout(100);
      }
      await page.waitForTimeout(500);
      const { cls, fontSwap, shifts } = await readLayoutShifts(page);
      expect(cls, shifts.join("\n")).toBe(0);
      expect(fontSwap, shifts.join("\n")).toBeLessThanOrEqual(FONT_SWAP_BUDGET);
    });

    test(`${width}px: CLS 0 when a #part link loads (the map preselects, the grid filters)`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await page.addInitScript(watchLayoutShifts);
      await page.goto("/en/business/cuts#round", { waitUntil: "load" });
      await waitForMotionReady(page);
      await expect(cards(page)).toHaveCount(getCutsByPart("round").length);
      await page.waitForTimeout(800);
      const { cls, fontSwap, shifts } = await readLayoutShifts(page);
      expect(cls, shifts.join("\n")).toBe(0);
      expect(fontSwap, shifts.join("\n")).toBeLessThanOrEqual(FONT_SWAP_BUDGET);
    });
  }
});
