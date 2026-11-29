import { getImageProps } from "next/image";
import { getTranslations } from "next-intl/server";
import { HeroEffects } from "@/components/home/hero-effects";
import { HeroSlider, type HeroSlideView } from "@/components/home/hero-slider";
import { SplitTextReveal } from "@/components/motion/split-text-reveal";
import { Button } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { getFallbackLang } from "@/i18n/get-fallback-lang";
import { cutMapHref } from "@/lib/cut-links";
import { getHeroPlateImage, getHeroSlides, getHeroSteakImageSize } from "@/lib/data";

/**
 * Image widths: upper bounds of --hero-steak-w in globals.css (the height cap only makes them
 * smaller). The steak is (100vw - 2.5rem) wide on portrait screens, at most 44rem, and half the
 * width on landscape ones, at most 50rem; the plate is 1.07 times the steak.
 */
const STEAK_SIZES = "(min-aspect-ratio: 1/1) min(50vw, 800px), min(calc(100vw - 2.5rem), 704px)";
const PLATE_SIZES = "(min-aspect-ratio: 1/1) min(53.5vw, 856px), min(calc(100vw - 1rem), 753px)";

/**
 * Hero (CLAUDE.md section 2, moment 1), on a dark stage: the big title "Best Beef.", and a steak
 * floating in front of its lower half, above a fine-dining plate, under a warm spotlight glow (CSS
 * only). The steak is a slider (ribeye, striploin, rump: src/lib/data/hero.ts); the plate is the
 * same for every slide. The first steak is the page's LCP image: its box is kept larger than the
 * plate's (globals.css, "Home hero").
 *
 * Load sequence (all CSS, so it plays without JavaScript): the steak and the plate are visible at
 * once and the steak settles from 1.06 to 1; the header and eyebrow fade down; the letters rise one
 * by one; the action pill comes last. Layout and timings: globals.css, "Home hero".
 */
export async function Hero() {
  const t = await getTranslations("home.hero");
  const tk = await getTranslations("kit");
  const lang = await getFallbackLang();
  const k = (key: string) => lang(`home.hero.${key}`);
  const size = getHeroSteakImageSize();
  const all = getHeroSlides();
  // The headline is the brand name, in Latin letters in every language: then it is English text
  // (English title style, letter-by-letter reveal), also on Khmer pages.
  const title = t("title");
  const titleLang = /[ក-៿]/.test(title) ? k("title") : "en";

  const slides: HeroSlideView[] = all.map(({ cut, cutId, image }, i) => {
    const first = i === 0;
    const name = t(`steaks.${cutId}.name`);
    // Only the first image loads with the page; the others are mounted after it has settled.
    const { props: img } = getImageProps({
      src: image,
      alt: t(`steaks.${cutId}.alt`),
      width: size.width,
      height: size.height,
      sizes: STEAK_SIZES,
      loading: "eager",
      fetchPriority: first ? "high" : "low",
    });
    return {
      id: cutId,
      img,
      imgLang: k(`steaks.${cutId}.alt`),
      name,
      nameLang: k(`steaks.${cutId}.name`),
      href: cutMapHref(cut),
      // The link's name starts with its visible text, then the visible name: "See this cut: Ribeye Steak".
      linkLabel: t("seeCutAria", { cut: name }),
      linkLang: k("seeCutAria"),
      dotLabel: t("showSlide", { cut: name }),
      dotLang: k("showSlide"),
      groupLabel: tk("slideOf", { current: i + 1, total: all.length }),
    };
  });

  // Decorative (empty alt). In the page's HTML and loaded at once, at the default priority: the
  // first steak keeps the high priority.
  const plateImage = getHeroPlateImage();
  const { props: plate } = getImageProps({
    src: plateImage.src,
    alt: "",
    width: plateImage.width,
    height: plateImage.height,
    sizes: PLATE_SIZES,
    loading: "eager",
  });

  return (
    <HeroEffects data-surface="dark" data-hero="" aria-labelledby="hero-title" className="hero">
      <div className="hero-stage" data-hero-stage="">
        <div className="hero-title-block" data-hero-title-scroll="">
          <div data-depth="title">
            <p className="hero-eyebrow label" lang={k("eyebrow")}>
              {t("eyebrow")}
            </p>
            <SplitTextReveal
              as="h1"
              id="hero-title"
              text={title}
              lang={titleLang}
              accent=".។"
              trigger="mount"
              rise="0.18em"
              // Nine letters: a 60 ms stagger brings the whole title in (by about 1.6 s) before the
              // action pill (1.1 s + 0.9 s).
              stagger={0.06}
              delay={0.35}
              duration={0.8}
              className="hero-title"
            />
          </div>
        </div>

        <HeroSlider
          slides={slides}
          plate={plate}
          labels={{
            region: t("sliderLabel"),
            pause: t("pause"),
            pauseLang: k("pause"),
            play: t("play"),
            playLang: k("play"),
            seeCut: t("seeCut"),
            seeCutLang: k("seeCut"),
          }}
        />

        {/* Cream glass: light-surface colours (charcoal text, crimson button). */}
        {/* aria-labelledby (not aria-label) so the name can carry its own language. */}
        <span id="hero-actions-label" hidden lang={k("actionsLabel")}>
          {t("actionsLabel")}
        </span>
        <div role="group" aria-labelledby="hero-actions-label" data-surface="light" className="hero-actions">
          <Button asChild size="sm">
            <Link href="/business/cuts" lang={k("exploreCuts")}>
              {t("exploreCuts")}
            </Link>
          </Button>
          <Button asChild size="sm" variant="ghost">
            <Link href="/business" lang={k("forRestaurants")}>
              {t("forRestaurants")}
            </Link>
          </Button>
        </div>
      </div>
      <div aria-hidden className="hero-melt" data-hero-melt="" />
    </HeroEffects>
  );
}
