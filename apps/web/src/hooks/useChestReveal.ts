import { useEffect, useState } from 'react';
import type { OpenedChest } from '../types/chest.js';
import { sfx } from '../utils/audioEffects.js';

export const CHEST_REVEAL_MS = 1500;

/** The chest stays closed for a moment, then shows what is inside. */
export function useChestReveal(chest: OpenedChest | null): boolean {
  const [revealedId, setRevealedId] = useState<string | null>(null);

  useEffect(() => {
    if (!chest) return;
    sfx.playScan();
    const timer = setTimeout(() => {
      setRevealedId(chest.chestId);
      sfx.playVictory();
    }, CHEST_REVEAL_MS);
    return () => clearTimeout(timer);
  }, [chest]);

  return chest !== null && revealedId === chest.chestId;
}
