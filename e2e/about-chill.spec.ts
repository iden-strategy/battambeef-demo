import { expect, test } from "@playwright/test";

// Round C polish: the 72-hour section keeps only the dial and its verified fact. The "Why chilling
// matters" cards (food safety, tenderness) made claims that are not verified, so they are gone.

for (const locale of ["en", "km"] as const) {
  test(`/${locale}/about#chill: the dial stays, no "why chilling matters" cards`, async ({ page }) => {
    await page.goto(`/${locale}/about`);
    const chill = page.locator("#chill");
    await chill.scrollIntoViewIfNeeded();
    await expect(chill.locator(".tabular > span[aria-hidden]")).toHaveText("72");
    await expect(chill.locator("h2")).toHaveCount(1);
    await expect(chill.locator("h3")).toHaveCount(0);
    await expect(chill.locator("ol, li")).toHaveCount(0);
    const text = (await chill.textContent()) ?? "";
    for (const word of locale === "en" ? [/food safety/i, /tender/i, /enzyme/i] : [/សុវត្ថិភាព/, /ភាពទន់/, /អង់ស៊ីម/]) {
      expect(text).not.toMatch(word);
    }
  });
}
