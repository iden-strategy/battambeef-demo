// The only way components read content. Later phases swap these bodies for Supabase queries,
// so keep them async-compatible in spirit: components should not reach into the arrays directly.

import type { CowPartId } from "@/lib/data/cow-map";
import { COW_PARTS, COW_SILHOUETTE, CUT_MAP_IMAGE } from "@/lib/data/cow-map";
import { COOKING_METHODS, CUT_TIERS, CUTS, type Cut } from "@/lib/data/cuts";
import { CUT_PRICING, QUANTITY_TIERS } from "@/lib/data/cut-prices";
import { BUSINESS_POINTS, FEATURED_CUT_IDS, HOME_JOURNEY_STAGE_IDS, STATEMENT_PILLS } from "@/lib/data/home";
import { HERO_PLATE_IMAGE, HERO_SLIDES, HERO_STEAK_IMAGE } from "@/lib/data/hero";
import { ABOUT_IMAGES, STORY_CHAPTERS, VALUES } from "@/lib/data/about";
import { BUSINESS_TYPES, OFFERS, STEPS, WEEKLY_VOLUMES, WHY_POINTS } from "@/lib/data/business";
import { FAQ, FEATURED_RECIPE_IDS, GUIDE_METHODS, QUICK_LINKS, RECIPES, STORAGE_CARDS, type Recipe } from "@/lib/data/knowledge";
import { BRAND_COLORS, type BrandColor } from "@/lib/data/brand";
import { CHILL_HOURS, CHILL_POINTS, JOURNEY_IMAGE_RATIO, JOURNEY_RESULTS, JOURNEY_STAGES } from "@/lib/data/journey";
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
export const getContactCards = () => CONTACT_CARDS;
export const getEnquiryTypes = () => ENQUIRY_TYPES;
export const getOgImage = () => OG_IMAGE;

export const getCuts = () => CUTS;
export const getCutById = (id: string) => CUTS.find((c) => c.id === id);
/** Cuts on this part of the cow (a cut from two parts, like shin, is in both). */
export const getCutsByPart = (part: CowPartId) => CUTS.filter((c) => c.parts.includes(part));
/** Cuts that are not one place on the cow (trimmings, bones): in the grid, not on the map. */
export const getCutsWithoutPart = () => CUTS.filter((c) => c.parts.length === 0);
export const getCutsByMethod = (method: Cut["methods"][number]) => CUTS.filter((c) => c.methods.includes(method));
export const getCookingMethods = () => COOKING_METHODS;
export const getCutTiers = () => CUT_TIERS;
export const getCowMap = () => ({ image: CUT_MAP_IMAGE, silhouette: COW_SILHOUETTE, parts: COW_PARTS });
/** "sample" (TODO-VERIFY, labelled on the page) or "verified". */
export const getCutPricingStatus = () => CUT_PRICING.status;
/** A cut's wholesale prices per kg, one per quantity tier (Our Cuts only: cut cards, cut-map panel, cut dialog). */
export const getCutTierPrices = (id: string) => CUT_PRICING.prices[id];
/** The quantity options (10 kg, 20 kg, above 20 kg), smallest first. */
export const getQuantityTiers = () => QUANTITY_TIERS;
/** The smallest order per cut, in kg (10). */
export const getMinimumOrderKg = () => CUT_PRICING.minimumOrderKg;

export const getBrandColors = () => BRAND_COLORS;
/** One brand colour's hex by key (manifest, theme colour). */
export const getBrandColor = (key: BrandColor["key"]) => BRAND_COLORS.find((c) => c.key === key)!.hex;

export const getJourneyStages = () => JOURNEY_STAGES;
export const getJourneyImageRatio = () => JOURNEY_IMAGE_RATIO;
export const getChillHours = () => CHILL_HOURS;
export const getChillPoints = () => CHILL_POINTS;
export const getJourneyResults = () => JOURNEY_RESULTS;

/** The hero slides, each with its cut (a slide whose cut is missing fails the build). */
export const getHeroSlides = () =>
  HERO_SLIDES.map((slide) => {
    const cut = CUTS.find((c) => c.id === slide.cutId);
    if (!cut) throw new Error(`Hero slide: no cut "${slide.cutId}" in cuts.ts`);
    return { ...slide, cut };
  });
/** The one pixel size every hero steak image has. */
export const getHeroSteakImageSize = () => HERO_STEAK_IMAGE;
/** The plate under the hero steak (the same for every slide). */
export const getHeroPlateImage = () => HERO_PLATE_IMAGE;
export const getStatementPills = () => STATEMENT_PILLS;
export const getFeaturedCuts = () => FEATURED_CUT_IDS.map((id) => CUTS.find((c) => c.id === id)).filter((c): c is Cut => !!c);
export const getHomeJourneyStages = () => JOURNEY_STAGES.filter((s) => HOME_JOURNEY_STAGE_IDS.includes(s.id));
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
export type { PriceStatus, PerKgPrice, QuantityTier, QuantityTierId } from "@/lib/data/cut-prices";
export type { CowPartId, CowPartGeometry } from "@/lib/data/cow-map";
export type { BrandColor } from "@/lib/data/brand";
export type { JourneyStage, JourneyStageId, ChillPointId, JourneyResultId } from "@/lib/data/journey";
export type { BusinessPointId } from "@/lib/data/home";
export type { HeroSlide, HeroSteakCutId, HeroImageStatus } from "@/lib/data/hero";
export type { AboutIcon, ValueId, StoryChapterId } from "@/lib/data/about";
export type { BusinessIcon, OfferId, StepId, WhyId, BusinessType, WeeklyVolume, WeeklyVolumeId } from "@/lib/data/business";
export type { KnowledgeIcon, QuickLinkId, StorageId, Recipe, RecipeId, FaqId } from "@/lib/data/knowledge";
