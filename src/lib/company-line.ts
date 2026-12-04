// The footer's company line is one translated message ("A sister company of {company}, {address}").
// The name becomes a link and the name and address are marked as English, so the message is
// rendered with two marker strings and split at them. A translation that drops or repeats a
// marker would silently lose the link or the address, so that throws (the footer renders on every
// page in both languages, so a bad string fails the build).

export const COMPANY_MARK = "@@company@@";
export const ADDRESS_MARK = "@@address@@";

/** `message` is the translated line rendered with the two markers; returns it split at them (markers kept as parts). */
export function splitCompanyLine(message: string): string[] {
  for (const mark of [COMPANY_MARK, ADDRESS_MARK]) {
    const count = message.split(mark).length - 1;
    if (count !== 1) {
      throw new Error(`footer.company must contain the {${mark.slice(2, -2)}} placeholder exactly once (found ${count}): "${message}"`);
    }
  }
  return message.split(new RegExp(`(${COMPANY_MARK}|${ADDRESS_MARK})`));
}
