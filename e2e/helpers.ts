import type { Locator, Page } from "@playwright/test";

/**
 * The language an element is read in: its own lang or the nearest ancestor's (translated text
 * carries no lang of its own and inherits <html lang="km">; only English fallbacks say "en").
 */
export const effectiveLang = (locator: Locator) =>
  locator.evaluate((el) => el.closest('[lang]:not([lang=""])')?.getAttribute("lang") ?? null);

// Shared waits for the e2e specs: real signals from the page, never fixed sleeps.

/** Text safe to put inside `new RegExp(...)` (cut names contain parentheses, e.g. "Ribeye (cube roll)"). */
export const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * The page is hydrated and its motion is live: useInViewReveal marks <html> "motion-ready" once
 * React runs (it also cancels the CSS no-JS failsafe). Header hiding, pointer effects, carousels
 * and in-view reveals only react after this.
 */
export async function waitForMotionReady(page: Page) {
  await page.waitForFunction(() => document.documentElement.classList.contains("motion-ready"));
}

type ShiftWatch = {
  shifts: { value: number; start: number; textOnly: boolean; desc: string }[];
  windows: [number, number][];
  open: number | null;
};

/** The documented font-swap trade-off (Montserrat is `display: swap`); same figure as font-swap.spec.ts. */
export const FONT_SWAP_BUDGET = 0.005;

/**
 * Init script (page.addInitScript): records every layout shift, and when the page's web fonts were
 * loading. A late font arrival re-wraps text after first paint; how late depends on machine load, so a
 * test that demands "CLS 0" must not count it as a layout bug. Read the result with readLayoutShifts.
 */
export function watchLayoutShifts() {
  const w = window as unknown as { __shiftWatch: ShiftWatch };
  const watch: ShiftWatch = (w.__shiftWatch = { shifts: [], windows: [], open: null });
  document.fonts.addEventListener("loading", () => {
    if (watch.open === null) watch.open = performance.now();
  });
  document.fonts.addEventListener("loadingdone", () => {
    if (watch.open !== null) watch.windows.push([watch.open, performance.now()]);
    watch.open = null;
  });
  new PerformanceObserver((list) => {
    for (const e of list.getEntries() as (PerformanceEntry & { value: number; hadRecentInput: boolean; sources?: { node?: Node }[] })[]) {
      if (e.hadRecentInput) continue;
      const sources = e.sources ?? [];
      const nodes = sources.map((s) => (s.node instanceof Element ? `${s.node.tagName}.${String(s.node.className)}`.slice(0, 80) : String(s.node)));
      watch.shifts.push({
        value: e.value,
        start: e.startTime,
        textOnly: sources.length > 0 && sources.every((s) => s.node instanceof Text),
        desc: `${e.value.toFixed(4)} @${Math.round(e.startTime)}ms ${nodes.join(" | ")}`,
      });
    }
  }).observe({ type: "layout-shift", buffered: true });
}

/**
 * Layout shifts since load, split in two: `cls` is every shift that is not a font swap (expect 0), and
 * `fontSwap` is the text-only shifts that fall inside a font-loading window (expect within
 * FONT_SWAP_BUDGET; font-swap.spec.ts owns that trade-off). `shifts` lists both for failure messages.
 */
export async function readLayoutShifts(page: Page) {
  return page.evaluate(() => {
    const watch = (window as unknown as { __shiftWatch: ShiftWatch }).__shiftWatch;
    const PAD = 100; // the frame(s) after the last font file arrived
    let cls = 0;
    let fontSwap = 0;
    const shifts: string[] = [];
    for (const s of watch.shifts) {
      const inFontWindow = (watch.open !== null && s.start >= watch.open) || watch.windows.some(([a, b]) => s.start >= a && s.start <= b + PAD);
      const isFontSwap = s.textOnly && inFontWindow;
      if (isFontSwap) fontSwap += s.value;
      else cls += s.value;
      shifts.push(`${isFontSwap ? "[font swap] " : ""}${s.desc}`);
    }
    return { cls, fontSwap, shifts };
  });
}

/**
 * Wait for `n` real animation frames: after an instant scroll, scroll-linked effects (parallax,
 * IntersectionObserver callbacks) have run by the time two frames have painted.
 */
export async function nextFrames(page: Page, n = 2) {
  await page.evaluate(
    (count) =>
      new Promise<void>((resolve) => {
        let left = count;
        const tick = () => (--left <= 0 ? resolve() : requestAnimationFrame(tick));
        requestAnimationFrame(tick);
      }),
    n,
  );
}

export type WindowOpenCall = { url: string; target: string; features: string };

/**
 * The order forms open Telegram with window.open. Tests never reach Telegram: an init script swaps
 * window.open for a recorder (nothing opens, no request is made), and any request to t.me is aborted
 * as a second guard. Read the calls with readWindowOpens.
 */
export async function recordWindowOpen(page: Page) {
  await page.route(/^https:\/\/t\.me\//, (route) => route.abort());
  await page.addInitScript(() => {
    const w = window as unknown as { __opens: { url: string; target: string; features: string }[] };
    w.__opens = [];
    window.open = (url?: string | URL, target?: string, features?: string) => {
      w.__opens.push({ url: String(url ?? ""), target: target ?? "", features: features ?? "" });
      return null;
    };
  });
}

export const readWindowOpens = (page: Page) => page.evaluate(() => (window as unknown as { __opens: WindowOpenCall[] }).__opens);

/**
 * The page has finished starting up: hydrated (motion-ready), every web font loaded and two frames
 * painted since. Layout measurements taken after this are final, however slow the machine is.
 */
export async function waitForSettledPage(page: Page) {
  await waitForMotionReady(page);
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await nextFrames(page, 2);
}
