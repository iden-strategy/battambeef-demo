import { getTranslations } from "next-intl/server";
import { Button } from "@/components/ui/button";
import { getFallbackLang } from "@/i18n/get-fallback-lang";
import { getMinimumOrderKg, getTelegramLink } from "@/lib/data";
import { telegramTextHref } from "@/lib/telegram-link";

/**
 * Once per page, above the cut cards: the minimum order per cut (owner's change list, C2; from the
 * data), the price terms ("Prices in USD per kg. Prices may change.", owner's price list, Round C)
 * and the way to order larger volumes: our Telegram chat, with a message typed in (Round D).
 */
export async function CutPriceNote() {
  const t = await getTranslations("beefCuts.grid.price");
  const tA11y = await getTranslations("a11y");
  const lang = await getFallbackLang();
  const k = (key: string) => lang(`beefCuts.grid.price.${key}`);
  const telegram = getTelegramLink();

  return (
    <div data-price-note="" className="mb-8 flex flex-col items-start gap-2 md:mb-10">
      <p
        data-minimum-order=""
        className="body inline-flex min-h-11 items-center rounded-full border-[1.5px] border-label px-4 font-semibold text-label"
        lang={k("minimumOrder")}
      >
        {t("minimumOrder", { kg: getMinimumOrderKg() })}
      </p>
      <div className="flex flex-wrap items-center gap-x-4">
        <p data-price-terms="" className="body-sm text-muted-foreground" lang={k("priceTerms")}>
          {t("priceTerms")}
        </p>
        {telegram && (
          // May wrap on the narrowest phones (360px) instead of overflowing; still a 44px target.
          <Button asChild variant="link" size="sm" className="h-auto min-h-11 shrink px-0 whitespace-normal text-start [&_span:lang(km)]:leading-[1.6]">
            <a href={telegramTextHref(telegram, t("businessMessage"))} target="_blank" rel="noopener noreferrer" data-price-telegram="">
              <span lang={k("businessLink")}>{t("businessLink")}</span>{" "}
              <span className="sr-only" lang={lang("a11y.newTab")}>
                {tA11y("newTab")}
              </span>
            </a>
          </Button>
        )}
      </div>
    </div>
  );
}
