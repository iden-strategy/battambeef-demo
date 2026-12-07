import type { AbstractIntlMessages } from "next-intl";
import { FALLBACK_KEY } from "@/i18n/fallback";

/**
 * The message sections that client components read (useTranslations / useFallbackLang).
 * Only these are sent to the browser; everything else (page copy, metadata) is rendered on the
 * server and never shipped as messages. When a client component starts using a new section,
 * add it here (a missing section shows up as a MISSING_MESSAGE error in development and e2e).
 */
export const CLIENT_NAMESPACES = [
  "nav",
  // The header's For Business dropdown and the mobile menu's sub-links (not businessNav.label etc.).
  "businessNav.overview",
  "businessNav.cuts",
  "businessNav.knowledge",
  "header",
  "language",
  "bottomBar",
  "a11y",
  "kit",
  "errors",
  "cutMap",
  "cutOptions",
  // The cut grid, key by key. The price strings (PANEL_PRICE_NAMESPACES, PRICE_NAMESPACES) are sent
  // only where prices are shown, and the price terms and the larger-volumes Telegram link
  // (beefCuts.grid.price.priceTerms / businessLink / businessMessage) are server-rendered.
  "beefCuts.grid.label",
  "beefCuts.grid.title",
  "beefCuts.grid.count",
  "beefCuts.grid.showAll",
  "beefCuts.detail",
] as const;

/**
 * The cut-map panel's price strings (the wholesale and retail price per kg, the label over them, and
 * "Order on Telegram" with its message): ScopedMessages around the cut map on Home and Our Cuts.
 */
export const PANEL_PRICE_NAMESPACES = [
  "beefCuts.grid.price.label",
  "beefCuts.grid.price.perKg",
  "beefCuts.grid.price.retail",
  "beefCuts.grid.price.srWholesale",
  "beefCuts.grid.price.srRetail",
  "beefCuts.grid.price.panelOrder",
  "beefCuts.grid.price.panelOrderFor",
  "beefCuts.grid.price.panelOrderMessage",
] as const;

/**
 * Every price string Our Cuts needs (the panel's, plus the cards' and the dialog's: minimum order,
 * Buy on Telegram and its message): ScopedMessages on /business/cuts only.
 */
export const PRICE_NAMESPACES = [
  ...PANEL_PRICE_NAMESPACES,
  "beefCuts.grid.price.minimumOrder",
  "beefCuts.grid.price.buy",
  "beefCuts.grid.price.buyFor",
  "beefCuts.grid.price.quantity",
  "beefCuts.grid.price.orderMessage",
] as const;

type Tree = { [key: string]: string | Tree };

/**
 * The subset of `messages` for NextIntlClientProvider, including the matching fallback keys.
 * `extra`: sections only one part of a page needs (ScopedMessages, e.g. the forms), added to the
 * site-wide ones for that part only.
 */
export function pickClientMessages(messages: AbstractIntlMessages, extra: readonly string[] = []): AbstractIntlMessages {
  const namespaces = [...CLIENT_NAMESPACES, ...extra];
  const inClientNamespaces = (key: string) => namespaces.some((ns) => key === ns || key.startsWith(`${ns}.`));
  const source = messages as unknown as Tree;
  const out: Tree = {};
  for (const ns of namespaces) {
    const path = ns.split(".");
    let value: string | Tree | undefined = source;
    for (const part of path) value = typeof value === "object" ? value[part] : undefined;
    if (value === undefined) continue;
    let target = out;
    path.slice(0, -1).forEach((part) => (target = (target[part] ??= {}) as Tree));
    target[path[path.length - 1]] = value;
  }
  // Which of those strings fell back to English (Khmer pages), so they keep lang="en".
  const fallback = source[FALLBACK_KEY];
  if (typeof fallback === "string" && fallback) {
    out[FALLBACK_KEY] = fallback.split(",").filter(inClientNamespaces).join(",");
  }
  return out as AbstractIntlMessages;
}
