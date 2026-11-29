"use client";

import { useTranslations } from "next-intl";
import { TelegramButton } from "@/components/telegram-button";
import { useFallbackLang } from "@/i18n/use-fallback-lang";

/**
 * What both order forms show around their submit button (owner's change list, B4, B5, O3, G11):
 * the minimum order per cut under the form (from the data) and "Chat on Telegram" beside "Send
 * inquiry". The Telegram button only opens the chat; the form itself still sends nothing.
 */
export function useOrderExtras(minimumOrderKg: number, telegramHref: string | null) {
  const t = useTranslations("forms");
  const tA11y = useTranslations("a11y");
  const lang = useFallbackLang();
  return {
    note: (
      <p data-minimum-order="" className="body-sm font-semibold" lang={lang("forms.minimumOrder")}>
        {t("minimumOrder", { kg: minimumOrderKg })}
      </p>
    ),
    action: telegramHref ? (
      <TelegramButton
        href={telegramHref}
        label={{ text: t("chatTelegram"), lang: lang("forms.chatTelegram") }}
        newTab={{ text: tA11y("newTab"), lang: lang("a11y.newTab") }}
      />
    ) : null,
  };
}
