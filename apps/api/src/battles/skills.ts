import type { ActionCardType } from '@prisma/client';

/** Time allowed between the first element card and the combining card. */
export const COMBO_WINDOW_MS = 6_000;
/** The same physical card is ignored if re-scanned within this window. */
export const CARD_COOLDOWN_MS = 2_000;
/** HP restored by healing skills, capped at maxHp. */
export const HEAL_AMOUNT = 30;

export type ElementCardType = Exclude<ActionCardType, 'STRIKE'>;

/** Skills only found in chests, cast with two cards of the same element. */
export const SECRET_SKILL_IDS = ['flame-burst', 'water-shield', 'gale-step'] as const;

export type SecretSkillId = (typeof SECRET_SKILL_IDS)[number];

export type SkillId =
  | 'strike'
  | 'element-bolt'
  | 'element-slash'
  | 'fire-tornado'
  | 'steam-burst'
  | 'healing-rain'
  | SecretSkillId;

export interface SkillDefinition {
  id: SkillId;
  name: string;
  /** Multiplier applied to base damage; 0 means the skill deals no damage. */
  damageMultiplier: number;
  heal: number;
  /** Share of the boss's counter-attack that still hits; 0 means none. */
  counterRate: number;
}

export const SKILLS: Record<SkillId, SkillDefinition> = {
  strike: { id: 'strike', name: '普通攻擊', damageMultiplier: 1, heal: 0, counterRate: 1 },
  'element-bolt': { id: 'element-bolt', name: '元素彈', damageMultiplier: 1, heal: 0, counterRate: 1 },
  'element-slash': { id: 'element-slash', name: '元素斬', damageMultiplier: 1.5, heal: 0, counterRate: 1 },
  'fire-tornado': { id: 'fire-tornado', name: '火焰龍捲', damageMultiplier: 2, heal: 0, counterRate: 1 },
  'steam-burst': { id: 'steam-burst', name: '蒸氣爆發', damageMultiplier: 1.5, heal: 0, counterRate: 0 },
  'healing-rain': { id: 'healing-rain', name: '治癒之雨', damageMultiplier: 0, heal: HEAL_AMOUNT, counterRate: 1 },
  'flame-burst': { id: 'flame-burst', name: '烈焰爆', damageMultiplier: 1.75, heal: 0, counterRate: 1 },
  'water-shield': { id: 'water-shield', name: '水之盾', damageMultiplier: 1, heal: 0, counterRate: 0.5 },
  'gale-step': { id: 'gale-step', name: '疾風步', damageMultiplier: 1, heal: 0, counterRate: 0 },
};

const ELEMENT_COMBOS: Record<string, SkillId> = {
  'FIRE+WIND': 'fire-tornado',
  'FIRE+WATER': 'steam-burst',
  'WATER+WIND': 'healing-rain',
};

const SECRET_ELEMENTS: Record<SecretSkillId, ElementCardType> = {
  'flame-burst': 'FIRE',
  'water-shield': 'WATER',
  'gale-step': 'WIND',
};

export interface SecretSkillSummary {
  id: SecretSkillId;
  name: string;
  cards: ElementCardType[];
}

export function secretSkillSummary(id: SecretSkillId): SecretSkillSummary {
  const element = SECRET_ELEMENTS[id];
  return { id, name: SKILLS[id].name, cards: [element, element] };
}

export type CardOutcome =
  | { kind: 'charge' }
  | { kind: 'cast'; skill: SkillDefinition }
  | { kind: 'fizzle' };

/**
 * Combines a newly scanned card with the pending element card (if any).
 * The cast slot holds at most one element card while a combo is open.
 * A pair of the same element fizzles unless its secret skill was learned.
 */
export function resolveCard(
  pending: ElementCardType | null,
  card: ActionCardType,
  learnedSecrets: SecretSkillId[] = [],
): CardOutcome {
  if (!pending) {
    return card === 'STRIKE' ? { kind: 'cast', skill: SKILLS.strike } : { kind: 'charge' };
  }
  if (card === 'STRIKE') {
    return { kind: 'cast', skill: SKILLS['element-slash'] };
  }
  if (card === pending) {
    const secret = learnedSecrets.find((id) => SECRET_ELEMENTS[id] === card);
    return secret ? { kind: 'cast', skill: SKILLS[secret] } : { kind: 'fizzle' };
  }
  const key = [pending, card].sort().join('+');
  return { kind: 'cast', skill: SKILLS[ELEMENT_COMBOS[key]] };
}
