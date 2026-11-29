import { expect, test } from "@playwright/test";

// Noto Sans Khmer is self-hosted (public/fonts) and preloaded on Khmer pages only. next/font would
// have preloaded it on every page, so English visitors would pay for a font they hardly use.

const KHMER_FILE = "/fonts/NotoSansKhmer-khmer.woff2";
const preloads = (html: string) => [...html.matchAll(/<link[^>]*rel="preload"[^>]*>/g)].map((m) => m[0]).filter((l) => l.includes("NotoSansKhmer"));
// Font preloads can also arrive as flight hints (next/font style): none may name a Khmer file.
const khmerHint = (html: string) => /HL\[[^\]]*NotoSansKhmer|HL\[[^\]]*5d724ebf388fac04/.test(html);

test.describe("Khmer font preload", () => {
  for (const path of ["/en", "/en/about", "/en/business", "/en/business/cuts", "/en/contact"]) {
    test(`${path}: no Khmer preload`, async ({ request }) => {
      const html = await (await request.get(path)).text();
      expect(preloads(html)).toEqual([]);
      expect(khmerHint(html)).toBe(false);
    });
  }

  for (const path of ["/km", "/km/about", "/km/business", "/km/contact"]) {
    test(`${path}: preloads the Khmer file, as a font, cross-origin anonymous`, async ({ request }) => {
      const html = await (await request.get(path)).text();
      const found = preloads(html);
      expect(found).toHaveLength(1);
      expect(found[0]).toContain(`href="${KHMER_FILE}"`);
      expect(found[0]).toContain('as="font"');
      expect(found[0]).toContain('type="font/woff2"');
      expect(found[0]).toMatch(/crossorigin="anonymous"/i);
    });
  }

  test("the files are served from our own domain with a long cache and the licence is next to them", async ({ request }) => {
    for (const name of ["NotoSansKhmer-khmer.woff2", "NotoSansKhmer-latin.woff2", "NotoSansKhmer-latin-ext.woff2"]) {
      const res = await request.get(`/fonts/${name}`);
      expect(res.status(), name).toBe(200);
      expect(res.headers()["content-type"]).toContain("font/woff2");
      expect(res.headers()["cache-control"]).toContain("immutable");
    }
    expect((await request.get("/fonts/OFL.txt")).status()).toBe(200);
  });

  test("English page: the Khmer language-switch label is set in Noto Sans Khmer once the font is cached", async ({ page }) => {
    // First view loads the font on demand (not preloaded); with font-display optional it is used
    // from the next page view on. No request goes to another domain.
    const external: string[] = [];
    page.on("request", (r) => {
      if (!r.url().startsWith("http://localhost")) external.push(r.url());
    });
    const loaded = page.waitForResponse((r) => r.url().endsWith(KHMER_FILE), { timeout: 10_000 });
    await page.goto("/en");
    await loaded; // requested on demand by the label, not by a preload
    await page.goto("/en/about");
    await page.evaluate(() => document.fonts.ready);
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("DOM.enable");
    await cdp.send("CSS.enable");
    const { root } = await cdp.send("DOM.getDocument", { depth: 0 });
    const { nodeId } = await cdp.send("DOM.querySelector", { nodeId: root.nodeId, selector: 'header.site-header a[hreflang="km"]' });
    const { fonts } = await cdp.send("CSS.getPlatformFontsForNode", { nodeId });
    expect(fonts.map((f) => `${f.familyName}${f.isCustomFont ? " (web font)" : ""}`)).toContain("Noto Sans Khmer (web font)");
    expect(external).toEqual([]);
  });
});
