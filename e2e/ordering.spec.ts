import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { getCutById, getCuts, getMinimumOrderKg, getTelegramLink } from "@/lib/data";
import { telegramTextHref } from "@/lib/telegram-link";
import { waitForMotionReady } from "./helpers";

// Ordering on Our Cuts (owner's change list G11, C7, C8; owner's price list, Round C): "Buy on
// Telegram" on every cut card and in the cut dialog opens our chat with the order typed in: the
// cut's name and code and the minimum order or more ("10 kg or more"). The old quantity choice
// (10 kg, 20 kg, above 20 kg) is gone. Telegram's documented format for a public username link:
// t.me/<username>?text=<draft_text>.

const en = JSON.parse(readFileSync("messages/en.json", "utf8"));
const km = JSON.parse(readFileSync("messages/km.json", "utf8"));
const TELEGRAM = "https://t.me/Sao_Socheata_Official";

const card = (page: Page, nameEn: string) => page.locator("#all-cuts ul.grid > li").filter({ has: page.locator(`span[lang=en]`, { hasText: nameEn }) });

/** The exact order message, written out here (not built from the messages file) to catch template mistakes. */
function message(locale: "en" | "km", cutId: string) {
  const cut = getCutById(cutId)!;
  const kg = getMinimumOrderKg();
  if (locale === "en") return `Hello Best Beef, I'd like to order ${cut.nameEn}, code ${cut.code}, ${kg} kg or more.`;
  return `សួស្តី Best Beef ខ្ញុំចង់បញ្ជាទិញ ${cut.nameKm ?? cut.nameEn} (លេខកូដ ${cut.code}) ចំនួន ${kg} គីឡូ ឬច្រើនជាងនេះ។`;
}

/** The exact Buy link for a message: the chat link, "?text=", then the message percent-encoded. */
const buyHref = (text: string) => `${TELEGRAM}?text=${encodeURIComponent(text)}`;

/** Wording of the retired quantity tiers, which no order message may contain any more. */
const OLD_TIER_TEXT = /more than|\b20 kg\b|above|លើសពី|២០ គីឡូ|\b20 គីឡូ/i;

test.describe("Buy on Telegram", () => {
  test("the link helper uses Telegram's documented ?text= format, percent-encoded (spaces as %20, never +)", () => {
    expect(getTelegramLink()).toBe(TELEGRAM);
    const text = "Hello Best Beef, I'd like to order Ribeye (cube roll), code 005, 10 kg or more.";
    const href = telegramTextHref(TELEGRAM, text);
    expect(href).toBe(`${TELEGRAM}?text=Hello%20Best%20Beef%2C%20I'd%20like%20to%20order%20Ribeye%20(cube%20roll)%2C%20code%20005%2C%2010%20kg%20or%20more.`);
    expect(href).not.toContain("+");
    expect(new URL(href).searchParams.get("text")).toBe(text);
    // Khmer survives the round trip.
    const khmer = message("km", "ribeye");
    expect(new URL(telegramTextHref(TELEGRAM, khmer)).searchParams.get("text")).toBe(khmer);
    // Telegram's guard: a draft starting with "@" would trigger an inline bot query.
    expect(new URL(telegramTextHref(TELEGRAM, "@bot hi")).searchParams.get("text")).toBe(" @bot hi");
  });

  test("the order message templates name the cut, its code and the minimum order or more; no old tier wording", () => {
    for (const messages of [en, km]) {
      const template: string = messages.beefCuts.grid.price.orderMessage;
      for (const part of ["{cut}", "{code}", "{kg}"]) expect(template).toContain(part);
      expect(template).not.toMatch(/\{tier|select|above|more than|លើសពី/);
    }
    expect(message("en", "ribeye")).toContain("10 kg or more");
    expect(message("km", "ribeye")).toContain("10 គីឡូ ឬច្រើនជាងនេះ");
  });

  for (const locale of ["en", "km"] as const) {
    test(`${locale}: every card's link names its cut, code and "10 kg or more", never the old tiers; new tab, noopener noreferrer`, async ({ page }) => {
      await page.goto(`/${locale}/business/cuts`);
      const links = page.locator("#all-cuts [data-buy-telegram]");
      await expect(links).toHaveCount(getCuts().length);
      const messages = locale === "en" ? en : km;
      for (const cut of getCuts()) {
        const link = page.locator(`#all-cuts [data-buy-telegram="${cut.id}"]`);
        await expect(link, cut.id).toHaveAttribute("href", buyHref(message(locale, cut.id)));
        const sent = new URL((await link.getAttribute("href"))!).searchParams.get("text")!;
        expect(sent, cut.id).not.toMatch(OLD_TIER_TEXT);
        expect(sent, cut.id).toContain(cut.code);
        await expect(link, cut.id).toHaveAttribute("target", "_blank");
        await expect(link, cut.id).toHaveAttribute("rel", "noopener noreferrer");
        // The old tier attribute is gone.
        await expect(link, cut.id).not.toHaveAttribute("data-tier", /.*/);
        // Visible "Buy on Telegram" (no aria-label); screen-reader text adds the cut, the quantity and the new tab.
        await expect(link, cut.id).not.toHaveAttribute("aria-label", /.*/);
        await expect(link.locator(":scope > span").first(), cut.id).toHaveText(messages.beefCuts.grid.price.buy);
        const name = locale === "km" && cut.nameKm ? cut.nameKm : cut.nameEn;
        const qty = messages.beefCuts.grid.price.quantity.replace("{kg}", String(getMinimumOrderKg()));
        await expect(link, cut.id).toHaveAccessibleName(
          `${messages.beefCuts.grid.price.buy} ${messages.beefCuts.grid.price.buyFor.replace("{cut}", name).replace("{quantity}", qty)} ${messages.a11y.newTab}`,
        );
        // The cut's name sits in its own span, marked with its language (Khmer only when a Khmer name is shown).
        await expect(link.locator("[data-buy-for] > span").first(), cut.id).toHaveText(name);
        await expect(link.locator("[data-buy-for] > span").first(), cut.id).toHaveAttribute("lang", locale === "km" && cut.nameKm ? "km" : "en");
      }
    });

    test(`${locale}: the dialog's link carries the same message as its card`, async ({ page }) => {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(`/${locale}/business/cuts`);
      await waitForMotionReady(page);
      const ribeye = card(page, "Ribeye (cube roll)");
      await ribeye.scrollIntoViewIfNeeded();
      await ribeye.locator("[data-cut-open]").click();
      const dialog = page.getByRole("dialog");
      await expect(dialog).toBeVisible();
      const buy = dialog.locator('[data-buy-telegram="ribeye"]');
      await expect(buy).toHaveAttribute("href", buyHref(message(locale, "ribeye")));
      await expect(buy).toHaveAttribute("target", "_blank");
      await expect(buy).toHaveAttribute("rel", "noopener noreferrer");
    });
  }

  test("from a cut-map panel row: the dialog's link carries that cut", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/en/business/cuts#loin");
    await waitForMotionReady(page);
    await expect(page.locator("#cut-map h3")).toHaveText("Loin");
    await page.locator('#cut-map [data-panel-cut="tenderloin"] button').click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByRole("heading", { name: "Tenderloin" })).toBeVisible();
    await expect(dialog.locator('[data-buy-telegram="tenderloin"]')).toHaveAttribute("href", buyHref(message("en", "tenderloin")));
    expect(decodeURIComponent((await dialog.locator("[data-buy-telegram]").getAttribute("href"))!.split("?text=")[1])).toBe(
      "Hello Best Beef, I'd like to order Tenderloin, code 006, 10 kg or more.",
    );
  });

  test("keyboard: from a card's open button, Tab goes straight to Buy on Telegram (no quantity choice in between)", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/en/business/cuts");
    await waitForMotionReady(page);
    const striploin = card(page, "Striploin");
    await striploin.scrollIntoViewIfNeeded();
    await striploin.locator("[data-cut-open]").focus();
    await page.keyboard.press("Tab");
    const buy = striploin.locator("[data-buy-telegram]");
    await expect(buy).toBeFocused();
    await expect(buy).toHaveAttribute("href", buyHref(message("en", "striploin")));
  });

  test("every Buy button is at least 44px tall (390 and 1440)", async ({ page }) => {
    for (const { width, height } of [
      { width: 390, height: 844 },
      { width: 1440, height: 900 },
    ]) {
      await page.setViewportSize({ width, height });
      await page.goto("/en/business/cuts");
      await expect(page.locator("#all-cuts [data-buy-telegram]")).toHaveCount(getCuts().length);
      const small = await page.locator("#all-cuts [data-buy-telegram]").evaluateAll((els) =>
        els.filter((e) => e.getBoundingClientRect().height < 44).map((e) => e.textContent),
      );
      expect(small, `${width}px`).toEqual([]);
    }
  });

  test("the message comes from our data only: query strings and the page URL never reach it", async ({ page }) => {
    await page.goto(`/en/business/cuts?text=${encodeURIComponent("<script>x</script>")}&cut=evil&qty=999#ribeye`);
    for (const cut of getCuts()) {
      await expect(page.locator(`#all-cuts [data-buy-telegram="${cut.id}"]`), cut.id).toHaveAttribute("href", buyHref(message("en", cut.id)));
    }
    const hrefs = await page.locator("[data-buy-telegram]").evaluateAll((els) => els.map((e) => e.getAttribute("href") ?? ""));
    for (const href of hrefs) {
      expect(href).not.toMatch(/script|evil|999/);
      expect(href.startsWith(`${TELEGRAM}?text=`)).toBe(true);
    }
  });
});

// Round D: ordering is Telegram-only. Every former "Request a proposal" button now opens our chat
// with a message typed in; the closing box on Our Cuts has one Telegram button (no second, empty chat).
test.describe("Telegram buttons that replaced Request a proposal", () => {
  const BUTTONS = [
    { name: "Home business teaser", path: "", scope: "section[aria-labelledby='business-heading']", label: (m: typeof en) => m.home.business.cta, text: (m: typeof en) => m.home.business.ctaMessage },
    { name: "For Business hero", path: "/business", scope: "#main-content section:has(h1)", label: (m: typeof en) => m.forBusiness.hero.telegram, text: (m: typeof en) => m.forBusiness.hero.telegramMessage },
    { name: "Our Cuts closing box", path: "/business/cuts", scope: "[data-quote-actions]", label: (m: typeof en) => m.beefCuts.quote.cta, text: (m: typeof en) => m.beefCuts.quote.ctaMessage },
  ];
  for (const locale of ["en", "km"] as const) {
    for (const b of BUTTONS) {
      test(`${locale}: ${b.name}: one Telegram link with its message, new tab, noopener noreferrer; no proposal link`, async ({ page }) => {
        const messages = locale === "en" ? en : km;
        await page.goto(`/${locale}${b.path}`);
        const scope = page.locator(b.scope).first();
        const links = scope.locator("a[href^='https://t.me/']");
        await expect(links).toHaveCount(1);
        const link = links.first();
        await expect(link).toHaveAttribute("href", telegramTextHref(TELEGRAM, b.text(messages)));
        await expect(link).toHaveAttribute("target", "_blank");
        await expect(link).toHaveAttribute("rel", "noopener noreferrer");
        await expect(link).toHaveAccessibleName(`${b.label(messages)} ${messages.a11y.newTab}`);
        await expect(scope.locator("a[href*='/contact'], a[href*='#enquiry']")).toHaveCount(0);
        await expect(scope.getByText(/Request a proposal|ស្នើសុំសំណើ/)).toHaveCount(0);
      });
    }
  }
});

test.describe("Phone number in the footer", () => {
  for (const locale of ["en", "km"] as const) {
    for (const path of ["", "/business/cuts", "/contact"]) {
      test(`/${locale}${path || " (home)"}: the footer shows +855 93 753 839 once, as a tel: link, and still links Chat on Telegram`, async ({ page }) => {
        await page.goto(`/${locale}${path}`);
        const phone = page.locator("#site-footer a[href='tel:+85593753839']");
        await expect(phone).toHaveCount(1);
        await expect(phone).toHaveText("+855 93 753 839");
        await phone.scrollIntoViewIfNeeded();
        await expect(phone).toBeVisible();
        await expect(phone).toHaveAttribute("dir", "ltr");
        // The Telegram row keeps only its chat link (the old plain-text number is merged into the phone row).
        await expect(page.locator("#site-footer [data-telegram-number]")).toHaveCount(0);
        await expect(page.locator("#site-footer a[href='" + TELEGRAM + "']").first()).toBeVisible();
      });
    }
  }
});
