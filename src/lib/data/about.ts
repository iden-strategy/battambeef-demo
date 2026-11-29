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
 * Hero band: the wide rice-field photo (a white cow in a field; formerly the Home hero photo).
 * story: null until a real photo exists (a placeholder panel with the brand name stands in).
 */
export const ABOUT_IMAGES: { hero: { src: string; width: number; height: number }; story: string | null } = {
  hero: { src: "/images/hero/hero-wide.webp", width: 2912, height: 1638 },
  story: null,
};
