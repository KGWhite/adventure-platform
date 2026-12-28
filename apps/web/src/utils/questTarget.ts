import type { Quest } from '../types/quest.js';

/** What finishes the quest, as shown to adventurers and staff. */
export function questTarget(quest: Quest): string {
  if (quest.objectiveType === 'staff_confirm') return '完成後到公會櫃檯確認';
  return `擊敗 ${quest.targetId === 'boss-01' ? '黑騎士' : quest.targetId} × ${quest.targetCount}`;
}
