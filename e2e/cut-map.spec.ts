import { expect, test, type Locator, type Page } from "@playwright/test";
import { getCowMap, getCuts } from "@/lib/data";
import { escapeRegExp, waitForMotionReady } from "./helpers";

/** The parts with cuts, in map order. Fore shank has no cut since the owner's final list (Round C). */
const PARTS = ["Neck", "Chuck", "Rib", "Loin", "Rump", "Round", "Brisket", "Plate", "Flank", "Hind shank"];
/** The map's coordinate space (cow-map.ts): the overlay SVG's viewBox and the image's aspect ratio. */
const MAP = getCowMap();
const VIEW_W = MAP.image.width;
const badgeOf = (id: string) => MAP.parts.find((p) => p.id === id)!.badge;
const selectedChip = (page: Page) => page.locator("#cut-map [aria-pressed='true']");
const cards = (page: Page) => page.locator("#all-cuts ul.grid > li");

/**
 * Our own cut codes (owner's change list, Part 8), replacing the standard industry codes: the 15
 * cuts of the owner's final price list (Round C), 001-015 in list order.
 */
const CODES: [string, string][] = [
  ["neck-chuck", "001"], ["shoulder-clod", "002"], ["oyster-blade", "003"], ["ribeye", "004"],
  ["striploin", "005"], ["tenderloin", "006"], ["rump", "007"], ["topside", "008"],
  ["silverside", "009"], ["eye-round", "010"], ["brisket", "011"], ["short-plate", "012"],
  ["thin-flank", "013"], ["heel-muscle", "014"], ["trimmings-mince", "015"],
];

test.describe("cut codes", () => {
  test("every cut has our own code, 001-015, exactly as listed", () => {
    expect(getCuts().map((c) => [c.id, c.code])).toEqual(CODES);
  });

  test("exactly 15 cuts, codes 001-015 in order with no gaps and no repeats", () => {
    const codes = getCuts().map((c) => c.code);
    expect(codes).toHaveLength(15);
    expect(codes).toEqual(Array.from({ length: 15 }, (_, i) => String(i + 1).padStart(3, "0")));
    expect(new Set(getCuts().map((c) => c.id)).size).toBe(15);
  });

  test("every cut card shows its code; the cut-map panel rows and the dialog show it too", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/en/business/cuts");
    await waitForMotionReady(page);
    await expect(page.locator("#all-cuts ul.grid > li button [data-cut-code]")).toHaveText(CODES.map(([, code]) => `Code ${code}`));
    await expect(page.locator("main")).not.toContainText(/No standard code/i);
    // Panel rows (Rib): each row's code.
    await page.locator("#cut-map [aria-pressed]", { hasText: /^\d+\s*Rib$/ }).click();
    await expect(page.locator("#cut-map [data-panel-cut] [data-cut-code]")).toHaveText(["Code 004"]);
    // Dialog: "004 · Part 3 of 10" (the 10 parts with cuts).
    const ribeye = page.locator("#all-cuts ul.grid > li button", { hasText: "Ribeye" });
    await ribeye.scrollIntoViewIfNeeded();
    await ribeye.click();
    await expect(page.getByRole("dialog").getByText("004 · Part 3 of 10")).toBeVisible();
  });
});

test.describe("cut codes: screen readers", () => {
  // The digits are visible; a visually hidden word before them makes screen readers say "Code 004".
  const text = async (el: Locator) => ((await el.textContent()) ?? "").replace(/\s+/g, " ").trim();
  for (const [locale, word] of [["en", "Code"], ["km", "លេខកូដ"]] as const) {
    test(`${locale}: cut cards and cut-map panel rows are announced as "${word} 004"`, async ({ page }) => {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(`/${locale}/business/cuts`);
      await waitForMotionReady(page);
      const card = page.locator("#all-cuts ul.grid > li button [data-cut-code]").nth(3); // Ribeye
      expect(await text(card)).toBe(`${word} 004`);
      await expect(card.locator(".sr-only")).toHaveCount(1);
      await page.locator("#cut-map [aria-pressed]").nth(2).click();
      const rows = page.locator("#cut-map [data-panel-cut] [data-cut-code]");
      await expect(rows.first()).toBeVisible();
      for (const row of await rows.all()) expect(await text(row)).toMatch(new RegExp(`^${word} \\d{3}$`));
    });
  }
});

test.describe("cut map", () => {
  // The panel reserves the height of the tallest part's cut list: switching parts never moves the
  // content below it (#all-cuts and the section after it).
  for (const width of [390, 1440]) {
    test(`switching parts does not move the content below the panel (${width}px)`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      const counts = new Map<string, number>();
      for (const cut of getCuts()) for (const id of cut.parts) counts.set(id, (counts.get(id) ?? 0) + 1);
      const ranked = [...counts.entries()].sort((a, b) => b[1] - a[1]);
      const most = ranked[0][0];
      const fewest = ranked[ranked.length - 1][0];
      expect(ranked[0][1]).toBeGreaterThan(ranked[ranked.length - 1][1]);

      const positions = () =>
        page.evaluate(() => {
          const top = (el: Element | null) => (el ? el.getBoundingClientRect().top + window.scrollY : -1);
          return { allCuts: top(document.querySelector("#all-cuts")), next: top(document.querySelector("#all-cuts + section")) };
        });
      const show = async (id: string) => {
        await page.evaluate((part) => {
          history.replaceState(null, "", `#${part}`);
          window.dispatchEvent(new HashChangeEvent("hashchange"));
        }, id);
        await expect(page.locator("#cut-map ul.divide-y > li")).toHaveCount(counts.get(id)!);
        await expect(page.locator("#cut-map h3")).toHaveCount(1);
      };

      await page.goto(`/en/business/cuts#${most}`);

      await waitForMotionReady(page);
      await expect(page.locator("#cut-map ul.divide-y > li")).toHaveCount(counts.get(most)!);
      await page.waitForTimeout(600); // the swap animation has finished
      const tall = await positions();
      await show(fewest);
      await page.waitForTimeout(600);
      expect(await positions()).toEqual(tall);
      await show(most);
      await page.waitForTimeout(600);
      expect(await positions()).toEqual(tall);
    });
  }

  // Panel rows: a square thumbnail of the cut (decorative), left of the name and price.
  // One test per part with cuts (all parts in one test ran 10 s on a quiet machine, past the limit on a busy one).
  const showPart = async (page: Page, id: string) => {
    await page.evaluate((part) => {
      history.replaceState(null, "", `#${part}`);
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    }, id);
  };
  for (const [locale, width] of [["en", 360], ["km", 360], ["en", 1440]] as const) {
    for (const part of getCowMap().parts) {
      test(`panel rows: ${part.id}: every cut has its thumbnail at a fixed size, equal rows, no overflow (${locale}, ${width}px)`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await page.goto(`/${locale}/business/cuts`);
        await waitForMotionReady(page); // the part switch below is a hashchange listener that exists after hydration
        const size = width < 480 ? 64 : 72;
        const heights = new Set<number>();
        await showPart(page, part.id);
        const cuts = getCuts().filter((c) => c.parts.includes(part.id));
        const rows = page.locator("#cut-map ul.divide-y > li");
        await expect(rows).toHaveCount(cuts.length);
        await expect(page.locator(`#cut-map [data-panel-cut="${cuts[0].id}"]`)).toBeVisible();
        for (const cut of cuts) {
          const row = page.locator(`#cut-map [data-panel-cut="${cut.id}"]`);
          const img = row.locator("img");
          await expect(img, cut.id).toHaveCount(1);
          await expect(img).toHaveAttribute("alt", "");
          await expect(img).toHaveAttribute("loading", "lazy");
          await expect(img).toHaveAttribute("src", new RegExp(escapeRegExp(encodeURIComponent(cut.image!))));
          // Served at thumbnail size, not the card's: next/image asks for a small width.
          // Served at thumbnail size, not the card's: the sizes hint is the slot's real width, so the
          // browser picks a 96w (1x) or 144-256w (2x) file. (currentSrc is not checked: the browser reuses
          // the larger file the card above already loaded.)
          await expect(img).toHaveAttribute("sizes", "72px");
          const srcset = (await img.getAttribute("srcset"))!;
          for (const w of [96, 128, 256]) expect(srcset, cut.id).toContain(`w=${w}&`);
          const frame = (await img.locator("xpath=..").boundingBox())!;
          expect(frame.width, cut.id).toBeCloseTo(size, 0);
          expect(frame.height, cut.id).toBeCloseTo(size, 0);
          // Left of the name and price, on one row.
          const name = (await row.locator("[data-cut-name]").boundingBox())!;
          const price = (await row.locator("[data-cut-price]").boundingBox())!;
          expect(frame.x + frame.width, cut.id).toBeLessThanOrEqual(name.x + 1);
          expect(price.x, cut.id).toBeGreaterThanOrEqual(frame.x + frame.width - 1);
          const box = (await row.boundingBox())!;
          heights.add(Math.round(box.height));
          // Nothing spills out of the row.
          const spill = await row.locator("button").evaluate((b) => b.scrollWidth > b.clientWidth || b.scrollHeight > b.clientHeight);
          expect(spill, `${cut.id} overflows its row`).toBe(false);
        }

        expect(heights.size, "all rows of the part are the same height").toBe(1);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      });
    }

    test(`panel rows: the same row height in every part (${locale}, ${width}px)`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`/${locale}/business/cuts`);
      await waitForMotionReady(page);
      const heights = new Set<number>();
      for (const part of getCowMap().parts) {
        await showPart(page, part.id);
        const cuts = getCuts().filter((c) => c.parts.includes(part.id));
        await expect(page.locator("#cut-map ul.divide-y > li")).toHaveCount(cuts.length);
        for (const cut of cuts) {
          heights.add(Math.round((await page.locator(`#cut-map [data-panel-cut="${cut.id}"]`).boundingBox())!.height));
        }
      }
      expect(heights.size, "all rows are the same height").toBe(1);
    });
  }

  test("closing the cut dialog with no row and no card to return to: focus goes to the selected map chip", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/en/business/cuts");
    await waitForMotionReady(page);
    // Filter the grid to Loin: the Ribeye card is gone.
    await page.getByRole("group", { name: "Cow part" }).getByRole("button", { name: "Loin", exact: true }).click();
    await expect(cards(page)).toHaveCount(2);
    await page.locator("#cut-map [aria-pressed]", { hasText: "Rib" }).first().click();
    await page.locator('#cut-map [data-panel-cut="ribeye"] button').click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    // While it is open, the selection moves to Loin: the Ribeye row is removed from the panel.
    await page.evaluate(() => {
      history.replaceState(null, "", "#loin");
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    });
    await expect(page.locator('#cut-map [data-panel-cut="ribeye"]')).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(selectedChip(page)).toContainText("Loin");
    await expect(selectedChip(page)).toBeFocused();
  });

  test("a hash link preselects a part, the default is Rib", async ({ page }) => {
    await page.goto("/en/business/cuts");
    await waitForMotionReady(page);
    await expect(selectedChip(page)).toContainText("Rib");
    await page.goto("/en/business/cuts#loin");
    await waitForMotionReady(page);
    await expect(selectedChip(page)).toContainText("Loin");
    await expect(page.locator("#cut-map h3")).toHaveText("Loin");
  });

  test("switching language keeps the selected part in the hash", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/en/business/cuts");
    await waitForMotionReady(page);
    await page.locator("#cut-map [aria-pressed]", { hasText: "Brisket" }).click();
    await expect(page).toHaveURL(/#brisket$/);
    await expect(page.getByRole("link", { name: "ភាសាខ្មែរ" }).first()).toHaveAttribute("href", "/km/business/cuts#brisket");
  });

  test("the chip row is the keyboard interface: every part can be selected", async ({ page }) => {
    await page.goto("/en/business/cuts");
    await waitForMotionReady(page);
    await selectedChip(page).focus();
    await page.keyboard.press("Home");
    for (const name of PARTS) {
      await page.keyboard.press("Enter");
      await expect(selectedChip(page)).toContainText(name);
      await expect(page.locator("#cut-map h3")).toHaveText(name);
      await page.keyboard.press("ArrowRight");
    }
    await expect(page).toHaveURL(/#hind-shank$/);
    // Roving tabindex: exactly one chip in the tab order.
    const tabStops = await page.locator("#cut-map [aria-pressed]").evaluateAll((els) => els.filter((e) => (e as HTMLElement).tabIndex === 0).length);
    expect(tabStops).toBe(1);
  });

  test("clicking the map selects a part and updates the hash", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/en/business/cuts");
    await waitForMotionReady(page);
    // The sub-navigation above the intro puts the map partly below the fold at 900px tall.
    await page.locator("#cut-map svg").evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" }));
    const box = (await page.locator("#cut-map svg").boundingBox())!;
    const s = box.width / VIEW_W;
    await page.mouse.click(box.x + 1230 * s, box.y + 570 * s); // inside the round, away from its badge
    await expect(selectedChip(page)).toContainText("Round");
    await expect(page).toHaveURL(/#round$/);
  });

  test("all 15 cuts are in the grid and in their own cow part", async ({ page }) => {
    await page.goto("/en/business/cuts");
    await waitForMotionReady(page);
    await expect(cards(page)).toHaveCount(15);
    await expect(page.locator("#all-cuts [role=status]")).toHaveText("Showing 15 of 15 cuts");
    // Mince is in no part (grid only). Fore shank has no cuts and no chip.
    const expected: Record<string, number> = { Neck: 1, Chuck: 2, Rib: 1, Loin: 2, Rump: 1, Round: 3, Brisket: 1, Plate: 1, Flank: 1, "Hind shank": 1 };
    for (const [name, count] of Object.entries(expected)) {
      await page.locator("#cut-map [aria-pressed]", { hasText: name }).click();
      await expect(page.locator("#cut-map ul.divide-y > li")).toHaveCount(count);
      await page.getByRole("group", { name: "Cow part" }).getByRole("button", { name, exact: true }).click();
      await expect(cards(page)).toHaveCount(count);
    }
    // The grid keeps the cow order, mince last.
    await page.getByRole("group", { name: "Cow part" }).getByRole("button", { name: "All", exact: true }).click();
    const names = await cards(page).locator("[data-cut-open] span[lang=en]").allTextContents();
    expect(names.at(0)).toBe("Neck / chuck");
    expect(names.at(-1)).toBe("Mince");
  });

  test("cut photos: 4:3 WebP in cards and dialog; card photos decorative, the dialog's described", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/en/business/cuts");
    await waitForMotionReady(page);
    const ratio = (box: { width: number; height: number } | null) => box!.width / box!.height;
    const card = page.locator("#all-cuts ul.grid > li button", { hasText: "Ribeye" });
    await card.scrollIntoViewIfNeeded();
    const cardImg = card.locator("img");
    await expect(cardImg).toHaveAttribute("alt", "");
    await expect(cardImg).toHaveAttribute("src", /cuts%2Fribeye\.webp/);
    expect(ratio(await cardImg.boundingBox())).toBeCloseTo(4 / 3, 1);
    // Every cut has a photo: no "Photo coming soon" tiles left.
    await expect(page.locator("#all-cuts").getByText("Photo coming soon")).toHaveCount(0);

    await card.click();
    const dialogImg = page.getByRole("dialog").getByRole("img", { name: "A raw, marbled ribeye steak on butcher paper" });
    await expect(dialogImg).toBeVisible();
    await expect.poll(async () => ratio(await dialogImg.boundingBox())).toBeCloseTo(4 / 3, 1);
  });

  test("cut detail for a cut that is not on the map (Mince)", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/en/business/cuts");
    await waitForMotionReady(page);
    const dialog = page.getByRole("dialog");

    // Mince: no part line, no "Show on the cow", quote link carries only the cut.
    // The card named Mince (other cards list "Mince" as a cooking method).
    const mince = page.locator("#all-cuts ul.grid > li button").filter({ has: page.locator("span[lang=en]", { hasText: /^Mince$/ }) });
    await mince.scrollIntoViewIfNeeded();
    // The card's small top label: exactly one, leaving out the price block ("Wholesale" shares the
    // style). Every cut has its own code, mince too.
    const topLabel = mince.locator(".label.text-label:not([data-cut-price] *)");
    await expect(topLabel).toHaveCount(1);
    await expect(topLabel).toHaveText("Code 015");
    await mince.click();
    await expect(dialog.getByRole("heading", { name: "Mince", exact: true })).toBeVisible();
    // Just the code: no part line.
    await expect(dialog.locator("p.label").filter({ hasText: /^015$/ })).toHaveCount(1);
    await expect(dialog.getByText(/^Part/)).toHaveCount(0);
    await expect(dialog.getByRole("button", { name: "Show on the cow" })).toHaveCount(0);
    await expect(dialog.getByRole("link", { name: "Request a proposal" })).toHaveAttribute("href", "/en/contact?cut=trimmings-mince");
  });

  test("filters combine", async ({ page }) => {
    await page.goto("/en/business/cuts");
    await waitForMotionReady(page);
    await page.getByRole("group", { name: "Tier" }).getByRole("button", { name: "Signature" }).click();
    await page.getByRole("group", { name: "Cooking method" }).getByRole("button", { name: "Roast" }).click();
    await expect(page.locator("#all-cuts [role=status]")).toHaveText("Showing 2 of 15 cuts");
    await page.getByRole("button", { name: "Clear filters" }).click();
    await expect(cards(page)).toHaveCount(15);
  });

  test("cut detail: opens, traps focus, closes with Escape / close / backdrop, focus returns", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/en/business/cuts");
    await waitForMotionReady(page);
    const card = page.locator("#all-cuts ul.grid > li button", { hasText: "Ribeye" });
    await card.scrollIntoViewIfNeeded();
    // The card → detail morph needs the grid's layout features (loaded as it nears the screen).
    await expect(page.locator('#all-cuts [data-motion-max="ready"]')).toBeAttached();

    await card.click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("heading", { name: "Ribeye (cube roll)" })).toBeVisible();
    expect(await page.evaluate(() => !!document.activeElement?.closest("[role=dialog]"))).toBe(true);
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(card).toBeFocused();

    await card.click();
    await page.getByRole("button", { name: "Close" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(card).toBeFocused();

    await card.click();
    await expect(dialog).toBeVisible();
    await page.mouse.click(10, 450);
    await expect(dialog).toHaveCount(0);
  });

  test("below-the-fold sections render on approach; links, scrolling and card animations still work", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/en/business/cuts#all-cuts");
    await waitForMotionReady(page);
    // The grid and quote sections are deferred; the intro and map are not. (No by-products section.)
    const cv = await page.locator("main section").evaluateAll((els) => els.map((e) => getComputedStyle(e).contentVisibility));
    expect(cv).toEqual(["visible", "visible", "auto", "auto"]);
    await expect(page.locator("main [data-surface=kraft]")).toHaveCount(0);
    // #all-cuts link: lands at the grid, just under the header.
    const gridTop = () => page.evaluate(() => Math.round(document.getElementById("all-cuts")!.getBoundingClientRect().top));
    await expect.poll(gridTop).toBeLessThan(120);
    expect(await gridTop()).toBeGreaterThan(0);
    await expect(page.locator("#all-cuts-heading")).toBeInViewport();
    await expect(cards(page).first()).toBeInViewport();

    // Card layout animation still runs when a filter changes the grid (once its features have
    // arrived: MotionMaxProvider loads them as the grid nears the screen).
    await expect(page.locator('#all-cuts [data-motion-max="ready"]')).toBeAttached();
    await page.evaluate(() => {
      const w = window as unknown as { __moved: Set<string>; __stop: boolean };
      w.__moved = new Set();
      w.__stop = false;
      const tick = () => {
        document.querySelectorAll<HTMLElement>("#all-cuts ul.grid > li").forEach((li) => {
          const t = getComputedStyle(li).transform;
          if (t !== "none" && t !== "matrix(1, 0, 0, 1, 0, 0)") w.__moved.add(li.textContent ?? "");
        });
        if (!w.__stop) requestAnimationFrame(tick);
      };
      tick();
    });
    await page.getByRole("group", { name: "Tier" }).getByRole("button", { name: "Signature" }).click();
    await page.waitForTimeout(700);
    const moved = await page.evaluate(() => {
      const w = window as unknown as { __moved: Set<string>; __stop: boolean };
      w.__stop = true;
      return w.__moved.size;
    });
    expect(moved).toBeGreaterThan(0);
    // Settled: every remaining card fully shown, no leftover transform.
    const settled = await cards(page).evaluateAll((els) => els.map((e) => [getComputedStyle(e).opacity, getComputedStyle(e).transform]));
    for (const [opacity, transform] of settled) {
      expect(opacity).toBe("1");
      expect(transform === "none" || transform === "matrix(1, 0, 0, 1, 0, 0)").toBe(true);
    }

    // "View all [part] cuts" from the map: the grid comes into view.
    await page.goto("/en/business/cuts#loin");
    await waitForMotionReady(page);
    await page.getByRole("button", { name: "View all Loin cuts" }).click();
    await expect(page.locator("#all-cuts-heading")).toBeFocused();
    await expect(page.locator("#all-cuts-heading")).toBeInViewport();
    await expect(page.locator("#all-cuts [role=status]")).toHaveText("Showing 2 of 15 cuts");

    // The header still follows the surface under it over the deferred light (quote) section. Fresh
    // page, so no smooth scroll or exit animation from the steps above is still moving things.
    await page.goto("/en/business/cuts");
    await waitForMotionReady(page);
    // Put the light section under the header's middle line; sections above may still settle to
    // their real size as they render, so each attempt re-aims before reading the header.
    const themeOverLight = async () => {
      await page.evaluate(() => {
        const light = document.querySelector("#all-cuts + section[data-surface=light]")!;
        window.scrollTo({ top: light.getBoundingClientRect().top + scrollY + 150, behavior: "instant" });
      });
      await page.waitForTimeout(150);
      return page.locator("header.site-header").getAttribute("data-theme");
    };
    await expect.poll(themeOverLight, { timeout: 8000 }).toBe("light");
  });

  test("cut detail: a failed load shows a note with Try again, never the error page", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/en/business/cuts");
    await waitForMotionReady(page);
    const card = page.locator("#all-cuts ul.grid > li button", { hasText: "Ribeye" });
    await card.scrollIntoViewIfNeeded();
    await page.waitForLoadState("networkidle"); // the grid's own on-demand chunks are in

    // From now on every script request fails (the detail dialog's chunk among them).
    let mode: "fail" | "slow" = "fail";
    let failed = 0;
    await page.route(/\/_next\/static\/chunks\/.+\.js(\?.*)?$/, async (route) => {
      if (mode === "fail") {
        failed++;
        return route.abort();
      }
      await new Promise((r) => setTimeout(r, 800));
      return route.continue();
    });

    const errorNote = page.locator("[data-cut-detail-status=error]");
    await card.click();
    await expect(errorNote.getByRole("alert")).toContainText("could not be loaded");
    expect(failed).toBeGreaterThanOrEqual(2); // first try + the automatic retry
    await expect(errorNote.getByRole("button", { name: "Try again" })).toBeFocused();
    await expect(page.getByText("Something went wrong")).toHaveCount(0);
    await expect(cards(page)).toHaveCount(15);

    // Escape closes the note; focus goes back to the card.
    await page.keyboard.press("Escape");
    await expect(errorNote).toHaveCount(0);
    await expect(card).toBeFocused();

    // Close button, same.
    await card.click();
    await errorNote.getByRole("button", { name: "Close" }).click();
    await expect(errorNote).toHaveCount(0);
    await expect(card).toBeFocused();

    // The connection comes back (slowly): Try again shows the loading note, then the dialog.
    await card.click();
    await expect(errorNote).toBeVisible();
    mode = "slow";
    await errorNote.getByRole("button", { name: "Try again" }).click();
    await expect(page.locator("[data-cut-detail-status=loading]").getByRole("status")).toHaveText("Loading cut details…");
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByRole("heading", { name: "Ribeye (cube roll)" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(card).toBeFocused();
  });

  test("'Show on the cow' selects the part and scrolls to the map", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/en/business/cuts");
    await waitForMotionReady(page);
    const card = page.locator("#all-cuts ul.grid > li button", { hasText: "Tenderloin" });
    await card.scrollIntoViewIfNeeded();
    await card.click();
    await page.getByRole("button", { name: "Show on the cow" }).click();
    await expect(selectedChip(page)).toContainText("Loin");
    await expect(selectedChip(page)).toBeFocused();
    await expect.poll(() => page.evaluate(() => document.getElementById("cut-map")!.getBoundingClientRect().top)).toBeLessThan(400);
  });

  test("'See all' filters the grid; quote link carries only the part id", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/en/business/cuts#loin");
    await waitForMotionReady(page);
    await expect(page.getByRole("link", { name: "Request a proposal for Loin cuts" })).toHaveAttribute("href", "/en/contact?part=loin");
    await page.getByRole("button", { name: "View all Loin cuts" }).click();
    await expect(page.locator("#all-cuts [role=status]")).toHaveText("Showing 2 of 15 cuts");
    // Focus moves to the grid heading (a script-only focus target), not back to the panel button.
    await expect(page.locator("#all-cuts-heading")).toBeFocused();
  });

  for (const width of [390, 768, 1440]) {
    test(`${width}px: the panel's two buttons are full-width and equal`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto("/en/business/cuts#loin");
      await waitForMotionReady(page);
      const quote = page.getByRole("link", { name: "Request a proposal for Loin cuts" });
      const all = page.getByRole("button", { name: "View all Loin cuts" });
      await expect(quote).toBeVisible();
      const [a, b] = [(await quote.boundingBox())!, (await all.boundingBox())!];
      expect(Math.abs(a.width - b.width), "equal widths").toBeLessThanOrEqual(1);
      expect(Math.abs(a.x - b.x), "same left edge").toBeLessThanOrEqual(1);
      // Full width: as wide as the panel's content box (the container holding both buttons).
      const inner = await quote.evaluate((el) => {
        const p = el.parentElement!;
        const cs = getComputedStyle(p);
        return p.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      });
      expect(Math.abs(a.width - inner), "fills the panel").toBeLessThanOrEqual(1);
    });
  }

  test("touch: tapping the small hind shank region selects it, the empty fore shank does nothing; chips scroll inside their row", async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 360, height: 800 }, hasTouch: true, isMobile: true });
    const page = await ctx.newPage();
    await page.goto("/en/business/cuts");
    await waitForMotionReady(page);
    await page.locator("#cut-map svg").scrollIntoViewIfNeeded();
    const box = (await page.locator("#cut-map svg").boundingBox())!;
    const s = box.width / VIEW_W;
    // Intent: tap points CLEARLY OUTSIDE every badge's (phone-sized) tap circle and CLEARLY INSIDE the
    // part's own polygon, so the region itself (not a badge) takes the tap. The point is computed from
    // the data and the rendered tap-circle radius, and must keep a margin of at least 10 map units.
    const hitR = await page.locator("#cut-map circle[data-hit]").first().evaluate((el) => el.getBoundingClientRect().width / 2) / s;
    const inPolygon = (pts: [number, number][], x: number, y: number) => {
      let inside = false;
      for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
        const [xi, yi] = pts[i];
        const [xj, yj] = pts[j];
        if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
      }
      return inside;
    };
    const distToSegment = (px: number, py: number, [ax, ay]: [number, number], [bx, by]: [number, number]) => {
      const t = Math.max(0, Math.min(1, ((px - ax) * (bx - ax) + (py - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2)));
      return Math.hypot(px - (ax + t * (bx - ax)), py - (ay + t * (by - ay)));
    };
    const tapPointFor = (id: string) => {
      const region = [...MAP.parts, ...MAP.emptyRegions].find((p) => p.id === id)!;
      const pts = region.polygon.split(" ").map((pair) => pair.split(",").map(Number) as [number, number]);
      let best = { x: 0, y: 0, margin: -Infinity };
      for (let x = 0; x <= VIEW_W; x += 5) {
        for (let y = 0; y <= MAP.image.height; y += 5) {
          if (!inPolygon(pts, x, y)) continue;
          const edge = Math.min(...pts.map((a, i) => distToSegment(x, y, a, pts[(i + 1) % pts.length])));
          const outside = Math.min(...MAP.parts.map((p) => Math.hypot(x - p.badge.x, y - p.badge.y) - hitR));
          const margin = Math.min(edge, outside);
          if (margin > best.margin) best = { x, y, margin };
        }
      }
      return best;
    };
    const hind = tapPointFor("hind-shank");
    expect(hind.margin, "Hind shank: no tap point with a safe margin outside the tap circles and inside the polygon").toBeGreaterThanOrEqual(10);
    await page.touchscreen.tap(box.x + hind.x * s, box.y + hind.y * s);
    await expect(selectedChip(page)).toContainText("Hind shank");
    await expect(page).toHaveURL(/#hind-shank$/);
    // Fore shank has no cuts: a tap well inside it (clear of every badge) changes nothing.
    const fore = tapPointFor("fore-shank");
    expect(fore.margin, "Fore shank: a tap point clear of every badge").toBeGreaterThanOrEqual(10);
    await page.touchscreen.tap(box.x + fore.x * s, box.y + fore.y * s);
    await page.waitForTimeout(300);
    await expect(selectedChip(page)).toContainText("Hind shank");
    await expect(page).toHaveURL(/#hind-shank$/);
    const sizes = await page.locator("#cut-map [role=group]").evaluate((r) => ({ scroll: r.scrollWidth, client: r.clientWidth, page: document.documentElement.scrollWidth - innerWidth }));
    expect(sizes.scroll).toBeGreaterThan(sizes.client);
    expect(sizes.page).toBeLessThanOrEqual(0);
    await ctx.close();
  });

  test("badge tap targets are at least 44px at 360px; a tapped far chip is fully visible", async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 360, height: 800 }, hasTouch: true, isMobile: true });
    const page = await ctx.newPage();
    await page.goto("/en/business/cuts");
    await waitForMotionReady(page);
    await page.locator("#cut-map svg").scrollIntoViewIfNeeded();
    const sizes = await page.locator("#cut-map circle[data-hit]").evaluateAll((els) => els.map((e) => Math.min(e.getBoundingClientRect().width, e.getBoundingClientRect().height)));
    expect(sizes).toHaveLength(10); // one badge per part with cuts (no fore shank badge)
    for (const size of sizes) expect(size).toBeGreaterThanOrEqual(44);
    // Select the last part from the map: its chip scrolls into the row, centred and not cut off.
    const box = (await page.locator("#cut-map svg").boundingBox())!;
    const hind = badgeOf("hind-shank");
    await page.touchscreen.tap(box.x + hind.x * (box.width / VIEW_W), box.y + hind.y * (box.width / VIEW_W));
    await expect(selectedChip(page)).toContainText("Hind shank");
    await expect.poll(async () => {
      const chip = (await selectedChip(page).boundingBox())!;
      const row = (await page.locator("#cut-map [role=group]").boundingBox())!;
      return chip.x >= row.x - 1 && chip.x + chip.width <= row.x + row.width + 1;
    }).toBe(true);
    await ctx.close();
  });

  test("a 360px phone downloads a small image variant of the map engraving", async ({ browser }) => {
    // `screen` too: with the default desktop screen the browser first picks the image as if it were on a 1920px display.
    const ctx = await browser.newContext({ viewport: { width: 360, height: 800 }, screen: { width: 360, height: 800 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
    const page = await ctx.newPage();
    const widths: number[] = [];
    page.on("request", (r) => {
      const u = new URL(r.url());
      if (u.pathname === "/_next/image" && (u.searchParams.get("url") ?? "").includes("steer-engraving")) widths.push(Number(u.searchParams.get("w")));
    });
    await page.goto("/en/business/cuts", { waitUntil: "networkidle" });
    await waitForMotionReady(page);
    expect(widths.length).toBeGreaterThan(0);
    for (const w of widths) expect(w).toBeLessThanOrEqual(384); // 320 CSS px at 1x; the source file is 2000px wide
    await ctx.close();
  });

  test("badges stay aligned with the engraving at every width", async ({ page }) => {
    const loin = MAP.parts.findIndex((p) => p.id === "loin");
    for (const width of [360, 390, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto("/en/business/cuts");
      await waitForMotionReady(page);
      const off = await page.evaluate(
        ({ i, viewW, bx, by }) => {
          const svg = document.querySelector("#cut-map svg")!;
          const r = svg.getBoundingClientRect();
          const s = r.width / viewW;
          // Each badge has an invisible tap circle, then its visible circle.
          const c = svg.querySelectorAll("circle")[i * 2 + 1].getBoundingClientRect();
          return Math.hypot(c.left + c.width / 2 - (r.left + bx * s), c.top + c.height / 2 - (r.top + by * s));
        },
        { i: loin, viewW: VIEW_W, bx: MAP.parts[loin].badge.x, by: MAP.parts[loin].badge.y },
      );
      expect(off, `${width}px`).toBeLessThan(1.5);
    }
  });

  test("360x740: the engraved steer loads with a real size; no cow photo in the map", async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true });
    const page = await ctx.newPage();
    for (const url of ["/en", "/en/business/cuts"]) {
      await page.goto(url);
      const img = page.locator("#cut-map figure img");
      await expect(img).toHaveCount(1);
      await img.scrollIntoViewIfNeeded();
      await expect(img).toHaveAttribute("src", /steer-engraving/);
      await img.evaluate((el) => (el as HTMLImageElement).decode());
      const r = await img.evaluate((el) => {
        const i = el as HTMLImageElement;
        const b = i.getBoundingClientRect();
        return { complete: i.complete, natural: i.naturalWidth, w: b.width, h: b.height };
      });
      expect(r.complete, url).toBe(true);
      expect(r.natural, url).toBeGreaterThan(0);
      expect(r.w, url).toBeGreaterThan(0);
      expect(r.h, url).toBeGreaterThan(0);
      expect(r.w / r.h, url).toBeCloseTo(MAP.image.width / MAP.image.height, 2);
      await expect(page.locator("#cut-map img[src*='cow-cutmap']")).toHaveCount(0);
    }
    await ctx.close();
  });

  test("the map keeps its size while the engraving is still loading (no layout shift)", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    // Hold the engraving back until the box has been measured.
    let release!: () => void;
    const held = new Promise<void>((r) => (release = r));
    await page.route(/\/_next\/image\?url=%2Fimages%2Fcut-map%2Fsteer-engraving/, async (route) => {
      await held;
      await route.continue();
    });
    await page.goto("/en/business/cuts", { waitUntil: "domcontentloaded" });
    const box = page.locator("#cut-map figure > div").first();
    const img = page.locator("#cut-map figure img");
    const before = (await box.boundingBox())!;
    expect(await img.evaluate((el) => (el as HTMLImageElement).complete && (el as HTMLImageElement).naturalWidth > 0)).toBe(false);
    expect(before.height).toBeCloseTo((before.width * MAP.image.height) / MAP.image.width, 0);
    release();
    await img.evaluate((el) => (el as HTMLImageElement).decode());
    const after = (await box.boundingBox())!;
    expect(after.height).toBeCloseTo(before.height, 1);
    expect(after.width).toBeCloseTo(before.width, 1);
  });

  test("the selected region's outline has at least 3:1 contrast against the map's stage", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/en/business/cuts#loin");
    await waitForMotionReady(page);
    const outline = page.locator('#cut-map svg g[data-selected="true"] [data-region-outline]');
    await expect(outline).toHaveCount(1);
    await expect(outline).toHaveCSS("opacity", "1");
    const { stroke, stage } = await outline.evaluate((el) => ({
      stroke: getComputedStyle(el).stroke,
      stage: getComputedStyle(document.documentElement).getPropertyValue("--cutmap-stage").trim(),
    }));
    const rgb = (c: string) => {
      const hex = c.match(/^#([0-9a-f]{6})$/i);
      if (hex) return [0, 2, 4].map((i) => parseInt(hex[1].slice(i, i + 2), 16));
      const fn = c.trim().match(/^rgba?\(\s*(\d+(?:\.\d+)?)[\s,]+(\d+(?:\.\d+)?)[\s,]+(\d+(?:\.\d+)?)/i);
      if (fn) return [fn[1], fn[2], fn[3]].map(Number);
      throw new Error(`Contrast test cannot parse colour "${c}": expected #rrggbb or rgb()/rgba()`);
    };
    const lum = (c: string) => {
      const [r, g, b] = rgb(c).map((v) => {
        const s = v / 255;
        return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const contrast = (a: string, b: string) => {
      const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
      return (hi + 0.05) / (lo + 0.05);
    };
    // Against the stage band and against the page charcoal (the band melts into it at its edges).
    expect(contrast(stroke, stage)).toBeGreaterThanOrEqual(3);
    expect(contrast(stroke, "#292B2D")).toBeGreaterThanOrEqual(3);
  });

  test("reduced motion: dialog still opens and closes", async ({ browser }) => {
    const ctx = await browser.newContext({ reducedMotion: "reduce" });
    const page = await ctx.newPage();
    await page.goto("/en/business/cuts");
    await waitForMotionReady(page);
    const card = page.locator("#all-cuts ul.grid > li button").first();
    await card.scrollIntoViewIfNeeded();
    await card.click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await ctx.close();
  });

  test("Khmer page: cut names are Khmer, no sideways scroll", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 800 });
    await page.goto("/km/business/cuts#round");
    await waitForMotionReady(page);
    // The whole page is Khmer now, so look for a visible Khmer cut name of the Round part.
    const roundNames = getCuts().filter((c) => c.parts.includes("round")).map((c) => c.nameKm!);
    const name = page.locator("#cut-map [lang=km]:visible", { hasText: new RegExp(roundNames.map(escapeRegExp).join("|")) }).first();
    await expect(name).toBeVisible();
    const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(over).toBeLessThanOrEqual(0);
  });
});

// A part without cuts (Round C, owner's final list: fore shank lost its only cut, Shin). Its region
// stays drawn on the steer, but it is not clickable or focusable, has no badge and no chip; the
// parts with cuts are numbered 1-10 with no gap and work as before.
test.describe("cut map: a part without cuts (fore shank)", () => {
  test("data: only parts with cuts are selectable, numbered 1..n; the others are drawn only", () => {
    const counts = (id: string) => getCuts().filter((c) => c.parts.includes(id as never)).length;
    expect(MAP.parts.map((p) => p.number)).toEqual(MAP.parts.map((_, i) => i + 1));
    for (const p of MAP.parts) expect(counts(p.id), p.id).toBeGreaterThan(0);
    expect(MAP.emptyRegions.map((r) => r.id)).toEqual(["fore-shank"]);
    for (const r of MAP.emptyRegions) expect(counts(r.id), r.id).toBe(0);
    expect(MAP.parts).toHaveLength(10);
    // Every cut's parts are selectable ones.
    for (const cut of getCuts()) for (const id of cut.parts) expect(MAP.parts.some((p) => p.id === id), `${cut.id} ${id}`).toBe(true);
  });

  for (const path of ["/en/business/cuts", "/en", "/km/business/cuts"]) {
    test(`${path}: fore shank is drawn but has no badge, no chip, no pointer events and no focus stop`, async ({ page }) => {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(path);
      await waitForMotionReady(page);
      const map = page.locator("#cut-map");
      const region = map.locator('svg [data-region-empty="fore-shank"]');
      await expect(region).toHaveCount(1);
      await expect(region.locator("polygon")).toHaveCount(2); // drawn: the idle dashed outline
      expect(await region.evaluate((el) => getComputedStyle(el).pointerEvents)).toBe("none");
      await expect(region.locator("[data-cursor], circle, text")).toHaveCount(0);
      // One badge and one chip per part with cuts; none for fore shank.
      await expect(map.locator("circle[data-hit]")).toHaveCount(10);
      await expect(map.locator("[aria-pressed]")).toHaveCount(10);
      const foreName = path.startsWith("/km") ? "កំភួនជើងមុខ" : "Fore shank";
      await expect(map.locator("[aria-pressed]", { hasText: foreName })).toHaveCount(0);
      // Nothing inside the map picture can take focus (the chips are the keyboard interface).
      await expect(map.locator("svg")).toHaveAttribute("aria-hidden", "true");
      await expect(map.locator("svg [tabindex], svg a, svg button")).toHaveCount(0);
      await selectedChip(page).focus();
      await page.keyboard.press("End");
      await expect(page.locator(":focus")).toContainText(path.startsWith("/km") ? "កំភួនជើងក្រោយ" : "Hind shank");
      await expect(page.locator(":focus")).toContainText("10");
    });
  }

  test("a click inside the fore shank changes nothing; #fore-shank falls back to Rib", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/en/business/cuts#loin");
    await waitForMotionReady(page);
    await page.locator("#cut-map svg").evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" }));
    const box = (await page.locator("#cut-map svg").boundingBox())!;
    const s = box.width / VIEW_W;
    // Inside the fore shank polygon, far from every badge.
    await page.mouse.click(box.x + 565 * s, box.y + 740 * s);
    await page.waitForTimeout(300);
    await expect(selectedChip(page)).toContainText("Loin");
    await expect(page).toHaveURL(/#loin$/);

    await page.goto("/en/business/cuts#fore-shank");
    await waitForMotionReady(page);
    await expect(selectedChip(page)).toContainText("Rib");
    await expect(page.locator("#cut-map h3")).toHaveText("Rib");
  });

  test("the grid's Cow part filter has no Fore shank chip", async ({ page }) => {
    await page.goto("/en/business/cuts");
    const group = page.getByRole("group", { name: "Cow part" });
    await expect(group.getByRole("button")).toHaveCount(11); // All + the 10 parts with cuts
    await expect(group.getByRole("button", { name: "Fore shank" })).toHaveCount(0);
  });
});
