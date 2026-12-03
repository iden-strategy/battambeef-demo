import { getTranslations } from "next-intl/server";
import { ImageReveal } from "@/components/motion/image-reveal";
import { MagneticButton } from "@/components/motion/magnetic-button";
import { Reveal } from "@/components/motion/reveal";
import { SplitTextReveal } from "@/components/motion/split-text-reveal";
import { TelegramButton } from "@/components/telegram-button";
import { getFallbackLang } from "@/i18n/get-fallback-lang";
import { getMinimumOrderKg, getOrderSteps, getTelegramLink } from "@/lib/data";
import { telegramTextHref } from "@/lib/telegram-link";

/**
 * "How to order" (Home and About, #how-to-order; the old /farm-to-table URL redirects here): four
 * illustrated steps from a Telegram order to cold delivery, then "Order on Telegram". Dark surface.
 * One column on phones, 2×2 from 640px, one row of four from 1280px (narrower, four columns would
 * squeeze the Khmer text). Below the fold: the photos are lazy 3:2 frames (no layout shift) that wipe
 * open in view; the photos are AI illustrations (alt text "Illustration: …").
 * Only verified Round C facts (CLAUDE.md section 12); the minimum order comes from the data.
 */
export async function HowToOrder() {
  const t = await getTranslations("howToOrder");
  const tA11y = await getTranslations("a11y");
  const lang = await getFallbackLang();
  const k = (key: string) => lang(`howToOrder.${key}`);
  const steps = getOrderSteps();
  const telegram = getTelegramLink();

  return (
    <section id="how-to-order" data-surface="dark" aria-labelledby="how-to-order-heading" className="section">
      <div className="container-page">
        <p className="label text-label" lang={k("label")}>
          {t("label")}
        </p>
        <SplitTextReveal
          as="h2"
          id="how-to-order-heading"
          text={t("title")}
          lang={k("title")}
          className="title-lg mt-3 max-w-[16ch] text-balance"
        />

        <ol className="mt-10 grid gap-4 sm:grid-cols-2 md:mt-14 lg:gap-6 xl:grid-cols-4">
          {steps.map((step, i) => (
            <li key={step.id} data-step={step.id} className="flex flex-col overflow-hidden rounded-2xl bg-card">
              <ImageReveal
                src={step.image.src}
                alt={t(`steps.${step.id}.imageAlt`)}
                lang={k(`steps.${step.id}.imageAlt`)}
                sizes="(min-width: 1440px) 336px, (min-width: 1280px) 23vw, (min-width: 640px) 46vw, 92vw"
                delay={i * 0.08}
                className="aspect-[3/2]"
              />
              <div className="relative flex flex-1 flex-col gap-2 p-5 pt-9 sm:p-6 sm:pt-10">
                {/* The step number: a crimson badge over the photo's lower edge. Screen readers get
                    "Step 1:" in the heading instead (and the list's own order). */}
                <span
                  aria-hidden
                  className="tabular absolute -top-6 left-5 grid size-12 place-items-center rounded-full bg-primary font-display text-base font-extrabold text-primary-foreground ring-4 ring-card sm:left-6"
                >
                  {String(i + 1).padStart(2, "0")}
                </span>
                <h3 className="title-md [--fs:clamp(1.25rem,1.1rem+0.5vw,1.5rem)]" lang={k(`steps.${step.id}.title`)}>
                  <span className="sr-only" lang={k("stepSr")}>
                    {t("stepSr", { n: i + 1 })}{" "}
                  </span>
                  {t(`steps.${step.id}.title`)}
                </h3>
                <p className="body text-muted-foreground" lang={k(`steps.${step.id}.body`)}>
                  {t(`steps.${step.id}.body`, { kg: getMinimumOrderKg() })}
                </p>
              </div>
            </li>
          ))}
        </ol>

        {telegram && (
          <Reveal className="mt-10 md:mt-14">
            <MagneticButton>
              <TelegramButton
                href={telegramTextHref(telegram, t("ctaMessage"))}
                label={{ text: t("cta"), lang: k("cta") }}
                newTab={{ text: tA11y("newTab"), lang: lang("a11y.newTab") }}
                variant="default"
              />
            </MagneticButton>
          </Reveal>
        )}
      </div>
    </section>
  );
}
