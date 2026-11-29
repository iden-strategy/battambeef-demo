import { expect, test, type Page, type Route } from "@playwright/test";
import { waitForMotionReady } from "./helpers";

// The slow-navigation progress bar (src/components/shell/nav-progress.tsx): shows only when a
// client-side navigation takes longer than about 200 ms, never takes clicks, is hidden from screen
// readers, and goes away when the new page is shown.

const RSC = "**/*_rsc=*";

test.use({ viewport: { width: 1440, height: 900 } });

/** Records when a .nav-progress element is first added to the page, and when the click happened. */
async function recordBar(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { __barAt: number[]; __clickAt: number };
    w.__barAt = [];
    w.__clickAt = 0;
    document.addEventListener("click", () => (w.__clickAt = performance.now()), true);
    new MutationObserver((records) => {
      for (const r of records)
        for (const n of r.addedNodes) if (n instanceof Element && (n.matches(".nav-progress") || n.querySelector(".nav-progress"))) w.__barAt.push(performance.now());
    }).observe(document, { childList: true, subtree: true });
  });
}

const bar = (page: Page) => page.locator(".nav-progress");
const aboutLink = (page: Page) => page.locator("header.site-header").getByRole("link", { name: "About", exact: true });

/**
 * Holds every RSC request (navigations AND prefetches) open until the test calls release(), so a
 * navigation stays "slow" for exactly as long as the assertions need, however loaded the machine
 * is, and no earlier prefetch can make it instant. Install it before page.goto: the links on the
 * first page prefetch their targets as soon as they are in view.
 */
async function holdRsc(page: Page) {
  const held: Route[] = [];
  let open = false;
  await page.route(RSC, (route) => {
    if (open) return route.continue().catch(() => {});
    held.push(route);
  });
  return {
    release: async () => {
      open = true;
      await Promise.all(held.splice(0).map((r) => r.continue().catch(() => {})));
    },
  };
}

test("slow navigation: the bar appears after ~200 ms, takes no clicks, is hidden from screen readers, and goes when the page shows", async ({ page }) => {
  await recordBar(page);
  const rsc = await holdRsc(page);
  await page.goto("/en");
  await waitForMotionReady(page);
  await expect(bar(page)).toHaveCount(0);

  await aboutLink(page).click({ noWaitAfter: true });
  await expect(bar(page)).toBeVisible({ timeout: 10_000 });
  await expect(page).toHaveURL(/\/en$/); // still waiting for the new page

  await expect(bar(page)).toHaveAttribute("aria-hidden", "true");
  await expect(bar(page)).toHaveCSS("pointer-events", "none");
  // Clicks pass through: the element at the bar's position is not the bar.
  const hit = await bar(page).evaluate((el) => {
    const r = el.getBoundingClientRect();
    const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return { onBar: !!top && (el === top || el.contains(top)), fixed: getComputedStyle(el).position, height: r.height };
  });
  expect(hit.onBar).toBe(false);
  expect(hit.fixed).toBe("fixed");
  expect(hit.height).toBeGreaterThanOrEqual(3);
  // It moves (transform only) while waiting.
  await expect(page.locator(".nav-progress-bar")).not.toHaveCSS("animation-name", "none");

  // It showed no earlier than ~200 ms after the click.
  const { barAt, clickAt } = await page.evaluate(() => {
    const w = window as unknown as { __barAt: number[]; __clickAt: number };
    return { barAt: w.__barAt[0], clickAt: w.__clickAt };
  });
  expect(barAt - clickAt).toBeGreaterThanOrEqual(190);

  // The request is let through: the new page is shown and the bar is gone.
  await rsc.release();
  await expect(page).toHaveURL(/\/en\/about$/, { timeout: 15_000 });
  await expect(page.locator("main h1:visible")).toBeVisible();
  await expect(bar(page)).toHaveCount(0);
});

test("fast navigation: the bar never shows for a navigation that has already finished", async ({ page }) => {
  await recordBar(page);
  // When the new page is shown (the URL changes with it), note the time.
  await page.addInitScript(() => {
    const w = window as unknown as { __doneAt: number };
    const start = location.pathname;
    const id = setInterval(() => {
      if (location.pathname !== start) {
        w.__doneAt = performance.now();
        clearInterval(id);
      }
    }, 5);
  });
  await page.goto("/en");
  await waitForMotionReady(page);
  await aboutLink(page).click();
  await expect(page).toHaveURL(/\/en\/about$/);
  await expect(page.locator("main h1:visible")).toBeVisible();
  await page.waitForTimeout(800); // longer than the 200 ms delay: a pending timer would have fired
  const { barAt, doneAt, clickAt } = await page.evaluate(() => {
    const w = window as unknown as { __barAt: number[]; __doneAt: number; __clickAt: number };
    return { barAt: w.__barAt[0], doneAt: w.__doneAt, clickAt: w.__clickAt };
  });
  // On a busy machine a navigation can really take over 200 ms, and then the bar rightly shows.
  // What must never happen: the bar appearing for a navigation that finished before the delay.
  if (barAt !== undefined) expect(doneAt - clickAt, "bar shown although the navigation was fast").toBeGreaterThan(150);
  await expect(bar(page)).toHaveCount(0);
});

test("slow A to B, then a fast navigation back to A: no bar is ever shown on A", async ({ page }) => {
  await recordBar(page);
  const rsc = await holdRsc(page);
  await page.goto("/en");
  await waitForMotionReady(page);

  // A -> B, slow: the bar shows, then goes when B is shown.
  await aboutLink(page).click({ noWaitAfter: true });
  await expect(bar(page)).toBeVisible({ timeout: 10_000 });
  await rsc.release();
  await expect(page).toHaveURL(/\/en\/about$/, { timeout: 15_000 });
  await expect(page.locator("main h1:visible")).toBeVisible();
  await expect(bar(page)).toHaveCount(0);

  // B -> A, fast (no delay any more). The bar was shown while on A earlier; it must not come back.
  await page.unroute(RSC);
  const shownBefore = await page.evaluate(() => (window as unknown as { __barAt: number[] }).__barAt.length);
  await page.locator("header.site-header").getByRole("link", { name: "Best Beef home" }).click();
  await expect(page).toHaveURL(/\/en$/);
  await expect(page.locator("main h1:visible")).toBeVisible();
  // Watch well past the 200 ms delay: a stale bar would appear (or be there) at some point.
  for (let i = 0; i < 8; i++) {
    await expect(bar(page)).toHaveCount(0);
    await page.waitForTimeout(100);
  }
  const shownAfter = await page.evaluate(() => (window as unknown as { __barAt: number[] }).__barAt.length);
  expect(shownAfter, "a bar was added to the page during the fast return to A").toBe(shownBefore);
});

test("links to the same page or to a hash never start the bar", async ({ page }) => {
  await recordBar(page);
  await page.goto("/en/about");
  await waitForMotionReady(page);
  const rsc = await holdRsc(page);
  await aboutLink(page).click({ noWaitAfter: true }); // same page
  await page.locator("#skip-link").focus();
  await page.locator("#skip-link").press("Enter"); // hash link (#main-content)
  await page.waitForTimeout(700);
  expect(await page.evaluate(() => (window as unknown as { __barAt: number[] }).__barAt.length)).toBe(0);
  await rsc.release();
});

test("reduced motion: the bar shows without animation", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const rsc = await holdRsc(page);
  await page.goto("/en");
  await waitForMotionReady(page);
  await aboutLink(page).click({ noWaitAfter: true });
  await expect(bar(page)).toBeVisible({ timeout: 10_000 });
  await expect(page.locator(".nav-progress-bar")).toHaveCSS("animation-name", "none");
  await rsc.release();
  await expect(page).toHaveURL(/\/en\/about$/, { timeout: 15_000 });
  await expect(bar(page)).toHaveCount(0);
});

test("throttled network (real slow connection): the bar shows, then goes when the page shows", async ({ page }) => {
  test.setTimeout(120_000);
  // No prefetch may complete before the throttling starts (a prefetched page would show instantly,
  // and then no bar is needed). Navigation requests pass through, throttled below.
  await page.route(RSC, (route) => (route.request().headers()["next-router-prefetch"] ? route.abort() : route.continue()));
  await page.goto("/en");
  await waitForMotionReady(page);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Network.enable");
  await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 800, downloadThroughput: (200 * 1024) / 8, uploadThroughput: (200 * 1024) / 8 });
  // A page that was not prefetched: the business cuts page, reached via its direct link on the home page.
  await page.locator("header.site-header").getByRole("link", { name: "Order Inquiry", exact: true }).click({ noWaitAfter: true });
  await expect(bar(page)).toBeVisible({ timeout: 10_000 });
  await expect(page).toHaveURL(/\/en\/contact$/, { timeout: 60_000 });
  await expect(page.locator("main h1:visible")).toBeVisible({ timeout: 60_000 });
  await expect(bar(page)).toHaveCount(0);
});
