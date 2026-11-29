import { readdirSync, readFileSync } from "node:fs";
import { extname, join } from "node:path";
import { expect, test } from "@playwright/test";
import { waitForMotionReady } from "./helpers";
import { collectText, hits } from "./rebrand-words";

// Rebrand (kit/BBeef V2 Copy Deck.md, then kit/best-beef-change-list.md): BattamBeef became BBeef
// and is now Best Beef (BBeef is retired too), the origin is Cambodia, the "Holy Cow" campaign
// lines are gone, and so are the visible "Images are illustrations." notes.
// The claims beyond CLAUDE.md section 12 and the old quote wording are retired too (see
// rebrand-words.ts). None of it may come back on any page, in English or Khmer, visible or not:
// page text, the title, meta tags, alt and aria labels, the messages shipped inside the HTML,
// the open dialogs and the text files in public/. (/styleguide: rebrand-styleguide.spec.ts.)

const PAGES = ["", "/about", "/business", "/business/cuts", "/business/knowledge", "/contact", "/no-such-page"];

test("message files contain none of the retired wording", () => {
  for (const file of ["messages/en.json", "messages/km.json", "messages/global-error.json"]) {
    expect(hits(readFileSync(file, "utf8")), file).toEqual([]);
  }
});

/** Every text file under public/ (SVG, JSON, TXT, ...); fonts and raster images are skipped. */
function publicTextFiles(dir = "public"): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return publicTextFiles(path);
    return [".svg", ".txt", ".json", ".webmanifest", ".xml", ".md", ".html", ".css", ".js", ".map"].includes(extname(path).toLowerCase())
      ? [path]
      : [];
  });
}

test("text files and SVGs in public/ and the generated icon routes contain none of the retired wording", async ({ request }) => {
  for (const file of publicTextFiles()) {
    expect(hits(readFileSync(file, "utf8")), file).toEqual([]);
  }
  expect(hits(readFileSync("src/app/icon.svg", "utf8")), "src/app/icon.svg").toEqual([]);
  for (const route of ["/icon.svg", "/manifest.webmanifest", "/robots.txt"]) {
    expect(hits(await (await request.get(route)).text()), route).toEqual([]);
  }
});

for (const locale of ["en", "km"]) {
  test(`${locale}: no page shows the old brand, Holy Cow, illustration notes, Battambang or the retired claims`, async ({ page, request }) => {
    for (const path of PAGES) {
      const url = `/${locale}${path}`;
      // Server HTML: everything the page ships (head, attributes, inline messages for the browser).
      const html = await (await request.get(url)).text();
      expect(hits(html), `${url} (server HTML)`).toEqual([]);

      // Rendered page: visible text, title and every label after hydration.
      await page.goto(url);
      expect(hits(await page.evaluate(collectText)), `${url} (rendered)`).toEqual([]);
    }
  });

  test(`${locale}: the cut detail dialog and the recipe dialog show none of the retired wording`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const dialog = page.getByRole("dialog");
    const dialogText = () => dialog.evaluate((el) => [el.textContent ?? "", ...[...el.querySelectorAll("*")].flatMap((n) => ["aria-label", "title", "alt"].map((a) => n.getAttribute(a) ?? ""))].join("\n"));

    await page.goto(`/${locale}/business/cuts`);
    await waitForMotionReady(page); // a click before hydration does nothing
    const card = page.locator("#all-cuts ul.grid > li button").first();
    await card.scrollIntoViewIfNeeded();
    await card.click();
    await expect(dialog).toBeVisible();
    expect(hits(await dialogText()), `/${locale}/business/cuts (cut dialog)`).toEqual([]);
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);

    await page.goto(`/${locale}/business/knowledge#recipes`);
    await waitForMotionReady(page);
    const recipe = page.locator("#recipes button").first();
    await recipe.scrollIntoViewIfNeeded();
    await recipe.click({ force: true });
    await expect(dialog).toBeVisible();
    expect(hits(await dialogText()), `/${locale}/business/knowledge (recipe dialog)`).toEqual([]);
  });
}

test("the brand reads Best Beef: title suffix, logo and footer copyright (en + km)", async ({ page }) => {
  const KM = JSON.parse(readFileSync("messages/km.json", "utf8"));
  for (const locale of ["en", "km"]) {
    await page.goto(`/${locale}/about`);
    await expect(page).toHaveTitle(/ · Best Beef$/);
    const name = locale === "km" ? KM.header.logo : "Best Beef home";
    expect(name).toContain("Best Beef");
    // The logo is the Best Beef logo image inside the home link (decorative, the link is named).
    const logo = page.locator("header.site-header").getByRole("link", { name, exact: true }).locator("img");
    await expect(logo).toHaveCount(2);
    await expect(logo.first()).toHaveAttribute("src", /\/brand\/best-beef-header-on-(dark|light)\.webp$/);
    await expect(page.locator("#site-footer")).toContainText("© 2026 Best Beef");
  }
});

test("Home tab title: Best Beef? From Cambodia · Best Beef", async ({ page }) => {
  await page.goto("/en");
  await expect(page).toHaveTitle("Best Beef? From Cambodia · Best Beef");
});

test("browser tab titles match the menu: Our Cuts and The Beef Guide (en), the Khmer menu pair (km)", async ({ page }) => {
  const expected: [string, string][] = [
    ["/en/business/cuts", "Our Cuts · Best Beef"],
    ["/en/business/knowledge", "The Beef Guide · Best Beef"],
    ["/km/business/cuts", "ប្រភេទសាច់ · Best Beef"],
    ["/km/business/knowledge", "មគ្គុទ្ទេសក៍សាច់គោ · Best Beef"],
  ];
  for (const [path, title] of expected) {
    await page.goto(path);
    await expect(page, path).toHaveTitle(title);
  }
});
