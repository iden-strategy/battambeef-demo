import { expect, test } from "@playwright/test";

// Round C fixes, session 1: the Order Inquiry contact cards link the phone and the email, the
// Location card shows only "Cambodia", and no page shows the word "placeholder" (or its Khmer word) any more.

const PATHS = ["", "/about", "/business", "/business/cuts", "/business/knowledge", "/contact"];
// The Khmer word the old footer note used ("temporary / placeholder").
const KM_PLACEHOLDER_WORD = "បណ្ដោះអាសន្ន";

for (const locale of ["en", "km"] as const) {
  test(`/${locale}/contact: phone and email are links with a 44px tap height`, async ({ page }) => {
    await page.goto(`/${locale}/contact`);
    const cards = page.locator("#cards-heading + ul");
    const phone = cards.locator("a[href='tel:+85593753839']");
    await expect(phone.first()).toBeVisible();
    for (const link of await phone.all()) {
      await expect(link).toHaveText("+855 93 753 839");
      await expect(link).toHaveAttribute("dir", "ltr");
      expect((await link.locator("xpath=..").boundingBox())!.height).toBeGreaterThanOrEqual(44);
    }
    const email = cards.locator("a[href='mailto:socheatasao@kdompi.com']");
    await expect(email).toHaveCount(1);
    await expect(email).toHaveText("socheatasao@kdompi.com");
    expect((await email.locator("xpath=..").boundingBox())!.height).toBeGreaterThanOrEqual(44);
  });

  test(`/${locale}/contact: the Location card has no address line`, async ({ page }) => {
    await page.goto(`/${locale}/contact`);
    const location = page.locator("#cards-heading + ul > li").nth(2);
    await expect(location).toContainText(locale === "en" ? "Cambodia" : /[ក-៿]/);
    await expect(location.locator("dl")).toHaveCount(0);
  });

  for (const path of PATHS) {
    test(`/${locale}${path || " (home)"}: no placeholder text`, async ({ page }) => {
      await page.goto(`/${locale}${path}`);
      const text = await page.evaluate(() => {
        const body = document.body.cloneNode(true) as HTMLElement;
        body.querySelectorAll("script, style, template, noscript").forEach((el) => el.remove());
        return body.textContent ?? "";
      });
      expect(text).not.toMatch(/placeholder/i);
      expect(text).not.toContain(KM_PLACEHOLDER_WORD);
    });
  }
}
