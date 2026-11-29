"use client";

import { useTranslations } from "next-intl";
import { useFallbackLang } from "@/i18n/use-fallback-lang";
import { cn } from "@/lib/utils";

/**
 * A cut's own three-digit code ("005"). Sighted visitors see the digits; screen readers hear
 * "Code 005" (the word comes from beefCuts.detail.code, in the page's language).
 */
export function CutCode({ code, className }: { code: string; className?: string }) {
  const t = useTranslations("beefCuts.detail");
  const lang = useFallbackLang();
  return (
    <span data-cut-code="" className={cn("label tabular text-label", className)}>
      <span className="sr-only" lang={lang("beefCuts.detail.code")}>
        {t("code")}{" "}
      </span>
      {code}
    </span>
  );
}
