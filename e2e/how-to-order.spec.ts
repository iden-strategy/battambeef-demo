import { existsSync, readdirSync, readFileSync } from "node:fs";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { getMinimumOrderKg, getOrderSteps } from "@/lib/data";
import { effectiveLang, escapeRegExp, FONT_SWAP_BUDGET, nextFrames, readLayoutShifts, waitForSettledPage, watchLayoutShifts } from "./helpers";

// "How to order" (Round C session 2), on Home and About (#how-to-order): four illustrated steps
// (AI photos in public/images/steps/, made by kit/scripts/convert-steps.mjs) and "Order on
// Telegram". It replaced the Farm to Table journey, whose text, photos and GSAP code are gone. The
// 72-hour dial stays on About (#chill), before How to order; its tests moved here from the
// retired farm-to-table.spec.ts, with the "no live-cow photo" check.

const MESSAGES = {
  en: JSON.parse(readFileSync("messages/en.json", "utf8")),
  km: JSON.parse(readFileSync("messages/km.json", "utf8")),
};
const STEP_IDS = ["order", "payment", "packing", "delivery"] as const;
const ALT_PREFIX = { en: "Illustration: ", km: "រូបភាពឧទាហរណ៍៖ " };
const TELEGRAM = "https://t.me/Sao_Socheata_Official";
const PAGES = ["", "/about"] as const;

// Retired Farm to Table / journey wording (whole elements, exact): none may be left on Home or About.
const OLD_TEXT = {
  en: [
    "From farm to table",
    "From Cambodia to your table.",
    "Follow the journey",
    "Follow the full journey",
    "The journey",
    "Raised in Cambodia",
    "Slaughter and processing",
    "Cut and packed",
    "Our aims",
    "What we're working toward.",
    "Ready for restaurants",
  ],
  km: ["ពីកសិដ្ឋានដល់តុអាហារ", "ពីកម្ពុជា មកដល់តុអាហាររបស់អ្នក។", "តាមដានដំណើរទាំងមូល", "ដំណើររបស់សាច់គោ", "គោលដៅរបស់យើង"],
};

const section = (page: Page) => page.locator("#how-to-order");
const steps = (page: Page) => section(page).locator("ol > li");

async function scrollToY(page: Page, y: number, settle: number) {
  await page.evaluate((top) => window.scrollTo({ top, behavior: "instant" }), y);
  await page.waitForTimeout(settle);
}

async function noSidewaysScroll(page: Page) {
  return page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
}

/** Brings each step photo into view in turn, so the lazy images load and their reveals run. */
async function scrollThroughSteps(page: Page) {
  for (let i = 0; i < 4; i++) {
    await steps(page).nth(i).locator("img").scrollIntoViewIfNeeded();
    await nextFrames(page);
  }
}

/** The photo has arrived and is drawn in a 3:2 box, lazy, sharp enough for its box (as in dishes.spec). */
async function expectLoaded3by2(img: Locator) {
  await expect
    .poll(() => img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0), { message: "image loaded" })
    .toBe(true);
  const m = await img.evaluate((el: HTMLImageElement) => ({
    w: el.clientWidth,
    h: el.clientHeight,
    natural: Number(new URL(el.currentSrc).searchParams.get("w")),
    dpr: window.devicePixelRatio,
    viewport: window.innerWidth,
    loading: el.getAttribute("loading"),
    priority: el.getAttribute("fetchpriority"),
  }));
  expect(m.w / m.h).toBeCloseTo(1.5, 1);
  expect(m.natural, "the file is at least as wide as its box").toBeGreaterThanOrEqual(m.w);
  if (m.viewport >= 1440) expect(m.natural, "the file is not much wider than its box needs").toBeLessThan(m.w * m.dpr * 1.6);
  if (m.viewport <= 360) expect(m.natural, "a phone gets a small file, not the 1536px original").toBeLessThan(1000);
  expect(m.loading, "lazy, never the LCP").toBe("lazy");
  expect(m.priority).not.toBe("high");
}

test.describe("how to order: content", () => {
  for (const locale of ["en", "km"] as const) {
    for (const path of PAGES) {
      test(`/${locale}${path}: 4 steps in order with their words, "Illustration:" alt text, Order on Telegram; no Farm to Table left`, async ({ page }) => {
        const m = MESSAGES[locale].howToOrder;
        const requested: string[] = [];
        page.on("request", (r) => requested.push(r.url()));
        await page.goto(`/${locale}${path}`);

        await expect(section(page)).toHaveCount(1);
        await expect(section(page)).toHaveAttribute("data-surface", "dark");
        const heading = section(page).getByRole("heading", { level: 2, name: m.title });
        await expect(heading).toHaveCount(1);
        if (locale === "km") expect(await effectiveLang(heading)).toBe("km");

        await expect(steps(page)).toHaveCount(4);
        expect(await steps(page).evaluateAll((els) => els.map((e) => e.getAttribute("data-step")))).toEqual([...STEP_IDS]);
        for (const [i, id] of STEP_IDS.entries()) {
          const li = steps(page).nth(i);
          const step = m.steps[id];
          const title = li.getByRole("heading", { level: 3 });
          await expect(title).toHaveText(`${m.stepSr.replace("{n}", String(i + 1))} ${step.title}`);
          await expect(li.locator("p")).toHaveText(step.body.replace("{kg}", String(getMinimumOrderKg())));
          if (locale === "km") expect(await effectiveLang(li.locator("p"))).toBe("km");
          const img = li.locator("img");
          await expect(img).toHaveAttribute("alt", step.imageAlt);
          expect(step.imageAlt.startsWith(ALT_PREFIX[locale]), step.imageAlt).toBe(true);
          await expect(img).toHaveAttribute("src", new RegExp(`%2Fimages%2Fsteps%2F${id}\\.webp`));
        }

        const cta = section(page).getByRole("link", { name: new RegExp(`^${escapeRegExp(m.cta)}`) });
        await expect(cta).toHaveCount(1);
        await expect(cta).toHaveAttribute("href", `${TELEGRAM}?text=${encodeURIComponent(m.ctaMessage)}`);
        await expect(cta).toHaveAttribute("target", "_blank");
        await expect(cta).toHaveAttribute("rel", "noopener noreferrer");

        // Nothing of Farm to Table is left: no anchors, no journey markup, no text, no journey photos.
        await expect(page.locator("#farm-to-table, #journey, #result-heading, [data-journey], .journey-bar")).toHaveCount(0);
        for (const old of OLD_TEXT[locale]) await expect(page.getByText(old, { exact: true }), old).toHaveCount(0);
        for (let y = 0; y < 12000; y += 1200) await scrollToY(page, y, 50);
        await page.waitForLoadState("networkidle");
        const srcs = await page.locator("img").evaluateAll((els) => els.map((e) => (e as HTMLImageElement).currentSrc || e.getAttribute("src") || ""));
        expect([...srcs, ...requested].filter((u) => /\/images\/journey\//.test(decodeURIComponent(u)))).toEqual([]);
      });
    }
  }

  test("files: public/images/steps holds exactly the 4 step photos, each one used; the journey photos and strings are gone", () => {
    const files = readdirSync("public/images/steps").sort();
    expect(files).toEqual(["delivery.webp", "order.webp", "packing.webp", "payment.webp"]);
    const used = getOrderSteps().map((s) => s.image.src);
    for (const f of files) expect(used, f).toContain(`/images/steps/${f}`);
    expect(getOrderSteps().map((s) => s.id)).toEqual([...STEP_IDS]);
    expect(existsSync("public/images/journey"), "the journey photos are deleted").toBe(false);
    expect(existsSync("src/components/farm-to-table")).toBe(false);
    expect(existsSync("src/lib/data/journey.ts")).toBe(false);
    for (const m of Object.values(MESSAGES)) {
      expect(m.farmToTable).toBeUndefined();
      expect(m.home.farm).toBeUndefined();
    }
    const pkg = JSON.parse(readFileSync("package.json", "utf8"));
    expect(Object.keys(pkg.dependencies)).not.toContain("gsap");
    expect(Object.keys(pkg.dependencies)).not.toContain("@gsap/react");
  });
});

test.describe("how to order: layout and photos", () => {
  for (const width of [360, 1440]) {
    for (const path of PAGES) {
      test(`${width}px /en${path}: photos load 3:2, lazy, sharp enough; no layout shift; no sideways scroll`, async ({ page }) => {
        await page.addInitScript(watchLayoutShifts);
        await page.setViewportSize({ width, height: width === 360 ? 740 : 900 });
        await page.goto(`/en${path}`);
        await waitForSettledPage(page);
        await scrollThroughSteps(page);
        for (let i = 0; i < 4; i++) await expectLoaded3by2(steps(page).nth(i).locator("img"));
        // The CTA sits below the cards, inside the section.
        const cta = await section(page).getByRole("link", { name: /^Order on Telegram/ }).boundingBox();
        const last = await steps(page).nth(3).boundingBox();
        expect(cta!.y).toBeGreaterThan(last!.y + last!.height);
        const { cls, fontSwap, shifts } = await readLayoutShifts(page);
        expect(cls, shifts.join("\n")).toBe(0);
        expect(fontSwap, shifts.join("\n")).toBeLessThanOrEqual(FONT_SWAP_BUDGET);
        expect(await noSidewaysScroll(page)).toBeLessThanOrEqual(0);
      });
    }
  }

  for (const [width, columns] of [[360, 1], [768, 2], [1024, 2], [1440, 4]] as const) {
    test(`${width}px: the steps are in ${columns} column${columns > 1 ? "s" : ""}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto("/en");
      const lefts = await steps(page).evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().left)));
      expect(new Set(lefts).size).toBe(columns);
      // Read in order: left to right, then top to bottom.
      const boxes = await steps(page).evaluateAll((els) => els.map((e) => ({ x: e.getBoundingClientRect().left, y: e.getBoundingClientRect().top })));
      for (let i = 1; i < boxes.length; i++) {
        const prev = boxes[i - 1], cur = boxes[i];
        expect(cur.y > prev.y + 1 || (Math.abs(cur.y - prev.y) <= 1 && cur.x > prev.x), `step ${i + 1} follows step ${i}`).toBe(true);
      }
    });
  }

  for (const width of [360, 1440]) {
    for (const path of PAGES) {
      test(`${width}px /km${path}: Khmer steps fit, nothing clipped, no sideways scroll`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await page.goto(`/km${path}`);
        await waitForSettledPage(page);
        await section(page).scrollIntoViewIfNeeded();
        expect(await noSidewaysScroll(page)).toBeLessThanOrEqual(0);
        const clipped = await section(page)
          .locator(":is(h2, h3, p, a):not(.sr-only)")
          .evaluateAll((els) => els.filter((e) => (e as HTMLElement).offsetParent && e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent));
        expect(clipped).toEqual([]);
      });
    }
  }
});

// Deep links (the old /farm-to-table redirects to #how-to-order). The browser jumps to the anchor on
// load; nothing afterwards (late images, fonts, reveals) may move the page or the target.
test.describe("how to order: deep links land still, below the header", () => {
  for (const { width, height } of [
    { width: 1440, height: 900 },
    { width: 390, height: 844 },
  ]) {
    for (const hash of ["#how-to-order", "#chill"]) {
      test(`${width}px ${hash}: lands below the header, no movement for 2s, CLS 0`, async ({ page }) => {
        await page.setViewportSize({ width, height });
        await page.addInitScript(watchLayoutShifts);
        await page.goto(`/en/about${hash}`, { waitUntil: "load" });
        const target = page.locator(hash);

        // Sample the target's position and the scroll position every 100ms for 2 seconds.
        const samples: { top: number; scrollY: number }[] = [];
        for (let i = 0; i <= 20; i++) {
          samples.push(await target.evaluate((el) => ({ top: el.getBoundingClientRect().top, scrollY: window.scrollY })));
          if (i < 20) await page.waitForTimeout(100);
        }
        const spread = (k: "top" | "scrollY") => Math.max(...samples.map((s) => s[k])) - Math.min(...samples.map((s) => s[k]));
        const trace = samples.map((s) => `${Math.round(s.scrollY)}/${Math.round(s.top)}`).join(" ");
        expect(spread("scrollY"), `scrollY/top over 2s: ${trace}`).toBeLessThan(1);
        expect(spread("top"), `scrollY/top over 2s: ${trace}`).toBeLessThan(1);

        // The page really scrolled to the target, and the target is on screen, below the header.
        const { top } = samples.at(-1)!;
        expect(samples.at(-1)!.scrollY).toBeGreaterThan(0);
        expect(top).toBeLessThan(height / 2);
        const headerBottom = await page.locator("header.site-header").evaluate((el) => Math.max(0, el.getBoundingClientRect().bottom));
        expect(top).toBeGreaterThanOrEqual(headerBottom - 0.5);

        // Fonts arrive after first paint under load; that swap is budgeted in font-swap.spec.ts.
        const { cls, fontSwap, shifts } = await readLayoutShifts(page);
        expect(cls, shifts.join("\n")).toBe(0);
        expect(fontSwap, shifts.join("\n")).toBeLessThanOrEqual(FONT_SWAP_BUDGET);
      });
    }
  }
});

test.describe("About: the 72-hour dial (kept from Farm to Table)", () => {
  test("the dial counts to 72 and lights all 72 ticks; the header turns light over it, dark again over How to order", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/en/about#chill");
    await waitForSettledPage(page);
    const chillTop = await page.locator("#chill").evaluate((el) => el.getBoundingClientRect().top + scrollY);
    await scrollToY(page, chillTop + 200, 100);
    await scrollToY(page, chillTop + 100, 3000); // scrolling up brings the header back
    await expect(page.locator("#chill .tabular > span[aria-hidden]")).toHaveText("72");
    const lit = await page.locator(".dial-lit > line").evaluateAll((els) => els.filter((e) => getComputedStyle(e).opacity === "1").length);
    expect(lit).toBe(72);
    // Unlit ticks: about 3:1 on white (#84888c), lighter than the crimson lit ticks.
    const unlit = await page.locator(".dial-lit").evaluate((g) => getComputedStyle(g.previousElementSibling!).stroke);
    expect(unlit).toBe("rgb(132, 136, 140)");
    await expect(page.locator("header.site-header")).toHaveAttribute("data-theme", "light");

    const howTop = await section(page).evaluate((el) => el.getBoundingClientRect().top + scrollY);
    await scrollToY(page, howTop + 300, 100);
    await page.mouse.wheel(0, -50);
    await expect(page.locator("header.site-header")).toHaveAttribute("data-theme", "dark");
  });

  test.describe("reduced motion", () => {
    test.use({ reducedMotion: "reduce" });
    for (const width of [390, 1440]) {
      test(`${width}px: the full dial, every tick lit`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await page.goto("/en/about#chill");
        await page.locator("#chill").scrollIntoViewIfNeeded();
        await expect(page.locator("#chill .tabular > span[aria-hidden]")).toHaveText("72");
        // The short reduced-motion fade has to finish before every tick reads opacity 1.
        await expect
          .poll(() => page.locator(".dial-lit > line").evaluateAll((els) => ({ ticks: els.length, lit: els.filter((e) => getComputedStyle(e).opacity === "1").length })))
          .toEqual({ ticks: 72, lit: 72 });
      });
    }
  });
});

test.describe("photos: no live-cow photo (boss rule G6)", () => {
  test("Home: the statement's third pill is the cold-room photo (no snowflake placeholder)", async ({ page }) => {
    await page.goto("/en");
    await expect(page.locator("#statement-heading img[src*='pill-chilled']")).toHaveCount(1);
  });

  for (const path of ["/en", "/km", "/en/about", "/km/about"]) {
    test(`${path}: no live-cow photo is requested or rendered`, async ({ page }) => {
      const requested: string[] = [];
      page.on("request", (r) => requested.push(r.url()));
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(path);
      // Scroll through the page so lazy images load too.
      for (let y = 0; y < 12000; y += 900) {
        await page.evaluate((top) => window.scrollTo(0, top), y);
        await page.waitForLoadState("networkidle");
      }
      const srcs = await page.locator("img").evaluateAll((els) => els.map((e) => (e as HTMLImageElement).currentSrc || e.getAttribute("src") || ""));
      const OLD = /pill-cow|hero-wide|journey-raising|\/images\/journey\//;
      expect(srcs.filter((s) => OLD.test(decodeURIComponent(s)))).toEqual([]);
      expect(requested.filter((u) => OLD.test(decodeURIComponent(u)))).toEqual([]);
    });
  }
});
