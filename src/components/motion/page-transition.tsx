"use client";

import * as m from "motion/react-m";
import { useEffect, useLayoutEffect, useState, type ReactNode } from "react";
import { DURATION, EASE_OUT_EXPO, reducedTransition } from "@/components/motion/tokens";
import { useMotionMode } from "@/components/motion/use-motion-prefs";

// Module state: false for the very first page load (server render + hydration), true afterwards.
// The first page is never hidden, so the hero and LCP image show immediately.
let hasNavigated = false;

// Set by the latest link click: true when it goes to a #anchor on another page of the site. Next.js
// scrolls to the anchor while the incoming page mounts; if that page started 16px lower and then
// rose, the anchor would end up 16px above its scroll margin (under the header). Such a page fades
// in without the rise. Capture phase on document: runs before the Link's own click handling.
let hashNavigation = false;
if (typeof document !== "undefined") {
  document.addEventListener(
    "click",
    (event) => {
      const link = (event.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!link) return;
      const url = new URL(link.href, location.href);
      hashNavigation = url.origin === location.origin && url.hash.length > 1 && url.pathname !== location.pathname;
    },
    true,
  );
}

/**
 * Fired on window when an incoming page has finished rising in (its wrapper no longer moves).
 * Scroll-linked code measures positions; it re-measures on this event.
 */
export const PAGE_SETTLED_EVENT = "bb:page-settled";
const settled = () => window.dispatchEvent(new Event(PAGE_SETTLED_EVENT));

/**
 * Used in app/[locale]/template.tsx. Incoming-only (CLAUDE.md section 8, item 12): on client-side
 * navigation the new page rises 16px and fades in over 0.5s (desktop and touch); the outgoing
 * page is not animated. A link to a #anchor on another page fades in without the rise, so the
 * anchor lands at its scroll margin, below the header. Reduced motion: a short fade only.
 * No preloader, never blocks content.
 */
export function PageTransition({ children }: { children: ReactNode }) {
  const mode = useMotionMode();
  const [animateIn] = useState(() => hasNavigated);
  // Read once, when this page mounts: a link to an anchor on this page gets the fade only.
  const [rise] = useState(() => !hashNavigation);

  useEffect(() => {
    hasNavigated = true;
    hashNavigation = false;
  }, []);

  // Marks <html> after the first client-side navigation, before the new page paints, so
  // first-load-only CSS (the Home hero's header fade-down) does not replay.
  useLayoutEffect(() => {
    if (animateIn) document.documentElement.classList.add("has-navigated");
  }, [animateIn]);

  if (!animateIn) return <div>{children}</div>;

  const reduced = mode === "reduced";
  const fadeOnly = reduced || !rise;
  return (
    <m.div
      initial={fadeOnly ? { opacity: 0 } : { opacity: 0, y: 16 }}
      animate={fadeOnly ? { opacity: 1 } : { opacity: 1, y: 0 }}
      transition={reduced ? reducedTransition : { duration: DURATION.page, ease: EASE_OUT_EXPO }}
      onAnimationComplete={settled}
    >
      {children}
    </m.div>
  );
}
