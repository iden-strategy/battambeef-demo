import { ArrowRight } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { ImageReveal } from "@/components/motion/image-reveal";
import { MagneticButton } from "@/components/motion/magnetic-button";
import { ParallaxImage } from "@/components/motion/parallax-image";
import { Reveal, RevealItem } from "@/components/motion/reveal";
import { SplitTextReveal } from "@/components/motion/split-text-reveal";
import { PlaceholderWord } from "@/components/placeholder-word";
import { TelegramButton } from "@/components/telegram-button";
import { Button } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { getFallbackLang } from "@/i18n/get-fallback-lang";
import { getBusinessPoints, getCutById, getFeaturedRecipes, getTelegramLink } from "@/lib/data";
import { telegramTextHref } from "@/lib/telegram-link";

function TextLink({ href, children, lang }: { href: string; children: string; lang?: string }) {
  return (
    <Button asChild variant="link" className="body h-11 gap-2">
      <Link href={href} lang={lang}>
        {children}
        <ArrowRight aria-hidden className="size-4" />
      </Link>
    </Button>
  );
}

/** Section 7: For Business teaser (light: the page's one breathing section). */
export async function BusinessTeaser() {
  const t = await getTranslations("home.business");
  const tA11y = await getTranslations("a11y");
  const lang = await getFallbackLang();
  const k = (key: string) => lang(`home.business.${key}`);
  const telegram = getTelegramLink();

  return (
    <section data-surface="light" aria-labelledby="business-heading" className="section">
      <div className="container-page grid gap-12 lg:grid-cols-2 lg:gap-20">
        <div>
          <p className="label text-label" lang={k("label")}>
            {t("label")}
          </p>
          <SplitTextReveal
            as="h2"
            id="business-heading"
            text={t("title")}
            lang={k("title")}
            className="title-lg mt-3 max-w-[16ch] text-balance"
          />
          <p className="body-lg mt-5 max-w-xl text-muted-foreground" lang={k("body")}>
            {t("body")}
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-3 md:mt-10">
            {telegram && (
              <MagneticButton>
                <TelegramButton
                  href={telegramTextHref(telegram, t("ctaMessage"))}
                  label={{ text: t("cta"), lang: k("cta") }}
                  newTab={{ text: tA11y("newTab"), lang: lang("a11y.newTab") }}
                  variant="default"
                />
              </MagneticButton>
            )}
            <TextLink href="/business/cuts" lang={k("link")}>
              {t("link")}
            </TextLink>
          </div>
        </div>
        <Reveal as="ol" stagger={0.1} className="self-end border-b border-border">
          {getBusinessPoints().map((id, i) => (
            <RevealItem as="li" key={id} className="grid grid-cols-[2.5rem_1fr] gap-x-3 border-t border-border py-6">
              <span aria-hidden className="label tabular pt-1 text-label">
                {String(i + 1).padStart(2, "0")}
              </span>
              <div>
                <h3 className="title-md [--fs:clamp(1.25rem,1.1rem+0.5vw,1.5rem)]" lang={k(`points.${id}.title`)}>
                  {t(`points.${id}.title`)}
                </h3>
                <p className="body mt-1.5 text-muted-foreground" lang={k(`points.${id}.body`)}>
                  {t(`points.${id}.body`)}
                </p>
              </div>
            </RevealItem>
          ))}
        </Reveal>
      </div>
    </section>
  );
}

/** Section 8: Beef Knowledge teaser (kraft). Recipe photos are AI illustrations (alt "Illustration: …"). */
export async function KnowledgeTeaser() {
  const t = await getTranslations("home.knowledge");
  const tr = await getTranslations("beefKnowledge.recipes");
  const tm = await getTranslations("cutOptions.methods");
  const lang = await getFallbackLang();
  const k = (key: string) => lang(`home.knowledge.${key}`);
  const recipes = getFeaturedRecipes();

  return (
    <section data-surface="kraft" aria-labelledby="knowledge-heading" className="section">
      <div className="container-page">
        <div className="grid gap-4 lg:grid-cols-[1fr_auto] lg:items-end">
          <div>
            <p className="label text-label" lang={k("label")}>
              {t("label")}
            </p>
            {/* Crimson on kraft: large headings only (4.46:1). */}
            <SplitTextReveal
              as="h2"
              id="knowledge-heading"
              text={t("title")}
              lang={k("title")}
              className="title-lg mt-3 max-w-[16ch] text-balance text-accent-text"
            />
            <p className="body-lg mt-4 max-w-xl text-muted-foreground" lang={k("body")}>
              {t("body")}
            </p>
          </div>
          <TextLink href="/business/knowledge" lang={k("link")}>
            {t("link")}
          </TextLink>
        </div>

        <ul className="mt-10 grid gap-x-4 gap-y-10 md:mt-14 md:grid-cols-3 lg:gap-x-6">
          {recipes.map((recipe) => {
            const cut = getCutById(recipe.cutId);
            const method = tm(recipe.method);
            return (
              <li key={recipe.id} className="relative">
                {/* 3:2 like the dish photos. A reveal, not parallax: the parallax overhang would crop the plate rims. */}
                {recipe.image ? (
                  <ImageReveal
                    src={recipe.image}
                    alt={tr(`items.${recipe.id}.imageAlt`)}
                    lang={lang(`beefKnowledge.recipes.items.${recipe.id}.imageAlt`)}
                    sizes="(min-width: 768px) 30vw, 92vw"
                    className="aspect-[3/2] rounded-2xl"
                  />
                ) : (
                  <ParallaxImage className="aspect-[3/2] rounded-2xl">
                    {/* Placeholder: a dark panel whose big type drifts like a photo would. */}
                    <div data-surface="dark" className="stage-placeholder placeholder-fit absolute inset-0 flex flex-col items-start justify-center gap-2 p-6">
                      <PlaceholderWord variant="recipe" text={method} lang={lang(`cutOptions.methods.${recipe.method}`)} className="text-accent-text/80" />
                    </div>
                  </ParallaxImage>
                )}
                <p className="label mt-5 text-label">
                  <span lang="en">{cut?.nameEn}</span> · <span lang={lang(`cutOptions.methods.${recipe.method}`)}>{method}</span>
                </p>
                <h3 className="title-md mt-2 [--fs:clamp(1.25rem,1.1rem+0.5vw,1.5rem)]">
                  <Link
                    href="/business/knowledge#recipes"
                    lang={lang(`beefKnowledge.recipes.items.${recipe.id}.title`)}
                    className="after:absolute after:inset-0 after:rounded-2xl focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-offset-4 focus-visible:after:outline-ring [@media(hover:hover)]:hover:underline"
                  >
                    {tr(`items.${recipe.id}.title`)}
                  </Link>
                </h3>
                <p className="body-sm mt-1 text-muted-foreground" lang={lang(`beefKnowledge.recipes.items.${recipe.id}.intro`)}>
                  {tr(`items.${recipe.id}.intro`)}
                </p>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
