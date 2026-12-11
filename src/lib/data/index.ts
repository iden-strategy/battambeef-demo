// The only way components read content. Later phases swap these bodies for Supabase queries,
// so keep them async-compatible in spirit: components should not reach into the arrays directly.

import type { CowEmptyRegion, CowPartGeometry, CowPartId } from "@/lib/data/cow-map";
import type { CutPrice } from "@/lib/data/cut-prices";
import { COW_PARTS, COW_SILHOUETTE, CUT_MAP_IMAGE } from "@/lib/data/cow-map";
import { CUTS, type Cut } from "@/lib/data/cuts";
import { CUT_PRICING, QUANTITY_TIERS } from "@/lib/data/cut-prices";
import { BUSINESS_POINTS, FEATURED_CUT_IDS, STATEMENT_PILLS } from "@/lib/data/home";
import { HERO_SLIDES, HERO_STEAK_IMAGE } from "@/lib/data/hero";
import { ABOUT_IMAGES, CHILL_HOURS, STORY_CHAPTERS, VALUES } from "@/lib/data/about";
import { ORDER_STEPS } from "@/lib/data/how-to-order";
import { CERTIFICATIONS } from "@/lib/data/certifications";
import { BUSINESS_TYPES, OFFERS, STEPS, WEEKLY_VOLUMES, WHY_POINTS } from "@/lib/data/business";
import { FAQ, FEATURED_RECIPE_IDS, GUIDE_METHODS, QUICK_LINKS, RECIPES, STORAGE_CARDS, type Recipe } from "@/lib/data/knowledge";
import { BRAND_COLORS, type BrandColor } from "@/lib/data/brand";
import {
  buildQuickActions,
  BUSINESS_NAV,
  CONTACT_CARDS,
  CONTACT_DETAILS,
  COPYRIGHT_YEAR,
  ENQUIRY_TYPES,
  KHMER_TRANSLATION_STATUS,
  NAV_ITEMS,
  OG_IMAGE,
  COMPANY,
  emailLink,
  phoneLink,
  SOCIAL_LINKS,
  telegramLink,
} from "@/lib/data/site";

export const getNavItems = () => NAV_ITEMS;
export const getBusinessNav = () => BUSINESS_NAV;
export const getCopyrightYear = () => COPYRIGHT_YEAR;
export const getKhmerTranslationStatus = () => KHMER_TRANSLATION_STATUS;
export const getContactDetails = () => CONTACT_DETAILS;
export const getSocialLinks = () => SOCIAL_LINKS;
export const getQuickActions = () => buildQuickActions();
/** The Telegram chat link (https://t.me/…), or null while no account is set. */
export const getTelegramLink = () => telegramLink();
/** The Telegram chat link for the order forms, which open Telegram on submit: a missing account fails the build. */
export const requireTelegramLink = (): string => {
  const link = telegramLink();
  if (!link) throw new Error("The order forms open Telegram: set the Telegram account in CONTACT_DETAILS (site.ts).");
  return link;
};
/** `tel:` and `mailto:` links for the footer's Contact block (null while not provided). */
export const getPhoneLink = () => phoneLink();
export const getEmailLink = () => emailLink();
/** The sister company named in the footer. */
export const getCompany = () => COMPANY;
export const getContactCards = () => CONTACT_CARDS;
export const getEnquiryTypes = () => ENQUIRY_TYPES;
export const getOgImage = () => OG_IMAGE;

export const getCuts = () => CUTS;
export const getCutById = (id: string) => CUTS.find((c) => c.id === id);
/** Cuts on this part of the cow (a cut from two parts would be in both). */
export const getCutsByPart = (part: CowPartId) => CUTS.filter((c) => c.parts.includes(part));
/** Cuts that are not one place on the cow (mince): in the grid, not on the map. */
export const getCutsWithoutPart = () => CUTS.filter((c) => c.parts.length === 0);
export const getCutsByMethod = (method: Cut["methods"][number]) => CUTS.filter((c) => c.methods.includes(method));
const hasCuts = (part: CowPartId) => CUTS.some((c) => c.parts.includes(part));
/**
 * The cut map. `parts`: the parts with at least one cut, numbered 1..n in map order: the only ones
 * with a badge, a chip, a hash (#rib, which also filters Our Cuts) and a form option. `emptyRegions`: parts
 * without cuts (today: fore shank), drawn on the steer but not selectable.
 */
export const getCowMap = () => ({
  image: CUT_MAP_IMAGE,
  silhouette: COW_SILHOUETTE,
  parts: COW_PARTS.filter((p) => hasCuts(p.id)).map((p, i): CowPartGeometry => ({ ...p, number: i + 1 })),
  emptyRegions: COW_PARTS.filter((p) => !hasCuts(p.id)).map((p): CowEmptyRegion => ({ id: p.id, polygon: p.polygon })),
});
/** A cut's wholesale and retail price per kg (Our Cuts: cut cards, cut dialog; the cut-map panel on Home and Our Cuts). */
export const getCutPrice = (id: string): CutPrice | undefined => CUT_PRICING.prices[id];
/** The Order Inquiry form's quantity options (10 kg, 20 kg, above 20 kg), smallest first. Not prices. */
export const getQuantityTiers = () => QUANTITY_TIERS;
/** The smallest order per cut, in kg (10). */
export const getMinimumOrderKg = () => CUT_PRICING.minimumOrderKg;

export const getBrandColors = () => BRAND_COLORS;
/** One brand colour's hex by key (manifest, theme colour). */
export const getBrandColor = (key: BrandColor["key"]) => BRAND_COLORS.find((c) => c.key === key)!.hex;

export const getChillHours = () => CHILL_HOURS;
/** "How to order": the four steps, in order, with their 3:2 photos. */
export const getOrderSteps = () => ORDER_STEPS;
/** Certifications & standards (owner-stated): For Business #certifications and the About badge row only. */
export const getCertifications = () => CERTIFICATIONS;

/** The hero slides, each with its cut (a slide whose cut is missing fails the build). */
export const getHeroSlides = () =>
  HERO_SLIDES.map((slide) => {
    const cut = CUTS.find((c) => c.id === slide.cutId);
    if (!cut) throw new Error(`Hero slide: no cut "${slide.cutId}" in cuts.ts`);
    return { ...slide, cut };
  });
/** The one pixel size every hero steak image has. */
export const getHeroSteakImageSize = () => HERO_STEAK_IMAGE;
export const getStatementPills = () => STATEMENT_PILLS;
export const getFeaturedCuts = () => FEATURED_CUT_IDS.map((id) => CUTS.find((c) => c.id === id)).filter((c): c is Cut => !!c);
export const getBusinessPoints = () => BUSINESS_POINTS.map((p) => p.id);

export const getAboutValues = () => VALUES;
export const getAboutStoryChapters = () => STORY_CHAPTERS;
export const getAboutImages = () => ABOUT_IMAGES;

export const getBusinessOffers = () => OFFERS;
export const getBusinessSteps = () => STEPS.map((s) => s.id);
export const getWhyPoints = () => WHY_POINTS;
export const getBusinessTypes = () => BUSINESS_TYPES;
export const getWeeklyVolumes = () => WEEKLY_VOLUMES;

export const getQuickLinks = () => QUICK_LINKS;
export const getGuideMethods = () => GUIDE_METHODS;
export const getStorageCards = () => STORAGE_CARDS;
export const getRecipes = () => RECIPES;
export const getFeaturedRecipes = () => FEATURED_RECIPE_IDS.map((id) => RECIPES.find((r) => r.id === id)).filter((r): r is Recipe => !!r);
export const getFaq = () => FAQ;

export type { NavItem, NavKey, BusinessNavItem, BusinessNavKey, ContactDetail, SocialLink, QuickActions, ContactCardId, ContactIcon, EnquiryType } from "@/lib/data/site";
export type { Cut, CookingMethod, CutTier } from "@/lib/data/cuts";
export type { CutPrice, PerKgPrice, QuantityTier, QuantityTierId } from "@/lib/data/cut-prices";
export type { CowPartId, CowPartGeometry, CowEmptyRegion } from "@/lib/data/cow-map";
export type { BrandColor } from "@/lib/data/brand";
export type { OrderStep, OrderStepId } from "@/lib/data/how-to-order";
export type { BusinessPointId } from "@/lib/data/home";
export type { HeroSlide, HeroSteakCutId, HeroImageStatus } from "@/lib/data/hero";
export type { AboutIcon, ValueId, StoryChapterId } from "@/lib/data/about";
export type { BusinessIcon, OfferId, StepId, WhyId, BusinessType, WeeklyVolume, WeeklyVolumeId } from "@/lib/data/business";
export type { KnowledgeIcon, QuickLinkId, StorageId, Recipe, RecipeId, FaqId } from "@/lib/data/knowledge";
