// The cut map panel and the cuts grid live in separate sections of the page. They talk through
// window events, so neither needs to know about the other.

import type { CowPartId } from "@/lib/data/cow-map";

export const FILTER_PART_EVENT = "bb:filter-part";
export const OPEN_CUT_EVENT = "bb:open-cut";

/** Ask the cuts grid (if the page has one) to show only this part and scroll to it. */
export function requestPartFilter(part: CowPartId) {
  window.dispatchEvent(new CustomEvent<CowPartId>(FILTER_PART_EVENT, { detail: part }));
}

/**
 * Ask the cuts grid (if the page has one) to open this cut's detail dialog. Focus goes back to
 * `opener` (the panel row) when the dialog closes.
 */
export function requestOpenCut(cutId: string, opener: HTMLElement) {
  window.dispatchEvent(new CustomEvent<{ cutId: string; opener: HTMLElement }>(OPEN_CUT_EVENT, { detail: { cutId, opener } }));
}
