"use client";

import { useTranslations } from "next-intl";
import { useFallbackLang } from "@/i18n/use-fallback-lang";

/**
 * What both order forms show above their submit button (owner's change list, B4, B5, O3): the
 * minimum order per cut, from the data. (The submit button itself opens Telegram, so there is no
 * separate "Chat on Telegram" button beside it any more: Round D.)
 */
export function MinimumOrderNote({ minimumOrderKg }: { minimumOrderKg: number }) {
  const t = useTranslations("forms");
  const lang = useFallbackLang();
  return (
    <p data-minimum-order="" className="body-sm font-semibold" lang={lang("forms.minimumOrder")}>
      {t("minimumOrder", { kg: minimumOrderKg })}
    </p>
  );
}
