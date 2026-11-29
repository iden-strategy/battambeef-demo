"use client";

import { useCallback, useSyncExternalStore } from "react";
import type { QuantityTierId } from "@/lib/data/cut-prices";

// The quantity a visitor chose for each cut (10 kg, 20 kg, above 20 kg), shared by the cut's card
// and its detail dialog: choosing 20 kg on a card shows 20 kg in the dialog too. In memory only
// (no storage of any kind); a full page load starts again from the default.

const chosen = new Map<string, QuantityTierId>();
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/**
 * The chosen tier for a cut, and a setter. `defaultId` (the first tier, 10 kg) is what the server
 * renders and what every cut starts with, so the first client render matches the server HTML.
 */
export function useTierChoice(cutId: string, defaultId: QuantityTierId): [QuantityTierId, (id: QuantityTierId) => void] {
  const value = useSyncExternalStore(
    subscribe,
    () => chosen.get(cutId) ?? defaultId,
    () => defaultId,
  );
  const set = useCallback(
    (id: QuantityTierId) => {
      chosen.set(cutId, id);
      for (const listener of listeners) listener();
    },
    [cutId],
  );
  return [value, set];
}
