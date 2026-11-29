import { Inter, Montserrat } from "next/font/google";

// next/font downloads these at build time and serves them from our own domain.
//
// Layout shift when fonts arrive late:
// - Montserrat (the brand's display font): `swap`, so the brand font shows on the very first
//   visit. To keep the swap from moving text, it is paired with a hand-tuned fallback family
//   ("Montserrat Tuned", defined in globals.css with one face per weight band: size-adjust and
//   ascent/descent overrides measured against Montserrat). next/font's own fallback is only
//   tuned for the regular weight, so it is switched off here.
// - Inter: `optional`. If the font is not ready within about 100 ms, that page view keeps the
//   fallback and never swaps (no shift, no invisible text); the font is cached for the next page.
// - Noto Sans Khmer is self-hosted, not loaded through next/font: see the @font-face rules in
//   globals.css, the files in public/fonts/ and the Khmer-only preload in app/[locale]/layout.tsx.
//   next/font would preload it on every page (its preloads follow the layout's module graph).
export const montserrat = Montserrat({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-montserrat",
  adjustFontFallback: false,
  fallback: ["Montserrat Tuned"],
});

export const inter = Inter({
  subsets: ["latin"],
  display: "optional",
  variable: "--font-inter",
});


export const fontVariables = `${montserrat.variable} ${inter.variable}`;
