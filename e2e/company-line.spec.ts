import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { ADDRESS_MARK, COMPANY_MARK, splitCompanyLine } from "../src/lib/company-line";

// The footer's company line is split at two markers; a message that loses or repeats one must
// throw (so the build fails). Pure checks, no browser.

const fill = (message: string) => message.replace("{company}", COMPANY_MARK).replace("{address}", ADDRESS_MARK);

for (const locale of ["en", "km"]) {
  test(`${locale}: the real footer.company message splits into one name and one address`, () => {
    const messages = JSON.parse(readFileSync(`messages/${locale}.json`, "utf8"));
    const parts = splitCompanyLine(fill(messages.footer.company));
    expect(parts.filter((p) => p === COMPANY_MARK)).toHaveLength(1);
    expect(parts.filter((p) => p === ADDRESS_MARK)).toHaveLength(1);
  });
}

test("a missing marker throws", () => {
  expect(() => splitCompanyLine(`A sister company, ${ADDRESS_MARK}`)).toThrow(/company/);
  expect(() => splitCompanyLine(`A sister company of ${COMPANY_MARK}`)).toThrow(/address/);
});

test("a repeated marker throws", () => {
  expect(() => splitCompanyLine(`${COMPANY_MARK} ${COMPANY_MARK}, ${ADDRESS_MARK}`)).toThrow(/company/);
  expect(() => splitCompanyLine(`${COMPANY_MARK}, ${ADDRESS_MARK} ${ADDRESS_MARK}`)).toThrow(/address/);
});
