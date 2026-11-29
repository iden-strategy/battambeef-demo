import { getTranslations } from "next-intl/server";
import { BusinessSubnav } from "@/components/business-subnav";
import { CutMap } from "@/components/cut-map/cut-map";
import { CutPriceNote } from "@/components/cuts-grid/cut-price-note";
import { CutsGrid } from "@/components/cuts-grid/cuts-grid";
import { MagneticButton } from "@/components/motion/magnetic-button";
import { MotionPageProvider } from "@/components/motion/motion-page-provider";
import { Reveal } from "@/components/motion/reveal";
import { SplitTextReveal } from "@/components/motion/split-text-reveal";
import { Button } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { getCutById, getMinimumOrderKg, getTelegramLink } from "@/lib/data";
import { PRICE_NAMESPACES } from "@/i18n/client-messages";
import { ScopedMessages } from "@/i18n/scoped-messages";
import { pageMetadata } from "@/lib/metadata";
import { ImageReveal } from "@/components/motion/image-reveal";
import { getFallbackLang } from "@/i18n/get-fallback-lang";
import { TelegramButton } from "@/components/telegram-button";

export const generateMetadata = () => pageMetadata("beefCuts", { kg: getMinimumOrderKg() });

const SECTION = "section-sm";

export default async function Page() {
  const t = await getTranslations("beefCuts");
  const tf = await getTranslations("footer");
  const tA11y = await getTranslations("a11y");
  const telegram = getTelegramLink();
  const lang = await getFallbackLang();
  const k = (key: string) => lang(`beefCuts.${key}`);
  const soupBones = getCutById("soup-bones");

  return (
    // Many animated elements here (cut map, 20 cards): animation features load with the page.
    <MotionPageProvider>
      {/* 1. Intro (dark). Above the fold: reveals with CSS, visible without JavaScript. */}
      <section
        data-surface="dark"
        className="pt-[calc(var(--header-h)+env(safe-area-inset-top)+3rem)] pb-12 md:pb-16"
      >
        <div className="container-page">
          <BusinessSubnav active="cuts" />
          <Reveal trigger="mount">
            <p className="label text-label" lang={k("intro.label")}>
              {t("intro.label")}
            </p>
          </Reveal>
          <SplitTextReveal
            as="h1"
            text={t("intro.title")}
            lang={k("intro.title")}
            trigger="mount"
            delay={0.1}
            // Two lines on desktop, as with the earlier, shorter title: the V2 line ("Know your cut.
            // Choose with confidence.") steps down a size from 1024px, so the cut-map photo below
            // stays in the first screen and is the page's largest paint (perf.spec.ts).
            className="display-xl mt-5 max-w-[14ch] text-balance lg:max-w-none lg:[--fs:clamp(2.75rem,6vw,5.5rem)]"
          />
          <Reveal trigger="mount" delay={0.35}>
            <p className="body-lg mt-6 max-w-2xl text-muted-foreground" lang={k("intro.body")}>
              {t("intro.body")}
            </p>
          </Reveal>
        </div>
      </section>

      {/* The price strings reach the cut map, the cards and the dialog (sections 2 and 3) only here, not on every page. */}
      <ScopedMessages namespaces={[...PRICE_NAMESPACES]}>
      {/* 2. Cut map band (dark). The hash (#loin) preselects a part. */}
      <section id="cut-map" data-surface="dark" className="cutmap-stage pt-10 pb-20 md:pt-14 md:pb-28" aria-labelledby="cut-map-heading">
        <h2 id="cut-map-heading" className="sr-only" lang={k("mapHeading")}>
          {t("mapHeading")}
        </h2>
        <div className="container-page">
          <CutMap preload />
        </div>
      </section>

      {/* 3. All cuts (dark). Below the fold from here on: each section is laid out only as it
          comes near the screen (.defer-render, globals.css). The heights are only estimates for the
          first render (contain-intrinsic-block-size: auto <estimate>); the browser remembers the real
          height afterwards. Measured with 20 cuts, their quantity choice, price line and Buy button
          (Round B), English and Khmer: 1 column ~12900–15100px (360–479px wide), 2 ~6800–7250 (xs),
          ~7200–8250 (md), 3 ~5160–5590, 4 ~3870–4060 (1280–1399), ~3900–4090 (1400+). */}
      <section
        id="all-cuts"
        data-surface="dark"
        className={`${SECTION} defer-render border-t border-border [contain-intrinsic-block-size:auto_13600px] xs:[contain-intrinsic-block-size:auto_7000px] md:[contain-intrinsic-block-size:auto_7600px] lg:[contain-intrinsic-block-size:auto_5300px] xl:[contain-intrinsic-block-size:auto_3950px] min-[1400px]:[contain-intrinsic-block-size:auto_3980px]`}
        aria-labelledby="all-cuts-heading"
      >
        <div className="container-page">
          <p className="label text-label" lang={k("grid.label")}>
            {t("grid.label")}
          </p>
          <SplitTextReveal
            as="h2"
            id="all-cuts-heading"
            tabIndex={-1}
            text={t("grid.title")}
            lang={k("grid.title")}
            className="title-lg mt-3 mb-3 max-w-[18ch] text-balance focus:outline-none md:mb-4"
          />
          <CutPriceNote />
          <CutsGrid />
        </div>
      </section>

      </ScopedMessages>

      {/* 4. By-products teaser (kraft: this page's one kraft section) */}
      <section data-surface="kraft" className={`${SECTION} defer-render [contain-intrinsic-block-size:auto_620px] xs:[contain-intrinsic-block-size:auto_710px] md:[contain-intrinsic-block-size:auto_495px] xl:[contain-intrinsic-block-size:auto_565px] min-[1400px]:[contain-intrinsic-block-size:auto_620px]`}>
        <div className="container-page grid gap-8 md:grid-cols-[1.2fr_1fr] md:items-center md:gap-12 lg:gap-20">
          <div>
            <p className="label" lang={k("byProducts.label")}>
              {t("byProducts.label")}
            </p>
            <SplitTextReveal
              as="h2"
              text={t("byProducts.title")}
              lang={k("byProducts.title")}
              className="title-lg mt-3 max-w-[20ch] text-balance"
            />
            <Reveal className="mt-5">
              <p className="body-lg max-w-xl text-muted-foreground" lang={k("byProducts.line")}>
                {t("byProducts.line")}
              </p>
              <Button asChild variant="link" className="mt-4 px-0">
                <Link href="/contact" lang={k("byProducts.cta")}>
                  {t("byProducts.cta")}
                </Link>
              </Button>
            </Reveal>
          </div>
          {soupBones?.image && (
            <ImageReveal
              src={soupBones.image}
              alt={t("detail.photoAlt.soup-bones")}
              lang={k("detail.photoAlt.soup-bones")}
              sizes="(min-width: 1440px) 560px, (min-width: 768px) 40vw, 92vw"
              className="aspect-[4/3] rounded-2xl"
            />
          )}
        </div>
      </section>

      {/* 5. Quote CTA (light: the page's breathing section) */}
      <section data-surface="light" className="section defer-render [contain-intrinsic-block-size:auto_445px] xs:[contain-intrinsic-block-size:auto_405px] md:[contain-intrinsic-block-size:auto_510px] lg:[contain-intrinsic-block-size:auto_545px] xl:[contain-intrinsic-block-size:auto_590px] min-[1400px]:[contain-intrinsic-block-size:auto_610px]">
        {/* The magnetic button moves up to 8px: well inside this section's padding (no clipping). */}
        <div className="container-page text-center">
          <SplitTextReveal
            as="h2"
            text={t("quote.title")}
            lang={k("quote.title")}
            className="display-xl mx-auto max-w-[14ch] text-balance"
          />
          <Reveal className="mt-6">
            <p className="body-lg mx-auto max-w-xl text-muted-foreground" lang={k("quote.line")}>
              {t("quote.line")}
            </p>
            {/* "Request a proposal" and, beside it, "Chat on Telegram" (owner's change list, C8). */}
            <div data-quote-actions="" className="mt-8 flex flex-wrap justify-center gap-3">
              <MagneticButton>
                <Button asChild size="lg">
                  <Link href="/contact" lang={k("quote.cta")}>
                    {t("quote.cta")}
                  </Link>
                </Button>
              </MagneticButton>
              {telegram && (
                <TelegramButton
                  href={telegram}
                  label={{ text: tf("telegramChat"), lang: lang("footer.telegramChat") }}
                  newTab={{ text: tA11y("newTab"), lang: lang("a11y.newTab") }}
                />
              )}
            </div>
          </Reveal>
        </div>
      </section>
    </MotionPageProvider>
  );
}
