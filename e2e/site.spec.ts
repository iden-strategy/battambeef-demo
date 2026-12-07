import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { getKhmerTranslationStatus } from "@/lib/data";
import { showKhmerDraftNotice } from "@/lib/khmer-status";
import { effectiveLang, escapeRegExp, nextFrames, waitForMotionReady, waitForSettledPage } from "./helpers";

const WIDTHS = [360, 390, 768, 1024, 1280, 1440, 1920];
/** The Telegram chat (owner's change list, H21 / O2). */
const TELEGRAM = "https://t.me/Sao_Socheata_Official";
const PAGES = ["", "/about", "/business", "/business/cuts", "/business/knowledge", "/contact"];

const headerTheme = (page: Page) => page.locator("header.site-header").getAttribute("data-theme");

async function scrollToSelector(page: Page, selector: string, offset = 120) {
  await page.evaluate(
    ([sel, off]) => {
      const el = document.querySelector(sel as string)!;
      window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - (off as number), behavior: "instant" });
    },
    [selector, offset],
  );
  await page.waitForTimeout(350);
}

test.describe("layout", () => {
  // One page load per test: 12 loads in one test ran past the 30 s limit on a busy machine.
  for (const width of WIDTHS) {
    for (const locale of ["en", "km"]) {
      for (const path of PAGES) {
        test(`no sideways scroll at ${width}px: /${locale}${path}`, async ({ page }) => {
          await page.setViewportSize({ width, height: 800 });
          await page.goto(`/${locale}${path}`);
          await waitForSettledPage(page); // hydrated, fonts in: nothing is still about to reflow
          const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
          expect(overflow).toBeLessThanOrEqual(0);
        });
      }
    }
  }

  test("bottom bar only below 768px, desktop nav from 1024px", async ({ page }) => {
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto("/en/about");
      await expect(page.locator("#bottom-bar")).toBeVisible({ visible: width < 768 });
      await expect(page.getByRole("navigation", { name: "Main" }).first()).toBeVisible({ visible: width >= 1024 });
      await expect(page.getByRole("button", { name: "Open menu" })).toBeVisible({ visible: width < 1024 });
    }
  });

  test("header controls and bottom bar labels fit on screen", async ({ page }) => {
    for (const width of WIDTHS) {
      for (const locale of ["en", "km"]) {
        await page.setViewportSize({ width, height: 800 });
        await page.goto(`/${locale}/about`);
        const offenders = await page.evaluate((vw) => {
          const els = [...document.querySelectorAll<HTMLElement>("header.site-header a, header.site-header button, #bottom-bar a")];
          return els
            .filter((el) => el.offsetParent !== null)
            .filter((el) => {
              const r = el.getBoundingClientRect();
              // An invisible tap area wider than the box (the For Business chevron's ::before) must stay on screen too.
              const tapRight = r.left + Math.max(r.width, parseFloat(getComputedStyle(el, "::before").width) || 0);
              // Overflowing content only matters for labels (clipped text). Icon-only controls may
              // overflow on purpose (the chevron's hover circle and tap area).
              const clipped = !!el.textContent?.trim() && el.scrollWidth > el.clientWidth + 1;
              return r.left < 0 || r.right > vw || tapRight > vw || clipped;
            })
            .map((el) => el.textContent?.trim() || el.getAttribute("aria-label"));
        }, width);
        expect(offenders, `${locale} @ ${width}px`).toEqual([]);
      }
    }
  });

  test("bottom bar: translucent charcoal, one Order on Telegram button with the order message", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/en/about");
    const bar = page.locator("#bottom-bar");
    const bg = await bar.evaluate((el) => getComputedStyle(el).backgroundColor);
    // color-mix(... 94%, transparent) → an alpha below 1, not the solid surface colour.
    const alpha = Number(bg.match(/[\d.]+(?=\)$)/)?.[0] ?? 1);
    expect(bg).not.toBe("rgb(41, 43, 45)");
    expect(alpha).toBeLessThan(1);
    expect(alpha).toBeGreaterThan(0.85);
    // Round D: one action only, Telegram (the account exists in site.ts, so no "Contact us" fallback),
    // with the same order message as How to order's button.
    const en = JSON.parse(readFileSync("messages/en.json", "utf8"));
    await expect(bar.getByRole("link")).toHaveCount(1);
    const order = bar.getByRole("link");
    await expect(order).toHaveAccessibleName("Order on Telegram (opens in a new tab)");
    await expect(order).toHaveAttribute("href", `${TELEGRAM}?text=${encodeURIComponent(en.howToOrder.ctaMessage)}`);
    await expect(order).toHaveAttribute("target", "_blank");
    await expect(order).toHaveAttribute("rel", "noopener noreferrer");
    await expect(bar.getByRole("link", { name: "Contact us" })).toHaveCount(0);
    await expect(bar.getByText(/Request a proposal|Contact on Telegram/)).toHaveCount(0);
  });

  for (const locale of ["en", "km"] as const) {
    test(`bottom bar (${locale}): one Telegram button, full width, at least 44px tall at 360 and 390`, async ({ page }) => {
      const messages = JSON.parse(readFileSync(`messages/${locale}.json`, "utf8"));
      for (const width of [360, 390]) {
        await page.setViewportSize({ width, height: 800 });
        await page.goto(`/${locale}/about`);
        const bar = page.locator("#bottom-bar");
        await expect(bar.locator("a, button")).toHaveCount(1);
        const order = bar.locator("[data-bottom-telegram]");
        await expect(order).toHaveAccessibleName(`${messages.bottomBar.order} ${messages.a11y.newTab}`);
        await expect(order).toHaveAttribute("href", `${TELEGRAM}?text=${encodeURIComponent(messages.howToOrder.ctaMessage)}`);
        const box = (await order.boundingBox())!;
        expect(box.height, `${width}px`).toBeGreaterThanOrEqual(44);
        // Full width: the whole content box of the bar's container (inside the page gutters).
        const inner = await order.evaluate((el) => {
          const c = el.parentElement!;
          const s = getComputedStyle(c);
          return c.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight);
        });
        expect(Math.abs(box.width - inner), `${width}px`).toBeLessThanOrEqual(1);
      }
    });
  }

  // One page load per test: 12 loads in one test ran past the 30 s limit on a busy machine.
  for (const width of [360, 390]) {
    for (const path of PAGES) {
      test(`bottom bar never covers the end of the page: ${width}px /en${path}`, async ({ page }) => {
        await page.setViewportSize({ width, height: 800 });
        await page.goto(`/en${path}`);
        await waitForSettledPage(page); // the page height is final before scrolling to its end
        await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" }));
        await nextFrames(page, 2);
        const rights = page.locator("#site-footer p").last();
        const bar = await page.locator("#bottom-bar").boundingBox();
        const text = await rights.boundingBox();
        expect(text!.y + text!.height).toBeLessThanOrEqual(bar!.y);
      });
    }
  }

  test("a form field reached with Tab is never hidden behind the bottom bar", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 700 });
    await page.goto("/en/contact");
    await page.locator("#contact-form-name").focus();
    for (let i = 0; i < 8; i++) {
      await page.keyboard.press("Tab");
      const box = await page.evaluate(() => document.activeElement!.getBoundingClientRect().bottom);
      const bar = (await page.locator("#bottom-bar").boundingBox())!;
      expect(box, `Tab ${i + 1}`).toBeLessThanOrEqual(bar.y);
    }
  });
});

test.describe("header", () => {
  test("keyboard: skip link first, then header controls in order", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/en/about");
    // The chevron is invisible (and skipped by Tab) until the page has hydrated.
    await expect(page.getByRole("button", { name: "For Business pages" })).toBeVisible();
    await page.keyboard.press("Tab");
    await expect(page.getByRole("link", { name: "Skip to content" })).toBeFocused();
    await expect(page.getByRole("link", { name: "Skip to content" })).toBeInViewport();
    const names: string[] = [];
    for (let i = 0; i < 7; i++) {
      await page.keyboard.press("Tab");
      names.push(await page.evaluate(() => (document.activeElement?.getAttribute("aria-label") || document.activeElement?.textContent || "").trim()));
    }
    // The For Business dropdown's chevron follows its link; its closed panel is skipped.
    expect(names).toEqual(["Best Beef home", "About", "For Business", "For Business pages", "Order Inquiry", "English", "ភាសាខ្មែរ"]);
  });
});

test.describe("mobile menu", () => {
  test("opens, traps focus, locks scroll, hides bottom bar, closes with Escape", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/en/about");
    const button = page.getByRole("button", { name: "Open menu" });
    await button.click();
    const dialog = page.getByRole("dialog", { name: "Site menu" });
    await expect(dialog).toBeVisible();
    // Not aria-modal: the close button lives in the header, outside the panel.
    await expect(dialog).not.toHaveAttribute("aria-modal", /.*/);
    await expect(page.getByRole("button", { name: "Close menu" })).toBeVisible();
    await expect(dialog.getByRole("link", { name: "About" })).toBeFocused();
    await expect(page.locator("#bottom-bar")).toHaveCount(0);
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).overflow)).toBe("hidden");
    expect(await page.evaluate(() => document.getElementById("main-content")!.inert)).toBe(true);
    // The skip link would jump into the inert page behind the menu: it is inert too.
    expect(await page.evaluate(() => document.getElementById("skip-link")!.inert)).toBe(true);

    // Tab many times: focus never leaves the header + menu.
    for (let i = 0; i < 25; i++) {
      await page.keyboard.press("Tab");
      const inside = await page.evaluate(() => {
        const a = document.activeElement;
        return !!a && (!!a.closest("#site-menu") || !!a.closest("header.site-header"));
      });
      expect(inside).toBe(true);
    }

    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Open menu" })).toBeFocused();
    await expect(page.locator("#bottom-bar")).toBeVisible();
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).overflow)).not.toBe("hidden");
    expect(await page.evaluate(() => document.getElementById("skip-link")!.inert)).toBe(false);
  });

  test("menu link navigates and closes", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await page.goto("/en/about");
    await page.getByRole("button", { name: "Open menu" }).click();
    await page.getByRole("dialog").getByRole("link", { name: "For Business" }).click();
    await expect(page).toHaveURL(/\/en\/business$/);
    await expect(page.getByRole("dialog")).toHaveCount(0);
    // Focus moves to the new page's content, not left on <body>.
    await expect(page.locator("#main-content")).toBeFocused();
  });
});

test.describe("language", () => {
  test("Khmer pages never show TODO-KM; English fallback is marked lang=en", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    for (const path of [...PAGES, "/no-such-page"]) {
      await page.goto(`/km${path}`);
      const found = await page.evaluate(() => {
        const hits: string[] = [];
        if (document.title.includes("TODO-KM")) hits.push(`title: ${document.title}`);
        if (document.body.innerText.includes("TODO-KM")) hits.push("visible text");
        for (const el of document.querySelectorAll("*")) {
          for (const attr of ["aria-label", "title", "alt", "placeholder", "content"]) {
            if (el.getAttribute(attr)?.includes("TODO-KM")) hits.push(`${el.tagName.toLowerCase()}[${attr}]`);
          }
        }
        // Hidden label sources (aria-labelledby targets) count too.
        for (const el of document.querySelectorAll("[hidden], .sr-only")) {
          if (el.textContent?.includes("TODO-KM")) hits.push(`hidden text in ${el.tagName.toLowerCase()}`);
        }
        return hits;
      });
      expect(found, `/km${path}`).toEqual([]);
    }
    // Translated text carries the page language (no lang="en").
    const km = JSON.parse(readFileSync("messages/km.json", "utf8"));
    await page.goto("/km/about");
    const about = page.getByRole("navigation", { name: km.nav.label }).first().getByRole("link", { name: km.nav.about });
    expect(await effectiveLang(about)).toBe("km");
    expect(await effectiveLang(page.locator("h1"))).toBe("km");
    await expect(page.locator("html")).toHaveAttribute("lang", "km");
    // The Home hero headline is the brand name "Best Beef." in Latin letters on every page, so it is
    // marked as English, while the eyebrow above it is a Khmer draft, read as Khmer. (The English
    // fallback for TODO-KM lines is covered by the fallback tests in messages.spec.ts; the only
    // TODO-KM lines left are on the development-only styleguide.)
    await page.goto("/km");
    expect(km.home.hero.title).toBe("Best Beef.");
    expect(await effectiveLang(page.locator("h1"))).toBe("en");
    await expect(page.locator("h1")).toHaveAccessibleName(km.home.hero.title);
    expect(await effectiveLang(page.locator(".hero-eyebrow"))).toBe("km");
    // The language switch stays visible and keeps its own languages.
    await expect(page.getByRole("link", { name: "English" }).first()).toBeVisible();
    await expect(page.getByRole("link", { name: "ភាសាខ្មែរ" }).first()).toHaveAttribute("lang", "km");
  });

  test("Khmer draft notice: footer of Khmer pages only, while the status is draft", async ({ page }) => {
    const km = JSON.parse(readFileSync("messages/km.json", "utf8"));
    const en = JSON.parse(readFileSync("messages/en.json", "utf8"));
    await page.goto("/km");
    const notice = page.locator("#site-footer [data-khmer-draft]");
    await expect(notice).toHaveCount(1);
    await expect(notice).toHaveText(km.footer.khmerDraft);
    // Real Khmer text is read as Khmer (only a TODO-KM fallback would be lang="en").
    expect(await effectiveLang(notice)).toBe("km");
    await page.goto("/en");
    await expect(page.locator("#site-footer [data-khmer-draft]")).toHaveCount(0);
    await expect(page.locator("#site-footer")).not.toContainText(en.footer.khmerDraft);
  });

  test("Khmer draft notice logic: gone once the status is reviewed", () => {
    expect(showKhmerDraftNotice("km", "draft")).toBe(true);
    expect(showKhmerDraftNotice("km", "reviewed")).toBe(false);
    expect(showKhmerDraftNotice("en", "draft")).toBe(false);
    expect(showKhmerDraftNotice("en", "reviewed")).toBe(false);
    // The shipped flag is the one the notice test above relies on.
    expect(getKhmerTranslationStatus()).toBe("draft");
  });

  test("site loads and the language switch works when sessionStorage throws", async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await context.addInitScript(() => {
      Object.defineProperty(window, "sessionStorage", {
        configurable: true,
        get() {
          throw new DOMException("Storage is disabled", "SecurityError");
        },
      });
    });
    const page = await context.newPage();
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto("/en/about");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Cambodian beef, given the time it deserves.");
    await page.getByRole("link", { name: "ភាសាខ្មែរ" }).first().click();
    await expect(page).toHaveURL(/\/km\/about$/);
    await expect(page.locator("html")).toHaveAttribute("lang", "km");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await page.getByRole("link", { name: "English" }).first().click();
    await expect(page).toHaveURL(/\/en\/about$/);
    expect(errors).toEqual([]);
    await context.close();
  });

  // One page per test (six pages with two navigations each ran past the limit on a busy machine).
  for (const path of PAGES) {
    test(`language switch works on ${path || "/"}`, async ({ page }) => {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(`/en${path}`);
      await waitForMotionReady(page); // client-side navigation, as for a visitor
      await page.getByRole("link", { name: "ភាសាខ្មែរ" }).first().click();
      await expect(page).toHaveURL(new RegExp(`/km${escapeRegExp(path)}$`));
      await page.getByRole("link", { name: "English" }).first().click();
      await expect(page).toHaveURL(new RegExp(`/en${escapeRegExp(path)}$`));
    });
  }
});

test.describe("interaction kit", () => {
  test("page transition: new page rises in on navigation", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/en/about");
    // The transition plays on client-side navigation only: before hydration the click is a full page load.
    await waitForMotionReady(page);
    await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Order Inquiry" }).click();
    await expect(page).toHaveURL(/\/en\/contact$/);
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Let us prepare your order.");
  });
});

test.describe("without JavaScript", () => {
  test("main heading and reveals are visible with JavaScript disabled", async ({ browser, request }) => {
    // The server HTML never ships content hidden with inline opacity:0.
    for (const path of ["/en", "/km", "/en/about"]) {
      const html = await (await request.get(path)).text();
      const h1 = html.match(/<h1[\s\S]*?<\/h1>/)?.[0] ?? "";
      expect(h1, path).not.toBe("");
      expect(h1, path).not.toMatch(/opacity:\s*0/);
    }

    const km = JSON.parse(readFileSync("messages/km.json", "utf8"));
    const context = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 390, height: 844 } });
    const page = await context.newPage();
    for (const [path, title] of [
      ["/en", "Best Beef."],
      ["/km", km.home.hero.title],
    ]) {
      await page.goto(path);
      const h1 = page.getByRole("heading", { level: 1 });
      await expect(h1).toBeVisible();
      await expect(h1).toHaveAccessibleName(title);
      // The letters finish their CSS rise and end fully visible.
      await expect
        .poll(() => h1.locator("[data-piece]").evaluateAll((els) => els.length > 0 && els.every((el) => getComputedStyle(el).opacity === "1")))
        .toBe(true);
    }

    await context.close();
  });

});

test.describe("without JavaScript: every section fully visible", () => {
  // Server HTML is always visible; elements are hidden only once the head script has added
  // html.js-motion (globals.css, "Reveal kit"). With JavaScript off, nothing may stay hidden,
  // on any real page, above or below the fold.
  const ALL_PAGES = PAGES;

  for (const locale of ["en", "km"]) {
    test(`${locale}: no reveal stays hidden on any page (390px)`, async ({ browser }) => {
      const context = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 390, height: 844 } });
      const page = await context.newPage();
      for (const path of ALL_PAGES) {
        await page.goto(`/${locale}${path}`);
        // Let the CSS-only heading animations finish.
        await page.evaluate(() => Promise.all(document.getAnimations().filter((a) => Number.isFinite(a.effect?.getComputedTiming().endTime)).map((a) => a.finished.catch(() => null))));
        const state = await page.evaluate(() => ({
          jsMotion: document.documentElement.classList.contains("js-motion"),
          hidden: [...document.querySelectorAll("[data-reveal], [data-reveal-item], [data-piece]")]
            .filter((el) => {
              const cs = getComputedStyle(el);
              return cs.opacity !== "1" || cs.clipPath.startsWith("inset(100%") || cs.transform.startsWith("matrix(0,") || cs.visibility === "hidden";
            })
            .map((el) => `${el.tagName}[${el.getAttribute("data-reveal") ?? ""}] ${el.textContent?.slice(0, 30)}`),
          emptySections: [...document.querySelectorAll("main section, #main-content section")].filter((el) => el.getBoundingClientRect().height < 40).length,
        }));
        expect(state.jsMotion, `${locale}${path}`).toBe(false);
        expect(state.hidden, `${locale}${path}`).toEqual([]);
        expect(state.emptySections, `${locale}${path}`).toBe(0);
      }
      await context.close();
    });
  }

  test("Home, Beef Cuts and About (with Farm to Table): sections have content and are not hidden", async ({ browser }) => {
    const context = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    for (const path of ["/en", "/en/business/cuts", "/en/about"]) {
      await page.goto(path);
      await page.evaluate(() => Promise.all(document.getAnimations().filter((a) => Number.isFinite(a.effect?.getComputedTiming().endTime)).map((a) => a.finished.catch(() => null))));
      const bad = await page.evaluate(() =>
        [...document.querySelectorAll("#main-content section")]
          .filter((el) => {
            const cs = getComputedStyle(el);
            const txt = (el.textContent ?? "").trim().length;
            return cs.display === "none" || cs.visibility === "hidden" || cs.opacity !== "1" || txt === 0 || el.getBoundingClientRect().height < 40;
          })
          .map((el) => el.getAttribute("aria-labelledby") ?? el.id ?? el.className),
      );
      expect(bad, path).toEqual([]);
      // Headings and body text inside sections are visible too (not zero-opacity, not clipped away).
      const invisibleText = await page.evaluate(() =>
        [...document.querySelectorAll("#main-content :is(h1, h2, h3, p, li)")]
          .filter((el) => {
            if (el.closest("[hidden], [aria-hidden='true'], .sr-only")) return false;
            const cs = getComputedStyle(el);
            return (el.textContent ?? "").trim() !== "" && (cs.opacity === "0" || cs.visibility === "hidden");
          })
          .map((el) => el.textContent?.slice(0, 30)),
      );
      expect(invisibleText, path).toEqual([]);
    }
    await context.close();
  });
});

test.describe("privacy and security", () => {
  test("the styleguide is development only: 404 on this production build", async ({ request }) => {
    for (const path of ["/en/styleguide", "/km/styleguide"]) {
      expect((await request.get(path)).status(), path).toBe(404);
    }
  });

  // One page per test (the old single test loaded 13 pages in a row).
  for (const locale of ["en", "km"]) {
    for (const path of PAGES) {
      test(`no requests to external domains, no console errors (CSP): /${locale}${path}`, async ({ page }) => {
        const external: string[] = [];
        const errors: string[] = [];
        page.on("request", (r) => {
          const url = new URL(r.url());
          if (!["localhost", "127.0.0.1"].includes(url.hostname) && url.protocol.startsWith("http")) external.push(r.url());
        });
        page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
        page.on("pageerror", (e) => errors.push(e.message));
        await page.setViewportSize({ width: 1440, height: 900 });
        await page.goto(`/${locale}${path}`);
        await waitForSettledPage(page);
        // Scroll to the end so lazy media is requested, then wait until the network is quiet.
        await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" }));
        await page.waitForLoadState("networkidle");
        expect(external).toEqual([]);
        expect(errors).toEqual([]);
      });
    }
  }

  test("security headers present", async ({ request }) => {
    const res = await request.get("/en");
    const h = res.headers();
    expect(h["content-security-policy"]).toContain("frame-ancestors 'none'");
    expect(h["content-security-policy"]).not.toContain("unsafe-eval");
    expect(h["x-robots-tag"]).toBe("noindex, nofollow");
    expect(h["x-content-type-options"]).toBe("nosniff");
    expect(h["referrer-policy"]).toBe("strict-origin-when-cross-origin");
    expect(h["permissions-policy"]).toContain("camera=()");
    expect(h["set-cookie"]).toBeUndefined();
  });
});

test.describe("logo and icons", () => {
  /** Which header logo is showing: "on-dark" (white "Best") or "on-light" (charcoal "Best"). */
  const shownLogo = (page: Page) =>
    page.evaluate(() => {
      const shown = [...document.querySelectorAll<HTMLElement>("header.site-header [data-logo]")].filter(
        (img) => getComputedStyle(img).opacity === "1",
      );
      return shown.length === 1 ? shown[0].dataset.logo : `${shown.length} shown`;
    });

  for (const width of [360, 1440]) {
    test(`${width}px: header logo follows the surface; named "Best Beef home", links home, sharp at 2x`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await page.goto("/en/about");
      const link = page.locator("header.site-header").getByRole("link", { name: "Best Beef home", exact: true });
      await expect(link).toHaveAttribute("href", "/en");
      // The Best Beef logo (steak and wordmark, no tagline), decorative, at the header's logo height.
      const mark = link.locator(".brand-logo");
      await expect(mark).toHaveAttribute("aria-hidden", "true");
      const imgs = mark.locator("img");
      await expect(imgs).toHaveCount(2);
      for (const img of await imgs.all()) await expect(img).toHaveAttribute("alt", "");
      const box = (await mark.boundingBox())!;
      expect(box.height).toBe(width >= 1024 ? 44 : 36);
      expect(box.width).toBeGreaterThan(box.height * 2);
      // Both versions share the box (a cross-fade, no shift), and the files are at least 2x.
      for (const img of await imgs.all()) {
        const b = (await img.boundingBox())!;
        expect([b.x, b.y, b.width, b.height]).toEqual([box.x, box.y, box.width, box.height]);
        await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.naturalHeight)).toBeGreaterThanOrEqual(box.height * 2);
      }
      // Tap target and clear space inside the header bar.
      expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      // About opens on a dark section: white "Best".
      await expect.poll(() => shownLogo(page)).toBe("on-dark");
      // Over a light section: charcoal "Best".
      await scrollToSelector(page, "[data-surface=light]", 10);
      await expect.poll(() => headerTheme(page)).toBe("light");
      await expect.poll(() => shownLogo(page)).toBe("on-light");

      // Home: the hero is a dark stage, so the white version from the start, and still white once
      // scrolled onto the charcoal header background.
      await page.goto("/en");
      await expect.poll(() => headerTheme(page)).toBe("dark");
      await expect.poll(() => shownLogo(page)).toBe("on-dark");
      await scrollToSelector(page, "#statement-heading", 300);
      await expect.poll(() => shownLogo(page)).toBe("on-dark");
    });
  }

  test("footer shows the full white logo with its tagline, linked home", async ({ page }) => {
    await page.goto("/en/contact");
    const link = page.locator("#site-footer").getByRole("link", { name: "Best Beef home", exact: true });
    await expect(link).toHaveAttribute("href", "/en");
    const img = link.locator("img");
    await expect(img).toHaveCount(1);
    await expect(img).toHaveAttribute("src", "/brand/best-beef-footer-on-dark.webp");
    await expect(img).toHaveAttribute("alt", "");
    await img.scrollIntoViewIfNeeded();
    const box = (await img.boundingBox())!;
    expect(box.height).toBeGreaterThanOrEqual(144); // tall enough for the tagline to stay legible
    await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.naturalHeight)).toBeGreaterThanOrEqual(box.height * 2);
  });

  // The steak icon (white steak on the logo's red tile), the same steak as in the Best Beef logo.
  test("favicon, app icons and the manifest are in place", async ({ page, request }) => {
    await page.goto("/en");
    const href = (sel: string) => page.locator(`head ${sel}`).first().getAttribute("href");
    expect(await href('link[rel="icon"][type="image/svg+xml"]')).toMatch(/^\/icon\.svg/);
    expect(await href('link[rel="apple-touch-icon"]')).toMatch(/^\/apple-icon\.png/);
    expect(await href('link[rel="manifest"]')).toBe("/manifest.webmanifest");

    const svg = await request.get("/icon.svg");
    expect(svg.ok()).toBe(true);
    const svgText = await svg.text();
    expect(svgText).toContain("#A30113"); // the logo's red tile
    expect(svgText).toContain("#F5F3EF"); // white steak
    expect(svgText).not.toContain("M0 0H19C31"); // the interim "BB" letters are gone
    for (const path of ["/favicon.ico", "/apple-icon.png", "/brand/icon-192.png", "/brand/icon-512.png"]) {
      expect((await request.get(path)).ok(), path).toBe(true);
    }
    // PNG sizes as declared, and the old logo files are gone.
    for (const [path, size] of [["/apple-icon.png", 180], ["/brand/icon-192.png", 192], ["/brand/icon-512.png", 512]] as const) {
      const body = await (await request.get(path)).body();
      expect(body.readUInt32BE(16), `${path} width`).toBe(size);
      expect(body.readUInt32BE(20), `${path} height`).toBe(size);
    }
    const ico = await (await request.get("/favicon.ico")).body();
    expect(ico.readUInt16LE(2), "favicon.ico type").toBe(1);
    expect(ico.readUInt16LE(4), "favicon.ico image count").toBe(3);
    for (const path of ["/brand/battambeef-icon.svg", "/brand/battambeef-logo-light.svg", "/brand/battambeef-logo-dark.svg", "/images/og/og-bbeef.jpg"]) {
      expect((await request.get(path)).status(), path).toBe(404);
    }
    // The share image is the Best Beef one (the old og-bbeef.jpg name above must stay a 404).
    expect((await request.get("/images/og/og-best-beef.jpg")).status(), "og-best-beef.jpg exists").toBe(200);
    expect(await page.locator('head meta[property="og:image"]').first().getAttribute("content")).toMatch(/\/images\/og\/og-best-beef\.jpg$/);
    const manifest = await (await request.get("/manifest.webmanifest")).json();
    expect(manifest.name).toBe("Best Beef");
    expect(manifest.short_name).toBe("Best Beef");
    expect(manifest.icons.map((i: { src: string }) => i.src)).toEqual(["/brand/icon-192.png", "/brand/icon-512.png"]);
  });
});

test.describe("Telegram", () => {
  // A plain link to the chat this round (owner's change list H21, O2, O4): new tab, no referrer.
  for (const locale of ["en", "km"] as const) {
    test(`${locale}: footer, Order Inquiry card and social section link to the Telegram chat, "Chat on Telegram"`, async ({ page }) => {
      const messages = JSON.parse(readFileSync(`messages/${locale}.json`, "utf8"));
      const label = messages.footer.telegramChat as string;
      await page.goto(`/${locale}/contact`);
      const check = async (link: ReturnType<Page["locator"]>, where: string) => {
        await expect(link, where).toHaveCount(1);
        await expect(link, where).toHaveAttribute("href", TELEGRAM);
        await expect(link, where).toHaveAttribute("target", "_blank");
        await expect(link, where).toHaveAttribute("rel", "noopener noreferrer");
        await expect(link, where).toHaveText(new RegExp(`^${escapeRegExp(label)}\\s`));
      };
      const byName = (scope: ReturnType<Page["locator"]>) => scope.getByRole("link", { name: new RegExp(`^${escapeRegExp(label)}`) });
      const footer = page.locator("#site-footer");
      // Footer: in the Contact column and in the Follow list.
      await check(byName(footer.locator("dl")), "footer contact");
      await check(byName(footer.locator("ul").filter({ hasText: "Facebook" })), "footer follow");
      // Order Inquiry: the orders card and the social section's button (no second Telegram pill).
      await check(byName(page.locator("#main-content ul").first()), "orders card");
      const social = page.locator("section[aria-labelledby=social-heading]");
      await check(byName(social), "social section");
      await expect(social.getByRole("link")).toHaveCount(1);
      await expect(social.getByRole("heading", { name: messages.contact.social.title })).toHaveCount(1);
    });
  }
});

test("header on a phone: after scrolling down and up it is nearly opaque, so content does not show through", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  await page.goto("/en/business/cuts");
  await waitForMotionReady(page);
  await page.evaluate(() => window.scrollTo({ top: 1500, behavior: "instant" }));
  await page.waitForTimeout(300);
  await page.evaluate(() => window.scrollTo({ top: 1380, behavior: "instant" }));
  const header = page.locator("header.site-header");
  await expect(header).not.toHaveAttribute("data-hidden", "true");
  await expect(header).toHaveAttribute("data-scrolled", "true");
  await expect(header).toHaveAttribute("data-theme", /^(dark|auto)$/);
  await expect
    .poll(async () => Number((await header.evaluate((el) => getComputedStyle(el).backgroundColor)).match(/[\d.]+(?=\)$)/)?.[0] ?? 1))
    .toBeGreaterThanOrEqual(0.95);
  // No backdrop blur on phones (the fill does the job).
  expect(await header.evaluate((el) => getComputedStyle(el).backdropFilter)).toBe("none");
  await ctx.close();
});
