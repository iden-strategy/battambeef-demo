import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { getCuts } from "@/lib/data";

// Round C, session 1c: the owner's price list is final. Our cuts are exactly its 15 cuts; Blade,
// Ribs with meat (short rib), Knuckle, Shin and Soup bones are no longer sold and appear nowhere,
// and every cut has a price, so "Price on request" is gone too.

const PAGES = ["", "/about", "/business", "/business/cuts", "/business/knowledge", "/contact"];
const LOCALES = ["en", "km"] as const;

/** The removed cuts as a visitor could read them: English names (Blade, not "Oyster blade") and the Khmer drafts. */
const REMOVED_TEXT: [string, RegExp][] = [
  ["Blade", /(?<!oyster\s)\bblade\b/i],
  ["Ribs with meat (short rib)", /ribs with meat|short[\s-]?ribs?\b/i],
  ["Knuckle", /\bknuckle/i],
  ["Shin", /\bshin\b/i],
  ["Soup bones", /soup[\s-]?bones?/i],
  ["Bones and by-products", /\bby-products?\b|bones and trimmings/i],
  ["Khmer: Blade", /សាច់ស្មាប្រចៀវ/],
  ["Khmer: Ribs with meat", /ឆ្អឹងក្បាលចំឡក/],
  ["Khmer: Knuckle", /សាច់ដុំភ្លៅមុខ/],
  ["Khmer: Shin", /សាច់កំភួនជើងមុខ/],
  ["Khmer: Soup bones", /ឆ្អឹងជើង ឆ្អឹងកគោ|ឆ្អឹងត្រគាក/],
  ["Khmer: bones and by-products", /អនុផល|ឆ្អឹង និងសាច់កិន/],
];
/** The removed cuts' ids and files, as they could appear in a page's HTML or our source. */
const REMOVED_IDS = /short-rib|soup-bones|knuckle|(?<![\w-])(?<!oyster\s)blade(?![\w-])|(?<![\w-])shin(?![\w-])/i;
const ON_REQUEST = /price on request|សូមសាកសួរតម្លៃ|onRequest|price-on-request|price-main-request/i;

/** The page's visible text (the message payload in <script> tags is not shown), and its alt texts and option labels. */
const pageText = (page: Page) =>
  page.evaluate(() => {
    const body = document.body.cloneNode(true) as HTMLElement;
    body.querySelectorAll("script, style, template, noscript").forEach((el) => el.remove());
    const attrs = [...document.querySelectorAll("[alt], [aria-label], [title], optgroup[label]")].flatMap((el) =>
      ["alt", "aria-label", "title", "label"].map((a) => el.getAttribute(a) ?? ""),
    );
    return [body.textContent ?? "", ...attrs].join("\n");
  });

const filesUnder = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? filesUnder(path) : [path];
  });

test.describe("the owner's final list: 15 cuts", () => {
  for (const locale of LOCALES) {
    for (const path of PAGES) {
      test(`/${locale}${path || " (home)"}: none of the 5 removed cuts and no "Price on request"`, async ({ page, request }) => {
        await page.goto(`/${locale}${path}`);
        const text = await pageText(page);
        for (const [name, pattern] of REMOVED_TEXT) expect(text, `${name} is shown`).not.toMatch(pattern);
        expect(text).not.toMatch(ON_REQUEST);
        await expect(page.locator("[data-price-on-request], .price-main-request")).toHaveCount(0);
        // Not even in the page's HTML and message payload (ids, image files, quote links).
        const html = await (await request.get(`/${locale}${path}`)).text();
        expect(html).not.toMatch(REMOVED_IDS);
        expect(html).not.toMatch(ON_REQUEST);
      });
    }
  }

  test("source and messages: no removed cut id, no Price on request code, string or style", () => {
    const files = [...filesUnder("src"), "messages/en.json", "messages/km.json"];
    for (const file of files) {
      const text = readFileSync(file, "utf8");
      expect(text, file).not.toMatch(REMOVED_IDS);
      expect(text, file).not.toMatch(ON_REQUEST);
    }
  });

  test("cut photos: the files in public/images/cuts are exactly the cuts' images (none unused, none missing)", () => {
    const onDisk = readdirSync("public/images/cuts").sort();
    const used = getCuts().map((c) => {
      expect(c.image, c.id).toMatch(/^\/images\/cuts\/[\w-]+\.webp$/);
      return c.image!.split("/").pop()!;
    });
    expect(new Set(used).size).toBe(used.length);
    expect(onDisk).toEqual(used.sort());
  });
});
