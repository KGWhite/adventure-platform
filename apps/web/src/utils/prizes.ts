import type { Prize, PrizeLockedReason } from '../types/prize.js';
import { rankLabel } from './rankLabel.js';

/** Icons an admin can choose from. */
export const PRIZE_ICONS: Record<string, string> = {
  sticker: '⭐',
  candy: '🍬',
  badge: '🏅',
  toy: '🧸',
  book: '📖',
  stationery: '✏️',
  crown: '👑',
  gem: '💎',
};

export const prizeIcon = (iconKey: string | null) => (iconKey && PRIZE_ICONS[iconKey]) || '🎁';

export function prizeLockLabel(reason: PrizeLockedReason, prize: Prize): string {
  switch (reason) {
    case 'LIMIT_REACHED':
      return '已達兌換上限';
    case 'OUT_OF_STOCK':
      return '已換完';
    case 'RANK_REQUIRED':
      return `需要 ${rankLabel(prize.requiredRank?.name ?? '更高階級')}`;
    case 'INSUFFICIENT_GOLD':
      return '金幣不足';
  }
}
