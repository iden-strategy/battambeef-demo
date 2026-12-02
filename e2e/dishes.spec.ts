import { readFileSync } from "node:fs";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { nextFrames, readLayoutShifts, waitForSettledPage, watchLayoutShifts } from "./helpers";

// Dish photos round: the 4 recipe photos (AI illustrations, public/images/dishes/, made by
// kit/scripts/convert-dishes.mjs) on The Beef Guide's recipe cards and dialog, and 3 of them on
// Home's "The guide" teaser. 3:2 frames, lazy (never the LCP), alt text "Illustration: …".

const en = JSON.parse(readFileSync("messages/en.json", "utf8"));
const km = JSON.parse(readFileSync("messages/km.json", "utf8"));
const RECIPE_IDS = ["lok-lak", "pan-seared-ribeye", "brisket-soup", "pepper-stir-fry"] as const;
const HOME_IDS = ["lok-lak", "pan-seared-ribeye", "brisket-soup"] as const;
const alt = (messages: typeof en, id: string): string => messages.beefKnowledge.recipes.items[id].imageAlt;
const KM_PREFIX = "រូបភាពឧទាហរណ៍៖ ";

/** The photo has arrived (decoded, real pixels) and is drawn in a 3:2 box, sharp enough for its box. */
async function expectLoaded3by2(img: Locator) {
  await expect
    .poll(() => img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0), { message: "image loaded" })
    .toBe(true);
  // Layout size (clientWidth ignores reveal and carousel transforms). The served file's width is the
  // `w` of next/image's URL (with srcset width descriptors, naturalWidth reports the `sizes` slot).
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
  // Sharp enough for the box (device pixels), and at desktop width not an oversized download:
  // next/image rounds up to the next size in its ladder, so up to about 1.6x the box's device-pixel
  // width is expected. Phones keep the plain checks (their own "small file" check is in the callers):
  // for a `sizes` with a single vw value (the dialog's 92vw) next/image's ladder starts at 640.
  expect(m.natural, "the file is at least as wide as its box").toBeGreaterThanOrEqual(m.w);
  if (m.viewport >= 1440) {
    expect(m.natural, "the file is not much wider than its box needs").toBeLessThan(m.w * m.dpr * 1.6);
  }
  expect(m.loading, "lazy, never the LCP").toBe("lazy");
  expect(m.priority).not.toBe("high");
  return m;
}

/** Moves the recipes carousel one card on with its Next button; card `i` (0-based) is then centred. */
async function nextSlide(page: Page, i: number) {
  await page.locator("#recipes").getByRole("button", { name: "Next slide" }).click();
  await expect(page.locator("#recipes").locator('[aria-live="polite"]')).toHaveText(`${i + 1} of 4`);
}

for (const width of [360, 1440]) {
  test(`${width}px: The Beef Guide's 4 recipe cards show their dish photo, 3:2, lazy, alt "Illustration: …", no layout shift`, async ({ page }) => {
    await page.addInitScript(watchLayoutShifts);
    await page.setViewportSize({ width, height: width === 360 ? 740 : 900 });
    await page.goto("/en/business/knowledge");
    await waitForSettledPage(page);
    const recipes = page.locator("#recipes");
    await recipes.scrollIntoViewIfNeeded();
    await nextFrames(page);

    const imgs = recipes.getByRole("region", { name: "Recipes", exact: true }).locator("img");
    await expect(imgs).toHaveCount(4);
    // No placeholder panel left in the carousel.
    await expect(recipes.locator(".stage-placeholder")).toHaveCount(0);

    for (const [i, id] of RECIPE_IDS.entries()) {
      if (i > 0) await nextSlide(page, i);
      const img = imgs.nth(i);
      await expect(img).toHaveAttribute("alt", alt(en, id));
      expect(alt(en, id)).toMatch(/^Illustration: /);
      const m = await expectLoaded3by2(img);
      if (width === 360) {
        expect(m.w).toBeGreaterThan(250); // 80% of the 360px carousel
        expect(m.natural, "a phone gets a small file, not the 1536px original").toBeLessThan(1000);
      }
    }

    const { cls, shifts } = await readLayoutShifts(page);
    expect(cls, shifts.join("\n")).toBe(0);
  });
}

test("the recipe dialog shows the dish photo above its title", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/en/business/knowledge#recipes");
  const open = page.getByRole("button", { name: "View recipe: Beef lok lak" });
  await open.scrollIntoViewIfNeeded();
  await open.click();
  const dialog = page.getByRole("dialog", { name: "Beef lok lak" });
  await expect(dialog).toBeVisible();
  const img = dialog.getByRole("img", { name: alt(en, "lok-lak") });
  await expectLoaded3by2(img);
  const imgBox = (await img.boundingBox())!;
  const titleBox = (await dialog.getByRole("heading", { name: "Beef lok lak" }).boundingBox())!;
  expect(imgBox.y + imgBox.height).toBeLessThanOrEqual(titleBox.y);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(open).toBeFocused();
});

for (const width of [360, 1440]) {
  test(`${width}px: Home's guide teaser shows 3 dish photos, 3:2, alt "Illustration: …", no layout shift`, async ({ page }) => {
    await page.addInitScript(watchLayoutShifts);
    await page.setViewportSize({ width, height: width === 360 ? 740 : 900 });
    await page.goto("/en");
    await waitForSettledPage(page);
    const teaser = page.locator("section").filter({ has: page.locator("#knowledge-heading") });
    const imgs = teaser.locator("img");
    await expect(imgs).toHaveCount(3);
    for (const [i, id] of HOME_IDS.entries()) {
      const img = imgs.nth(i);
      await img.scrollIntoViewIfNeeded();
      await expect(img).toHaveAttribute("alt", alt(en, id));
      await expectLoaded3by2(img);
    }
    const { cls, shifts } = await readLayoutShifts(page);
    expect(cls, shifts.join("\n")).toBe(0);
  });
}

test("reduced motion: Home's dish photos are visible, unclipped and at rest", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/en");
  await waitForSettledPage(page);
  const clips = page.locator("section").filter({ has: page.locator("#knowledge-heading") }).locator('[data-reveal="clip"]');
  await expect(clips).toHaveCount(3);
  for (const clip of await clips.all()) {
    await clip.scrollIntoViewIfNeeded();
    await expect
      .poll(() =>
        clip.evaluate((el) => {
          const cs = getComputedStyle(el);
          const inner = getComputedStyle(el.firstElementChild!);
          return { opacity: cs.opacity, clip: cs.clipPath, transform: inner.transform };
        }),
      )
      .toEqual({ opacity: "1", clip: expect.stringMatching(/^(none|inset\(0(px|%)?( 0(px|%)?){0,3}\))$/), transform: "none" });
  }
});

for (const width of [360, 1440]) {
  test(`${width}px Khmer: the recipe photos carry Khmer "Illustration:" alt text and nothing overflows`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 360 ? 740 : 900 });
    await page.goto("/km/business/knowledge");
    await waitForSettledPage(page);
    const recipes = page.locator("#recipes");
    await recipes.scrollIntoViewIfNeeded();
    const imgs = recipes.locator('[aria-roledescription="carousel"] img');
    await expect(imgs).toHaveCount(4);
    for (const [i, id] of RECIPE_IDS.entries()) {
      const text = alt(km, id);
      expect(text.startsWith(KM_PREFIX), `${id}: ${text}`).toBe(true);
      await expect(imgs.nth(i)).toHaveAttribute("alt", text);
      // Translated text inherits <html lang="km">; it carries no lang of its own, or "km".
      const lang = await imgs.nth(i).evaluate((el) => el.closest('[lang]:not([lang=""])')?.getAttribute("lang"));
      expect(lang).toBe("km");
    }
    // Cards hold their Khmer text: nothing wider than its card, no horizontal page scroll.
    const over = await recipes.locator("article").evaluateAll((cards) =>
      cards.flatMap((card, i) => {
        const r = card.getBoundingClientRect();
        const wide = [...card.querySelectorAll<HTMLElement>("h3, p, a, button")].filter((el) => el.getBoundingClientRect().right > r.right + 1 || el.scrollWidth > el.clientWidth + 1);
        return card.scrollWidth > card.clientWidth + 1 || wide.length ? [`card ${i + 1}: ${wide.map((el) => el.textContent?.slice(0, 30)).join(" | ")}`] : [];
      }),
    );
    expect(over).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

    // The dialog too, with its photo.
    await recipes.locator("article button").first().click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await expectLoaded3by2(dialog.getByRole("img", { name: alt(km, "lok-lak") }));
    expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  });
}

// The recipe cards are a DragCarousel: a real mouse drag across a card's photo, and the keyboard
// from the focused carousel, both move to the next card (live region "n of 4").
test.describe("recipes carousel", () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/en/business/knowledge#recipes");
    await waitForSettledPage(page);
    await page.locator("#recipes").scrollIntoViewIfNeeded();
    await nextFrames(page);
  });

  test("dragging across a recipe photo moves to the next card", async ({ page }) => {
    const live = page.locator("#recipes").locator('[aria-live="polite"]');
    await expect(live).toHaveText("1 of 4");
    // Drag is part of the carousel's lazily loaded Motion features; before they arrive a drag does
    // nothing (arrows and keys already work). The block marks itself when they are in.
    await expect(page.locator("#recipes [data-motion-max]")).toHaveAttribute("data-motion-max", "ready");
    // Drag only once the photo has stopped moving (hash scroll, reveal), or a busy machine drags a
    // moving target.
    const photo = page.locator("#recipes").getByRole("img", { name: alt(en, "lok-lak") });
    let box = (await photo.boundingBox())!;
    await expect
      .poll(async () => {
        const next = (await photo.boundingBox())!;
        const still = next.x === box.x && next.y === box.y && next.width === box.width;
        box = next;
        return still;
      })
      .toBe(true);
    const y = box.y + box.height / 2;
    const x = box.x + box.width * 0.7;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await nextFrames(page, 2);
    await page.mouse.move(x - box.width * 0.25, y, { steps: 8 });
    await page.mouse.move(x - box.width * 0.5, y, { steps: 8 });
    await page.mouse.up();
    await expect(live).toHaveText("2 of 4");
  });

  test("ArrowRight and ArrowLeft move between cards when the carousel has focus", async ({ page }) => {
    const live = page.locator("#recipes").locator('[aria-live="polite"]');
    await page.locator("#recipes").getByRole("region", { name: "Recipes", exact: true }).focus();
    await page.keyboard.press("ArrowRight");
    await expect(live).toHaveText("2 of 4");
    await page.keyboard.press("ArrowLeft");
    await expect(live).toHaveText("1 of 4");
  });
});
