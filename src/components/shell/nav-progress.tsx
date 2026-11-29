"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "@/i18n/navigation";

// A thin progress bar for slow client-side navigation. No package: it listens for clicks on
// internal links and uses the page's own pathname (usePathname) to know when the next page is
// shown.
//
// - Appears only if the page has not changed 200 ms after the click, so fast navigation never
//   flashes it.
// - Goes away by itself the moment the pathname changes (the new page is shown). The state keeps
//   the pathname the bar was shown on, so "visible" is derived and needs no cleanup effect.
// - Safety: gives up after 15 s, so a navigation that never finishes cannot leave it stuck.
// - Pure decoration: aria-hidden, pointer-events none (see .nav-progress in globals.css).
//
// Only links the client router handles count: the listener runs in the bubble phase, after Next's
// Link has called preventDefault. Full page loads (language switch, modified clicks, new tabs,
// other sites, hash-only or same-page links) give the browser's own feedback or none is needed.

const SHOW_AFTER_MS = 200;
const GIVE_UP_MS = 15_000;

export function NavProgress() {
  const pathname = usePathname();
  const [shownOn, setShownOn] = useState<string | null>(null);
  // Every arrival resets the bar: without this, a fast return to the page the bar was shown on
  // would find shownOn === pathname again and show a stale bar. (Reset during render, the React
  // way to adjust state when a value changes; no effect needed.)
  const [seenPath, setSeenPath] = useState(pathname);
  if (seenPath !== pathname) {
    setSeenPath(pathname);
    setShownOn(null);
  }
  const showTimer = useRef(0);
  const giveUpTimer = useRef(0);

  // A new page arrived (or the layout unmounted): cancel a bar that has not appeared yet.
  useEffect(() => {
    return () => {
      window.clearTimeout(showTimer.current);
      window.clearTimeout(giveUpTimer.current);
    };
  }, [pathname]);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (!e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      // Real HTML links only (an SVG <a> has no href string and no target behaviour of its own).
      const anchor = e.target instanceof Element ? e.target.closest("a") : null;
      if (!(anchor instanceof HTMLAnchorElement) || anchor.hasAttribute("download") || (anchor.target && anchor.target !== "_self")) return;
      const url = new URL(anchor.href, window.location.href);
      // Another site, or the same page (a hash link, a query change): nothing to wait for.
      if (url.origin !== window.location.origin || url.pathname === window.location.pathname) return;

      window.clearTimeout(showTimer.current);
      window.clearTimeout(giveUpTimer.current);
      showTimer.current = window.setTimeout(() => setShownOn(pathname), SHOW_AFTER_MS);
      giveUpTimer.current = window.setTimeout(() => setShownOn(null), GIVE_UP_MS);
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, [pathname]);

  if (shownOn !== pathname) return null;
  return (
    <div aria-hidden="true" className="nav-progress">
      <div className="nav-progress-bar" />
    </div>
  );
}
