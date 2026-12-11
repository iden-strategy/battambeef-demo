import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { isCambodianPhone, isEmail, validateBusiness, validateContact } from "@/components/forms/validation";
import { getCuts, getMinimumOrderKg, getQuantityTiers, getTelegramLink, getWeeklyVolumes } from "@/lib/data";
import { telegramTextHref } from "@/lib/telegram-link";
import { effectiveLang, readWindowOpens, recordWindowOpen, waitForMotionReady } from "./helpers";

const TELEGRAM = getTelegramLink()!;
const en = JSON.parse(readFileSync("messages/en.json", "utf8"));
/** The submit button's visible words (its accessible name adds "(opens in a new tab)"). */
const SUBMIT = "Open in Telegram";

// Rules (no browser): the form validators.

test.describe("form rules", () => {
  test("Cambodian phone formats", () => {
    for (const ok of ["012 345 678", "012345678", "0123456789", "023 123 456", "+855 12 345 678", "855-12-345-678", "+855 (0)12 345 678", "097.123.4567", "+85597 123 4567"]) {
      expect(isCambodianPhone(ok), ok).toBe(true);
    }
    for (const bad of ["", "12 345 678", "0012345678", "01234567", "012345678901", "+66 12 345 678", "+855 0 12", "abc", "012-345-67a", "+1 555 123 4567"]) {
      expect(isCambodianPhone(bad), bad).toBe(false);
    }
  });

  test("email", () => {
    expect(isEmail("name@example.com")).toBe(true);
    expect(isEmail("first.last@sub.example.com.kh")).toBe(true);
    for (const bad of ["name", "name@", "@example.com", "name@example", "na me@example.com", `${"a".repeat(250)}@example.com`]) {
      expect(isEmail(bad), bad).toBe(false);
    }
  });

  const contactRules = {
    enquiryTypes: ["order", "partnership", "general"],
    interests: ["part:loin", "cut:striploin"],
    quantities: getQuantityTiers().map((t) => t.id),
  };

  test("contact form: required fields, formats and lists", () => {
    expect(validateContact({}, contactRules)).toEqual({
      name: "fields.name.errorRequired",
      phone: "fields.phone.errorRequired",
      enquiryType: "fields.enquiryType.errorRequired",
      message: "fields.message.errorShort",
    });
    const good = { name: "Dara", phone: "012 345 678", enquiryType: "order", message: "Ten characters or more", interest: "cut:striploin" };
    expect(validateContact(good, contactRules)).toEqual({});
    expect(validateContact({ ...good, phone: "12345" }, contactRules)).toEqual({ phone: "fields.phone.errorFormat" });
    expect(validateContact({ ...good, email: "nope" }, contactRules)).toEqual({ email: "fields.email.errorFormat" });
    expect(validateContact({ ...good, enquiryType: "<script>" }, contactRules)).toEqual({ enquiryType: "fields.enquiryType.errorRequired" });
    expect(validateContact({ ...good, interest: "cut:unknown" }, contactRules)).toEqual({ interest: "fields.interest.errorInvalid" });
    expect(validateContact({ ...good, name: "x".repeat(101) }, contactRules)).toEqual({ name: "errors.tooLong" });
    expect(validateContact({ ...good, name: "   " }, contactRules)).toEqual({ name: "fields.name.errorRequired" });
    // The message goes into a Telegram link: 1000 characters at most (the field's maxlength too).
    expect(validateContact({ ...good, message: "x".repeat(1000) }, contactRules)).toEqual({});
    expect(validateContact({ ...good, message: "x".repeat(1001) }, contactRules)).toEqual({ message: "errors.tooLong" });
  });

  test("contact form: quantity per cut is optional and must be one of the data's tiers", () => {
    expect(getQuantityTiers().map((t) => t.id)).toEqual(["kg10", "kg20", "above20"]);
    const good = { name: "Dara", phone: "012 345 678", enquiryType: "order", message: "Ten characters or more" };
    expect(validateContact(good, contactRules)).toEqual({}); // optional
    // "No preference" sends an empty value: valid, so the optional choice can be undone.
    expect(validateContact({ ...good, quantity: "" }, contactRules)).toEqual({});
    for (const tier of getQuantityTiers()) expect(validateContact({ ...good, quantity: tier.id }, contactRules), tier.id).toEqual({});
    for (const quantity of ["5kg", "kg5", "<b>", "x".repeat(500)]) {
      expect(validateContact({ ...good, quantity }, contactRules), quantity).toEqual({ quantity: "fields.quantity.errorInvalid" });
    }
  });

  test("business form: required fields and the cuts list", () => {
    const rules = { businessTypes: ["restaurant"], volumes: ["10to19"], cuts: ["ribeye", "brisket"] };
    expect(validateBusiness({ cuts: [] }, rules)).toEqual({
      businessName: "fields.businessName.errorRequired",
      contactName: "fields.contactName.errorRequired",
      phone: "fields.phone.errorRequired",
      businessType: "fields.businessType.errorRequired",
    });
    const good = { businessName: "Kitchen", contactName: "Sophea", phone: "+855 12 345 678", businessType: "restaurant", cuts: ["ribeye"] };
    expect(validateBusiness(good, rules)).toEqual({});
    expect(validateBusiness({ ...good, cuts: ["ribeye", "wagyu"] }, rules)).toEqual({ cuts: "fields.cuts.errorInvalid" });
    expect(validateBusiness({ ...good, volume: "1000t" }, rules)).toEqual({ volume: "fields.volume.errorInvalid" });
  });

  test("business form: weekly volumes start at the minimum order (10-19, 20-49, 50-99, 100 kg or more: no overlaps)", () => {
    const volumes = getWeeklyVolumes();
    expect(volumes.map((v) => v.id)).toEqual(["10to19", "20to49", "50to99", "from100"]);
    // The ranges follow on from each other without overlapping, start at the minimum order and end open.
    expect(volumes[0].fromKg).toBe(getMinimumOrderKg());
    for (let i = 1; i < volumes.length; i++) expect(volumes[i].fromKg, volumes[i].id).toBe(volumes[i - 1].toKg! + 1);
    expect(volumes.at(-1)!.toKg).toBeNull();
    const rules = { businessTypes: ["restaurant"], volumes: volumes.map((v) => v.id), cuts: ["ribeye"] };
    const good = { businessName: "Kitchen", contactName: "Sophea", phone: "012 345 678", businessType: "restaurant" };
    for (const { id } of volumes) expect(validateBusiness({ ...good, volume: id }, rules), id).toEqual({});
    expect(validateBusiness(good, rules)).toEqual({}); // still optional
    for (const volume of ["under20", "unsure", "10to20", "20to50", "over100"]) {
      expect(validateBusiness({ ...good, volume }, rules), volume).toEqual({ volume: "fields.volume.errorInvalid" });
    }
    // Labels are built from the numbers; the old fixed option list is gone from the messages.
    const en = JSON.parse(readFileSync("messages/en.json", "utf8"));
    const km = JSON.parse(readFileSync("messages/km.json", "utf8"));
    for (const messages of [en, km]) {
      expect(messages.forms.fields.volume.options).toBeUndefined();
      expect(messages.forms.fields.volume.range).toContain("{from}");
      expect(messages.forms.fields.volume.range).toContain("{to}");
      expect(messages.forms.fields.volume.over).toContain("{from}");
    }
  });
});

// Browser checks: the forms validate, announce errors, open Telegram (window.open, recorded and
// never really opened: helpers.ts) and never send what was typed to our server or store it.

const SECRET = "Zz-unique-7731";

/** Records every request and every storage/cookie write made after this call. */
async function watchLeaks(page: Page) {
  const requests: { method: string; url: string; body: string | null }[] = [];
  page.on("request", (r) => requests.push({ method: r.method(), url: r.url(), body: r.postData() }));
  await page.addInitScript(() => {
    const w = window as unknown as { __writes: string[] };
    w.__writes = [];
    for (const store of [window.localStorage, window.sessionStorage]) {
      const set = store.setItem.bind(store);
      store.setItem = (k: string, v: string) => {
        w.__writes.push(`${k}=${v}`);
        set(k, v);
      };
    }
    const desc = Object.getOwnPropertyDescriptor(Document.prototype, "cookie")!;
    Object.defineProperty(document, "cookie", {
      get: () => desc.get!.call(document),
      set: (v: string) => {
        w.__writes.push(`cookie:${v}`);
        desc.set!.call(document, v);
      },
    });
  });
  return {
    requests,
    writes: () => page.evaluate(() => (window as unknown as { __writes: string[] }).__writes),
  };
}

test.describe("business inquiry form", () => {
  test("empty submit: error summary gets focus, fields are marked, errors clear when fixed", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/en/business#enquiry");
    const form = page.locator("#business-form");
    await expect(form.getByRole("button", { name: SUBMIT })).toBeEnabled();
    await form.getByRole("button", { name: SUBMIT }).click();

    const summary = form.locator("div[tabindex=\"-1\"]");
    await expect(summary).toBeFocused();
    await expect(summary).toContainText("There are 4 problems with this form.");
    await expect(form.getByLabel("Business name")).toHaveAttribute("aria-invalid", "true");
    await expect(form.locator("#business-form-businessName-error")).toHaveText("Enter your business name.");
    // The error is part of the field's accessible description.
    await expect(form.getByLabel("Business name")).toHaveAccessibleDescription("Enter your business name.");

    // A summary link moves focus to its field.
    await summary.getByRole("link", { name: "Enter a phone number." }).click();
    await expect(form.getByLabel("Phone")).toBeFocused();

    await form.getByLabel("Phone").fill("12345");
    await expect(form.locator("#business-form-phone-error")).toHaveText("Enter a Cambodian phone number, for example 012 345 678.");
    await form.getByLabel("Phone").fill("012 345 678");
    await expect(form.locator("#business-form-phone-error")).toHaveCount(0);
    await expect(summary).toContainText("There are 3 problems with this form.");
  });

  test("valid submit: opens Telegram with the details; nothing sent to our server or stored", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await recordWindowOpen(page);
    const leaks = await watchLeaks(page);
    await page.goto("/en/business");
    const form = page.locator("#business-form");
    await form.scrollIntoViewIfNeeded();
    const before = leaks.requests.length;

    await form.getByLabel("Business name").fill(`Kitchen ${SECRET}`);
    await form.getByLabel("Contact name").fill(`Sophea ${SECRET}`);
    await form.getByLabel("Phone").fill("+855 12 345 678");
    await form.getByLabel("Email").fill(`a${SECRET.toLowerCase()}@example.com`);
    await form.getByLabel("Business type").selectOption("restaurant");
    // The first range starts at the minimum order; its label is built from the data.
    await expect(form.getByLabel("Estimated weekly volume").locator("option")).toHaveText(["Choose one", "10–19 kg", "20–49 kg", "50–99 kg", "100 kg or more"]);
    await form.getByLabel("Estimated weekly volume").selectOption("10to19");
    await form.getByText("Ribeye (cube roll)").click();
    await form.getByText("Brisket", { exact: true }).click();
    await form.getByLabel("Delivery area").fill(`Battambang ${SECRET}`);
    await form.getByLabel("Message").fill(`Hello ${SECRET}`);
    await form.getByRole("button", { name: SUBMIT }).click();

    // One new tab, to our Telegram chat, with the details typed in (the exact text: telegram-form.spec.ts).
    await expect(form.getByRole("status")).toContainText("Telegram should open in a new tab. If it didn't, use the link below.");
    const opens = await readWindowOpens(page);
    expect(opens).toHaveLength(1);
    expect(opens[0].url.startsWith(`${TELEGRAM}?text=`)).toBe(true);
    expect(decodeURIComponent(new URL(opens[0].url).searchParams.get("text")!)).toContain(`Kitchen ${SECRET}`);
    expect(opens[0].target).toBe("_blank");
    expect(opens[0].features).toBe("noopener,noreferrer");
    await expect(form.locator("div[tabindex=\"-1\"]")).toHaveCount(0);
    // The fallback link (for a blocked popup) carries the same link.
    const again = form.locator("[data-telegram-send]");
    await expect(again).toHaveAttribute("href", opens[0].url);
    await expect(again).toHaveAttribute("target", "_blank");
    await expect(again).toHaveAttribute("rel", "noopener noreferrer");
    await expect(again).toHaveAccessibleName("Didn't open? Open Telegram (opens in a new tab)");

    // Nothing reached our server (or any server): window.open was only recorded.
    const after = leaks.requests.slice(before);
    expect(after.filter((r) => r.method !== "GET"), "no POST/PUT").toEqual([]);
    expect(after.filter((r) => r.url.includes(SECRET) || r.body?.includes(SECRET))).toEqual([]);
    expect((await leaks.writes()).filter((w) => w.includes(SECRET) || w.includes("Sophea"))).toEqual([]);
    expect(page.url()).not.toContain(SECRET);

    // Editing again clears the status and its link (the link with the details lives only that long).
    await form.getByLabel("Message").fill("Changed");
    await expect(form.locator("[data-telegram-send]")).toHaveCount(0);
    await expect(form.getByRole("status")).toHaveText("");
  });

  test("hero 'Message us on Telegram' opens the chat with a message; autocomplete hints are set", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/en/business");
    const hero = page.locator("#main-content").getByRole("link", { name: "Message us on Telegram" }).first();
    await expect(hero).toHaveAttribute("href", telegramTextHref(TELEGRAM, en.forBusiness.hero.telegramMessage));
    await expect(hero).toHaveAttribute("target", "_blank");
    await expect(hero).toHaveAttribute("rel", "noopener noreferrer");
    await expect(hero).toHaveAccessibleName("Message us on Telegram (opens in a new tab)");
    await expect(page.locator("#main-content").getByRole("link", { name: /Request a proposal/ })).toHaveCount(0);
    const ac = (id: string) => page.locator(`#business-form-${id}`).getAttribute("autocomplete");
    expect(await ac("businessName")).toBe("organization");
    expect(await ac("contactName")).toBe("name");
    expect(await ac("phone")).toBe("tel");
    expect(await ac("email")).toBe("email");
  });
});

// Privacy: a form submitted natively (JavaScript off, or before hydration) would be a GET to the
// same page with every value in the address bar and history. The submit button is disabled in the
// server HTML, Enter is blocked with it, and the CSP's form-action 'none' refuses any submission.
test.describe("without JavaScript the forms send nothing and never put data in the URL", () => {
  const FORMS = [
    {
      path: "/en/business",
      id: "business-form",
      submit: SUBMIT,
      fields: { businessName: "Leak Test Grill", contactName: "Leak Tester", phone: "012345678", email: "leak@example.com", message: "leak-message-text" },
    },
    {
      path: "/en/contact",
      id: "contact-form",
      submit: SUBMIT,
      fields: { name: "Leak Tester", phone: "012345678", email: "leak@example.com", message: "leak-message-text" },
    },
  ];

  for (const { path, id, submit, fields } of FORMS) {
    test(`${path}: Enter and submit do nothing; URL unchanged, no query string`, async ({ browser, baseURL }) => {
      const context = await browser.newContext({ javaScriptEnabled: false });
      const page = await context.newPage();
      await page.goto(path);
      const start = page.url();
      expect(start).toBe(`${baseURL}${path}`);
      const button = page.locator(`#${id}`).getByRole("button", { name: submit });
      await expect(button).toBeDisabled();

      for (const [name, value] of Object.entries(fields)) await page.locator(`#${id}-${name}`).fill(value);

      // From here on: any navigation, or any request carrying a typed value, is a leak.
      const values = Object.values(fields).map((v) => encodeURIComponent(v));
      const leaks: string[] = [];
      page.on("request", (req) => {
        const body = req.postData() ?? "";
        if (req.isNavigationRequest() || req.method() !== "GET" || values.some((v) => req.url().includes(v) || body.includes(v))) {
          leaks.push(`${req.method()} ${req.url()}`);
        }
      });
      // Watch for a navigation for a fixed window after both attempts (none must come).
      const navigated = page.waitForEvent("framenavigated", { timeout: 1500 }).then(
        () => true,
        () => false,
      );
      await page.locator(`#${id}-${Object.keys(fields)[0]}`).press("Enter");
      await page.locator(`#${id}-phone`).press("Enter");
      await button.click({ force: true }); // force: it is disabled; the click must change nothing

      expect(await navigated).toBe(false);
      expect(page.url()).toBe(start);
      expect(new URL(page.url()).search).toBe("");
      expect(leaks).toEqual([]);
      // The typed values are still in the fields (nothing was reset by a reload).
      await expect(page.locator(`#${id}-email`)).toHaveValue("leak@example.com");
      await context.close();
    });
  }

  test("with JavaScript on: a forced native submission is refused by the CSP; nothing is sent", async ({ page }) => {
    await page.goto("/en/contact");
    const form = page.locator("#contact-form");
    const button = form.getByRole("button", { name: SUBMIT });
    await expect(button).toBeEnabled(); // hydrated
    const start = page.url();
    expect(start).toMatch(/\/en\/contact$/);

    const fields = { name: "Leak Tester", phone: "012345678", email: "leak@example.com", message: "leak-message-text" };
    for (const [name, value] of Object.entries(fields)) await page.locator(`#contact-form-${name}`).fill(value);

    const values = Object.values(fields).map((v) => encodeURIComponent(v));
    const leaks: string[] = [];
    page.on("request", (req) => {
      const body = req.postData() ?? "";
      if (req.isNavigationRequest() || values.some((v) => req.url().includes(v) || body.includes(v))) leaks.push(`${req.method()} ${req.url()}`);
    });
    const navigated = page.waitForEvent("framenavigated", { timeout: 1500 }).then(
      () => true,
      () => false,
    );
    // Remove `disabled` and submit natively. HTMLFormElement.submit() skips the page's own submit
    // handler, so only the browser's CSP (form-action 'none') stands in the way.
    await button.evaluate((el) => {
      (el as HTMLButtonElement).removeAttribute("disabled");
      (el as HTMLButtonElement).form!.submit();
    });

    expect(await navigated).toBe(false);
    expect(page.url()).toBe(start);
    expect(new URL(page.url()).search).toBe("");
    expect(leaks).toEqual([]);
  });

  test("the CSP refuses native form submission (form-action 'none')", async ({ request }) => {
    const res = await request.get("/en/contact");
    expect(res.headers()["content-security-policy"]).toContain("form-action 'none'");
  });
});

test.describe("contact form", () => {
  const enquiry = (page: Page) => page.locator("#contact-form-enquiryType");
  const interest = (page: Page) => page.locator("#contact-form-interest");

  // Round D: nothing on the site links here with ?part=/&cut= any more (every order button opens
  // Telegram), so the preselection is gone. An old shared link still opens the page; its query is
  // ignored and never reaches the page.
  test("an old quote link (?part=…&cut=…) opens the form with nothing preselected", async ({ page }) => {
    for (const query of ["part=loin&cut=striploin", "part=rib", "cut=trimmings-mince"]) {
      await page.goto(`/en/contact?${query}`);
      await expect(page.locator("#contact-form").getByRole("button", { name: SUBMIT }), query).toBeEnabled(); // hydrated
      await expect(enquiry(page), query).toHaveValue("");
      await expect(interest(page), query).toHaveValue("");
      await expect(page.getByText("We have filled in the cut"), query).toHaveCount(0);
    }
  });

  test("the cut options are exactly the 15 cuts; mince after the cow-part groups", async ({ page }) => {
    await page.goto("/en/contact");
    // Mince is a plain option after the cow-part groups (no "Bones and trimmings" group any more).
    const mince = interest(page).locator("option[value='cut:trimmings-mince']");
    await expect(mince).toHaveCount(1);
    expect(await mince.evaluate((o) => o.parentElement?.tagName)).toBe("SELECT");
    expect(await interest(page).evaluate((s) => s.lastElementChild?.getAttribute("value"))).toBe("cut:trimmings-mince");
    await expect(interest(page).locator("optgroup")).toHaveCount(10);
    await expect(interest(page).locator("optgroup[label='Fore shank'], optgroup[label='Bones and trimmings']")).toHaveCount(0);
    // One option per cut (each cut is in one part or none), no removed cut.
    const cutValues = await interest(page).locator("option[value^='cut:']").evaluateAll((els) => els.map((e) => e.getAttribute("value")));
    expect(cutValues.sort()).toEqual(getCuts().map((c) => `cut:${c.id}`).sort());
    await expect(interest(page).locator("option[value='cut:soup-bones'], option[value='cut:shin'], option[value='part:fore-shank']")).toHaveCount(0);
  });

  // Round D: the cut dialog's "Request a proposal" (which led here with ?part=loin&cut=striploin) is
  // gone. The dialog's order action is Buy on Telegram, and /contact preselects nothing.
  test("from the cut dialog: no proposal link; Buy on Telegram is the order action; /contact preselects nothing", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/en/business/cuts#loin");
    await waitForMotionReady(page);
    await page.locator('#cut-map [data-panel-cut="striploin"] button').click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.locator("[data-buy-telegram='striploin']")).toBeVisible();
    await expect(dialog.getByRole("link", { name: /Request a proposal|proposal/i })).toHaveCount(0);
    await expect(dialog.locator("a[href*='/contact']")).toHaveCount(0);
    const cut = getCuts().find((c) => c.id === "striploin")!;
    const message = en.beefCuts.grid.price.orderMessage.replace("{cut}", cut.nameEn).replace("{code}", cut.code).replace("{kg}", String(getMinimumOrderKg()));
    const buy = dialog.locator("[data-buy-telegram='striploin']");
    await expect(buy).toHaveAttribute("href", telegramTextHref(TELEGRAM, message));
    await expect(buy).toHaveAttribute("target", "_blank");
    await expect(buy).toHaveAttribute("rel", "noopener noreferrer");

    await page.goto("/en/contact?part=loin&cut=striploin");
    await expect(page.locator("#contact-form").getByRole("button", { name: SUBMIT })).toBeEnabled();
    await expect(interest(page)).toHaveValue("");
    await expect(enquiry(page)).toHaveValue("");
  });

  const malicious = [
    "part=%3Cscript%3Ewindow.__pwned%3D1%3C%2Fscript%3E",
    "cut=%22%3E%3Cimg%20src%3Dx%20onerror%3D%22window.__pwned%3D1%22%3E",
    "part=javascript%3Awindow.__pwned%3D1",
    "part=__proto__&cut=constructor",
    `part=${"loin".repeat(3000)}`,
    `cut=${"A".repeat(5000)}`,
    "part=Loin&cut=STRIPLOIN",
  ];

  for (const query of malicious) {
    test(`ignores unknown or malicious values: ${query.slice(0, 50)}`, async ({ page }) => {
      const dialogs: string[] = [];
      page.on("dialog", (d) => {
        dialogs.push(d.message());
        void d.dismiss();
      });
      await page.goto(`/en/contact?${query}`);
      await expect(page.locator("#contact-form")).toBeVisible();
      await expect(page.locator("#contact-form").getByRole("button", { name: SUBMIT })).toBeEnabled();
      await expect(enquiry(page)).toHaveValue("");
      await expect(interest(page)).toHaveValue("");
      await expect(page.getByText("We have filled in the cut")).toHaveCount(0);
      // Nothing from the query reaches the page: not as text, not as markup. (The language switch
      // links keep the query string, URL-encoded inside their href, so the page can be switched
      // without losing it; those hrefs are left out here.)
      const raw = new URLSearchParams(query);
      const html = await page.evaluate(() => {
        const copy = document.body.cloneNode(true) as HTMLElement;
        copy.querySelectorAll("a[hreflang]").forEach((a) => a.removeAttribute("href"));
        return copy.innerHTML;
      });
      for (const value of raw.values()) {
        if (value.length > 3 && !["Loin", "STRIPLOIN"].includes(value)) expect(html).not.toContain(value.slice(0, 40));
      }
      expect(await page.evaluate(() => (window as unknown as { __pwned?: number }).__pwned)).toBeUndefined();
      expect(await page.locator("img[src='x']").count()).toBe(0);
      expect(dialogs).toEqual([]);
    });
  }

  test("a URL longer than the server's header limit is refused before any page code runs", async ({ request }) => {
    const res = await request.get(`/en/contact?cut=${"A".repeat(20_000)}`);
    expect(res.status()).toBe(431);
  });

  test("validation, then Telegram opens; nothing sent to our server; autocomplete hints", async ({ page }) => {
    await recordWindowOpen(page);
    const leaks = await watchLeaks(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/en/contact");
    const form = page.locator("#contact-form");
    await form.getByRole("button", { name: SUBMIT }).click();
    await expect(form.locator("div[tabindex=\"-1\"]")).toBeFocused();
    await expect(form.locator("div[tabindex=\"-1\"]")).toContainText("There are 4 problems with this form.");
    await expect(form.getByLabel("Message")).toHaveAccessibleDescription("Write a short message (at least 10 characters).");
    // Validation blocks: empty required fields open nothing.
    expect(await readWindowOpens(page)).toEqual([]);
    await expect(form.locator("[data-telegram-send]")).toHaveCount(0);

    const before = leaks.requests.length;
    await form.getByLabel("Your name").fill(`Dara ${SECRET}`);
    await form.getByLabel("Company").fill(`Cafe ${SECRET}`);
    await form.getByLabel("Phone").fill("097 123 4567");
    await form.getByLabel("Email").fill("dara@example.com");
    await form.getByLabel("Inquiry type").selectOption("general");
    // Quantity per cut (optional, owner's change list O3): the tiers from the data, "No preference" chosen at first.
    const quantity = form.getByRole("group", { name: /^Quantity per cut/ });
    // A first "No preference" option is chosen at first, so the choice can be undone.
    await expect(quantity.getByRole("radio")).toHaveCount(4);
    await expect(quantity.locator("label")).toHaveText(["No preference", "10 kg", "20 kg", "Above 20 kg"]);
    await expect(quantity.getByRole("radio", { checked: true })).toHaveCount(1);
    await expect(quantity.getByRole("radio", { name: "No preference" })).toBeChecked();
    await quantity.getByText("20 kg", { exact: true }).click();
    await expect(quantity.getByRole("radio", { name: "20 kg", exact: true })).toBeChecked();
    await quantity.getByText("No preference", { exact: true }).click();
    await expect(quantity.getByRole("radio", { name: "No preference" })).toBeChecked();
    await quantity.getByText("20 kg", { exact: true }).click();
    // A native radio group: the arrow keys move the choice.
    await quantity.getByRole("radio", { name: "20 kg", exact: true }).focus();
    await page.keyboard.press("ArrowRight");
    await expect(quantity.getByRole("radio", { name: "Above 20 kg" })).toBeChecked();
    await form.getByLabel("Message").fill(`Hello there ${SECRET}`);
    await expect(form.locator("div[tabindex=\"-1\"]")).toHaveCount(0);
    await form.getByRole("button", { name: SUBMIT }).click();
    await expect(form.getByRole("status")).toContainText("Telegram should open in a new tab. If it didn't, use the link below.");
    const opens = await readWindowOpens(page);
    expect(opens).toHaveLength(1);
    expect(opens[0].url.startsWith(`${TELEGRAM}?text=`)).toBe(true);
    await expect(form.locator("[data-telegram-send]")).toHaveAttribute("href", opens[0].url);
    await expect(page.getByText(/Preview only/)).toHaveCount(0);
    const after = leaks.requests.slice(before);
    expect(after.filter((r) => r.method !== "GET")).toEqual([]);
    expect(after.filter((r) => r.url.includes(SECRET) || r.body?.includes(SECRET))).toEqual([]);
    expect((await leaks.writes()).filter((w) => w.includes(SECRET))).toEqual([]);

    const ac = (id: string) => page.locator(`#contact-form-${id}`).getAttribute("autocomplete");
    expect(await ac("name")).toBe("name");
    expect(await ac("company")).toBe("organization");
    expect(await ac("phone")).toBe("tel");
    expect(await ac("email")).toBe("email");
  });

  test("an invalid quantity value (changed in the page) is caught, listed and focusable", async ({ page }) => {
    await page.goto("/en/contact");
    const form = page.locator("#contact-form");
    await form.getByLabel("Your name").fill("Dara");
    await form.getByLabel("Phone").fill("012 345 678");
    await form.getByLabel("Inquiry type").selectOption("order");
    await form.getByLabel("Message").fill("Ten characters or more");
    // Someone edits the radio's value in the browser: the rule still checks it against the data.
    await form.locator("input[name=quantity]").first().evaluate((el: HTMLInputElement) => {
      el.value = "500kg";
      el.checked = true;
    });
    await form.getByRole("button", { name: SUBMIT }).click();
    const summary = form.locator("div[tabindex=\"-1\"]");
    await expect(summary).toContainText("There is 1 problem with this form.");
    await summary.getByRole("link", { name: "Choose a quantity from the list." }).click();
    await expect(form.locator("input[name=quantity]").first()).toBeFocused();
  });

  test("Khmer page: form errors are Khmer, not marked English", async ({ page }) => {
    const km = JSON.parse(readFileSync("messages/km.json", "utf8"));
    await page.goto("/km/contact");
    const form = page.locator("#contact-form");
    await form.locator("button[type=submit]").click();
    const error = form.locator("#contact-form-name-error");
    await expect(error).toHaveText(km.forms.fields.name.errorRequired);
    expect(await effectiveLang(error)).toBe("km");
  });
});

// Owner's change list B4, B5, O3: under both order forms the minimum order (from the data). Round D:
// the submit button itself opens Telegram ("Open in Telegram"), with an honest note above it and the
// privacy note under it; the separate "Chat on Telegram" button beside it is gone.
test.describe("order forms: minimum order, Telegram notes and the submit button", () => {
  const forms = [
    { path: "/business", form: "#business-form" },
    { path: "/contact", form: "#contact-form" },
  ];
  for (const locale of ["en", "km"] as const) {
    for (const { path, form: selector } of forms) {
      test(`${locale}${path}: minimum order and Telegram note above the submit button, privacy note under it`, async ({ page }) => {
        const messages = JSON.parse(readFileSync(`messages/${locale}.json`, "utf8"));
        await page.goto(`/${locale}${path}`);
        const form = page.locator(selector);
        const note = form.locator("[data-minimum-order]");
        await expect(note).toHaveText(messages.forms.minimumOrder.replace("{kg}", String(getMinimumOrderKg())));
        await expect(note).toBeVisible();
        const telegramNote = form.locator("[data-telegram-note]");
        await expect(telegramNote).toHaveText(messages.forms.telegramNote);
        const privacy = form.locator("[data-form-privacy]");
        await expect(privacy).toHaveText(messages.forms.privacy);
        expect(await effectiveLang(privacy)).toBe(locale);
        // One Telegram action per form: the submit button. No separate chat link, no preview label.
        await expect(form.locator("[data-telegram-chat]")).toHaveCount(0);
        await expect(form.getByRole("link")).toHaveCount(0); // (the fallback link appears only after a submit)
        const submit = form.locator("button[type=submit]");
        await expect(submit).toHaveCount(1);
        await expect(submit).toHaveAccessibleName(`${messages.forms.submit} ${messages.a11y.newTab}`);
        const box = (await submit.boundingBox())!;
        expect(box.height).toBeGreaterThanOrEqual(44);
        // The notes sit under the fields, above the button; the privacy note under it.
        const [noteBox, telegramBox, privacyBox] = [await note.boundingBox(), await telegramNote.boundingBox(), await privacy.boundingBox()];
        expect(noteBox!.y + noteBox!.height).toBeLessThanOrEqual(box.y);
        expect(telegramBox!.y + telegramBox!.height).toBeLessThanOrEqual(box.y);
        expect(privacyBox!.y).toBeGreaterThanOrEqual(box.y + box.height);
        await expect(form.getByText(/Preview only/)).toHaveCount(0);
      });
    }
  }
});
