import { getTranslations } from "next-intl/server";
import { Button } from "@/components/ui/button";
import { getFallbackLang } from "@/i18n/get-fallback-lang";
import { Link } from "@/i18n/navigation";
import { getMinimumOrderKg } from "@/lib/data";

/**
 * Once per page, above the cut cards: the minimum order per cut (owner's change list, C2; from the
 * data), the price terms ("Prices in USD per kg. Prices may change.", owner's price list, Round C)
 * and always the way to a proposal for larger volumes.
 */
export async function CutPriceNote() {
  const t = await getTranslations("beefCuts.grid.price");
  const lang = await getFallbackLang();
  const k = (key: string) => lang(`beefCuts.grid.price.${key}`);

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
        <Button asChild variant="link" size="sm">
          <Link href="/business#enquiry" lang={k("businessLink")}>
            {t("businessLink")}
          </Link>
        </Button>
      </div>
    </div>
  );
}
