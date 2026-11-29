/**
 * A Telegram chat link with a message already typed in the chat's input bar. Format from
 * Telegram's own documentation (core.telegram.org/api/links, "Public username links"):
 * t.me/<username>?text=<draft_text>. Pure function: the e2e suite tests it directly.
 *
 * `chatHref` is the link from site.ts (telegramLink(), the one Telegram source). `text` is built
 * only from our data (cut name, code, quantity) and translations, never from anything a visitor
 * typed. encodeURIComponent writes spaces as %20 (not "+"), which every client reads as a space.
 */
export function telegramTextHref(chatHref: string, text: string): string {
  // Telegram treats a draft that starts with "@" as an inline bot query; ours never do, but keep
  // the documented guard (a leading space) so a future message cannot trigger one.
  const safe = text.startsWith("@") ? ` ${text}` : text;
  return `${chatHref}?text=${encodeURIComponent(safe)}`;
}
