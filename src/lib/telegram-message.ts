import { telegramTextHref } from "@/lib/telegram-link";

// The order forms' Telegram message (CLAUDE.md section 12): the visitor's own details, as plain
// text, in a t.me/<username>?text=<draft_text> link that opens in a new tab. Nothing goes to our
// server and nothing is stored. Pure functions (no React, no browser APIs): the e2e suite tests
// them directly.

/** The longest link we open. Khmer takes about 9 characters per letter once percent-encoded. */
export const MAX_TELEGRAM_HREF = 6000;

/** Control characters (C0, DEL, C1) and the line/paragraph separators. */
const CONTROL = /[\u0000-\u001F\u007F-\u009F\u2028\u2029]/g;
/**
 * Bidirectional marks, embeddings, overrides and isolates (they can reorder what the chat shows):
 * U+061C, U+200E, U+200F, U+202A-U+202E, U+2066-U+2069. U+200B, U+200C and U+200D are NOT here:
 * Khmer text needs them.
 */
const BIDI = /[\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/g;
const ELLIPSIS = "…";
const REPLACEMENT = "\uFFFD";

/** Fallback for engines without String.prototype.toWellFormed: each unpaired surrogate becomes U+FFFD. */
export function wellFormedFallback(text: string): string {
  let out = "";
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    if (c >= 0xd800 && c <= 0xdbff) {
      const next = i + 1 < text.length ? text.charCodeAt(i + 1) : 0;
      if (next >= 0xdc00 && next <= 0xdfff) {
        out += text[i] + text[i + 1];
        i++;
      } else out += REPLACEMENT;
    } else if (c >= 0xdc00 && c <= 0xdfff) out += REPLACEMENT;
    else out += text[i];
  }
  return out;
}

/** The string with no unpaired surrogates (encodeURIComponent throws on those). */
export function toWellFormed(text: string): string {
  const native = (text as string & { toWellFormed?: () => string }).toWellFormed;
  return typeof native === "function" ? native.call(text) : wellFormedFallback(text);
}

/** One line of visitor text: well-formed, bidi marks removed, control characters become spaces, runs of spaces collapse, trimmed. */
export function cleanLine(raw: string): string {
  return toWellFormed(raw).replace(BIDI, "").replace(CONTROL, " ").replace(/\s+/g, " ").trim();
}

/** Free text that may keep its line breaks (at most one blank line in a row); otherwise as cleanLine. */
export function cleanNotes(raw: string): string {
  return raw
    .replace(/\r\n?|[\u2028\u2029]/g, "\n")
    .split("\n")
    .map(cleanLine)
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Whole characters (graphemes), so a Khmer consonant cluster is never split. */
function graphemes(text: string): string[] {
  const segmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });
  return Array.from(segmenter.segment(text), (s) => s.segment);
}

export type FormRow = { label: string; value: string };

export type FormMessage = {
  /** The greeting line, from the translations. */
  intro: string;
  /** Label and value per field, in the form's order. Empty values are left out. */
  rows: FormRow[];
  /** The free-text field, last; the only part that is ever shortened. */
  notes?: FormRow | null;
};

export type FormLinkInput = FormMessage & {
  /** The Telegram chat link (site.ts telegramLink()). */
  chatHref: string;
  /** "Label: value" in the page's language (en "{label}: {value}", km "{label}៖ {value}"). */
  row: (label: string, value: string) => string;
  maxHref?: number;
};

export type FormLink = { ok: true; href: string; text: string; notesShortened: boolean } | { ok: false };

/**
 * The message and its link. The whole href must be at most `maxHref` characters: if it is longer,
 * only the notes are shortened (whole characters, the longest that fit, ending in "…"); every
 * other row stays whole. If the rows alone are too long, `{ ok: false }`: the form then asks the
 * visitor to shorten their entries. Visitor values are cleaned here, so no caller can forget it.
 */
export function buildFormLink({ chatHref, intro, rows, notes, row, maxHref = MAX_TELEGRAM_HREF }: FormLinkInput): FormLink {
  const lines = rows.map((r) => ({ label: cleanLine(r.label), value: cleanLine(r.value) })).filter((r) => r.value);
  const head = [cleanLine(intro), "", ...lines.map((r) => row(r.label, r.value))].join("\n");
  const notesLabel = notes ? cleanLine(notes.label) : "";
  const notesText = notes ? cleanNotes(notes.value) : "";
  const compose = (text: string) => (text ? `${head}\n${row(notesLabel, text)}` : head);
  const hrefOf = (text: string) => telegramTextHref(chatHref, text);
  const fits = (text: string) => hrefOf(text).length <= maxHref;

  const full = compose(notesText);
  if (fits(full)) return { ok: true, href: hrefOf(full), text: full, notesShortened: false };
  if (!fits(head)) return { ok: false };

  // Only the notes are too long: keep the longest prefix (in whole characters) that still fits.
  const parts = graphemes(notesText);
  const shortened = (n: number) => compose(`${parts.slice(0, n).join("").trimEnd()}${ELLIPSIS}`);
  let lo = 0;
  let hi = parts.length - 1;
  if (!fits(shortened(0))) return { ok: true, href: hrefOf(head), text: head, notesShortened: true };
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (fits(shortened(mid))) lo = mid;
    else hi = mid - 1;
  }
  const text = shortened(lo);
  return { ok: true, href: hrefOf(text), text, notesShortened: true };
}
