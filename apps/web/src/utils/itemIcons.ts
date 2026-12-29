import type { EquipmentSlot } from '../types/shop.js';

/** Icons an admin can choose from, by equipment slot. */
export const ITEM_ICONS: Record<EquipmentSlot, Record<string, string>> = {
  WEAPON: {
    'sword-wood': '🗡️',
    'sword-iron': '⚔️',
    bow: '🏹',
    axe: '🪓',
    hammer: '🔨',
    wand: '🪄',
  },
  ARMOR: {
    'armor-leather': '🦺',
    'armor-chain': '🛡️',
    helmet: '🪖',
    robe: '🥋',
    cloak: '🧥',
    boots: '🥾',
  },
};

const SLOT_ICONS: Record<EquipmentSlot, string> = {
  WEAPON: '⚔️',
  ARMOR: '🛡️',
};

export const SLOT_LABELS: Record<EquipmentSlot, string> = {
  WEAPON: '武器',
  ARMOR: '防具',
};

export function itemIcon(iconKey: string | null, type: EquipmentSlot): string {
  return (iconKey && ITEM_ICONS[type][iconKey]) || SLOT_ICONS[type];
}

/** "攻擊 +3" */
export function itemStatText(item: { attack: number; defense: number }): string {
  return [item.attack && `攻擊 +${item.attack}`, item.defense && `防禦 +${item.defense}`]
    .filter(Boolean)
    .join(' ');
}
