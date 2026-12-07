// The cut map panel and the cuts grid live in separate sections of the page. They talk through
// window events, so neither needs to know about the other. (The part selection itself is shared
// through the URL hash, cut-selection.ts.)

export const OPEN_CUT_EVENT = "bb:open-cut";

/**
 * Ask the cuts grid (if the page has one) to open this cut's detail dialog. Focus goes back to
 * `opener` (the panel row) when the dialog closes.
 */
export function requestOpenCut(cutId: string, opener: HTMLElement) {
  window.dispatchEvent(new CustomEvent<{ cutId: string; opener: HTMLElement }>(OPEN_CUT_EVENT, { detail: { cutId, opener } }));
}
