import { readFileSync } from "node:fs";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { getCutById, getCuts, getTelegramLink } from "@/lib/data";
import { CUT_PRICING, QUANTITY_TIERS, type QuantityTierId } from "@/lib/data/cut-prices";
import { formatPriceAmount } from "@/lib/prices";
import { telegramTextHref } from "@/lib/telegram-link";
import { waitForMotionReady } from "./helpers";

// Ordering on Our Cuts (owner's change list G9, G11, C4, C7, C8): the quantity choice on the cut
// cards and in the cut dialog, and "Buy on Telegram", which opens our chat with the order typed
// in. Telegram's documented format for a public username link: t.me/<username>?text=<draft_text>.

const en = JSON.parse(readFileSync("messages/en.json", "utf8"));
const km = JSON.parse(readFileSync("messages/km.json", "utf8"));
const TELEGRAM = "https://t.me/Sao_Socheata_Official";
const TIERS = QUANTITY_TIERS.map((t) => t.id);

const card = (page: Page, nameEn: string) => page.locator("#all-cuts ul.grid > li").filter({ has: page.locator(`span[lang=en]`, { hasText: nameEn }) });
const option = (scope: Locator, tier: QuantityTierId) => scope.locator(`label[data-tier="${tier}"]`);
const radio = (scope: Locator, tier: QuantityTierId) => option(scope, tier).locator("input[type=radio]");

/** The exact order message, written out here (not built from the messages file) to catch template mistakes. */
function message(locale: "en" | "km", cutId: string, tier: QuantityTierId) {
  const cut = getCutById(cutId)!;
  const t = QUANTITY_TIERS.find((x) => x.id === tier)!;
  if (locale === "en") {
    const qty = t.kind === "above" ? `more than ${t.kg} kg` : `${t.kg} kg`;
    return `Hello Best Beef, I'd like to order ${qty} of ${cut.nameEn}, code ${cut.code}.`;
  }
  const qty = t.kind === "above" ? `លើសពី ${t.kg} គីឡូ` : `${t.kg} គីឡូ`;
  return `សួស្តី Best Beef ខ្ញុំចង់បញ្ជាទិញ ${cut.nameKm ?? cut.nameEn} (លេខកូដ ${cut.code}) ចំនួន ${qty}។`;
}

/** The exact Buy link for a message: the chat link, "?text=", then the message percent-encoded. */
const buyHref = (text: string) => `${TELEGRAM}?text=${encodeURIComponent(text)}`;

/** The price line a tier must show (en). */
function line(cutId: string, tier: QuantityTierId) {
  const t = QUANTITY_TIERS.find((x) => x.id === tier)!;
  const price = CUT_PRICING.prices[cutId][tier];
  const perKg = formatPriceAmount(price, "en");
  return t.kind === "above" ? `From ${perKg} / kg` : `${perKg} / kg · ${formatPriceAmount({ ...price, amount: price.amount * t.kg }, "en")}`;
}

async function expectChosen(scope: Locator, cutId: string, tier: QuantityTierId) {
  for (const id of TIERS) {
    if (id === tier) await expect(radio(scope, id), `${cutId} ${id}`).toBeChecked();
    else await expect(radio(scope, id), `${cutId} ${id}`).not.toBeChecked();
  }
  await expect(scope.locator("[data-tier-line][data-active]"), cutId).toHaveText(line(cutId, tier));
}

/**
 * Layout boxes (offset position and size, which transforms do not change: the desktop card tilt
 * follows the mouse) of every card, the grid and every Buy button: they must not move when the
 * choice changes.
 */
const boxes = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>("#all-cuts ul.grid > li"), document.querySelector<HTMLElement>("#all-cuts ul.grid")!, ...document.querySelectorAll<HTMLElement>("#all-cuts ul.grid > li [data-buy-telegram]")].map((el) => {
      let [x, y] = [0, 0];
      for (let n: HTMLElement | null = el; n; n = n.offsetParent as HTMLElement | null) {
        x += n.offsetLeft;
        y += n.offsetTop;
      }
      return [x, y, el.offsetWidth, el.offsetHeight].join(",");
    }),
  );

test.describe("quantity choice on a cut card", () => {
  test("mouse: the price line, live region, aria state and Buy link follow the chosen option; nothing moves", async ({ page }) => {
    for (const { width, height } of [
      { width: 390, height: 844 },
      { width: 1440, height: 900 },
    ]) {
      await page.setViewportSize({ width, height });
      await page.goto("/en/business/cuts");
      await waitForMotionReady(page);
      const ribeye = card(page, "Ribeye (cube roll)");
      await ribeye.scrollIntoViewIfNeeded();
      await expectChosen(ribeye, "ribeye", "kg10"); // the default
      const before = await boxes(page);
      for (const tier of ["kg20", "above20", "kg10"] as const) {
        await option(ribeye, tier).click();
        await expectChosen(ribeye, "ribeye", tier);
        // Screen readers hear the new price (polite live region).
        const sr = ribeye.locator("[data-price-sr]");
        await expect(sr).toHaveAttribute("aria-live", "polite");
        await expect(sr).toContainText(formatPriceAmount(CUT_PRICING.prices.ribeye[tier], "en"));
        await expect(ribeye.locator("[data-buy-telegram]")).toHaveAttribute("href", buyHref(message("en", "ribeye", tier)));
        expect(await boxes(page), `${width}px ${tier}: no layout shift`).toEqual(before);
      }
      // Other cards keep their own choice.
      await expectChosen(card(page, "Tenderloin"), "tenderloin", "kg10");
    }
  });

  test("keyboard: Tab reaches the chosen option, arrows move the choice, visible focus, then Tab to Buy", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/en/business/cuts");
    await waitForMotionReady(page);
    const striploin = card(page, "Striploin");
    await striploin.scrollIntoViewIfNeeded();
    await striploin.locator("[data-cut-open]").focus();
    await page.keyboard.press("Tab");
    await expect(radio(striploin, "kg10")).toBeFocused();
    // The focused option shows the focus outline (drawn on the segment, the radio itself is hidden).
    expect(await option(striploin, "kg10").evaluate((el) => getComputedStyle(el).outlineStyle)).toBe("solid");
    await page.keyboard.press("ArrowRight");
    await expect(radio(striploin, "kg20")).toBeFocused();
    await expectChosen(striploin, "striploin", "kg20");
    await page.keyboard.press("ArrowRight");
    await expectChosen(striploin, "striploin", "above20");
    await page.keyboard.press("ArrowLeft");
    await expectChosen(striploin, "striploin", "kg20");
    // One tab stop for the group: the next Tab goes to Buy on Telegram, carrying the choice.
    await page.keyboard.press("Tab");
    const buy = striploin.locator("[data-buy-telegram]");
    await expect(buy).toBeFocused();
    await expect(buy).toHaveAttribute("href", buyHref(message("en", "striploin", "kg20")));
  });

  test("every option and the Buy button are at least 44px tall (390 and 1440)", async ({ page }) => {
    for (const { width, height } of [
      { width: 390, height: 844 },
      { width: 1440, height: 900 },
    ]) {
      await page.setViewportSize({ width, height });
      await page.goto("/en/business/cuts");
      const small = await page.locator("#all-cuts .tier-segment, #all-cuts [data-buy-telegram]").evaluateAll((els) =>
        els.filter((e) => e.getBoundingClientRect().height < 44).map((e) => e.textContent),
      );
      expect(small, `${width}px`).toEqual([]);
    }
  });
});

test.describe("quantity choice on a touch screen", () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });

  test("tap: the option is chosen, the price and Buy link update, nothing moves", async ({ page }) => {
    await page.goto("/en/business/cuts");
    await waitForMotionReady(page);
    const brisket = card(page, "Brisket");
    await brisket.scrollIntoViewIfNeeded();
    const before = await boxes(page);
    await option(brisket, "kg20").tap();
    await expectChosen(brisket, "brisket", "kg20");
    await option(brisket, "above20").tap();
    await expectChosen(brisket, "brisket", "above20");
    await expect(brisket.locator("[data-buy-telegram]")).toHaveAttribute("href", buyHref(message("en", "brisket", "above20")));
    expect(await boxes(page)).toEqual(before);
    // Tapping an option never opens the cut dialog.
    await expect(page.getByRole("dialog")).toHaveCount(0);
  });
});

test.describe("Buy on Telegram", () => {
  test("the link helper uses Telegram's documented ?text= format, percent-encoded (spaces as %20, never +)", () => {
    expect(getTelegramLink()).toBe(TELEGRAM);
    const text = "Hello Best Beef, I'd like to order 20 kg of Ribeye (cube roll), code 005.";
    const href = telegramTextHref(TELEGRAM, text);
    expect(href).toBe(`${TELEGRAM}?text=Hello%20Best%20Beef%2C%20I'd%20like%20to%20order%2020%20kg%20of%20Ribeye%20(cube%20roll)%2C%20code%20005.`);
    expect(href).not.toContain("+");
    expect(new URL(href).searchParams.get("text")).toBe(text);
    // Khmer survives the round trip.
    const khmer = message("km", "ribeye", "kg20");
    expect(new URL(telegramTextHref(TELEGRAM, khmer)).searchParams.get("text")).toBe(khmer);
    // Telegram's guard: a draft starting with "@" would trigger an inline bot query.
    expect(new URL(telegramTextHref(TELEGRAM, "@bot hi")).searchParams.get("text")).toBe(" @bot hi");
  });

  for (const locale of ["en", "km"] as const) {
    test(`${locale}: every card's link names its cut, code and 10 kg by default; new tab, noopener noreferrer`, async ({ page }) => {
      await page.goto(`/${locale}/business/cuts`);
      const links = page.locator("#all-cuts [data-buy-telegram]");
      await expect(links).toHaveCount(getCuts().length);
      const messages = locale === "en" ? en : km;
      for (const cut of getCuts()) {
        const link = page.locator(`#all-cuts [data-buy-telegram="${cut.id}"]`);
        await expect(link, cut.id).toHaveAttribute("href", buyHref(message(locale, cut.id, "kg10")));
        await expect(link, cut.id).toHaveAttribute("target", "_blank");
        await expect(link, cut.id).toHaveAttribute("rel", "noopener noreferrer");
        // Visible "Buy on Telegram" (no aria-label); screen-reader text adds the cut, the quantity and the new tab.
        await expect(link, cut.id).not.toHaveAttribute("aria-label", /.*/);
        await expect(link.locator(":scope > span").first(), cut.id).toHaveText(messages.beefCuts.grid.price.buy);
        const name = locale === "km" && cut.nameKm ? cut.nameKm : cut.nameEn;
        const qty = messages.beefCuts.grid.price.tierExact.replace("{kg}", "10");
        await expect(link, cut.id).toHaveAccessibleName(
          `${messages.beefCuts.grid.price.buy} ${messages.beefCuts.grid.price.buyFor.replace("{cut}", name).replace("{quantity}", qty)} ${messages.a11y.newTab}`,
        );
        // The cut's name sits in its own span, marked with its language (Khmer only when a Khmer name is shown).
        await expect(link.locator("[data-buy-for] > span").first(), cut.id).toHaveText(name);
        await expect(link.locator("[data-buy-for] > span").first(), cut.id).toHaveAttribute("lang", locale === "km" && cut.nameKm ? "km" : "en");
      }
    });

    test(`${locale}: the dialog's link follows each option (exact URL per tier)`, async ({ page }) => {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(`/${locale}/business/cuts`);
      await waitForMotionReady(page);
      const ribeye = card(page, "Ribeye (cube roll)");
      await ribeye.scrollIntoViewIfNeeded();
      await ribeye.locator("[data-cut-open]").click();
      const dialog = page.getByRole("dialog");
      await expect(dialog).toBeVisible();
      const buy = dialog.locator('[data-buy-telegram="ribeye"]');
      for (const tier of TIERS) {
        await option(dialog, tier).click();
        await expect(radio(dialog, tier)).toBeChecked();
        await expect(buy, tier).toHaveAttribute("href", buyHref(message(locale, "ribeye", tier)));
        await expect(buy, tier).toHaveAttribute("data-tier", tier);
      }
      await expect(buy).toHaveAttribute("target", "_blank");
      await expect(buy).toHaveAttribute("rel", "noopener noreferrer");
    });
  }

  test("the choice is shared between a card and its dialog, both ways", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/en/business/cuts");
    await waitForMotionReady(page);
    const rump = card(page, "Rump");
    await rump.scrollIntoViewIfNeeded();
    await option(rump, "kg20").click();
    await rump.locator("[data-cut-open]").click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await expectChosen(dialog, "rump", "kg20");
    await expect(dialog.locator("[data-buy-telegram]")).toHaveAttribute("href", buyHref(message("en", "rump", "kg20")));
    await option(dialog, "above20").click();
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expectChosen(rump, "rump", "above20");
    await expect(rump.locator("[data-buy-telegram]")).toHaveAttribute("href", buyHref(message("en", "rump", "above20")));
  });

  test("from a cut-map panel row: the dialog's link carries that cut and the chosen option", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/en/business/cuts#loin");
    await waitForMotionReady(page);
    await expect(page.locator("#cut-map h3")).toHaveText("Loin");
    await page.locator('#cut-map [data-panel-cut="tenderloin"] button').click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByRole("heading", { name: "Tenderloin" })).toBeVisible();
    await option(dialog, "kg20").click();
    await expect(dialog.locator('[data-buy-telegram="tenderloin"]')).toHaveAttribute("href", buyHref(message("en", "tenderloin", "kg20")));
    expect(decodeURIComponent((await dialog.locator("[data-buy-telegram]").getAttribute("href"))!.split("?text=")[1])).toBe(
      "Hello Best Beef, I'd like to order 20 kg of Tenderloin, code 008.",
    );
  });

  test("the message comes from our data only: query strings and the page URL never reach it", async ({ page }) => {
    await page.goto(`/en/business/cuts?text=${encodeURIComponent("<script>x</script>")}&cut=evil&qty=999#ribeye`);
    for (const cut of getCuts()) {
      await expect(page.locator(`#all-cuts [data-buy-telegram="${cut.id}"]`), cut.id).toHaveAttribute("href", buyHref(message("en", cut.id, "kg10")));
    }
    const hrefs = await page.locator("[data-buy-telegram]").evaluateAll((els) => els.map((e) => e.getAttribute("href") ?? ""));
    for (const href of hrefs) {
      expect(href).not.toMatch(/script|evil|999/);
      expect(href.startsWith(`${TELEGRAM}?text=`)).toBe(true);
    }
  });
});

test.describe("Chat on Telegram on Our Cuts", () => {
  for (const locale of ["en", "km"] as const) {
    test(`${locale}: the closing box has Chat on Telegram beside Request a proposal (C8)`, async ({ page }) => {
      const messages = locale === "en" ? en : km;
      await page.goto(`/${locale}/business/cuts`);
      const actions = page.locator("[data-quote-actions]");
      await actions.scrollIntoViewIfNeeded();
      await expect(actions.getByRole("link", { name: messages.beefCuts.quote.cta })).toHaveAttribute("href", `/${locale}/contact`);
      const chat = actions.locator("[data-telegram-chat]");
      await expect(chat).toHaveAttribute("href", TELEGRAM);
      await expect(chat).toHaveAttribute("target", "_blank");
      await expect(chat).toHaveAttribute("rel", "noopener noreferrer");
      await expect(chat).toHaveAccessibleName(`${messages.footer.telegramChat} ${messages.a11y.newTab}`);
    });
  }
});
