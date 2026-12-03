import { getTranslations } from "next-intl/server";
import { ChillDial } from "@/components/about/chill-dial";
import { HowToOrder } from "@/components/how-to-order";
import { IconBadge } from "@/components/icons";
import { MarqueeBand } from "@/components/marquee-band";
import { ImageReveal } from "@/components/motion/image-reveal";
import { ParallaxImage } from "@/components/motion/parallax-image";
import { Reveal, RevealItem } from "@/components/motion/reveal";
import { PageHero } from "@/components/page-hero";
import { PlaceholderWord } from "@/components/placeholder-word";
import { SectionHeading } from "@/components/section-heading";
import { SplitTextReveal } from "@/components/motion/split-text-reveal";
import { getFallbackLang } from "@/i18n/get-fallback-lang";
import { getAboutImages, getAboutStoryChapters, getAboutValues, getChillHours, getChillPoints } from "@/lib/data";
import { pageMetadata } from "@/lib/metadata";

export const generateMetadata = () => pageMetadata("about");

/**
 * About: Cambodian beef, given the time it deserves. Surfaces: dark hero and story, kraft mission
 * and vision, light 72 hours (#chill), dark How to order (#how-to-order, the same section as on
 * Home), light values, and a raised marquee band before the footer. The 72-hour dial comes before
 * How to order so the two light sections are never back to back. Only verified facts (CLAUDE.md
 * section 12); the engraved steer and the step photos are illustrations.
 */
export default async function Page() {
  const t = await getTranslations("about");
  // The brand name, the big word on the story photo placeholder.
  const tMeta = await getTranslations("meta");
  const lang = await getFallbackLang();
  const tx = (key: Parameters<typeof t>[0]) => ({ text: t(key), lang: lang(`about.${key}`) });
  const images = getAboutImages();

  return (
    <>
      {/* 1. Hero band (dark) with the rice-field landscape. Above the fold: the photo loads
          early and drifts with the scroll; the text reveals with CSS. */}
      <PageHero
        label={tx("hero.label")}
        title={tx("hero.title")}
        body={tx("hero.body")}
        titleClassName="max-w-[13ch]"
        after={
          <div className="container-page mt-12 md:mt-16">
            <ParallaxImage
              src={images.hero.src}
              alt={t("hero.imageAlt")}
              preload
              fetchPriority="high"
              sizes="(min-width: 1440px) 1344px, 92vw"
              imageClassName="scale-[0.9] object-contain object-center"
              className="aspect-[4/3] rounded-2xl bg-card sm:aspect-[16/9] lg:aspect-[21/9]"
            />
          </div>
        }
      />

      {/* 2. Our story (dark): four short chapters and a photo, side by side from 1024px. */}
      <section data-surface="dark" aria-labelledby="story-heading" className="section">
        <div className="container-page grid gap-12 lg:grid-cols-2 lg:items-center lg:gap-20">
          <div>
            <SectionHeading id="story-heading" title={tx("story.title")} titleClassName="max-w-[14ch]" />
            <Reveal stagger={0.1} className="mt-8 grid max-w-xl gap-5">
              {getAboutStoryChapters().map((id) => (
                <RevealItem key={id} as="p" className="body-lg text-muted-foreground">
                  <strong className="font-semibold text-foreground" lang={lang(`about.story.chapters.${id}.title`)}>
                    {t(`story.chapters.${id}.title`)}
                  </strong>{" "}
                  <span lang={lang(`about.story.chapters.${id}.body`)}>{t(`story.chapters.${id}.body`)}</span>
                </RevealItem>
              ))}
            </Reveal>
          </div>
          {images.story ? (
            <ImageReveal
              src={images.story}
              alt=""
              sizes="(min-width: 1024px) 45vw, 92vw"
              className="aspect-[4/3] rounded-2xl lg:aspect-[4/5]"
            />
          ) : (
            <ImageReveal className="aspect-[4/3] rounded-2xl lg:aspect-[4/5]">
              <div className="stage-placeholder placeholder-fit absolute inset-0 flex flex-col justify-end gap-3 p-6 md:p-8">
                <PlaceholderWord variant="recipe" text={tMeta("siteName")} lang="en" className="text-accent-text/80" />
              </div>
            </ImageReveal>
          )}
        </div>
      </section>

      {/* 3. Mission and vision (kraft: this page's one kraft section). */}
      <section data-surface="kraft" aria-labelledby="mission-heading" className="section">
        <div className="container-page">
          <SectionHeading id="mission-heading" label={tx("missionVision.label")} title={tx("missionVision.title")} titleClassName="text-accent-text" />
          <Reveal stagger={0.12} className="mt-10 grid gap-4 md:mt-14 md:grid-cols-2 lg:gap-6">
            {(["mission", "vision"] as const).map((id) => (
              <RevealItem key={id} as="article" className="flex flex-col gap-5 rounded-2xl bg-card p-6 sm:p-8 lg:p-10">
                <h3 className="label" lang={lang(`about.missionVision.${id}.label`)}>
                  {t(`missionVision.${id}.label`)}
                </h3>
                <p className="title-md text-balance [--fs:clamp(1.375rem,1.1rem+1vw,2rem)]" lang={lang(`about.missionVision.${id}.body`)}>
                  {t(`missionVision.${id}.body`)}
                </p>
              </RevealItem>
            ))}
          </Reveal>
        </div>
      </section>

      {/* 4. 72 hours (light, #chill): the dial counts to 72; why chilling matters. */}
      <section id="chill" data-surface="light" aria-labelledby="chill-heading" className="section flex min-h-[100svh] items-center">
        <div className="container-page grid items-center gap-12 lg:grid-cols-2 lg:gap-20">
          <ChillDial hours={getChillHours()} unit={t("chill.unit")} unitLang={lang("about.chill.unit")} />
          <div>
            <p className="label text-label" lang={lang("about.chill.label")}>
              {t("chill.label")}
            </p>
            <SplitTextReveal
              as="h2"
              id="chill-heading"
              text={t("chill.title")}
              lang={lang("about.chill.title")}
              className="title-lg mt-3 max-w-[16ch] text-balance"
            />
            <h3 className="label mt-10 text-muted-foreground md:mt-12" lang={lang("about.chill.pointsTitle")}>
              {t("chill.pointsTitle")}
            </h3>
            <Reveal as="ol" stagger={0.1} className="mt-4 border-b border-border">
              {getChillPoints().map((id, i) => (
                <RevealItem as="li" key={id} className="grid grid-cols-[2.5rem_1fr] gap-x-3 border-t border-border py-5">
                  <span aria-hidden className="label pt-1 text-label">
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  <div>
                    <p className="title-md [--fs:clamp(1.25rem,1.1rem+0.5vw,1.5rem)]" lang={lang(`about.chill.points.${id}.title`)}>
                      {t(`chill.points.${id}.title`)}
                    </p>
                    <p className="body mt-1.5 text-muted-foreground" lang={lang(`about.chill.points.${id}.body`)}>
                      {t(`chill.points.${id}.body`)}
                    </p>
                  </div>
                </RevealItem>
              ))}
            </Reveal>
          </div>
        </div>
      </section>

      {/* 5. How to order (dark, #how-to-order): four steps and Order on Telegram (shared with Home). */}
      <HowToOrder />

      {/* 6. Values (light: the page's second breathing section). */}
      <section data-surface="light" aria-labelledby="values-heading" className="section">
        <div className="container-page">
          <SectionHeading id="values-heading" label={tx("values.label")} title={tx("values.title")} />
          <Reveal as="ul" stagger={0.08} className="mt-10 grid gap-4 sm:grid-cols-2 md:mt-14 lg:grid-cols-3">
            {getAboutValues().map(({ id, icon }) => (
              <RevealItem key={id} as="li" className="flex flex-col gap-4 rounded-2xl bg-card p-6">
                <IconBadge name={icon} />
                <h3 className="title-md [--fs:clamp(1.25rem,1.1rem+0.5vw,1.5rem)]" lang={lang(`about.values.items.${id}.title`)}>
                  {t(`values.items.${id}.title`)}
                </h3>
                <p className="body text-muted-foreground" lang={lang(`about.values.items.${id}.body`)}>
                  {t(`values.items.${id}.body`)}
                </p>
              </RevealItem>
            ))}
          </Reveal>
        </div>
      </section>

      {/* 7. Campaign marquee (raised charcoal), then the footer. */}
      <MarqueeBand raised />
    </>
  );
}
