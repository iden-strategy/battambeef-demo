import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { effectiveLang, FONT_SWAP_BUDGET, readLayoutShifts, waitForMotionReady, watchLayoutShifts } from "./helpers";

// Farm to Table, the section of the About page (#farm-to-table): the journey (desktop sticky
// stage vs stacked blocks), the 72-hour dial, navigation away and back, reduced motion and Khmer.
// Scroll performance: perf.spec.ts. The GSAP chunk loads only once the journey is near the screen,
// so desktop tests open the page at the section and wait for the timeline to start.

const URL_EN = "/en/about#farm-to-table";
const desktop = (page: Page) => page.locator('[data-journey="desktop"]');
/** The desktop timeline is set up (JourneyPinned marks the track). */
const waitPinned = (page: Page) => expect(page.locator('[data-journey="desktop"][data-pinned]')).toBeAttached();
const stacked = (page: Page) => page.locator('[data-journey="stacked"]');
const stage = (page: Page) => page.locator('[data-journey="desktop"] > div'); // the sticky element
const activeStep = (page: Page) => page.locator('[data-rail-step][aria-current="step"]').getAttribute("data-rail-step");
const SCRUB_SETTLE = 900; // scrub smoothing is 0.5s

async function scrollToY(page: Page, y: number, settle = SCRUB_SETTLE) {
  await page.evaluate((top) => window.scrollTo({ top, behavior: "instant" }), y);
  await page.waitForTimeout(settle);
}

/** The desktop track's position on the page and the scroll range over which the stage is held. */
async function track(page: Page) {
  return desktop(page).evaluate((el: HTMLElement) => {
    const top = el.getBoundingClientRect().top + window.scrollY;
    return { top, range: el.offsetHeight - window.innerHeight, vh: window.innerHeight };
  });
}

/** Scroll to a point in the journey: t = 0 … 5 in stage units (stage i is held around t = i + 0.6). */
async function scrollToStage(page: Page, t: number) {
  const { top, range } = await track(page);
  await scrollToY(page, top + (t / 5) * range);
}

/**
 * The journey has reached scroll position `minY` and then stood still: scroll position and rail fill
 * (which follows the scrubbed timeline) unchanged for 10 consecutive frames. Counted in frames, not
 * milliseconds, so a slow machine only makes it wait longer.
 */
async function waitForJourneyToRestBeyond(page: Page, minY: number) {
  await page.evaluate(() => delete (window as unknown as { __rest?: unknown }).__rest);
  await page.waitForFunction(
    (min) => {
      const w = window as unknown as { __rest?: { y: number; fill: string; still: number } };
      const y = window.scrollY;
      const fill = getComputedStyle(document.querySelector("[data-rail-fill]")!).transform;
      const prev = w.__rest;
      w.__rest = { y, fill, still: prev && prev.y === y && prev.fill === fill ? prev.still + 1 : 0 };
      return y >= min && w.__rest.still >= 10;
    },
    minY,
    { polling: "raf" },
  );
}

/**
 * Nothing is left that would make the journey re-measure itself (ScrollTrigger.refresh): fonts are in,
 * every image near the screen has loaded, and for 30 frames no image has finished loading and the page
 * has not changed height. A refresh that lands during the rail buttons' smooth scroll cuts that
 * scroll short, so the test presses the button only after this. Counted in frames, not milliseconds.
 */
async function waitForJourneyLayoutQuiet(page: Page) {
  await page.evaluate(() => {
    const w = window as unknown as { __quiet?: unknown; __loads?: number; __loadsHooked?: boolean };
    delete w.__quiet;
    if (!w.__loadsHooked) {
      w.__loadsHooked = true;
      w.__loads = 0;
      document.addEventListener("load", () => void (w.__loads = (w.__loads ?? 0) + 1), true);
    }
    return document.fonts.ready.then(() => undefined);
  });
  await page.waitForFunction(
    () => {
      const w = window as unknown as { __quiet?: { h: number; loads: number; still: number }; __loads: number };
      const h = document.getElementById("main-content")!.offsetHeight;
      const pending = [...document.querySelectorAll<HTMLImageElement>("img")].some((img) => {
        const r = img.getBoundingClientRect();
        return !img.complete && r.bottom > -1250 && r.top < innerHeight + 1250; // inside the lazy-load distance
      });
      const prev = w.__quiet;
      const same = !pending && prev && prev.h === h && prev.loads === w.__loads;
      w.__quiet = { h, loads: w.__loads, still: same ? prev.still + 1 : 0 };
      return w.__quiet.still >= 30;
    },
    undefined,
    { polling: "raf" },
  );
}

async function panelOpacities(page: Page) {
  return page.locator("[data-panel]").evaluateAll((els) => els.map((e) => Number(getComputedStyle(e).opacity)));
}

async function noSidewaysScroll(page: Page) {
  return page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
}

// Deep links (old /farm-to-table redirects to #farm-to-table; the home page links there too).
// The browser jumps to the anchor on load; nothing afterwards (late images, fonts, deferred
// sections, the GSAP timeline being set up and re-measured) may move the page or the target.
test.describe("farm to table: deep links land still, below the header", () => {
  for (const { width, height } of [
    { width: 1440, height: 900 },
    { width: 390, height: 844 },
  ]) {
    for (const hash of ["#farm-to-table", "#journey", "#chill"]) {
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

        // The page really scrolled to the target, and the target is on screen.
        const { top } = samples.at(-1)!;
        expect(samples.at(-1)!.scrollY).toBeGreaterThan(0);
        expect(top).toBeLessThan(height / 2);

        // Below the header: under its visible bottom edge (0 if it has slid away).
        const headerBottom = await page.locator("header.site-header").evaluate((el) => Math.max(0, el.getBoundingClientRect().bottom));
        expect(top).toBeGreaterThanOrEqual(headerBottom - 0.5);

        // Fonts arrive after first paint under load; that swap is budgeted in font-swap.spec.ts.
        const { cls, fontSwap, shifts } = await readLayoutShifts(page);
        expect(cls, shifts.join("\n")).toBe(0);
        expect(fontSwap, shifts.join("\n")).toBeLessThanOrEqual(FONT_SWAP_BUDGET);
      });
    }
  }

  test("1440px: GSAP adds no pin-spacer and changes no layout (CSS sticky only)", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(URL_EN);
    await waitPinned(page);
    await expect(page.locator(".pin-spacer")).toHaveCount(0);
    const track = await desktop(page).evaluate((el: HTMLElement) => ({
      parent: el.parentElement!.className,
      style: el.getAttribute("style") ?? "",
      stageStyle: el.firstElementChild?.getAttribute("style") ?? "",
      stagePosition: getComputedStyle(el.firstElementChild!).position,
    }));
    expect(track.parent).not.toContain("pin-spacer");
    expect(track.style).not.toMatch(/position|padding|height|top/);
    expect(track.stageStyle).not.toMatch(/position|transform|top|width|height/);
    expect(track.stagePosition).toBe("sticky");
  });
});

test.describe("farm to table: right version per screen", () => {
  const cases = [
    { width: 360, height: 780, version: "stacked" },
    { width: 390, height: 844, version: "stacked" },
    { width: 768, height: 1024, version: "stacked" },
    { width: 1024, height: 768, version: "desktop" },
    { width: 1280, height: 800, version: "desktop" },
    { width: 1440, height: 900, version: "desktop" },
  ] as const;

  for (const { width, height, version } of cases) {
    test(`${width}px: ${version} version, no sideways scroll`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await page.goto(URL_EN);
      await expect(desktop(page)).toBeVisible({ visible: version === "desktop" });
      await expect(stacked(page)).toBeVisible({ visible: version === "stacked" });
      expect(await noSidewaysScroll(page)).toBeLessThanOrEqual(0);
      // Scroll the whole page once; nothing may push the page wider on the way.
      const h = await page.evaluate(() => document.documentElement.scrollHeight);
      for (let y = 0; y < h; y += height) await scrollToY(page, y, 60);
      expect(await noSidewaysScroll(page)).toBeLessThanOrEqual(0);
    });
  }
});

test.describe("farm to table: desktop journey", () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(URL_EN);
    await waitPinned(page);
  });

  test("the stage stays in view for the whole journey, with no jump at the start or end", async ({ page }) => {
    // Sticky silently breaks if any ancestor hides or scrolls its overflow.
    const offenders = await stage(page).evaluate((el) => {
      const out: string[] = [];
      for (let p = el.parentElement; p; p = p.parentElement) {
        const s = getComputedStyle(p);
        const ok = (v: string) => v === "visible" || v === "clip";
        if (!ok(s.overflowX) || !ok(s.overflowY)) out.push(`${p.tagName.toLowerCase()} ${s.overflowX}/${s.overflowY}`);
      }
      return out;
    });
    expect(offenders).toEqual([]);

    const { top, range, vh } = await track(page);
    expect(range).toBeGreaterThan(vh * 3.5); // about 4 screen heights

    // Before the hold: the stage moves with the page.
    await scrollToY(page, top - 300, 100);
    expect((await stage(page).boundingBox())!.y).toBeCloseTo(300, 0);

    // During: held at the top of the screen, every step of the way.
    for (const f of [0, 0.05, 0.2, 0.4, 0.6, 0.8, 0.95, 1]) {
      await scrollToY(page, top + f * range, 100);
      const box = (await stage(page).boundingBox())!;
      expect(Math.abs(box.y), `at ${f}`).toBeLessThanOrEqual(1);
      expect(box.height).toBeCloseTo(vh, 0);
    }

    // After: it scrolls away with the page, continuously (no jump).
    await scrollToY(page, top + range + 300, 100);
    expect((await stage(page).boundingBox())!.y).toBeCloseTo(-300, 0);
  });

  test("each stage becomes active in turn: rail, photo and text", async ({ page }) => {
    for (let i = 0; i < 5; i++) {
      await scrollToStage(page, i + 0.6);
      expect(await activeStep(page)).toBe(String(i));
      const opacities = await panelOpacities(page);
      expect(opacities[i], `panel ${i}`).toBeCloseTo(1, 1);
      opacities.forEach((o, j) => j !== i && expect(o, `panel ${j} hidden at stage ${i}`).toBeLessThan(0.05));
      // Screen readers get only the stage on screen (text and photo layer).
      for (const sel of ["[data-panel]", "[data-layer]"]) {
        const hidden = await page.locator(sel).evaluateAll((els) => els.map((e) => e.getAttribute("aria-hidden")));
        expect(hidden, `${sel} at stage ${i}`).toEqual(hidden.map((_, j) => (j === i ? null : "true")));
      }
      // Photo layers up to i are open, later ones closed.
      const clips = await page.locator("[data-layer]").evaluateAll((els) => els.map((e) => getComputedStyle(e).clipPath));
      clips.forEach((c, j) => {
        if (j === 0) return;
        if (j <= i) expect(c, `layer ${j}`).toMatch(/inset\(0(px|%)?\)|^none$/);
        else expect(c, `layer ${j}`).toMatch(/inset\(100%/);
      });
    }
  });

  test("fast scrolling down and back up both end in the right state", async ({ page }) => {
    const { top, range } = await track(page);
    await scrollToY(page, top - 200, 100);
    for (let k = 0; k < 20; k++) await page.mouse.wheel(0, 500);
    await page.waitForFunction((end) => window.scrollY > end, top + range);
    await page.waitForTimeout(SCRUB_SETTLE);
    expect(await activeStep(page)).toBe("4");
    expect((await panelOpacities(page))[4]).toBeCloseTo(1, 1);

    for (let k = 0; k < 25; k++) await page.mouse.wheel(0, -500);
    await page.waitForFunction((start) => window.scrollY < start, top);
    await page.waitForTimeout(SCRUB_SETTLE);
    expect(await activeStep(page)).toBe("0");
    const opacities = await panelOpacities(page);
    expect(opacities[0]).toBeCloseTo(1, 1);
    expect(Math.max(...opacities.slice(1))).toBeLessThan(0.05);
  });

  test("rail buttons jump to a stage (keyboard)", async ({ page }) => {
    await scrollToStage(page, 0.2);
    const third = page.locator('[data-rail-step="2"]');
    await expect(third).toHaveAccessibleName("Go to stage 3: Chilled for 72 hours");
    await waitForJourneyLayoutQuiet(page);
    await third.focus();
    const { top, range } = await track(page);
    await page.keyboard.press("Enter");
    // The button starts the browser's smooth scroll (to t = 2.3 of the 5 stage units) and the stage
    // follows through the 0.5 s scrub: both slow down on a busy machine. Wait until the scroll has
    // arrived in stage 3 and everything has come to rest, then read the stage.
    await waitForJourneyToRestBeyond(page, top + (2.2 / 5) * range);
    expect(await activeStep(page)).toBe("2");
  });
});

test.describe("farm to table: phones", () => {
  test("stacked blocks with a sticky progress bar that follows the stage", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(URL_EN);
    const bar = page.locator(".journey-bar");
    const blocks = page.locator("[data-block]");
    await expect(blocks).toHaveCount(5);

    for (const i of [0, 2, 4]) {
      // Put the middle of block i at the middle of the screen.
      const y = await blocks.nth(i).evaluate((el: HTMLElement) => el.getBoundingClientRect().top + scrollY + el.offsetHeight / 2 - innerHeight / 2);
      await scrollToY(page, y, 500);
      await expect(bar).toBeInViewport();
      const barTop = (await bar.boundingBox())!.y;
      expect(barTop).toBeGreaterThanOrEqual(-1);
      expect(barTop).toBeLessThanOrEqual(64 + 1); // under the header, or at the top when it hides
      await expect(page.locator("[data-bar-label][data-current]")).toHaveText(`Stage ${i + 1} of 5 · ${["Raising", "Processing", "Chilling", "Cutting", "Delivery"][i]}`);
    }
  });
});

// The progress bar's label and segments stay hidden until the web fonts are ready (or 3 s have
// passed), so a late font swap can't shift them. Only the bar's own elements are checked here:
// slow fonts also cause tiny shifts elsewhere on the page, a separate known issue.
test.describe("farm to table: progress bar with slow fonts", () => {
  test.use({ viewport: { width: 390, height: 844 } });
  const FONTS = "**/_next/static/media/*.woff2";

  /** Counts layout shifts whose source is the bar or something inside it. */
  async function watchBarShifts(page: Page) {
    await page.addInitScript(() => {
      const w = window as unknown as { __barShifts: number };
      w.__barShifts = 0;
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries() as (PerformanceEntry & { sources?: { node: Node | null }[] })[]) {
          const bar = document.querySelector(".journey-bar");
          if (bar && entry.sources?.some((s) => s.node && bar.contains(s.node))) w.__barShifts++;
        }
      }).observe({ type: "layout-shift", buffered: true });
    });
    return () => page.evaluate(() => (window as unknown as { __barShifts: number }).__barShifts);
  }

  const barContents = (page: Page) => page.locator(".journey-bar [data-bar-label][data-current]");

  test("fonts delayed by 1.5 s: the bar does not shift and shows once they arrive", async ({ page }) => {
    const shifts = await watchBarShifts(page);
    await page.route(FONTS, async (route) => {
      await new Promise((r) => setTimeout(r, 1500));
      await route.continue().catch(() => {});
    });
    await page.goto("/en/about#journey", { waitUntil: "domcontentloaded" });
    // The bar shows once the fonts are in, or 3 s after hydration at the latest: so wait for
    // hydration first, then the 5 s that follow are enough whatever the machine load.
    await waitForMotionReady(page);
    await expect(barContents(page)).toBeVisible();
    await expect(page.locator(".journey-bar > *").first()).toHaveCSS("opacity", "1");
    await page.waitForTimeout(500); // let any late shift be reported
    expect(await shifts()).toBe(0);
  });

  test("fonts never arrive: the 3 s fallback shows the bar (within 4.5 s of hydration)", async ({ page }) => {
    const shifts = await watchBarShifts(page);
    await page.route(FONTS, () => {
      /* never answered */
    });
    await page.goto("/en/about#journey", { waitUntil: "domcontentloaded" });
    // Time is measured from hydration (the 3 s timer starts there), not from page load, so a slow
    // machine can't fail the test just by hydrating late.
    await waitForMotionReady(page);
    const hydrated = Date.now();
    await page.waitForTimeout(2000);
    await expect(barContents(page)).toBeHidden(); // still hidden: only the 3 s timer can show it
    await expect(barContents(page)).toBeVisible({ timeout: 4500 - (Date.now() - hydrated) });
    await expect(page.locator(".journey-bar > *").first()).toHaveCSS("opacity", "1");
    expect(await shifts()).toBe(0);
  });
});

test.describe("farm to table: navigation", () => {
  test("the trigger-count test hook is absent for normal visitors", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(URL_EN);
    await expect(page.locator("[data-rail-step]").first()).toBeAttached();
    await page.waitForTimeout(500);
    await expect(page.locator("[data-scroll-triggers]")).toHaveCount(0);
  });

  test("leaving and coming back keeps exactly one set of triggers, and the journey still works", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.addInitScript(() => ((window as { __BB_E2E__?: boolean }).__BB_E2E__ = true));
    await page.goto(URL_EN);
    const root = page.locator("[data-scroll-triggers]");
    const first = await root.getAttribute("data-scroll-triggers");
    expect(Number(first)).toBeGreaterThan(0);

    const nav = page.getByRole("navigation", { name: "Main" });
    for (let round = 0; round < 2; round++) {
      // The page is scrolled into the journey, where the header has slid away: back to the top.
      await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
      await expect(page.locator('header.site-header:not([data-hidden="true"])')).toBeVisible();
      await nav.getByRole("link", { name: "For Business" }).click();
      await expect(page).toHaveURL(/\/en\/business$/);
      await nav.getByRole("link", { name: "About" }).click();
      await expect(page).toHaveURL(/\/en\/about$/);
      await page.waitForTimeout(800); // page transition
      // Back at the top of About: the animation starts once the journey comes near.
      await page.locator("#journey").evaluate((el) => el.scrollIntoView({ behavior: "instant" }));
      await expect(root.locator("visible=true")).toHaveCount(1);
      await expect(root).toHaveAttribute("data-scroll-triggers", first!);
    }

    await scrollToStage(page, 3.6);
    expect(await activeStep(page)).toBe("3");
    expect(Math.abs((await stage(page).boundingBox())!.y)).toBeLessThanOrEqual(1);
  });
});

test.describe("farm to table: reduced motion", () => {
  test.use({ reducedMotion: "reduce" });

  for (const width of [390, 1440]) {
    test(`${width}px: stacked blocks, no held stage, full dial`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(URL_EN);
      await expect(desktop(page)).toBeHidden();
      await expect(stacked(page)).toBeVisible();

      await page.locator("#chill").scrollIntoViewIfNeeded();
      await expect(page.locator("#chill .tabular > span[aria-hidden]")).toHaveText("72");
      // The short reduced-motion fade has to finish before every tick reads opacity 1.
      await expect
        .poll(() => page.locator(".dial-lit > line").evaluateAll((els) => ({ ticks: els.length, lit: els.filter((e) => getComputedStyle(e).opacity === "1").length })))
        .toEqual({ ticks: 72, lit: 72 });

      // The progress bar still follows the stage, whole segments at a time: the first two
      // segments are filled once the scroll has been handled, the other three stay empty.
      const block = page.locator("[data-block]").nth(1);
      const y = await block.evaluate((el: HTMLElement) => el.getBoundingClientRect().top + scrollY + el.offsetHeight / 2 - innerHeight / 2);
      await scrollToY(page, y, 0);
      await expect
        .poll(async () => {
          const widths = await page.locator("[data-seg-fill]").evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().width)));
          return widths.map((w) => w > 0);
        })
        .toEqual([true, true, false, false, false]);
    });
  }
});

test.describe("farm to table: dial and surfaces", () => {
  test("the dial counts to 72 and lights all 72 ticks; the header turns light over it", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(URL_EN);
    await waitPinned(page);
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

    await scrollToStage(page, 2.6);
    await page.mouse.wheel(0, -50);
    await expect(page.locator("header.site-header")).toHaveAttribute("data-theme", "dark");
  });
});

test.describe("farm to table: Khmer", () => {
  for (const width of [390, 1440]) {
    test(`${width}px: renders in Khmer (not marked English), nothing overflows`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto("/km/about#farm-to-table");
      await expect(page.locator("html")).toHaveAttribute("lang", "km");
      await expect(page.locator("h1")).toBeVisible();
      // The section heading is an h2 now (About's hero holds the page's only h1).
      await expect(page.locator("h1")).toHaveCount(1);
      // The section is translated: its heading and stage titles are Khmer, not English fallback.
      const heading = page.locator("#farm-to-table-heading");
      await expect(heading).toContainText(/[ក-៿]/);
      expect(await effectiveLang(heading)).toBe("km");
      const h3 = page.locator("h3:visible").first();
      await expect(h3).toContainText(/[ក-៿]/);
      expect(await effectiveLang(h3)).toBe("km");
      expect(await noSidewaysScroll(page)).toBeLessThanOrEqual(0);
      const clipped = await page.locator(":is(h1, h2, h3, [data-panel] p, [data-block] p):not(.sr-only)").evaluateAll((els) =>
        els.filter((e) => (e as HTMLElement).offsetParent && e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent),
      );
      expect(clipped).toEqual([]);
    });
  }
});

test.describe("farm to table: desktop failsafe", () => {
  const TITLES = ["Raised in Cambodia", "Slaughter and processing", "Chilled for 72 hours", "Cut and packed", "Delivery"];

  /** Product of the opacities of an element and all its ancestors: what the eye actually gets. */
  const seenOpacity = (el: Element) => {
    let o = 1;
    for (let e: Element | null = el; e; e = e.parentElement) o *= Number(getComputedStyle(e).opacity);
    return o;
  };

  async function expectAllStagesReadable(page: Page) {
    await expect(desktop(page)).toBeHidden();
    await expect(stacked(page)).toBeVisible();
    const blocks = page.locator("[data-block]");
    await expect(blocks).toHaveCount(5);
    for (let i = 0; i < 5; i++) {
      const block = blocks.nth(i);
      await block.scrollIntoViewIfNeeded();
      await expect(block.locator("h3")).toHaveText(TITLES[i]);
      for (const text of [block.locator("h3"), block.locator("p.body-lg")]) {
        await expect.poll(() => text.evaluate(seenOpacity), { message: `stage ${i + 1} text`, timeout: 3000 }).toBeGreaterThan(0.99);
      }
    }
    await expect(page.getByText("Something went wrong")).toHaveCount(0);
  }

  test("GSAP chunk blocked: the stacked version takes over, all five stages readable", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    // The chunk(s) holding GSAP/ScrollTrigger, found once in the build output. Only those are
    // aborted and every other file passes straight through: fetching and scanning every chunk
    // inside the route handler slowed the page enough, on a busy machine, for the 6 s
    // "app-stalled" failsafe to take over first, and then the GSAP chunk is never even requested.
    const chunkDir = ".next/static/chunks";
    const gsapChunks = new Set(
      readdirSync(chunkDir, { recursive: true, encoding: "utf8" })
        .map((p) => p.replaceAll("\\", "/"))
        .filter((p) => p.endsWith(".js") && readFileSync(join(chunkDir, p), "utf8").includes("ScrollTrigger")),
    );
    expect(gsapChunks.size, "the build has a chunk with ScrollTrigger").toBeGreaterThan(0);
    let blocked = 0;
    await page.route(/\/_next\/static\/chunks\/.+\.js(\?.*)?$/, (route) => {
      const file = new URL(route.request().url()).pathname.replace(/^.*\/_next\/static\/chunks\//, "");
      if (!gsapChunks.has(file)) return route.continue();
      blocked++;
      return route.abort();
    });
    await page.goto(URL_EN);
    // The journey only reacts to the failed chunk once the app has hydrated; start the wait there.
    await waitForMotionReady(page);
    await expect(page.locator("html")).toHaveClass(/\bjourney-fallback\b/);
    expect(blocked).toBeGreaterThan(0);
    await expectAllStagesReadable(page);
  });

  test("the app never starts: the stacked version shows after the failsafe, all five stages readable", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.route(/\/_next\/static\/chunks\/.+\.js(\?.*)?$/, (route) => route.abort());
    await page.goto(URL_EN);
    // Before the failsafe: the desktop version (as for every desktop visitor before the app starts).
    await expect(desktop(page)).toBeVisible();
    await expect(page.locator("html")).toHaveClass(/\bapp-stalled\b/, { timeout: 8000 });
    await expect(page.locator(".journey-bar")).toBeHidden(); // it needs the script to mean anything
    await expectAllStagesReadable(page);
  });
});

test.describe("farm to table: GSAP only for the desktop journey", () => {
  for (const { width, height, expected } of [
    { width: 390, height: 844, expected: false },
    { width: 1440, height: 900, expected: true },
  ]) {
    test(`${width}px: GSAP ${expected ? "is" : "is never"} downloaded`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      const bodies: Promise<string>[] = [];
      page.on("response", (r) => {
        if (r.url().endsWith(".js")) bodies.push(r.text().catch(() => ""));
      });
      await page.goto(URL_EN, { waitUntil: "networkidle" });
      await page.mouse.wheel(0, 3000);
      await page.waitForTimeout(500);
      const hasGsap = (await Promise.all(bodies)).some((b) => b.includes("ScrollTrigger"));
      expect(hasGsap).toBe(expected);
    });
  }

  test("1440px: not downloaded at the top of About, only once the journey comes near", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const bodies: Promise<string>[] = [];
    page.on("response", (r) => {
      if (r.url().endsWith(".js")) bodies.push(r.text().catch(() => ""));
    });
    const hasGsap = async () => (await Promise.all(bodies)).some((b) => b.includes("ScrollTrigger"));
    await page.goto("/en/about", { waitUntil: "networkidle" });
    await page.waitForTimeout(500);
    expect(await hasGsap()).toBe(false);
    await page.locator("#journey").evaluate((el) => el.scrollIntoView({ behavior: "instant" }));
    await waitPinned(page);
    expect(await hasGsap()).toBe(true);
  });
});

// V2: the visible "Images are illustrations." note is gone; the alt text still says "Illustration:".
test.describe("journey photos: illustration alt text, no visible note", () => {
  const ALTS = /^Illustration: /;

  for (const [width, version] of [[1440, "desktop"], [390, "stacked"]] as const) {
    test(`${width}px: five 4:5 photos with "Illustration:" alt text, no visible note`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(URL_EN);
      const root = version === "desktop" ? desktop(page) : stacked(page);
      await root.scrollIntoViewIfNeeded();
      const imgs = root.locator("img");
      await expect(imgs).toHaveCount(5);
      for (const alt of await imgs.evaluateAll((els) => els.map((e) => e.getAttribute("alt") ?? ""))) {
        expect(alt).toMatch(ALTS);
        expect(alt.toLowerCase()).not.toMatch(/\bour\b/);
      }
      await expect(root.locator("[data-illustration-note]")).toHaveCount(0);
      await expect(root.getByText("Images are illustrations")).toHaveCount(0);
      await expect(root.getByText("Photo coming soon")).toHaveCount(0);
    });
  }

  test("Home preview: the same images, labelled in their alt text, no note", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/en");
    const section = page.locator("section", { has: page.locator("#farm-heading") });
    await section.scrollIntoViewIfNeeded();
    const imgs = section.locator("img");
    await expect(imgs).toHaveCount(4);
    // The raising stage is a temporary engraved-steer crop (no live-cow photo, boss rule G6).
    await expect(imgs.first()).toHaveAttribute("src", /steer-engraving-2000\.webp/);
    await expect(imgs.first()).toHaveCSS("object-position", "0% 50%");
    await expect(imgs.first()).toHaveAttribute("alt", ALTS);
    for (const alt of await imgs.evaluateAll((els) => els.map((e) => e.getAttribute("alt") ?? ""))) expect(alt).toMatch(ALTS);
    await expect(section.locator("[data-illustration-note]")).toHaveCount(0);
    // The chilling step keeps its 72-hour count over the photo.
    await expect(section.getByText("hours", { exact: true })).toBeVisible();
    // The statement's third pill is the cold-room photo (no snowflake placeholder).
    await expect(page.locator("#statement-heading img[src*='pill-chilled']")).toHaveCount(1);
  });

  // Boss rule G6: no real cow or cattle photo on the site (Round D2).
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
      const OLD = /pill-cow|hero-wide|journey-raising/;
      expect(srcs.filter((s) => OLD.test(decodeURIComponent(s)))).toEqual([]);
      expect(requested.filter((u) => OLD.test(decodeURIComponent(u)))).toEqual([]);
    });
  }
});
