import Image from "next/image";
import type { Cut } from "@/lib/data/cuts";

type CutImageProps = {
  cut: Cut;
  alt: string;
  sizes: string;
  /** A small square thumbnail: the neutral tile then uses small text and padding. */
  thumb?: boolean;
};

/**
 * A cut photo, or a neutral tile with the cut's code until a photo exists.
 * Fills its parent, which sets the size and aspect ratio.
 */
export function CutImage({ cut, alt, sizes, thumb = false }: CutImageProps) {
  if (cut.image) {
    return <Image src={cut.image} alt={alt} fill sizes={sizes} className="object-cover" />;
  }
  if (thumb) {
    return (
      <div className="absolute inset-0 flex items-end bg-[var(--charcoal-deep)] p-1.5" aria-hidden>
        <span aria-hidden className="tabular font-display text-xs font-extrabold text-brand-steel">
          {cut.code}
        </span>
      </div>
    );
  }
  return (
    <div className="absolute inset-0 flex flex-col justify-between bg-[var(--charcoal-deep)] p-4" aria-hidden>
      {/* Large text: steel at 50% on the deep charcoal tile is 3.2:1, above the 3:1 large-text minimum. */}
      <span aria-hidden className="tabular font-display text-4xl font-extrabold tracking-tight text-brand-steel/50 md:text-5xl">
        {cut.code}
      </span>
    </div>
  );
}
