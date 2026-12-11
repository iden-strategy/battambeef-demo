import { readdirSync, readFileSync } from "node:fs";
import { expect, test, type Locator, type Page } from "@playwright/test";
import sharp from "sharp";
import { getCertifications } from "@/lib/data";
import { effectiveLang, FONT_SWAP_BUDGET, nextFrames, readLayoutShifts, waitForMotionReady, waitForSettledPage, watchLayoutShifts } from "./helpers";

// Certifications & standards (Round E): Halal, GMP and HACCP, owner-stated on 11 Dec 2026 (CLAUDE.md
// section 12). They appear in exactly two places: the For Business section (#certifications, three
// cards: badge, title, three lines) and the About badge row (inside #chill, three badge links to
// /business#certifications). Nowhere else: not in the hero, the cut cards, the cut dialog, the
// footer or the page metadata. The badges are logos made by kit/scripts/convert-certs.mjs.

const MESSAGES = {
  en: JSON.parse(readFileSync("messages/en.json", "utf8")),
  km: JSON.parse(readFileSync("messages/km.json", "utf8")),
};
const IDS = ["gmp", "haccp", "halal"] as const;
const LINES = ["p1", "p2", "p3"] as const;
const EN_ALTS = { gmp: "GMP certified badge", haccp: "HACCP badge", halal: "Halal Cambodia seal" };
const LATIN_TERM = { gmp: "GMP", haccp: "HACCP", halal: "Halal" };
const ILLUSTRATION = ["Illustration:", "រូបភាពឧទាហរណ៍៖"];
/** The certification words, in English and Khmer ("certificate"). */
const TERMS = /halal|haccp|\bgmp\b|certif|វិញ្ញាបនបត្រ/i;
const BUSINESS_BADGE = 120;
/** The About badge box: 72px on phones, 80px from 768px, 96px from 1024px. */
const aboutBadge = (width: number) => (width >= 1024 ? 96 : width >= 768 ? 80 : 72);

const section = (page: Page) => page.locator("#certifications");
const cards = (page: Page) => section(page).locator("article[data-cert]");
const aboutRow = (page: Page) => page.locator("#chill [data-cert-row]");

async function noSidewaysScroll(page: Page) {
  return page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
}

/** Polls until the element's top is still (two reads 100ms apart within 1px), then returns it. */
async function settledTop(page: Page, target: Locator) {
  let last = Number.NaN;
  await expect
    .poll(async () => {
      const top = await target.evaluate((el) => el.getBoundingClientRect().top);
      const still = Math.abs(top - last) < 1;
      last = top;
      if (!still) await page.waitForTimeout(100);
      return still;
    }, { message: "the target stops moving" })
    .toBe(true);
  return last;
}

const headerBottom = (page: Page) => page.locator("header.site-header").evaluate((el) => Math.max(0, el.getBoundingClientRect().bottom));

/** All words a visitor or a screen reader meets in `root` (or the page), minus the two allowed places. */
function readableText(root: Element | null) {
  const el = (root ?? document.body).cloneNode(true) as Element;
  el.querySelectorAll("#certifications, [data-cert-row], script, style, template, noscript").forEach((e) => e.remove());
  const attrs = [...el.querySelectorAll("[alt], [aria-label], [title]")].flatMap((e) => ["alt", "aria-label", "title"].map((a) => e.getAttribute(a) ?? ""));
  return [el.textContent ?? "", ...attrs].join("\n");
}

test.describe("certifications: For Business section", () => {
  for (const locale of ["en", "km"] as const) {
    test(`/${locale}/business: kicker, title, 3 cards with exact titles, lines and alt texts, the note`, async ({ page }) => {
      const m = MESSAGES[locale].certifications;
      await page.goto(`/${locale}/business`);

      await expect(section(page)).toHaveCount(1);
      await expect(section(page)).toHaveAttribute("data-surface", "dark");
      await expect(section(page).locator("p.label").first()).toHaveText(m.label);
      const heading = section(page).getByRole("heading", { level: 2, name: m.title });
      await expect(heading).toHaveCount(1);
      if (locale === "km") expect(await effectiveLang(heading)).toBe("km");

      // Placed after the offers ("What we offer") and before the steps.
      const order = await page.locator("main section[aria-labelledby]").evaluateAll((els) => els.map((e) => e.getAttribute("aria-labelledby")));
      expect(order.indexOf("certifications-heading")).toBe(order.indexOf("offers-heading") + 1);
      expect(order.indexOf("steps-heading")).toBe(order.indexOf("certifications-heading") + 1);

      await expect(cards(page)).toHaveCount(3);
      expect(await cards(page).evaluateAll((els) => els.map((e) => e.getAttribute("data-cert")))).toEqual([...IDS]);
      for (const [i, id] of IDS.entries()) {
        const card = cards(page).nth(i);
        const item = m.items[id];
        const title = card.getByRole("heading", { level: 3 });
        await expect(title).toHaveText(item.title);
        await expect(card.locator("ul > li")).toHaveText(LINES.map((l) => item[l]));
        const img = card.locator("img");
        await expect(img).toHaveCount(1);
        await expect(img).toHaveAttribute("alt", item.alt);
        await expect(img).toHaveAttribute("src", new RegExp(`%2Fimages%2Fcerts%2F${id}\\.webp`));
        if (locale === "km") {
          expect(await effectiveLang(title)).toBe("km");
          for (const li of await card.locator("ul > li").all()) expect(await effectiveLang(li)).toBe("km");
          expect(await effectiveLang(img)).toBe("km");
        }
        // Halal, GMP and HACCP stay in Latin letters in the Khmer titles and alt texts too.
        expect(item.title).toContain(LATIN_TERM[id]);
        expect(item.alt).toContain(LATIN_TERM[id]);
      }
      await expect(section(page).getByText(m.note, { exact: true })).toHaveCount(1);
    });
  }

  test("alt texts describe the logos: the agreed English, no \"Illustration:\" prefix in either language", () => {
    for (const id of IDS) expect(MESSAGES.en.certifications.items[id].alt).toBe(EN_ALTS[id]);
    for (const m of Object.values(MESSAGES)) {
      for (const id of IDS) for (const prefix of ILLUSTRATION) expect(m.certifications.items[id].alt.startsWith(prefix)).toBe(false);
    }
  });
});

test.describe("certifications: About badge row", () => {
  for (const locale of ["en", "km"] as const) {
    test(`/${locale}/about: 3 badge links in #chill to /business#certifications, 44px+ targets, no visible text; a click lands below the header`, async ({ page }) => {
      const m = MESSAGES[locale].certifications;
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(`/${locale}/about`);
      await waitForSettledPage(page);

      const row = aboutRow(page);
      await expect(row).toHaveCount(1);
      await expect(row).toHaveAttribute("role", "group");
      await expect(row).toHaveAttribute("aria-label", m.title);
      await row.scrollIntoViewIfNeeded();
      const links = row.locator("a[data-cert]");
      await expect(row.locator("a")).toHaveCount(4);
      await expect(links).toHaveCount(3);
      expect(await links.evaluateAll((els) => els.map((e) => e.getAttribute("data-cert")))).toEqual([...IDS]);
      for (const [i, id] of IDS.entries()) {
        const link = links.nth(i);
        await expect(link).toHaveAttribute("href", `/${locale}/business#certifications`);
        await expect(link).toHaveAccessibleName(m.items[id].alt);
        await expect(link.locator("img")).toHaveAttribute("alt", m.items[id].alt);
        const box = (await link.boundingBox())!;
        expect(box.width).toBeGreaterThanOrEqual(44);
        expect(box.height).toBeGreaterThanOrEqual(44);
      }

      // The one text link under the badges: same target, 44px+ tall, arrow hidden from screen readers.
      const more = row.locator("a[data-cert-link]");
      await expect(more).toHaveCount(1);
      await expect(more).toHaveAttribute("href", `/${locale}/business#certifications`);
      await expect(more).toHaveAccessibleName(m.seeAll);
      await expect(more.locator("span[aria-hidden]")).toHaveText("→");
      const moreBox = (await more.boundingBox())!;
      expect(moreBox.height).toBeGreaterThanOrEqual(44);
      expect(moreBox.width).toBeGreaterThanOrEqual(44);
      if (locale === "km") expect(await effectiveLang(more)).toBe("km");
      expect((await row.innerText()).trim().replace(/\s+/g, " "), "the link is the only visible text").toBe(`${m.seeAll} →`);

      await links.first().click();
      await expect(page).toHaveURL(new RegExp(`/${locale}/business#certifications$`));
      const target = section(page);
      await expect(target).toBeVisible();
      const top = await settledTop(page, target);
      expect(top).toBeGreaterThanOrEqual((await headerBottom(page)) - 0.5);
      expect(top).toBeLessThan(900 / 2);
    });
  }
});

// The page transition (template.tsx): a click to a #anchor on another page fades in without the 16px
// rise, so the anchor lands at its scroll margin; an ordinary navigation still rises.
test.describe("page transition: anchor links from another page land below the header", () => {
  test("Home recipe teaser -> /business/knowledge#recipes lands below the header, without the rise", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/en");
    await waitForSettledPage(page);
    const link = page.locator('a[href="/en/business/knowledge#recipes"]').first();
    await link.scrollIntoViewIfNeeded();
    await link.click();
    await expect(page).toHaveURL(/\/en\/business\/knowledge#recipes$/);
    const target = page.locator("#recipes");
    await expect(target).toBeVisible();
    const top = await settledTop(page, target);
    expect(top).toBeGreaterThanOrEqual((await headerBottom(page)) - 0.5);
    expect(top).toBeLessThan(900 / 2);
  });

  test("an ordinary link still rises in (16px, then settles)", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/en/about");
    await waitForMotionReady(page);
    await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Order Inquiry" }).click();
    await expect(page).toHaveURL(/\/en\/contact$/);
    // The wrapper around the new page: translated down at first, back to 0 when it has settled.
    const wrapper = page.locator("main > div").first();
    const firstY = await wrapper.evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).m42);
    expect(firstY, "the page starts below its place").toBeGreaterThan(0);
    await expect.poll(() => wrapper.evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).m42)).toBe(0);
  });
});

// The browser jumps to the anchor on load; nothing afterwards (late images, fonts, reveals) may move
// the page or the target (the same check as the How to order deep links).
test.describe("certifications: the deep link lands still, below the header", () => {
  for (const { width, height } of [
    { width: 1440, height: 900 },
    { width: 390, height: 844 },
  ]) {
    test(`${width}px /en/business#certifications: below the header, no movement for 2s, CLS 0`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await page.addInitScript(watchLayoutShifts);
      await page.goto("/en/business#certifications", { waitUntil: "load" });
      const target = section(page);

      const samples: { top: number; scrollY: number }[] = [];
      for (let i = 0; i <= 20; i++) {
        samples.push(await target.evaluate((el) => ({ top: el.getBoundingClientRect().top, scrollY: window.scrollY })));
        if (i < 20) await page.waitForTimeout(100);
      }
      const spread = (k: "top" | "scrollY") => Math.max(...samples.map((s) => s[k])) - Math.min(...samples.map((s) => s[k]));
      const trace = samples.map((s) => `${Math.round(s.scrollY)}/${Math.round(s.top)}`).join(" ");
      expect(spread("scrollY"), `scrollY/top over 2s: ${trace}`).toBeLessThan(1);
      expect(spread("top"), `scrollY/top over 2s: ${trace}`).toBeLessThan(1);

      const { top, scrollY } = samples.at(-1)!;
      expect(scrollY).toBeGreaterThan(0);
      expect(top).toBeLessThan(height / 2);
      expect(top).toBeGreaterThanOrEqual((await headerBottom(page)) - 0.5);

      const { cls, fontSwap, shifts } = await readLayoutShifts(page);
      expect(cls, shifts.join("\n")).toBe(0);
      expect(fontSwap, shifts.join("\n")).toBeLessThanOrEqual(FONT_SWAP_BUDGET);
    });
  }
});

test.describe("certifications: badges load, fixed size, no layout shift", () => {
  for (const width of [360, 768, 1440]) {
    for (const { path, size, imgs } of [
      { path: "/en/business", size: BUSINESS_BADGE, imgs: (p: Page) => cards(p).locator("img") },
      { path: "/en/about", size: aboutBadge(width), imgs: (p: Page) => aboutRow(p).locator("img") },
    ].filter((c) => width !== 768 || c.path === "/en/about")) {
      test(`${width}px ${path}: 3 badges load lazily at ${size}x${size}, sharp enough; CLS 0; no sideways scroll`, async ({ page }) => {
        await page.addInitScript(watchLayoutShifts);
        await page.setViewportSize({ width, height: width === 360 ? 740 : 900 });
        await page.goto(path);
        await waitForSettledPage(page);
        await expect(imgs(page)).toHaveCount(3);
        // Count only the shifts from here on, while the badges load. The page-load font swap (above
        // the fold, before any badge is requested) is owned by font-swap.spec.ts.
        await page.evaluate(() => {
          (window as unknown as { __shiftWatch: { shifts: unknown[] } }).__shiftWatch.shifts = [];
        });
        for (let i = 0; i < 3; i++) {
          const img = imgs(page).nth(i);
          await img.scrollIntoViewIfNeeded();
          await nextFrames(page);
          await expect
            .poll(() => img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0), { message: "badge loaded" })
            .toBe(true);
          const m = await img.evaluate((el: HTMLImageElement) => ({
            // The layout box (a reveal's transform does not count), as in how-to-order.spec.
            w: el.clientWidth,
            h: el.clientHeight,
            src: el.currentSrc,
            requested: Number(new URL(el.currentSrc).searchParams.get("w")),
            loading: el.getAttribute("loading"),
            priority: el.getAttribute("fetchpriority"),
          }));
          expect(m.w).toBe(size);
          expect(m.h).toBe(size);
          expect(m.requested, "the requested file is at least as wide as the box").toBeGreaterThanOrEqual(size);
          // naturalWidth is density-corrected with a srcset, so measure the file actually served.
          const served = await sharp(await (await page.request.get(m.src)).body()).metadata();
          expect(served.width, "the served file has at least the box's pixels").toBeGreaterThanOrEqual(size);
          expect(served.width).toBe(served.height);
          expect(m.loading, "lazy, below the fold").toBe("lazy");
          expect(m.priority).not.toBe("high");
        }
        const { cls, fontSwap, shifts } = await readLayoutShifts(page);
        expect(cls, shifts.join("\n")).toBe(0);
        expect(fontSwap, shifts.join("\n")).toBeLessThanOrEqual(FONT_SWAP_BUDGET);
        expect(await noSidewaysScroll(page)).toBeLessThanOrEqual(0);
      });
    }
  }

  for (const width of [360, 768, 1024, 1440]) {
    test(`${width}px /en/about: the three badge links are ${aboutBadge(width)}x${aboutBadge(width)} squares, spaced, in one row or wrapped inside the viewport`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await page.goto("/en/about");
      await waitForSettledPage(page);
      const links = aboutRow(page).locator("a[data-cert]");
      await links.first().scrollIntoViewIfNeeded();
      const boxes = await links.evaluateAll((els) => els.map((e) => e.getBoundingClientRect()).map((r) => ({ w: r.width, h: r.height, l: r.left, r: r.right })));
      for (const b of boxes) {
        expect([Math.round(b.w), Math.round(b.h)]).toEqual([aboutBadge(width), aboutBadge(width)]);
        expect(b.l).toBeGreaterThanOrEqual(0);
        expect(b.r).toBeLessThanOrEqual(width);
      }
      expect(await noSidewaysScroll(page)).toBeLessThanOrEqual(0);
    });
  }

  for (const path of ["/en/business", "/km/business", "/en/about", "/km/about"]) {
    test(`360px ${path}: no sideways scroll, nothing in the certifications clipped`, async ({ page }) => {
      await page.setViewportSize({ width: 360, height: 740 });
      await page.goto(path);
      await waitForSettledPage(page);
      const area = path.endsWith("/business") ? section(page) : aboutRow(page);
      await area.scrollIntoViewIfNeeded();
      expect(await noSidewaysScroll(page)).toBeLessThanOrEqual(0);
      const box = (await area.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(360);
      const clipped = await area
        .locator(":is(h2, h3, p, li, a):not(.sr-only)")
        .evaluateAll((els) => els.filter((e) => (e as HTMLElement).offsetParent && e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent));
      expect(clipped).toEqual([]);
    });
  }
});

test.describe("certifications: the words appear nowhere else", () => {
  const PAGES = ["", "/about", "/business", "/business/cuts", "/business/knowledge", "/contact"];
  for (const locale of ["en", "km"] as const) {
    for (const path of PAGES) {
      test(`/${locale}${path}: no Halal, GMP, HACCP or certificate outside the two allowed places (text, alt, labels, metadata, footer)`, async ({ page }) => {
        await page.goto(`/${locale}${path}`);
        const text = await page.evaluate(readableText, null);
        expect(text.match(TERMS)?.[0] ?? null, "page text and labels").toBeNull();
        const head = await page.evaluate(() =>
          [document.title, ...[...document.querySelectorAll("meta[name], meta[property]")].map((e) => e.getAttribute("content") ?? "")].join("\n"),
        );
        expect(head.match(TERMS)?.[0] ?? null, "title and meta tags").toBeNull();
        const footer = await page.locator("footer").last().evaluate(readableText);
        expect(footer.match(TERMS)?.[0] ?? null, "footer").toBeNull();
        // The allowed places exist only where they belong.
        await expect(section(page)).toHaveCount(path === "/business" ? 1 : 0);
        await expect(page.locator("[data-cert-row]")).toHaveCount(path === "/about" ? 1 : 0);
      });
    }

    test(`/${locale}: the hero has none of the words`, async ({ page }) => {
      await page.goto(`/${locale}`);
      const hero = await page.locator("[data-hero]").evaluate(readableText);
      expect(hero.match(TERMS)?.[0] ?? null).toBeNull();
    });

    test(`/${locale}/business/cuts: the cut cards and the cut dialog have none of the words`, async ({ page }) => {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(`/${locale}/business/cuts`);
      await waitForMotionReady(page);
      const grid = await page.locator("#all-cuts").evaluate(readableText);
      expect(grid.match(TERMS)?.[0] ?? null, "cut cards").toBeNull();
      const card = page.locator("#all-cuts ul.grid > li").first().getByRole("button");
      await card.scrollIntoViewIfNeeded();
      await card.click();
      const dialog = page.getByRole("dialog");
      await expect(dialog).toBeVisible();
      const text = await dialog.evaluate(readableText);
      expect(text.match(TERMS)?.[0] ?? null, "cut dialog").toBeNull();
    });
  }

  test("messages: only certifications.* contains the words (en and km)", () => {
    type Tree = { [key: string]: string | Tree };
    const leaves = (tree: Tree, prefix = ""): [string, string][] =>
      Object.entries(tree).flatMap(([key, value]) => (typeof value === "string" ? [[`${prefix}${key}`, value] as [string, string]] : leaves(value, `${prefix}${key}.`)));
    for (const m of Object.values(MESSAGES)) {
      const outside = leaves(m).filter(([key, value]) => TERMS.test(value) && !key.startsWith("certifications."));
      expect(outside).toEqual([]);
    }
  });
});

test("files: public/images/certs holds exactly the 3 badges, each used, each 240x240 with alpha", async () => {
  const files = readdirSync("public/images/certs").sort();
  expect(files).toEqual(["gmp.webp", "haccp.webp", "halal.webp"]);
  const certs = getCertifications();
  expect(certs.map((c) => c.id)).toEqual([...IDS]);
  for (const f of files) expect(certs.map((c) => c.image.src), f).toContain(`/images/certs/${f}`);
  for (const c of certs) {
    const meta = await sharp(`public${c.image.src}`).metadata();
    expect([meta.width, meta.height, meta.hasAlpha], c.id).toEqual([240, 240, true]);
    expect([c.image.width, c.image.height]).toEqual([240, 240]);
  }
});
