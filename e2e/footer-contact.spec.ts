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
      // The visible text: the screen-reader-only "(opens in a new tab)" is left out.
      const visible = await company.evaluate((el) => {
        const copy = el.cloneNode(true) as HTMLElement;
        copy.querySelectorAll(".sr-only").forEach((n) => n.remove());
        return copy.textContent;
      });
      expect(visible).toContain(`${COMPANY}, ${ADDRESS}`);
      if (locale === "en") expect(visible).toBe(`A sister company of ${COMPANY}, ${ADDRESS}`);
      await expect(company).toBeVisible();

      // Only the company name is a link: new tab, safe rel, the page-language screen-reader text.
      const link = company.locator("a");
      await expect(link).toHaveCount(1);
      await expect(link).toHaveAttribute("href", "https://kdompi.com");
      await expect(link).toHaveAttribute("target", "_blank");
      await expect(link).toHaveAttribute("rel", "noopener noreferrer");
      await expect(link.locator("span[lang=en]")).toHaveText(COMPANY);
      await expect(company.locator(">span[lang=en]")).toHaveText(ADDRESS);
      const newTab = link.locator(".sr-only");
      await expect(newTab).toHaveText(locale === "en" ? /opens in a new tab/ : /[ក-៿]/);
      await expect(newTab).not.toHaveAttribute("lang", "en");
      expect((await link.evaluate((el) => el.textContent)) ?? "").toContain(COMPANY);

      // The footer has no Address row any more.
      await expect(footer.locator("dt")).toHaveText(locale === "en" ? ["Phone", "Email", "Telegram"] : [/.+/, /.+/, /.+/]);
      await expect(footer.getByText(/^(Address|អាសយដ្ឋាន)$/)).toHaveCount(0);

      const phone = footer.locator("a[href='tel:+85593753839']");
      await expect(phone).toHaveCount(1);
      await expect(phone).toHaveText("+855 93 753 839");
      await expect(phone).toHaveAttribute("dir", "ltr");

      // The number appears exactly once in the whole footer text.
      const text = (await footer.innerText()).replace(/\s+/g, " ");
      expect(text.split("+855 93 753 839").length - 1).toBe(1);

      const email = footer.locator("a[href='mailto:socheatasao@kdompi.com']");
      await expect(email).toHaveCount(1);
      await expect(email).toHaveText("socheatasao@kdompi.com");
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
