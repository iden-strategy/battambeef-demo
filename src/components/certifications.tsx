import Image from "next/image";
import { getTranslations } from "next-intl/server";
import { Reveal, RevealItem } from "@/components/motion/reveal";
import { SectionHeading } from "@/components/section-heading";
import { getFallbackLang } from "@/i18n/get-fallback-lang";
import { Link } from "@/i18n/navigation";
import { getCertifications } from "@/lib/data";

const LINES = ["p1", "p2", "p3"] as const;

/**
 * Certifications & standards (For Business, #certifications; Round E): Halal, GMP and HACCP, owner-
 * stated (CLAUDE.md section 12). Dark surface, after the offers. The badges are transparent logos
 * whose colours read poorly on charcoal, so each sits on a Clean Butcher White medallion, like a seal
 * on paper. Below the fold: lazy images in fixed boxes (no layout shift).
 */
export async function CertificationsSection() {
  const t = await getTranslations("certifications");
  const lang = await getFallbackLang();
  const k = (key: string) => lang(`certifications.${key}`);

  return (
    <section id="certifications" data-surface="dark" aria-labelledby="certifications-heading" className="section-sm border-t border-border">
      <div className="container-page">
        <SectionHeading
          id="certifications-heading"
          label={{ text: t("label"), lang: k("label") }}
          title={{ text: t("title"), lang: k("title") }}
        />
        <Reveal as="ul" stagger={0.1} className="mt-10 grid gap-4 md:mt-14 md:grid-cols-3 lg:gap-6">
          {getCertifications().map(({ id, image }) => (
            <RevealItem key={id} as="li">
              <article data-cert={id} className="flex h-full flex-col gap-5 rounded-2xl bg-card p-6 sm:p-8">
                <div className="grid size-36 place-items-center rounded-full bg-[var(--white)] shadow-[0_10px_30px_-12px_rgb(0_0_0/0.6)] ring-1 ring-black/5">
                  <Image
                    src={image.src}
                    width={120}
                    height={120}
                    sizes="120px"
                    alt={t(`items.${id}.alt`)}
                    lang={k(`items.${id}.alt`)}
                    className="size-[7.5rem]"
                  />
                </div>
                <h3 className="title-md mt-1 [--fs:clamp(1.25rem,1.1rem+0.5vw,1.5rem)]" lang={k(`items.${id}.title`)}>
                  {t(`items.${id}.title`)}
                </h3>
                <ul className="grid gap-3">
                  {LINES.map((line) => (
                    <li key={line} className="body grid grid-cols-[0.875rem_1fr] gap-3 text-muted-foreground" lang={k(`items.${id}.${line}`)}>
                      <span aria-hidden className="mt-[0.8em] block h-px w-full bg-[var(--kraft)]" />
                      <span>{t(`items.${id}.${line}`)}</span>
                    </li>
                  ))}
                </ul>
              </article>
            </RevealItem>
          ))}
        </Reveal>
        <p className="body-sm mt-8 text-muted-foreground md:mt-10" lang={k("note")}>
          {t("note")}
        </p>
      </div>
    </section>
  );
}

/**
 * The About badge row (inside #chill, light surface): the three badges, each a link to
 * /business#certifications (72px on phones, 80px from 768px, 96px from 1024px; always above the 44px
 * tap target), then a "See our certifications →" text link to the same place. A labelled group, not
 * a list: the 72-hour section holds no list markup (e2e/about-chill.spec.ts).
 */
export async function CertificationBadges({ className }: { className?: string }) {
  const t = await getTranslations("certifications");
  const lang = await getFallbackLang();
  const k = (key: string) => lang(`certifications.${key}`);

  return (
    <div role="group" aria-label={t("title")} lang={k("title")} data-cert-row className={className}>
      <div className="flex flex-wrap items-center gap-5 md:gap-6 lg:gap-8">
        {getCertifications().map(({ id, image }) => (
          <Link
            key={id}
            href="/business#certifications"
            data-cert={id}
            className="block size-[4.5rem] rounded-full transition-transform duration-200 ease-out motion-safe:hover:scale-[1.06] md:size-20 lg:size-24"
          >
            <Image
              src={image.src}
              width={96}
              height={96}
              sizes="(min-width: 1024px) 96px, (min-width: 768px) 80px, 72px"
              alt={t(`items.${id}.alt`)}
              lang={k(`items.${id}.alt`)}
              className="size-full"
            />
          </Link>
        ))}
      </div>
      <Link
        href="/business#certifications"
        data-cert-link
        lang={k("seeAll")}
        className="body-sm mt-3 inline-flex min-h-11 items-center gap-1.5 font-medium text-link underline underline-offset-4"
      >
        {t("seeAll")}
        <span aria-hidden>→</span>
      </Link>
    </div>
  );
}
