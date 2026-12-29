import type { Quest } from '../types/quest.js';

const ENEMIES: Record<string, string> = {
  'boss-01': '黑騎士',
  slime: '史萊姆',
  'dungeon-king': '地城之王',
};

/** What finishes the quest, as shown to adventurers and staff. */
export function questTarget(quest: Quest): string {
  if (quest.objectiveType === 'staff_confirm') return '完成後到公會櫃檯確認';
  const enemy = ENEMIES[quest.targetId ?? ''] ?? quest.targetId;
  return `擊敗 ${enemy} × ${quest.targetCount}`;
}
