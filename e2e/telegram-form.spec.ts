import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { LIMITS } from "@/components/forms/validation";
import { getCuts, getTelegramLink } from "@/lib/data";
import { telegramTextHref } from "@/lib/telegram-link";
import { MAX_TELEGRAM_HREF, buildFormLink, cleanLine, cleanNotes, toWellFormed, wellFormedFallback, type FormLinkInput } from "@/lib/telegram-message";
import { readWindowOpens, recordWindowOpen } from "./helpers";

// Round D: both order forms (Order Inquiry /contact, Business inquiry /business#enquiry) validate,
// then open our Telegram chat in a new tab with the visitor's details typed in. Nothing goes to our
// server. The whole link is capped at 6,000 characters: only the notes are ever shortened (whole
// characters, ending in "…"); if the other rows alone are too long, the form shows an error.
// window.open is recorded, never really opened, and t.me is never reached (helpers.ts).

const en = JSON.parse(readFileSync("messages/en.json", "utf8"));
const km = JSON.parse(readFileSync("messages/km.json", "utf8"));
const TELEGRAM = "https://t.me/Sao_Socheata_Official";
const ELLIPSIS = "…";
const chr = (code: number) => String.fromCharCode(code);

/** "Label: value" exactly as the translations write it (checked against the messages below). */
const rowFor = (locale: "en" | "km") => (label: string, value: string) => (locale === "en" ? `${label}: ${value}` : `${label}៖ ${value}`);

/** Khmer filler of exactly n UTF-16 units (a field's maxLength counts those). No spaces. */
const khmerText = (n: number) => "សាច់គោល្អ".repeat(Math.ceil(n / 9)).slice(0, n);
const graphemes = (text: string) => Array.from(new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(text), (s) => s.segment);
/** A valid email of exactly 254 characters (the field's maxLength). */
const LONG_EMAIL = `${"a".repeat(LIMITS.email - "@example.com".length)}@example.com`;

type Fill = Record<string, string>;

/** The contact form's message, built the way contact-form.tsx builds it, from the messages file. */
function contactInput(locale: "en" | "km", v: Fill, enquiryLabel: string, interestLabel: string, quantityLabel: string): FormLinkInput {
  const m = locale === "en" ? en : km;
  const label = (name: string) => m.forms.fields[name].label;
  return {
    chatHref: TELEGRAM,
    row: rowFor(locale),
    intro: m.forms.telegramMessage.contactIntro,
    rows: [
      { label: label("name"), value: v.name ?? "" },
      { label: label("company"), value: v.company ?? "" },
      { label: label("phone"), value: v.phone ?? "" },
      { label: label("email"), value: v.email ?? "" },
      { label: label("enquiryType"), value: enquiryLabel },
      { label: label("interest"), value: interestLabel },
      { label: label("quantity"), value: quantityLabel },
    ],
    notes: { label: label("message"), value: v.message ?? "" },
  };
}

/** The business form's message, built the way business-form.tsx builds it. */
function businessInput(locale: "en" | "km", v: Fill, typeLabel: string, volumeLabel: string, cutLabels: string[]): FormLinkInput {
  const m = locale === "en" ? en : km;
  const label = (name: string) => m.forms.fields[name].label;
  return {
    chatHref: TELEGRAM,
    row: rowFor(locale),
    intro: m.forms.telegramMessage.businessIntro,
    rows: [
      { label: label("businessName"), value: v.businessName ?? "" },
      { label: label("contactName"), value: v.contactName ?? "" },
      { label: label("phone"), value: v.phone ?? "" },
      { label: label("email"), value: v.email ?? "" },
      { label: label("businessType"), value: typeLabel },
      { label: label("volume"), value: volumeLabel },
      { label: label("cuts"), value: cutLabels.join(", ") },
      { label: label("area"), value: v.area ?? "" },
    ],
    notes: { label: label("message"), value: v.message ?? "" },
  };
}

/**
 * A link that hit the cap: at most 6,000 characters, every non-notes row whole, the notes the
 * longest whole-character prefix that fits (one more character would not), ending in "…".
 */
function expectCappedLink(input: FormLinkInput, expectShortened: boolean) {
  const link = buildFormLink(input);
  expect(link.ok).toBe(true);
  if (!link.ok) return;
  expect(link.href.length).toBeLessThanOrEqual(MAX_TELEGRAM_HREF);
  expect(link.href).toBe(telegramTextHref(TELEGRAM, link.text));
  expect(link.notesShortened).toBe(expectShortened);
  const lines = link.text.split("\n");
  for (const r of input.rows) if (r.value) expect(lines, r.label).toContain(input.row(r.label, r.value));
  const notesPrefix = input.row(input.notes!.label, "");
  const last = lines.at(-1)!;
  expect(last.startsWith(notesPrefix)).toBe(true);
  const kept = last.slice(notesPrefix.length);
  if (!expectShortened) {
    expect(kept).toBe(input.notes!.value);
    return;
  }
  expect(kept.endsWith(ELLIPSIS)).toBe(true);
  const parts = graphemes(input.notes!.value);
  const body = kept.slice(0, -ELLIPSIS.length);
  const k = graphemes(body).length;
  expect(parts.slice(0, k).join(""), "cut at a whole character").toBe(body);
  expect(k).toBeGreaterThan(0);
  const head = lines.slice(0, -1).join("\n");
  const oneMore = `${head}\n${input.row(input.notes!.label, `${parts.slice(0, k + 1).join("")}${ELLIPSIS}`)}`;
  expect(telegramTextHref(TELEGRAM, oneMore).length, "one more character would not fit").toBeGreaterThan(MAX_TELEGRAM_HREF);
}

test.describe("Telegram form message (no browser)", () => {
  test("the row template and intros in the messages files match the expected wording", () => {
    expect(en.forms.telegramMessage.row).toBe("{label}: {value}");
    expect(km.forms.telegramMessage.row).toBe("{label}៖ {value}");
    expect(en.forms.telegramMessage.contactIntro).toBe("Hello Best Beef, here is my order inquiry from your website.");
    expect(en.forms.telegramMessage.businessIntro).toBe("Hello Best Beef, here is my business inquiry from your website.");
    expect(getTelegramLink()).toBe(TELEGRAM);
  });

  test("exact message and link for a filled Order Inquiry (en)", () => {
    const input = contactInput(
      "en",
      { name: "Dara Sok", company: "Riverside Café", phone: "012 345 678", email: "dara@example.com", message: "Weekly order for our grill menu." },
      "Order inquiry",
      "Striploin",
      "20 kg",
    );
    const expected = [
      "Hello Best Beef, here is my order inquiry from your website.",
      "",
      "Your name: Dara Sok",
      "Company: Riverside Café",
      "Phone: 012 345 678",
      "Email: dara@example.com",
      "Inquiry type: Order inquiry",
      "Cut or part of interest: Striploin",
      "Quantity per cut: 20 kg",
      "Message: Weekly order for our grill menu.",
    ].join("\n");
    expect(buildFormLink(input)).toEqual({ ok: true, href: `${TELEGRAM}?text=${encodeURIComponent(expected)}`, text: expected, notesShortened: false });
  });

  test("exact message and link for a filled Order Inquiry (km)", () => {
    const input = contactInput(
      "km",
      { name: "សុខ ដារា", phone: "012 345 678", message: "ការបញ្ជាទិញប្រចាំសប្ដាហ៍សម្រាប់ម៉ឺនុយអាំង។" },
      "ការសាកសួរការបញ្ជាទិញ",
      "Striploin",
      "20 គីឡូ",
    );
    const expected = [
      "សួស្តី Best Beef នេះជាការសាកសួរការបញ្ជាទិញរបស់ខ្ញុំពីគេហទំព័ររបស់អ្នក។",
      "",
      "ឈ្មោះរបស់អ្នក៖ សុខ ដារា",
      "ទូរស័ព្ទ៖ 012 345 678",
      "ប្រភេទនៃការសាកសួរ៖ ការសាកសួរការបញ្ជាទិញ",
      "ប្រភេទសាច់ ឬផ្នែកដែលចាប់អារម្មណ៍៖ Striploin",
      "បរិមាណក្នុងមួយប្រភេទសាច់៖ 20 គីឡូ",
      "សារ៖ ការបញ្ជាទិញប្រចាំសប្ដាហ៍សម្រាប់ម៉ឺនុយអាំង។",
    ].join("\n");
    const link = buildFormLink(input);
    expect(link).toEqual({ ok: true, href: `${TELEGRAM}?text=${encodeURIComponent(expected)}`, text: expected, notesShortened: false });
    // Empty optional fields (company, email) are left out; Khmer survives the round trip.
    expect(link.ok && new URL(link.href).searchParams.get("text")).toBe(expected);
  });

  test("control characters and bidi controls are stripped; one-line fields lose their line breaks", () => {
    const nul = chr(0), bel = chr(7), esc = chr(27), del = chr(127), c1 = chr(0x85), lsep = chr(0x2028), psep = chr(0x2029);
    const rlo = chr(0x202e), lri = chr(0x2066), pdi = chr(0x2069);
    expect(cleanLine(`  Da${nul}ra${bel}\tSok${esc}  `)).toBe("Da ra Sok");
    expect(cleanLine(`Sok\r\nDara${lsep}x${psep}y${del}z${c1}w`)).toBe("Sok Dara x y z w");
    expect(cleanLine(`evil${rlo}gpj.exe${lri}a${pdi}`)).toBe("evilgpj.exea");
    // Khmer, with its zero-width space, is left alone.
    const zwsp = chr(0x200b);
    expect(cleanLine(`សាច់${zwsp}គោ`)).toBe(`សាច់${zwsp}គោ`);
    // Notes keep their line breaks (CRLF and the Unicode separators become \n), at most one blank line.
    expect(cleanNotes(`line 1\r\nline 2${bel}\r\n\r\n\r\n\r\n  line 3 ${rlo}\rline 4${lsep}line 5`)).toBe("line 1\nline 2\n\nline 3\nline 4\nline 5");

    const input = contactInput("en", { name: `Dara${nul}\nSok`, phone: `012${esc} 345 678`, message: `Hi${bel}\r\nsecond line${rlo}` }, "General", "", "");
    const link = buildFormLink(input);
    expect(link.ok && link.text).toBe(
      ["Hello Best Beef, here is my order inquiry from your website.", "", "Your name: Dara Sok", "Phone: 012 345 678", "Inquiry type: General", "Message: Hi\nsecond line"].join("\n"),
    );
    if (link.ok) {
      const text = new URL(link.href).searchParams.get("text")!;
      expect(text).not.toMatch(/[\u0000-\u0009\u000B-\u001F\u007F-\u009F\u202A-\u202E\u2066-\u2069]/);
    }
  });

  test("line and paragraph separators (U+2028, U+2029): a space in one-line fields, a line break in the notes", () => {
    const lsep = chr(0x2028), psep = chr(0x2029);
    // One-line fields: each separator becomes a space; spaces around it collapse to one.
    expect(cleanLine(`Dara${lsep}Sok`)).toBe("Dara Sok");
    expect(cleanLine(`Dara${psep}Sok`)).toBe("Dara Sok");
    expect(cleanLine(`Dara ${lsep}${psep} Sok${lsep}`)).toBe("Dara Sok");
    // Notes: each separator is a line break, like CRLF; at most one blank line in a row.
    expect(cleanNotes(`one${lsep}two${psep}three`)).toBe("one\ntwo\nthree");
    expect(cleanNotes(`one${psep}${psep}${psep}two`)).toBe("one\n\ntwo");
    expect(cleanNotes(`one\r\n${lsep}two`)).toBe("one\n\ntwo");
    // Neither character survives into the link: the notes' breaks are encoded as %0A.
    const link = buildFormLink({ chatHref: TELEGRAM, row: rowFor("en"), intro: "Hi", rows: [{ label: "Name", value: `Dara${lsep}Sok` }], notes: { label: "Message", value: `one${psep}two` } });
    expect(link.ok && link.text).toBe("Hi\n\nName: Dara Sok\nMessage: one\ntwo");
    expect(link.ok && link.href).not.toMatch(/%E2%80%A8|%E2%80%A9/);
  });

  test("max-length English Order Inquiry: under 6,000, every row whole, notes whole", () => {
    const input = contactInput(
      "en",
      { name: "N".repeat(LIMITS.name), company: "C".repeat(LIMITS.organization), phone: "+855 (0)12.345.678.000.000.000" /* 30, the field's maxLength */, email: LONG_EMAIL, message: "x".repeat(LIMITS.message) },
      "Business partnership",
      "Ribeye (cube roll)",
      "Above 20 kg",
    );
    expectCappedLink(input, false);
  });

  test("max-length English Order Inquiry with notes that encode large: notes shortened, rows whole", () => {
    // Every notes character takes 9 characters encoded (Khmer), so 1,000 of them cannot fit.
    const input = contactInput("en", { name: "N".repeat(LIMITS.name), company: "C".repeat(LIMITS.organization), phone: "012 345 678", email: LONG_EMAIL, message: khmerText(LIMITS.message) }, "Order inquiry", "Mince", "10 kg");
    expectCappedLink(input, true);
  });

  test("max-length Khmer Order Inquiry: under 6,000, every row whole, notes shortened at a whole character", () => {
    const input = contactInput(
      "km",
      { name: khmerText(LIMITS.name), company: khmerText(LIMITS.organization), phone: "+855 (0)12 345 678", email: LONG_EMAIL, message: khmerText(LIMITS.message) },
      "ភាពជាដៃគូអាជីវកម្ម",
      "សាច់ផ្នែកចង្កេះណាមួយ",
      "លើសពី 20 គីឡូ",
    );
    expectCappedLink(input, true);
  });

  test("max-length English Business inquiry with every cut: under 6,000, every row whole", () => {
    const input = businessInput(
      "en",
      { businessName: "B".repeat(LIMITS.organization), contactName: "N".repeat(LIMITS.name), phone: "012 345 678", email: LONG_EMAIL, area: "A".repeat(LIMITS.area), message: "m".repeat(LIMITS.message) },
      "Shop or market",
      "100 kg or more",
      getCuts().map((c) => c.nameEn),
    );
    expectCappedLink(input, false);
  });

  test("max-length Khmer Business inquiry with one cut: under 6,000, every row whole, notes shortened", () => {
    const input = businessInput(
      "km",
      { businessName: khmerText(LIMITS.organization), contactName: khmerText(LIMITS.name), phone: "012 345 678", email: LONG_EMAIL, area: khmerText(LIMITS.area), message: khmerText(LIMITS.message) },
      "ភោជនីយដ្ឋាន",
      "100 គីឡូ ឬច្រើនជាងនេះ",
      [getCuts()[0].nameKm!],
    );
    expectCappedLink(input, true);
  });

  test("too long even without the notes: no link (the form shows an error instead)", () => {
    // Every field at its maximum in Khmer and every cut chosen: the rows alone pass 6,000.
    const input = businessInput(
      "km",
      { businessName: khmerText(LIMITS.organization), contactName: khmerText(LIMITS.name), phone: "012 345 678", email: LONG_EMAIL, area: khmerText(LIMITS.area), message: "short" },
      "ភោជនីយដ្ឋាន",
      "100 គីឡូ ឬច្រើនជាងនេះ",
      getCuts().map((c) => c.nameKm ?? c.nameEn),
    );
    expect(buildFormLink(input)).toEqual({ ok: false });
    expect(buildFormLink({ chatHref: TELEGRAM, row: rowFor("km"), intro: "x", rows: [{ label: "a", value: khmerText(700) }] })).toEqual({ ok: false });
  });
  test("lone surrogates become U+FFFD in one-line fields and in the notes; the link is valid", () => {
    const hi = chr(0xd800), lo = chr(0xdc00), fffd = chr(0xfffd);
    expect(cleanLine("a" + hi + "b")).toBe("a" + fffd + "b");
    expect(cleanLine("a" + lo + "b")).toBe("a" + fffd + "b");
    expect(cleanLine("end" + hi)).toBe("end" + fffd);
    expect(cleanNotes("one" + hi + "\ntwo" + lo + "x")).toBe("one" + fffd + "\ntwo" + fffd + "x");
    // A valid pair is kept.
    const emoji = "\u{1F969}";
    expect(cleanLine("steak " + emoji)).toBe("steak " + emoji);
    // The whole link builds (encodeURIComponent would throw on a lone surrogate) and decodes.
    for (const bad of [hi, lo]) {
      const link = buildFormLink({ chatHref: TELEGRAM, row: rowFor("en"), intro: "Hi", rows: [{ label: "Name", value: "Da" + bad + "ra" }], notes: { label: "Message", value: "Hel" + bad + "lo\nline" + bad } });
      expect(link.ok).toBe(true);
      if (link.ok) {
        expect(() => decodeURIComponent(link.href)).not.toThrow();
        expect(new URL(link.href).searchParams.get("text")).toBe("Hi\n\nName: Da" + fffd + "ra\nMessage: Hel" + fffd + "lo\nline" + fffd);
        expect(link.href).toContain("%EF%BF%BD");
      }
    }
  });

  test("the fallback (no String.prototype.toWellFormed) replaces each unpaired surrogate and keeps pairs", () => {
    const hi = chr(0xd800), lo = chr(0xdc00), fffd = chr(0xfffd), emoji = "\u{1F969}";
    expect(wellFormedFallback("plain សាច់គោ")).toBe("plain សាច់គោ");
    expect(wellFormedFallback(hi)).toBe(fffd);
    expect(wellFormedFallback(lo)).toBe(fffd);
    expect(wellFormedFallback(hi + hi)).toBe(fffd + fffd);
    expect(wellFormedFallback(lo + hi)).toBe(fffd + fffd);
    expect(wellFormedFallback("a" + hi + "b" + lo + "c")).toBe("a" + fffd + "b" + fffd + "c");
    expect(wellFormedFallback(emoji + hi + emoji)).toBe(emoji + fffd + emoji);
    expect(wellFormedFallback(hi + emoji + lo)).toBe(fffd + emoji + fffd);
    // The public helper gives the same answer, with or without the native method.
    expect(toWellFormed("x" + hi + emoji)).toBe("x" + fffd + emoji);
    const proto = String.prototype as unknown as { toWellFormed?: () => string };
    const native = proto.toWellFormed;
    try {
      delete proto.toWellFormed;
      expect(toWellFormed("x" + hi + emoji + lo)).toBe("x" + fffd + emoji + fffd);
      expect(cleanLine("a" + lo + "b")).toBe("a" + fffd + "b");
    } finally {
      if (native) proto.toWellFormed = native;
    }
  });

  test("U+200E, U+200F and U+061C are stripped like the other bidi controls", () => {
    for (const code of [0x200e, 0x200f, 0x061c]) {
      const mark = chr(code);
      expect(cleanLine("Dara" + mark + "Sok")).toBe("DaraSok");
      expect(cleanLine(mark + "Dara Sok" + mark)).toBe("Dara Sok");
      expect(cleanNotes("one" + mark + "\ntwo" + mark)).toBe("one\ntwo");
      const link = buildFormLink({ chatHref: TELEGRAM, row: rowFor("en"), intro: "Hi", rows: [{ label: "Name", value: "Da" + mark + "ra" }] });
      expect(link.ok && link.text).toBe("Hi\n\nName: Dara");
      expect(link.ok && link.href).not.toMatch(/%E2%80%8E|%E2%80%8F|%D8%9C/);
    }
  });

  test("U+200B, U+200C and U+200D survive inside Khmer text", () => {
    const zwsp = chr(0x200b), zwnj = chr(0x200c), zwj = chr(0x200d);
    const khmer = "សាច់" + zwsp + "គោ" + zwnj + "កម្ពុជា" + zwj + "ល្អ";
    expect(cleanLine(khmer)).toBe(khmer);
    expect(cleanNotes(khmer + "\n" + khmer)).toBe(khmer + "\n" + khmer);
    const link = buildFormLink({ chatHref: TELEGRAM, row: rowFor("km"), intro: "សួស្តី", rows: [{ label: "ឈ្មោះ", value: khmer }] });
    expect(link.ok && link.text).toBe("សួស្តី\n\nឈ្មោះ៖ " + khmer);
  });

});

// In the browser: the forms build exactly that link and open it in a new tab.

async function fillContact(page: Page, v: Fill) {
  const form = page.locator("#contact-form");
  for (const [name, value] of Object.entries(v)) await form.locator(`#contact-form-${name}`).fill(value);
  return form;
}

test.describe("the order forms open the Telegram link", () => {
  test.beforeEach(async ({ page }) => {
    await recordWindowOpen(page);
  });

  test("en /contact: the exact message opens in a new tab, noopener noreferrer", async ({ page }) => {
    await page.goto("/en/contact");
    const form = await fillContact(page, { name: "Dara Sok", company: "Riverside Café", phone: "012 345 678", email: "dara@example.com", message: "Weekly order for our grill menu." });
    await form.locator("#contact-form-enquiryType").selectOption("order");
    await form.locator("#contact-form-interest").selectOption("cut:striploin");
    await form.getByText("20 kg", { exact: true }).click();
    await form.locator("button[type=submit]").click();
    await expect(form.locator("[data-telegram-send]")).toBeVisible();

    const expected = [
      "Hello Best Beef, here is my order inquiry from your website.",
      "",
      "Your name: Dara Sok",
      "Company: Riverside Café",
      "Phone: 012 345 678",
      "Email: dara@example.com",
      "Inquiry type: Order inquiry",
      "Cut or part of interest: Striploin",
      "Quantity per cut: 20 kg",
      "Message: Weekly order for our grill menu.",
    ].join("\n");
    const href = `${TELEGRAM}?text=${encodeURIComponent(expected)}`;
    expect(await readWindowOpens(page)).toEqual([{ url: href, target: "_blank", features: "noopener,noreferrer" }]);
    const again = form.locator("[data-telegram-send]");
    await expect(again).toHaveAttribute("href", href);
    await expect(again).toHaveAttribute("target", "_blank");
    await expect(again).toHaveAttribute("rel", "noopener noreferrer");
    await expect(form.getByRole("status")).toContainText(en.forms.opened);
  });

  test("lone surrogates in a one-line field and in the notes: Telegram still opens, with U+FFFD in place", async ({ page }) => {
    await page.goto("/en/contact");
    const form = page.locator("#contact-form");
    await form.locator("#contact-form-phone").fill("012 345 678");
    await form.locator("#contact-form-enquiryType").selectOption("order");
    await page.evaluate(() => {
      const set = (id: string, value: string) => {
        const el = document.getElementById(id) as HTMLInputElement | HTMLTextAreaElement;
        el.value = value;
        el.dispatchEvent(new Event("input", { bubbles: true }));
      };
      set("contact-form-name", "Dara" + String.fromCharCode(0xd800) + "Sok");
      set("contact-form-message", "Hi" + String.fromCharCode(0xdc00) + "\nthere" + String.fromCharCode(0xd83e));
    });
    await form.locator("button[type=submit]").click();
    await expect(form.locator("[data-telegram-send]")).toBeVisible();
    const opens = await readWindowOpens(page);
    expect(opens).toHaveLength(1);
    expect(() => decodeURIComponent(opens[0].url)).not.toThrow();
    const text = new URL(opens[0].url).searchParams.get("text")!;
    expect(text).toContain("Your name: Dara" + chr(0xfffd) + "Sok");
    expect(text).toContain("Message: Hi" + chr(0xfffd) + "\nthere" + chr(0xfffd));
    expect(text).not.toMatch(/[\uD800-\uDFFF]/);
  });

  test("safety net: if building the link fails for any reason, nothing opens and a generic error shows", async ({ page }) => {
    await page.goto("/en/contact");
    const form = page.locator("#contact-form");
    await fillContact(page, { name: "Dara Sok", phone: "012 345 678", message: "Weekly order." });
    await form.locator("#contact-form-enquiryType").selectOption("order");
    await page.evaluate(() => {
      window.encodeURIComponent = () => {
        throw new URIError("test");
      };
    });
    await form.locator("button[type=submit]").click();
    const summary = form.locator('div[tabindex="-1"]');
    await expect(summary).toBeFocused();
    await expect(summary.getByRole("link")).toHaveCount(1);
    await expect(summary.getByRole("link")).toHaveText(en.forms.errors.prepareFailed);
    expect(await readWindowOpens(page)).toEqual([]);
    await expect(form.locator("[data-telegram-send]")).toHaveCount(0);
    await expect(form.getByRole("status")).toHaveText("");
  });

  test("km: the safety-net error is shown in Khmer", async ({ page }) => {
    await page.goto("/km/contact");
    const form = page.locator("#contact-form");
    await fillContact(page, { name: "សុខ ដារា", phone: "012 345 678", message: "ការបញ្ជាទិញ។" });
    await form.locator("#contact-form-enquiryType").selectOption("order");
    await page.evaluate(() => {
      window.encodeURIComponent = () => {
        throw new URIError("test");
      };
    });
    await form.locator("button[type=submit]").click();
    await expect(form.locator('div[tabindex="-1"]').getByRole("link")).toHaveText(km.forms.errors.prepareFailed);
    expect(await readWindowOpens(page)).toEqual([]);
  });

  test("km /contact: the exact Khmer message", async ({ page }) => {
    await page.goto("/km/contact");
    const form = await fillContact(page, { name: "សុខ ដារា", phone: "012 345 678", message: "ការបញ្ជាទិញប្រចាំសប្ដាហ៍សម្រាប់ម៉ឺនុយអាំង។" });
    await form.locator("#contact-form-enquiryType").selectOption("order");
    await form.locator("#contact-form-interest").selectOption("cut:striploin");
    await form.getByText("20 គីឡូ", { exact: true }).click();
    await form.locator("button[type=submit]").click();
    await expect(form.locator("[data-telegram-send]")).toBeVisible();

    const expected = [
      "សួស្តី Best Beef នេះជាការសាកសួរការបញ្ជាទិញរបស់ខ្ញុំពីគេហទំព័ររបស់អ្នក។",
      "",
      "ឈ្មោះរបស់អ្នក៖ សុខ ដារា",
      "ទូរស័ព្ទ៖ 012 345 678",
      "ប្រភេទនៃការសាកសួរ៖ ការសាកសួរការបញ្ជាទិញ",
      "ប្រភេទសាច់ ឬផ្នែកដែលចាប់អារម្មណ៍៖ Striploin",
      "បរិមាណក្នុងមួយប្រភេទសាច់៖ 20 គីឡូ",
      "សារ៖ ការបញ្ជាទិញប្រចាំសប្ដាហ៍សម្រាប់ម៉ឺនុយអាំង។",
    ].join("\n");
    expect(await readWindowOpens(page)).toEqual([{ url: `${TELEGRAM}?text=${encodeURIComponent(expected)}`, target: "_blank", features: "noopener,noreferrer" }]);
    await expect(form.getByRole("status")).toContainText(km.forms.opened);
  });

  test("en /business: the exact message; empty optional fields left out; cuts in list order", async ({ page }) => {
    await page.goto("/en/business");
    const form = page.locator("#business-form");
    await form.locator("#business-form-businessName").fill("Riverside Kitchen");
    await form.locator("#business-form-contactName").fill("Sophea Chan");
    await form.locator("#business-form-phone").fill("+855 12 345 678");
    await form.locator("#business-form-businessType").selectOption("restaurant");
    await form.locator("#business-form-volume").selectOption("20to49");
    // Ticked in the other order: the message follows the list.
    await form.getByText("Brisket", { exact: true }).click();
    await form.getByText("Ribeye (cube roll)").click();
    await form.locator("#business-form-area").fill("Phnom Penh");
    await form.locator("button[type=submit]").click();
    await expect(form.locator("[data-telegram-send]")).toBeVisible();

    const expected = [
      "Hello Best Beef, here is my business inquiry from your website.",
      "",
      "Business name: Riverside Kitchen",
      "Contact name: Sophea Chan",
      "Phone: +855 12 345 678",
      "Business type: Restaurant",
      "Estimated weekly volume: 20–49 kg",
      "Cuts of interest: Ribeye (cube roll), Brisket",
      "Delivery area: Phnom Penh",
    ].join("\n");
    expect(await readWindowOpens(page)).toEqual([{ url: `${TELEGRAM}?text=${encodeURIComponent(expected)}`, target: "_blank", features: "noopener,noreferrer" }]);
  });

  for (const { path, form: selector } of [
    { path: "/en/contact", form: "#contact-form" },
    { path: "/en/business", form: "#business-form" },
  ]) {
    test(`${path}: empty required fields block; nothing opens`, async ({ page }) => {
      await page.goto(path);
      const form = page.locator(selector);
      await form.locator("button[type=submit]").click();
      await expect(form.locator('div[tabindex="-1"]')).toBeFocused();
      expect(await readWindowOpens(page)).toEqual([]);
      await expect(form.locator("[data-telegram-send]")).toHaveCount(0);
      await expect(form.getByRole("status")).toHaveText("");
    });
  }

  test("km /business: details too long for one Telegram message: an error, focus on it, nothing opens", async ({ page }) => {
    await page.goto("/km/business");
    const form = page.locator("#business-form");
    await form.locator("#business-form-businessName").fill(khmerText(LIMITS.organization));
    await form.locator("#business-form-contactName").fill(khmerText(LIMITS.name));
    await form.locator("#business-form-phone").fill("012 345 678");
    await form.locator("#business-form-email").fill(LONG_EMAIL);
    await form.locator("#business-form-businessType").selectOption("restaurant");
    await form.locator("#business-form-volume").selectOption("from100");
    for (const label of await form.locator("fieldset:has(input[name=cuts]) label").all()) await label.click();
    await expect(form.locator("input[name=cuts]:checked")).toHaveCount(getCuts().length);
    await form.locator("#business-form-area").fill(khmerText(LIMITS.area));
    // Every field is within its own limit, so this is the only problem.
    await form.locator("button[type=submit]").click();

    const summary = form.locator('div[tabindex="-1"]');
    await expect(summary).toBeFocused();
    await expect(summary.getByRole("link")).toHaveCount(1);
    await expect(summary.getByRole("link")).toHaveText(km.forms.errors.tooLongForTelegram);
    expect(await readWindowOpens(page)).toEqual([]);
    await expect(form.locator("[data-telegram-send]")).toHaveCount(0);
    // No field is marked wrong; the summary link leads to the first field to shorten.
    await expect(form.locator("[aria-invalid=true]")).toHaveCount(0);
    await summary.getByRole("link").click();
    await expect(form.locator("#business-form-businessName")).toBeFocused();

    // Shortened: it opens.
    await form.locator("#business-form-area").fill("ភ្នំពេញ");
    await form.locator("#business-form-businessName").fill("ផ្ទះបាយមាត់ទន្លេ");
    await form.locator("button[type=submit]").click();
    await expect(form.locator("[data-telegram-send]")).toBeVisible();
    const opens = await readWindowOpens(page);
    expect(opens).toHaveLength(1);
    expect(opens[0].url.length).toBeLessThanOrEqual(MAX_TELEGRAM_HREF);
  });
});
