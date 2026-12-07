// Wording that must not come back (shared by rebrand.spec.ts and rebrand-styleguide.spec.ts).
// Case-sensitive where the plain lower-case phrase is still fine elsewhere (e.g. "Our signature
// cuts" is the Home heading; only the old label "Signature cuts" is retired).

/** Retired wording, in English and in the Khmer drafts it had. */
export const RETIRED: [string, RegExp][] = [
  ["old brand name", /BattamBeef/i],
  // Round A (owner's change list): the brand is "Best Beef"; the interim name BBeef is retired too.
  // Case-sensitive: lower-case file and code names (battambeef, og-...) are not visible text.
  ["interim brand name", /BBeef/],
  ["no-code label", /No standard code/i],
  ["Holy Cow", /holy\s+cow/i],
  ["illustration note", /Images are illustrations/i],
  ["illustration note (km)", /រូបភាពទាំងនេះជារូបភាពឧទាហរណ៍/],
  ["Battambang", /Battambang/i],
  ["Battambang (km)", /បាត់ដំបង/],
  // Claims beyond CLAUDE.md section 12, and the old quote and proposal buttons (Round D: ordering
  // is Telegram-only, so no proposal button is left anywhere).
  ["sequence claim", /before it is cut/i],
  ["whose chiller", /partner[’']s chiller/i],
  ["slowest step", /slowest step/i],
  ["old quote button", /Request a quote/],
  ["proposal button", /Request a proposal/i],
  ["proposal button (km)", /ស្នើសុំសំណើ/],
  // Round D: the forms open Telegram; the demo "Preview only: not sent" label is retired.
  ["preview-only label", /Preview only/i],
  ["preview-only label (km)", /កំណែសាកល្បងប៉ុណ្ណោះ/],
  ["old featured label", /Signature cuts/],
  ["home kitchens", /home kitchens/i],
  // One tagline: "The best beef on plate" (owner). The older "on your plate" form is retired.
  ["old tagline", /best beef,? on your plate/i],
  ["old tagline (km)", /នៅលើចានរបស់អ្នក/],
  ["Beef Cuts tab title", /Beef Cuts · Best Beef/],
  ["Beef Knowledge tab title", /Beef Knowledge · Best Beef/],
];

export const hits = (text: string) => RETIRED.filter(([, re]) => re.test(text)).map(([name]) => name);

/** Everything a page or dialog exposes: visible text, title and the labelling attributes. */
export const collectText = () => {
  const attrs = [...document.querySelectorAll("*")].flatMap((el) =>
    ["aria-label", "title", "alt", "content", "placeholder"].map((a) => el.getAttribute(a) ?? ""),
  );
  return [document.title, document.body.innerText, ...attrs].join("\n");
};
