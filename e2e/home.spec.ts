import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { getCutsByPart, getFeaturedCuts } from "@/lib/data";
import { effectiveLang, escapeRegExp, waitForMotionReady } from "./helpers";

// Home page: the hero ("Best Beef.") and the sections below it. The steak slider's behaviour has
// its own file (hero-slider.spec.ts).

/**
 * minSteak: the smallest steak box width at that size. Round D3 (no plate) made the steak much
 * bigger: the screen width less 1rem on phones, 64vw on landscape screens. Every value is above
 * the size before (with the plate: 288, 224, 329, 612, 496, 496, 534, 652, 720, 800).
 */
const SIZES = [
  { width: 360, height: 740, minSteak: 335 },
  { width: 375, height: 667, minSteak: 330 },
  { width: 390, height: 844, minSteak: 365 },
  { width: 768, height: 1024, minSteak: 730 },
  { width: 1024, height: 768, minSteak: 640 },
  { width: 1366, height: 768, minSteak: 840 },
  { width: 1280, height: 800, minSteak: 800 },
  { width: 1440, height: 900, minSteak: 900 },
  { width: 1440, height: 1000, minSteak: 900 },
  { width: 1920, height: 1080, minSteak: 980 },
];
// At every size here the caption, the dots and the action pill are on the first screen (phones:
// fully above the sticky bottom bar); on short screens the height cap makes the steak smaller.

/** The steak images are 2000px wide: never shown wider than 1000px, so 2x screens never upscale. */
const MAX_STEAK = 1000;

const headerTheme = (page: Page) => page.locator("header.site-header").getAttribute("data-theme");

type Box = { left: number; top: number; right: number; bottom: number };

/** How far the steak floats up on desktop (--hero-float in globals.css). */
const FLOAT_PX = 4;
/** A pixel counts as visible from this alpha (about 10%). */
const VISIBLE_ALPHA = 25;
/** Clearance around the full stop that no visible steak pixel may enter. */
const STOP_MARGIN = 4;

/** Every hero image (the three steaks) is in the page and decoded. */
async function heroImagesLoaded(page: Page) {
  await page.waitForFunction(() => {
    const imgs = Array.from(document.querySelectorAll<HTMLImageElement>(".hero-slide img"));
    return imgs.length === 3 && imgs.every((img) => img.complete && img.naturalWidth > 0);
  });
}

/**
 * Where the hero's parts sit on screen (the active slide's steak and caption), plus what the eye
 * sees: each image's visible pixels (alpha read through a canvas; the images are same-origin), so
 * cropping, the shadow and the full stop are checked on the actual steak, not on its transparent
 * margin. The steak box is the depth layer's box: the desktop float moves only the image inside
 * it, so the full stop is checked at both ends of the float.
 */
async function heroGeometry(page: Page) {
  return page.evaluate(({ floatPx, visibleAlpha, stopMargin }) => {
    const box = (sel: string) => {
      const el = document.querySelector(sel);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
    };
    type Alpha = { data: Uint8ClampedArray; w: number; h: number };
    const alphaOf = (img: HTMLImageElement): Alpha => {
      const canvas = document.createElement("canvas");
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
      ctx.drawImage(img, 0, 0);
      return { data: ctx.getImageData(0, 0, canvas.width, canvas.height).data, w: canvas.width, h: canvas.height };
    };
    /** The visible pixels' bounds, as fractions of the image. */
    const visibleBounds = (a: Alpha) => {
      let x0 = a.w, y0 = a.h, x1 = -1, y1 = -1;
      for (let y = 0; y < a.h; y++)
        for (let x = 0; x < a.w; x++)
          if (a.data[(y * a.w + x) * 4 + 3] > visibleAlpha) {
            x0 = Math.min(x0, x);
            x1 = Math.max(x1, x);
            y0 = Math.min(y0, y);
            y1 = Math.max(y1, y);
          }
      return { x0: x0 / a.w, y0: y0 / a.h, x1: (x1 + 1) / a.w, y1: (y1 + 1) / a.h };
    };
    /** The strongest alpha of an image drawn in `at` (moved down by dy) under the screen rect `r`. */
    const alphaUnder = (a: Alpha, at: Box, r: Box, dy: number) => {
      const sx = a.w / (at.right - at.left);
      const sy = a.h / (at.bottom - at.top);
      const x0 = Math.max(0, Math.floor((r.left - at.left) * sx));
      const x1 = Math.min(a.w, Math.ceil((r.right - at.left) * sx));
      const y0 = Math.max(0, Math.floor((r.top - at.top - dy) * sy));
      const y1 = Math.min(a.h, Math.ceil((r.bottom - at.top - dy) * sy));
      let max = 0;
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) max = Math.max(max, a.data[(y * a.w + x) * 4 + 3]);
      return max;
    };

    const pieces = Array.from(document.querySelectorAll(".hero-title [data-piece]"));
    const steakImg = document.querySelector<HTMLImageElement>('.hero-slide[data-active="true"] img')!;
    const steakBox = steakImg.getBoundingClientRect();
    const steak = box('.hero-slide[data-active="true"] .hero-steak')!;
    // The contact shadow's ellipse (the ::before of .hero-steak-shadow), from its used position.
    const shadowEl = document.querySelector(".hero-steak-shadow")!;
    const shadowBox = shadowEl.getBoundingClientRect();
    const sb = getComputedStyle(shadowEl, "::before");
    const shadowTop = shadowBox.top + parseFloat(sb.top);
    const shadowLeft = shadowBox.left + parseFloat(sb.left);
    const shadow = {
      left: shadowLeft,
      top: shadowTop,
      right: shadowLeft + parseFloat(sb.width),
      bottom: shadowTop + parseFloat(sb.height),
      image: sb.backgroundImage,
      filter: sb.filter,
    };
    const stop = box(".hero-title .split-accent")!;
    const stopZone = { left: stop.left - stopMargin, right: stop.right + stopMargin, top: stop.top - stopMargin, bottom: stop.bottom + stopMargin };
    const steakH = steak.bottom - steak.top;
    const steakW = steak.right - steak.left;
    return {
      viewport: document.documentElement.clientWidth,
      scrollWidth: document.documentElement.scrollWidth,
      title: box(".hero-title")!,
      titleLeft: Math.min(...pieces.map((p) => p.getBoundingClientRect().left)),
      titleRight: Math.max(...pieces.map((p) => p.getBoundingClientRect().right)),
      // Lines of the title: distinct word tops (words never break inside).
      titleLines: new Set(Array.from(document.querySelectorAll(".hero-title [data-word]")).map((w) => Math.round(w.getBoundingClientRect().top))).size,
      steak,
      // The image file must fill its box undistorted (a wrong-sized replacement would not).
      steakAspectError:
        Math.abs(steakImg.naturalWidth / steakImg.naturalHeight - steakBox.width / steakBox.height) / (steakBox.width / steakBox.height),
      shadow,
      header: box("header.site-header")!,
      // Every slide's steak, in the shared steak box: its visible pixels on screen.
      steaks: Array.from(document.querySelectorAll<HTMLImageElement>(".hero-slide img")).map((img) => {
        const a = alphaOf(img);
        const v = visibleBounds(a);
        return {
          id: img.closest<HTMLElement>(".hero-slide")!.dataset.slide!,
          visible: {
            left: steak.left + v.x0 * steakW,
            right: steak.left + v.x1 * steakW,
            top: steak.top + v.y0 * steakH,
            bottom: steak.top + v.y1 * steakH,
          },
          stopAlpha: Math.max(alphaUnder(a, steak, stopZone, 0), alphaUnder(a, steak, stopZone, -floatPx)),
        };
      }),
      caption: box('.hero-slide[data-active="true"] .hero-steak-caption')!,
      controls: box(".hero-slider-controls")!,
      pill: box(".hero-actions")!,
      // V2: the "Images are illustrations." note is gone from the hero.
      note: box(".hero-note"),
      bottomBar: box("#bottom-bar"),
    };
  }, { floatPx: FLOAT_PX, visibleAlpha: VISIBLE_ALPHA, stopMargin: STOP_MARGIN });
}

/** The steak float (CSS animation "hero-float") on each slide's settle layer, if any. */
const steakFloat = (page: Page) =>
  page.locator(".hero-steak-settle").evaluateAll((els) =>
    els.map((el) => {
      const a = el.getAnimations().find((x) => (x as CSSAnimation).animationName === "hero-float");
      const t = a?.effect?.getComputedTiming();
      return {
        float: t ? { iterations: t.iterations ?? 0, duration: Number(t.duration) } : null,
        translate: getComputedStyle(el).translate,
      };
    }),
  );

const centreX = (b: Box) => (b.left + b.right) / 2;

const intersects = (a: Box, b: Box) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

test.describe("home hero", () => {
  for (const locale of ["en", "km"]) {
    for (const size of SIZES) {
      if (locale === "km" && ![360, 375, 390, 1440].includes(size.width)) continue;
      test(`${locale} ${size.width}×${size.height}: big steak on its shadow, not cropped, title and full stop clear, nothing overlaps, no sideways scroll, everything in view`, async ({ page }) => {
        await page.setViewportSize({ width: size.width, height: size.height });
        await page.goto(`/${locale}`, { waitUntil: "networkidle" });
        await waitForMotionReady(page);
        // The pill rises in last (1.1s delay + 0.9s): measure where everything settles.
        await expect(page.locator(".hero-actions")).toHaveCSS("opacity", "1");
        await heroImagesLoaded(page);
        const g = await heroGeometry(page);
        expect(g.scrollWidth).toBeLessThanOrEqual(g.viewport);
        expect(g.titleLeft).toBeGreaterThanOrEqual(0);
        expect(g.titleRight).toBeLessThanOrEqual(g.viewport);
        expect(g.note).toBeNull();
        // "Best Beef." is fully on screen, below the header: two lines on portrait screens, one on
        // landscape ones.
        expect(g.title.left).toBeGreaterThanOrEqual(0);
        expect(g.title.right).toBeLessThanOrEqual(g.viewport);
        expect(g.title.top, "title below the header").toBeGreaterThanOrEqual(g.header.bottom);
        expect(g.title.bottom).toBeLessThanOrEqual(size.height);
        expect(g.titleLines).toBe(size.width >= size.height ? 1 : 2);
        // The steak is as big as the layout allows (its box width), never wider than the images
        // cover at 2x.
        const steakWidth = g.steak.right - g.steak.left;
        expect(steakWidth, "steak width").toBeGreaterThanOrEqual(size.minSteak);
        expect(steakWidth, "steak width").toBeLessThanOrEqual(MAX_STEAK + 0.5);
        for (const [name, b] of Object.entries({ steak: g.steak, caption: g.caption, controls: g.controls, pill: g.pill })) {
          expect(b.left, name).toBeGreaterThanOrEqual(0);
          expect(b.right, name).toBeLessThanOrEqual(g.viewport);
        }
        expect(g.steakAspectError).toBeLessThan(0.01);
        // Not cropped: every steak's visible pixels are on screen, below the header.
        for (const s of g.steaks) {
          expect(s.visible.left, `${s.id} visible left`).toBeGreaterThanOrEqual(0);
          expect(s.visible.right, `${s.id} visible right`).toBeLessThanOrEqual(g.viewport);
          expect(s.visible.top, `${s.id} visible top`).toBeGreaterThanOrEqual(g.header.bottom);
          expect(s.visible.bottom, `${s.id} visible bottom`).toBeLessThanOrEqual(size.height);
        }
        // Landscape: the steak overlaps the title on purpose (depth). Portrait: the full stop sits
        // over the steak's tallest part, so the steak starts right under the title (a hair apart).
        // Everything else stacks without overlap.
        if (size.width >= size.height) expect(intersects(g.steak, g.title)).toBe(true);
        else {
          expect(g.steak.top - g.title.bottom).toBeGreaterThanOrEqual(0);
          expect(g.steak.top - g.title.bottom).toBeLessThanOrEqual(8);
        }

        // The contact shadow: a gradient (no filter), centred under the steak, narrower than it,
        // straddling every steak's visible bottom edge (so the steak rests on it), and ending
        // above the caption.
        expect(g.shadow.image).toMatch(/radial-gradient/);
        expect(g.shadow.filter).toBe("none");
        expect(Math.abs(centreX(g.shadow) - centreX(g.steak))).toBeLessThanOrEqual(1);
        expect(g.shadow.right - g.shadow.left).toBeLessThan(steakWidth);
        for (const s of g.steaks) {
          expect(g.shadow.top, `${s.id}: shadow starts above the steak's bottom`).toBeLessThan(s.visible.bottom);
          expect(g.shadow.bottom, `${s.id}: shadow reaches below the steak's bottom`).toBeGreaterThan(s.visible.bottom);
          // The red full stop is never covered, at rest or at the top of the float.
          expect(s.stopAlpha, `${s.id} covers the full stop`).toBeLessThanOrEqual(VISIBLE_ALPHA);
        }
        expect(g.shadow.bottom, "shadow above the caption").toBeLessThanOrEqual(g.caption.top);

        const parts = [g.caption, g.controls, g.pill];
        for (let i = 0; i < parts.length; i++) {
          for (let j = i + 1; j < parts.length; j++) expect(intersects(parts[i], parts[j]), `parts ${i} and ${j}`).toBe(false);
        }
        expect(g.caption.top).toBeGreaterThanOrEqual(g.steak.bottom - 1);
        // Everything down to the action pill is on the first screen (phones: fully above the
        // sticky bottom bar): the caption, the dots and both buttons.
        if (size.width < 768) expect(g.bottomBar).not.toBeNull();
        const limit = size.width < 768 ? g.bottomBar!.top : size.height;
        for (const [name, b] of Object.entries({ caption: g.caption, controls: g.controls, pill: g.pill })) {
          expect(b.top, `${name} top`).toBeGreaterThanOrEqual(0);
          expect(b.bottom, `${name} is on the first screen`).toBeLessThanOrEqual(limit);
        }
      });
    }
  }

  // The hero's two buttons share one row at 360px, in English and in Khmer (no wrapped pill).
  for (const locale of ["en", "km"]) {
    test(`${locale} 360px: the hero button pill is one row`, async ({ page }) => {
      await page.setViewportSize({ width: 360, height: 740 });
      await page.goto(`/${locale}`, { waitUntil: "networkidle" });
      await waitForMotionReady(page);
      await expect(page.locator(".hero-actions")).toHaveCSS("opacity", "1");
      const links = page.locator(".hero-actions a");
      await expect(links).toHaveCount(2);
      const boxes = await links.evaluateAll((els) => els.map((el) => el.getBoundingClientRect()).map((r) => ({ top: r.top, bottom: r.bottom, left: r.left, right: r.right })));
      expect(Math.abs(boxes[0].top - boxes[1].top)).toBeLessThanOrEqual(1);
      expect(boxes[0].right).toBeLessThanOrEqual(boxes[1].left);
      const pill = (await page.locator(".hero-actions").boundingBox())!;
      expect(pill.height).toBeLessThan(boxes[0].bottom - boxes[0].top + 16);
      expect(pill.x).toBeGreaterThanOrEqual(0);
      expect(pill.x + pill.width).toBeLessThanOrEqual(360);
    });
  }

  // The LCP element check is timing-sensitive: it lives in perf.spec.ts (runs alone).
  test("the first steak is fetched eagerly at high priority", async ({ page }) => {
    await page.goto("/en");
    const first = page.locator('.hero-slide[data-slide="ribeye"] img');
    await expect(first).toHaveAttribute("fetchpriority", "high");
    await expect(first).toHaveAttribute("loading", "eager");
  });

  test("title: real white text with a signature red full stop, behind the steak and its shadow", async ({ page }) => {
    await page.goto("/en");
    const h1 = page.getByRole("heading", { level: 1 });
    await expect(h1).toHaveAccessibleName("Best Beef.");
    const info = await page.evaluate(() => {
      const accent = document.querySelector(".hero-title .split-accent")!;
      const titleBlock = document.querySelector(".hero-title-block")!;
      const slider = document.querySelector(".hero-slider")!;
      const shadow = document.querySelector(".hero-steak-shadow")!;
      const firstSlide = document.querySelector(".hero-slide")!;
      return {
        // One shadow for all slides: in the slides' shared cell, before the slides, no z-index,
        // so it paints above the title and below every steak (whose settle layer is positioned).
        shadows: document.querySelectorAll(".hero-steak-shadow").length,
        shadowInSlides: shadow.parentElement === firstSlide.parentElement,
        shadowBeforeSlides: !!(shadow.compareDocumentPosition(firstSlide) & Node.DOCUMENT_POSITION_FOLLOWING),
        shadowZ: getComputedStyle(shadow).zIndex,
        shadowHidden: shadow.getAttribute("aria-hidden"),
        settlePosition: getComputedStyle(document.querySelector(".hero-steak-settle")!).position,
        accent: accent.textContent,
        color: getComputedStyle(accent).color,
        titleColor: getComputedStyle(document.querySelector(".hero-title")!).color,
        // Same parent, no z-index on either: the slider paints above the title because it comes
        // after it.
        sameParent: titleBlock.parentElement === slider.parentElement,
        sliderAfterTitle: !!(titleBlock.compareDocumentPosition(slider) & Node.DOCUMENT_POSITION_FOLLOWING),
        zIndexes: [getComputedStyle(titleBlock).zIndex, getComputedStyle(slider).zIndex],
      };
    });
    expect(info.accent).toBe(".");
    // --brand-red-on-dark (#E85A50): at least 3:1 against the charcoal and glow behind it.
    expect(info.color).toBe("rgb(232, 90, 80)");
    expect(info.titleColor).toBe("rgb(245, 243, 239)");
    expect(info.sameParent).toBe(true);
    expect(info.sliderAfterTitle).toBe(true);
    expect(info.zIndexes).toEqual(["auto", "auto"]);
    expect(info.shadows).toBe(1);
    expect(info.shadowInSlides).toBe(true);
    expect(info.shadowBeforeSlides).toBe(true);
    expect(info.shadowZ).toBe("auto");
    expect(info.settlePosition).toBe("relative");
    // Decorative: hidden from screen readers.
    expect(info.shadowHidden).toBe("true");
  });

  test("the contact shadow is the same for every slide: it never changes or moves while the slider switches", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/en", { waitUntil: "networkidle" });
    await waitForMotionReady(page);
    await heroImagesLoaded(page);
    const shadow = page.locator(".hero-steak-shadow");
    // The layout box (the pointer depth may shift the layer while the mouse moves to the dots).
    const layout = () =>
      shadow.evaluate((el: HTMLElement) => ({
        x: el.offsetLeft,
        y: el.offsetTop,
        w: el.offsetWidth,
        h: el.offsetHeight,
        opacity: getComputedStyle(el).opacity,
        image: getComputedStyle(el, "::before").backgroundImage,
      }));
    const before = await layout();
    expect(before.opacity).toBe("1");
    for (const name of ["Show Striploin Steak", "Show Rump Steak", "Show Ribeye Steak"]) {
      await page.getByRole("button", { name }).click();
      expect(await layout()).toEqual(before);
    }
  });

  test("title is visible without JavaScript", async ({ browser }) => {
    const ctx = await browser.newContext({ javaScriptEnabled: false });
    const page = await ctx.newPage();
    await page.goto("/en");
    await page.waitForTimeout(2500);
    const opacities = await page.evaluate(() =>
      Array.from(document.querySelectorAll<HTMLElement>(".hero-title [data-piece]")).map((p) => getComputedStyle(p).opacity),
    );
    expect(opacities.length).toBeGreaterThan(0);
    expect(opacities.every((o) => o === "1")).toBe(true);
    await ctx.close();
  });

  test("desktop: pointer depth moves the scene and the title", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/en", { waitUntil: "networkidle" });
    await waitForMotionReady(page);
    await page.mouse.move(720, 450);
    await page.mouse.move(1300, 200, { steps: 8 });
    await page.waitForTimeout(800);
    const t = await page.evaluate(() =>
      Array.from(document.querySelectorAll<HTMLElement>("[data-depth]")).map((el) => el.style.transform),
    );
    expect(t.every((v) => v && v !== "none")).toBe(true);
  });

  test("reduced motion: no pointer depth, no blur, no drift", async ({ browser }) => {
    const ctx = await browser.newContext({ reducedMotion: "reduce", viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    await page.goto("/en", { waitUntil: "networkidle" });
    await page.mouse.move(720, 450);
    await page.mouse.move(1300, 200, { steps: 8 });
    await page.mouse.wheel(0, 400);
    await page.waitForTimeout(800);
    const s = await page.evaluate(() => ({
      depth: Array.from(document.querySelectorAll<HTMLElement>("[data-depth]")).map((el) => getComputedStyle(el).transform),
      filter: Array.from(document.querySelectorAll<HTMLElement>('[data-depth="scene"]')).map((el) => getComputedStyle(el).filter),
      stage: getComputedStyle(document.querySelector(".hero-stage")!).transform,
      melt: Number(getComputedStyle(document.querySelector(".hero-melt")!).opacity),
    }));
    expect(s.depth.every((v) => v === "none")).toBe(true);
    expect(s.filter.every((v) => v === "none")).toBe(true);
    expect(s.stage).toBe("none");
    expect(s.melt).toBeGreaterThan(0); // the melt still fades in (opacity only)
    await ctx.close();
  });

  test("desktop: after settling, the steak floats slowly above its still shadow (CSS, endless)", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/en", { waitUntil: "networkidle" });
    const floats = await steakFloat(page);
    expect(floats).toHaveLength(3);
    for (const f of floats) {
      expect(f.float).not.toBeNull();
      expect(f.float!.iterations).toBe(Infinity);
      // Very slow: at least 3 s each way.
      expect(f.float!.duration).toBeGreaterThanOrEqual(3000);
    }
    // The shadow itself never moves on its own.
    expect(await page.locator(".hero-steak-shadow").evaluateAll((els) => els.flatMap((el) => el.getAnimations()).length)).toBe(0);
  });

  test("reduced motion: no float", async ({ browser }) => {
    const ctx = await browser.newContext({ reducedMotion: "reduce", viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    await page.goto("/en", { waitUntil: "networkidle" });
    for (const f of await steakFloat(page)) {
      expect(f.float).toBeNull();
      expect(f.translate).toBe("none");
    }
    await ctx.close();
  });

  test("touch phone: no float", async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    const page = await ctx.newPage();
    await page.goto("/en", { waitUntil: "networkidle" });
    for (const f of await steakFloat(page)) {
      expect(f.float).toBeNull();
      expect(f.translate).toBe("none");
    }
    await ctx.close();
  });

  test("scrolling melts the hero into charcoal", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/en", { waitUntil: "networkidle" });
    await waitForMotionReady(page);
    await page.waitForTimeout(300);
    await page.evaluate(() => window.scrollTo({ top: window.innerHeight * 0.6, behavior: "instant" }));
    await page.waitForTimeout(400);
    const opacity = await page.evaluate(() => Number(getComputedStyle(document.querySelector(".hero-melt")!).opacity));
    expect(opacity).toBeGreaterThan(0.95);
  });
});

test.describe("home header", () => {
  test("dark over the hero and dark sections, light over light and kraft", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/en", { waitUntil: "networkidle" });
    await expect.poll(() => headerTheme(page)).toBe("dark");
    // Over the dark hero, before scrolling: transparent with white text.
    const header = page.locator("header.site-header");
    await expect(header).toHaveCSS("color", "rgb(245, 243, 239)");
    await expect(header).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");

    const scrollTo = async (sel: string) => {
      await page.evaluate((s) => {
        const el = document.querySelector(s)!;
        window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - 30, behavior: "instant" });
      }, sel);
      await page.mouse.wheel(0, -1); // keep the header on screen
      await page.waitForTimeout(350);
    };
    await scrollTo("#statement-heading");
    await expect.poll(() => headerTheme(page)).toBe("dark");
    await scrollTo("#business-heading");
    await expect.poll(() => headerTheme(page)).toBe("light");
    await scrollTo("#how-to-order-heading");
    await expect.poll(() => headerTheme(page)).toBe("dark");
    await scrollTo("#knowledge-heading");
    await expect.poll(() => headerTheme(page)).toBe("light");
  });
});

test.describe("home sections", () => {
  test("cut map, featured cuts and teasers are on the page", async ({ page }) => {
    await page.goto("/en");
    await expect(page.locator("#cut-map img").first()).toBeAttached();
    const featured = page.getByRole("region", { name: "Featured cuts" });
    await expect(featured).toBeAttached();
    // Scoped: the hero's "Discover this cut" link has the same accessible name.
    await expect(featured.getByRole("link", { name: "See Ribeye (cube roll) on the cut map" })).toHaveAttribute("href", "/en/business/cuts#rib");
    // Featured cards show the cut photo (decorative: the card's name labels it).
    const featuredImgs = page.getByRole("region", { name: "Featured cuts" }).locator("img");
    await expect(featuredImgs).toHaveCount(6);
    await expect(featuredImgs.first()).toHaveAttribute("alt", "");
    await expect(featured.getByRole("link", { name: "See Brisket on the cut map" })).toHaveAttribute("href", "/en/business/cuts#brisket");
    await expect(page.locator('[data-surface="light"]').filter({ has: page.locator("#business-heading") })).toBeAttached();
    await expect(page.locator('[data-surface="kraft"]').filter({ has: page.locator("#knowledge-heading") })).toBeAttached();
  });

  test("Khmer page: the hero title is the Latin brand name 'Best Beef.' (lang=en), red full stop; Khmer eyebrow", async ({ page }) => {
    const km = JSON.parse(readFileSync("messages/km.json", "utf8"));
    await page.goto("/km");
    const h1 = page.getByRole("heading", { level: 1 });
    await expect(h1).toHaveAccessibleName("Best Beef.");
    expect(await effectiveLang(h1)).toBe("en");
    // English title style: capitals, letter by letter.
    await expect(h1).toHaveCSS("text-transform", "uppercase");
    await expect(h1.locator(".split-accent")).toHaveText(".");
    await expect(h1.locator(".split-accent")).toHaveCSS("color", "rgb(232, 90, 80)");
    await expect(page.locator(".hero-eyebrow")).toHaveText(km.home.hero.eyebrow);
  });

  test("featured cards show our own codes: 004, 005, 006, 007, 008, 011", async ({ page }) => {
    await page.goto("/en");
    const codes = page.locator("section[aria-labelledby=featured-heading] article p.label");
    // Ribeye, Striploin, Tenderloin, Rump, Topside, Brisket (Brisket replaced the removed short rib).
    await expect(codes).toHaveText(["Code 004", "Code 005", "Code 006", "Code 007", "Code 008", "Code 011"]);
    await expect(page.locator("section[aria-labelledby=featured-heading]")).not.toContainText(/No standard code/i);
  });

  test("Khmer featured cut cards name each cut in Khmer; English names sit in lang=en", async ({ page }) => {
    await page.goto("/km");
    const featured = page.locator("section[aria-labelledby=featured-heading]");
    const cards = featured.locator("article");
    const cuts = getFeaturedCuts();
    await expect(cards).toHaveCount(cuts.length);
    for (const [i, cut] of cuts.entries()) {
      const link = cards.nth(i).getByRole("heading", { level: 3 }).getByRole("link");
      const label = await link.getAttribute("aria-label");
      if (cut.nameKm) {
        // The Khmer sentence names the cut in Khmer, never in English.
        expect(label, cut.id).toContain(cut.nameKm);
        expect(label, cut.id).not.toContain(cut.nameEn);
        expect(await effectiveLang(link), cut.id).toBe("km");
      } else {
        // No Khmer name: no Khmer sentence; the link is named by its visible English text.
        expect(label, cut.id).toBeNull();
      }
      // The visible English name is marked as English.
      await expect(link.locator("span[lang=en]"), cut.id).toHaveText(cut.nameEn);
    }
    // Anywhere else in the cards, English cut names must be inside a lang=en element.
    const strays = await cards.evaluateAll((els, names) => {
      const out: string[] = [];
      for (const el of els) {
        for (const node of el.querySelectorAll("*")) {
          const own = Array.from(node.childNodes).filter((n) => n.nodeType === 3).map((n) => n.textContent ?? "").join("");
          if (names.some((n) => own.includes(n)) && node.closest("[lang]")?.getAttribute("lang") !== "en") out.push(own.trim());
        }
      }
      return out;
    }, cuts.map((c) => c.nameEn));
    expect(strays).toEqual([]);
  });

  for (const locale of ["en", "km"] as const) {
    test(`${locale}: the compact cut map starts on Rib; each part lists its cuts with photo, code and both prices, Order on Telegram, and links to Our Cuts`, async ({ page }) => {
      const messages = JSON.parse(readFileSync(`messages/${locale}.json`, "utf8"));
      await page.goto(`/${locale}`);
      const map = page.locator("#cut-map");
      await expect(map.getByText(messages.home.cutMap.body, { exact: true })).toHaveCount(1);
      await expect(map.getByRole("link", { name: messages.home.cutMap.link })).toHaveAttribute("href", `/${locale}/business/cuts`);
      // Home has no cut list to filter: Rib is preselected (no prompt).
      await expect(map.locator("h3")).toHaveText(messages.cutMap.parts.rib);
      await expect(map.locator("[data-panel-prompt]")).toHaveCount(0);
      await waitForMotionReady(page);
      for (const part of ["rib", "round", "hind-shank"] as const) {
        await map.locator("[aria-pressed]", { hasText: new RegExp(`^\\d+\\s*${escapeRegExp(messages.cutMap.parts[part])}$`) }).click();
        await expect(map.locator("h3")).toHaveText(messages.cutMap.parts[part]);
        const cuts = getCutsByPart(part);
        const rows = map.locator("[data-panel-cut]");
        await expect(rows).toHaveCount(cuts.length);
        // Names in the page's language, each with our own code, its photo and both prices (the
        // exact amounts are checked in cut-prices.spec.ts); the "Wholesale" label once for the list.
        expect(await rows.locator("[data-cut-name]").allTextContents(), part).toEqual(cuts.map((c) => (locale === "km" && c.nameKm ? c.nameKm : c.nameEn)));
        expect(await rows.locator("[data-cut-code]").allTextContents(), part).toEqual(cuts.map((c) => `${messages.beefCuts.detail.code} ${c.code}`));
        await expect(rows.locator("img")).toHaveCount(cuts.length);
        await expect(rows.locator("[data-price-wholesale]")).toHaveCount(cuts.length);
        await expect(rows.locator("[data-price-retail]")).toHaveCount(cuts.length);
        await expect(map.locator("[data-price-label]")).toHaveCount(1);
        await expect(map.locator("[data-sample-tag], [data-buy-telegram]")).toHaveCount(0);
        // Rows are not controls on Home (no dialog here).
        await expect(rows.getByRole("button")).toHaveCount(0);
        await expect(map.locator("[data-panel-telegram]")).toHaveAttribute("data-panel-telegram", part);
        await expect(map.getByRole("link", { name: messages.cutMap.exploreAll })).toHaveAttribute("href", `/${locale}/business/cuts#${part}`);
      }
    });
  }

  test("'View wholesale pricing' (Home) and 'View cuts and pricing' (For Business) open Our Cuts", async ({ page }) => {
    await page.goto("/en");
    await expect(page.getByRole("link", { name: "View wholesale pricing" })).toHaveAttribute("href", "/en/business/cuts");
    await page.goto("/en/business");
    await expect(page.getByRole("link", { name: "View cuts and pricing" })).toHaveAttribute("href", "/en/business/cuts");
  });
});
