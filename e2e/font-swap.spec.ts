import { expect, test } from "@playwright/test";

// A late web-font swap must not move anything. The font files are delayed 1.5 s, so the page is
// painted and settled in the fallback font first; when the brand font arrives, nothing may shift
// (within the budget per case below) and an anchor target must stay put.

// next/font files (/_next/static/media) and the self-hosted Khmer files (/fonts).
const FONTS = "**/*.woff2";

// Budget per case. Deliberate, documented trade-off: Montserrat stays on font-display "swap" so the
// brand font shows on the very first visit, and its fallback ("Montserrat Tuned" in globals.css) is
// tuned by measurement but cannot match every string exactly, so a few English cases keep a tiny
// shift (at most 0.005). Before the tuned fallback the same cases shifted by up to 0.038 (390px
// #chill), so this budget guards against regressions. Cases that are already 0 must stay 0.
const SMALL = 0.005;
const CASES = [
  { width: 1440, url: "/en/about#farm-to-table", hash: "#farm-to-table", max: SMALL },
  { width: 1440, url: "/en/about#journey", hash: "#journey", max: 0 },
  { width: 1440, url: "/en/about#chill", hash: "#chill", max: SMALL },
  { width: 390, url: "/en/about#farm-to-table", hash: "#farm-to-table", max: SMALL },
  { width: 390, url: "/en/about#journey", hash: "#journey", max: 0 },
  { width: 390, url: "/en/about#chill", hash: "#chill", max: SMALL },
  { width: 390, url: "/en", hash: "", max: SMALL },
  { width: 1440, url: "/en", hash: "", max: SMALL },
  { width: 390, url: "/km/about", hash: "", max: 0 },
];

for (const c of CASES) {
  test(`fonts delayed 1.5 s, ${c.width}px ${c.url}: CLS at most ${c.max}, target does not move`, async ({ page }) => {
    await page.setViewportSize({ width: c.width, height: c.width > 800 ? 900 : 844 });
    await page.addInitScript(() => {
      const w = window as unknown as { __cls: number; __shifts: string[] };
      w.__cls = 0;
      w.__shifts = [];
      new PerformanceObserver((list) => {
        for (const e of list.getEntries() as (PerformanceEntry & { value: number; hadRecentInput: boolean; sources?: { node?: Node }[] })[]) {
          if (e.hadRecentInput) continue;
          w.__cls += e.value;
          const nodes = (e.sources ?? []).map((s) => (s.node instanceof Element ? `${s.node.tagName}.${String(s.node.className)}`.slice(0, 80) : String(s.node)));
          w.__shifts.push(`${e.value.toFixed(4)} @${Math.round(e.startTime)}ms ${nodes.join(" | ")}`);
        }
      }).observe({ type: "layout-shift", buffered: true });
    });
    await page.route(FONTS, async (route) => {
      await new Promise((r) => setTimeout(r, 1500));
      await route.continue().catch(() => {});
    });
    await page.goto(c.url, { waitUntil: "load" });

    // Sample the target (or the first heading) and scroll position for 3 s: covers the late swap.
    const target = c.hash ? page.locator(c.hash) : page.locator("h1").first();
    const samples: { top: number; scrollY: number }[] = [];
    for (let i = 0; i <= 30; i++) {
      samples.push(await target.evaluate((el) => ({ top: el.getBoundingClientRect().top, scrollY: window.scrollY })));
      if (i < 30) await page.waitForTimeout(100);
    }
    const spread = (k: "top" | "scrollY") => Math.max(...samples.map((s) => s[k])) - Math.min(...samples.map((s) => s[k]));
    const trace = samples.map((s) => `${Math.round(s.scrollY)}/${Math.round(s.top)}`).join(" ");

    const { cls, shifts } = await page.evaluate(() => {
      const w = window as unknown as { __cls: number; __shifts: string[] };
      return { cls: w.__cls, shifts: w.__shifts };
    });
    console.log(`CLS ${cls.toFixed(4)}  ${c.width}px ${c.url}`);
    expect(cls, shifts.join("\n")).toBeLessThanOrEqual(c.max);
    expect(spread("scrollY"), `scrollY/top over 3s: ${trace}`).toBeLessThan(1);
    expect(spread("top"), `scrollY/top over 3s: ${trace}`).toBeLessThan(1);
  });
}
