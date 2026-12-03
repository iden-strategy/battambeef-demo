// Site structure and contact details.
// Contact details are PLACEHOLDERS until the team provides real ones (CLAUDE.md section 12).
// Provided so far: the Telegram account (owner's change list, H21 / O2).

/** Main menu. Home is reached through the logo. "contact" is labelled "Order Inquiry". */
export type NavKey = "about" | "forBusiness" | "contact";

/** For Business sub-navigation, shown at the top of its three pages. */
export type BusinessNavKey = "overview" | "cuts" | "knowledge";

export type BusinessNavItem = { key: BusinessNavKey; href: string };

export const BUSINESS_NAV: BusinessNavItem[] = [
  { key: "overview", href: "/business" },
  { key: "cuts", href: "/business/cuts" },
  { key: "knowledge", href: "/business/knowledge" },
];

/** `children`: sub-pages, shown as a dropdown (desktop) or an indented list (mobile menu). */
export type NavItem = { key: NavKey; href: string; children?: BusinessNavItem[] };

export const NAV_ITEMS: NavItem[] = [
  { key: "about", href: "/about" },
  { key: "forBusiness", href: "/business", children: BUSINESS_NAV },
  { key: "contact", href: "/contact" },
];

export type ContactDetail = {
  key: "phone" | "email" | "telegram" | "address";
  /** null = not provided yet; render the placeholder label instead. */
  value: string | null;
};

export const CONTACT_DETAILS: ContactDetail[] = [
  // Owner-provided (Round C, 1d). The email is a personal inbox: replace with a role address
  // when the domain exists.
  { key: "phone", value: "+855 93 753 839" },
  { key: "email", value: "socheata@idenstrategy.com" },
  // The one source of the Telegram account: the footer, the Order Inquiry page and the phone
  // bottom bar all link to it through telegramLink().
  { key: "telegram", value: "@Sao_Socheata_Official" },
  { key: "address", value: null },
];

/** `tel:` link for the phone contact detail (digits only), or null while there is none. */
export function phoneLink(): string | null {
  const phone = CONTACT_DETAILS.find((c) => c.key === "phone")?.value;
  const digits = phone?.replace(/[^\d+]/g, "");
  return digits ? `tel:${digits}` : null;
}

/** `mailto:` link for the email contact detail, or null while there is none. */
export function emailLink(): string | null {
  const email = CONTACT_DETAILS.find((c) => c.key === "email")?.value?.trim();
  return email ? `mailto:${email}` : null;
}

/** The sister company (owner-provided, Round C 1d). Name and address are Latin on Khmer pages too. */
export const COMPANY = { name: "Kdompi Trading LLC", address: "30 Lyon St, Pawtucket, RI 02860, USA" };

/** https://t.me/<handle> from the Telegram contact detail, or null while there is none. */
export function telegramLink(): string | null {
  const handle = CONTACT_DETAILS.find((c) => c.key === "telegram")?.value?.replace(/^@/, "").trim();
  return handle ? `https://t.me/${encodeURIComponent(handle)}` : null;
}

export type SocialLink = {
  id: "facebook" | "instagram" | "tiktok" | "telegram";
  name: string;
  /** null = account not provided yet; rendered as a non-link "coming soon". */
  href: string | null;
};

export const SOCIAL_LINKS: SocialLink[] = [
  { id: "facebook", name: "Facebook", href: null },
  { id: "instagram", name: "Instagram", href: null },
  { id: "tiktok", name: "TikTok", href: null },
  { id: "telegram", name: "Telegram", href: telegramLink() },
];

export const COPYRIGHT_YEAR = 2026;

/**
 * Status of the Khmer translation. While "draft", Khmer pages show a small notice in the footer.
 * Set to "reviewed" once the team has checked the Khmer copy (the notice then disappears).
 */
export type KhmerTranslationStatus = "draft" | "reviewed";
export const KHMER_TRANSLATION_STATUS: KhmerTranslationStatus = "draft";

/** Link preview image (Open Graph): the Best Beef logo beside the hero's ribeye illustration. */
export const OG_IMAGE = { src: "/images/og/og-best-beef.jpg", width: 1200, height: 630 };

/** Contact page cards. Each lists which CONTACT_DETAILS it shows (placeholders until provided). */
export type ContactCardId = "orders" | "partnerships" | "location";
export type ContactIcon = "shopping-bag" | "handshake" | "map-pin";

export const CONTACT_CARDS: { id: ContactCardId; icon: ContactIcon; details: ContactDetail["key"][] }[] = [
  { id: "orders", icon: "shopping-bag", details: ["phone", "telegram"] },
  { id: "partnerships", icon: "handshake", details: ["email", "phone"] },
  { id: "location", icon: "map-pin", details: ["address"] },
];

/** Contact form enquiry types. A valid "Request a quote" link preselects "order". */
export const ENQUIRY_TYPES = ["order", "partnership", "general"] as const;
export type EnquiryType = (typeof ENQUIRY_TYPES)[number];

export type QuickActions = {
  /** Telegram when a handle exists in CONTACT_DETAILS, otherwise the Contact page. */
  contact: { kind: "telegram"; href: string } | { kind: "page"; href: string };
  quote: string;
};

/** Quick actions (mobile bottom bar). The Telegram handle has one source: CONTACT_DETAILS. */
export function buildQuickActions(): QuickActions {
  const telegram = telegramLink();
  return {
    contact: telegram ? { kind: "telegram", href: telegram } : { kind: "page", href: "/contact" },
    quote: "/business#enquiry", // straight to the business inquiry form
  };
}
