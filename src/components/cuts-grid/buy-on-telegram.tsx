"use client";

import { Send } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { useFallbackLang } from "@/i18n/use-fallback-lang";
import type { Cut } from "@/lib/data/cuts";
import { telegramTextHref } from "@/lib/telegram-link";

const KEY = "beefCuts.grid.price";
// Two private markers (control characters no translation contains) for splitting `buyFor`.
const CUT = "\u0001";
const QUANTITY = "\u0002";

type BuyOnTelegramProps = {
  cut: Pick<Cut, "id" | "code" | "nameEn" | "nameKm">;
  /** The smallest order per cut, in kg (from the data): the message asks for that much or more. */
  minimumOrderKg: number;
  /** The Telegram chat link (site.ts, the one source), from the server. */
  telegramHref: string;
  variant?: "default" | "outline";
  className?: string;
};

/**
 * "Buy on Telegram" (owner's change list, G11 / C7): opens our Telegram chat in a new tab with the
 * order already typed, e.g. "Hello Best Beef, I'd like to order Ribeye (cube roll), code 005, 10 kg
 * or more." The message is built only from our data (cut name, code, the minimum order) and the
 * translations, never from anything a visitor typed.
 */
export function BuyOnTelegram({ cut, minimumOrderKg, telegramHref, variant = "outline", className }: BuyOnTelegramProps) {
  const t = useTranslations(KEY);
  const tA11y = useTranslations("a11y");
  const lang = useFallbackLang();
  const locale = useLocale();

  // The cut's name in the language of the message: Khmer in a Khmer message (English while the
  // Khmer name is missing, or while the message itself falls back to English).
  const messageLang = lang(`${KEY}.orderMessage`);
  const messageName = locale === "km" && messageLang !== "en" && cut.nameKm ? cut.nameKm : cut.nameEn;
  const message = t("orderMessage", { kg: minimumOrderKg, cut: messageName, code: cut.code });
  // The cut's name on the page, in its own language (Khmer only when the page is Khmer and the name exists).
  const nameInKhmer = locale === "km" && !!cut.nameKm;
  const pageName = nameInKhmer ? cut.nameKm : cut.nameEn;
  // The accessible name is the link's text, as in TelegramButton: the visible words, then screen-reader
  // text for which cut, how much and the new tab, "Buy on Telegram Ribeye (cube roll), 10 kg or more (opens in a new tab)".
  // The cut's name and the quantity carry their own lang; the words around them come from `buyFor`
  // in the page's language (split at two private markers, so a translation may reorder the parts).
  const buyForParts = t("buyFor", { cut: CUT, quantity: QUANTITY }).split(/([\u0001\u0002])/);

  return (
    <Button asChild variant={variant} className={className}>
      <a
        href={telegramTextHref(telegramHref, message)}
        target="_blank"
        rel="noopener noreferrer"
        data-buy-telegram={cut.id}
      >
        <Send aria-hidden />
        <span lang={lang(`${KEY}.buy`)}>{t("buy")}</span>
        <span className="sr-only">
          <span data-buy-for="" lang={lang(`${KEY}.buyFor`)}>
            {buyForParts.map((part, i) =>
              part === CUT ? (
                <span key={i} lang={nameInKhmer ? "km" : "en"}>
                  {pageName}
                </span>
              ) : part === QUANTITY ? (
                <span key={i} lang={lang(`${KEY}.quantity`)}>
                  {t("quantity", { kg: minimumOrderKg })}
                </span>
              ) : (
                part
              ),
            )}
          </span>{" "}
          <span lang={lang("a11y.newTab")}>{tA11y("newTab")}</span>
        </span>
      </a>
    </Button>
  );
}
