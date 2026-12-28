import type { SkillCardHint } from './progression.js';
import type { Item } from './shop.js';

/** A skill only chests hold, cast with two cards of the same element. */
export interface SecretSkill {
  id: string;
  name: string;
  cards: SkillCardHint[];
}

/** Answer to opening a chest, and what `chest.opened` carries. */
export interface OpenedChest {
  chestId: string;
  playerId: string;
  playerName: string;
  content:
    | { type: 'SKILL'; skill: SecretSkill }
    | { type: 'ITEM'; item: Item }
    | { type: 'GOLD'; gold: number };
}

export interface ChestSettings {
  dropPercent: number;
  maxDryWins: number;
  skillPercent: number;
  itemPercent: number;
  gold: number;
}
