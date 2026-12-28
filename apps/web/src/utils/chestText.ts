import type { OpenedChest } from '../types/chest.js';
import { SKILL_CARD_ICONS } from './skillCards.js';

/** What a chest held, in one line for the staff phone. */
export function chestText({ content }: OpenedChest): string {
  switch (content.type) {
    case 'SKILL':
      return `學會秘技「${content.skill.name}」（${content.skill.cards.map((card) => SKILL_CARD_ICONS[card]).join('')}）`;
    case 'ITEM':
      return `得到「${content.item.name}」`;
    case 'GOLD':
      return `得到 ${content.gold} 金幣`;
  }
}
