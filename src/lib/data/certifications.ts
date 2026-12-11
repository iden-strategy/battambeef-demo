// Certifications & standards (Round E): Halal, GMP and HACCP. All wording lives in messages
// (certifications.*); this file holds order and badge images.
//
// CLAUDE.md section 12: owner-stated on 11 Dec 2026; the owner takes responsibility for these
// claims, and the section text is the owner's (minimal grammar fixes). The terms are allowed only
// in the For Business section (#certifications) and the About badge row, nowhere else
// (e2e/certifications.spec.ts checks this). Certificate copies are still to be collected
// (CONTENT-TODO.md).
//
// The badges are logos (not AI images: no "Illustration:" alt prefix), made by
// kit/scripts/convert-certs.mjs from originals kept outside the repo. Every file in
// public/images/certs/ is listed here (the spec checks that none is unused).

export type CertificationId = "gmp" | "haccp" | "halal";

export type Certification = {
  id: CertificationId;
  /** Square WebP with alpha in public/images/certs/, 240 x 240 (2x the largest display size). */
  image: { src: string; width: number; height: number };
};

const image = (id: CertificationId) => ({ src: `/images/certs/${id}.webp`, width: 240, height: 240 });

export const CERTIFICATIONS: Certification[] = [
  { id: "gmp", image: image("gmp") },
  { id: "haccp", image: image("haccp") },
  { id: "halal", image: image("halal") },
];
