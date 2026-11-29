import Image from "next/image";
import { cn } from "@/lib/utils";

// The Best Beef logo (public/brand, made from the owner's logo files). Served at 2x as is
// (unoptimized: the files are already the right size), so it stays sharp on high-density screens.
// Decorative: the link around it carries the accessible name ("Best Beef home").
// The logo has no padding of its own: the clear space comes from the layout around it.

/** Steak and wordmark, no tagline (it would be unreadably small in the header). 2x files. */
const HEADER = { width: 202, height: 88 } as const;
/** The full logo with the tagline "THE BEST BEEF ON PLATE". 2x file. */
const FOOTER = { width: 761, height: 352 } as const;

type BrandLogoProps = {
  /**
   * "header": white "Best" over dark surfaces, charcoal "Best" over light ones. Both images are in
   * the page; CSS cross-fades them from the header's data-theme (globals.css, "Header"), the same
   * way and at the same speed as the header's text colour.
   * "footer": the full logo with its tagline, white version (the footer is always dark).
   */
  variant: "header" | "footer";
  /** Height classes, e.g. "h-9 lg:h-11" (the width follows the logo's aspect ratio). */
  className?: string;
};

export function BrandLogo({ variant, className }: BrandLogoProps) {
  if (variant === "footer") {
    return (
      <Image
        src="/brand/best-beef-footer-on-dark.webp"
        alt=""
        aria-hidden
        unoptimized
        width={FOOTER.width}
        height={FOOTER.height}
        className={cn("brand-logo block w-auto", className)}
      />
    );
  }
  return (
    <span aria-hidden className={cn("brand-logo relative inline-block aspect-[202/88]", className)}>
      <Image
        src="/brand/best-beef-header-on-dark.webp"
        alt=""
        unoptimized
        loading="eager"
        width={HEADER.width}
        height={HEADER.height}
        data-logo="on-dark"
        className="brand-logo-img absolute inset-0 size-full"
      />
      <Image
        src="/brand/best-beef-header-on-light.webp"
        alt=""
        unoptimized
        loading="eager"
        width={HEADER.width}
        height={HEADER.height}
        data-logo="on-light"
        className="brand-logo-img absolute inset-0 size-full"
      />
    </span>
  );
}
