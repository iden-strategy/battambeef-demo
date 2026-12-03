import { expect, test } from "@playwright/test";

// Round C, 1d: the footer's company line and its one Contact block (phone, email), on every page
// type, English and Khmer. The company name and address stay in Latin letters on Khmer pages.

const PATHS = ["", "/about", "/business", "/business/cuts", "/business/knowledge", "/contact"];
const COMPANY = "Kdompi Trading LLC";
const ADDRESS = "30 Lyon St, Pawtucket, RI 02860, USA";

for (const locale of ["en", "km"] as const) {
  for (const path of PATHS) {
    test(`/${locale}${path || " (home)"}: company line, phone (once) and email in the footer`, async ({ page }) => {
      await page.goto(`/${locale}${path}`);
      const footer = page.locator("#site-footer");
      await footer.scrollIntoViewIfNeeded();

      const company = footer.locator("[data-company]");
      await expect(company).toHaveCount(1);
      await expect(company).toContainText(`${COMPANY}, ${ADDRESS}`);
      if (locale === "en") await expect(company).toHaveText(`A sister company of ${COMPANY}, ${ADDRESS}`);
      await expect(company).toBeVisible();

      const phone = footer.locator("a[href='tel:+85593753839']");
      await expect(phone).toHaveCount(1);
      await expect(phone).toHaveText("+855 93 753 839");
      await expect(phone).toHaveAttribute("dir", "ltr");

      // The number appears exactly once in the whole footer text.
      const text = (await footer.innerText()).replace(/\s+/g, " ");
      expect(text.split("+855 93 753 839").length - 1).toBe(1);

      const email = footer.locator("a[href='mailto:socheata@idenstrategy.com']");
      await expect(email).toHaveCount(1);
      await expect(email).toHaveText("socheata@idenstrategy.com");
    });
  }

  test(`/${locale}: no horizontal overflow at 360px with the footer contact and company lines`, async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await page.goto(`/${locale}`);
    const footer = page.locator("#site-footer");
    await footer.scrollIntoViewIfNeeded();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    for (const sel of ["[data-company]", "a[href^='tel:']", "a[href^='mailto:']"]) {
      const box = await footer.locator(sel).boundingBox();
      expect(box, sel).not.toBeNull();
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width).toBeLessThanOrEqual(360);
    }
  });
}
