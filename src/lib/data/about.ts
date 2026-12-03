// About page: order, icons and images. All wording lives in messages (about.*).
// CLAUDE.md section 12: only verified facts (Cambodian origin, 72-hour chilling, a trusted
// slaughterhouse partner, never named). The landscape photo is an AI-generated illustration.

/** Icon names, mapped to lucide icons in the component (data stays free of React). */
export type AboutIcon = "shield-check" | "chef-hat" | "sparkles";

export type ValueId = "trustworthy" | "culinaryExcellence" | "modernProgressive";

export const VALUES: { id: ValueId; icon: AboutIcon }[] = [
  { id: "trustworthy", icon: "shield-check" },
  { id: "culinaryExcellence", icon: "chef-hat" },
  { id: "modernProgressive", icon: "sparkles" },
];

/** "Our story": four short chapters, in this order (about.story.chapters.*). */
export type StoryChapterId = "belief" | "time" | "cut" | "plate";
export const STORY_CHAPTERS: StoryChapterId[] = ["belief", "time", "cut", "plate"];

/**
 * Hero band: the engraved steer (pale line drawing with a transparent background, shown whole on
 * the dark band; no live-animal photo, boss rule G6). Same file as the cut map.
 * story: null until a real photo exists (a placeholder panel with the brand name stands in).
 */
export const ABOUT_IMAGES: { hero: { src: string; width: number; height: number }; story: string | null } = {
  hero: { src: "/images/cut-map/steer-engraving-2000.webp", width: 2000, height: 1332 },
  story: null,
};

/** Verified: hours of chilling after slaughter (the About 72-hour dial, the For Business count). */
export const CHILL_HOURS = 72;

/** "Why chilling matters" under the 72-hour dial (about.chill.points.*): general beef knowledge, not claims about our process. */
export type ChillPointId = "foodSafety" | "tenderness" | "ourBeef";
export const CHILL_POINTS: ChillPointId[] = ["foodSafety", "tenderness", "ourBeef"];
