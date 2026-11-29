import { expect, test } from "@playwright/test";
import { collectText, hits } from "./rebrand-words";

// The internal styleguide only exists on the dev server (it 404s in a production build), so its
// scan for the retired wording runs in the "styleguide" project.
for (const locale of ["en", "km"]) {
  test(`${locale}: the styleguide shows none of the retired wording`, async ({ page, request }) => {
    const url = `/${locale}/styleguide`;
    expect(hits(await (await request.get(url)).text()), `${url} (server HTML)`).toEqual([]);
    await page.goto(url);
    expect(hits(await page.evaluate(collectText)), `${url} (rendered)`).toEqual([]);
  });
}
