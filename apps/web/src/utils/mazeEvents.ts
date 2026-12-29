import type { DrawnSurprise, MazeEvent, MazeSurprise } from '../types/maze.js';

export const MAZE_EVENTS: Record<MazeEvent, { icon: string; label: string }> = {
  STORY: { icon: '📜', label: '故事' },
  CHEST: { icon: '🎁', label: '小寶箱' },
  SURPRISE: { icon: '❓', label: '奇遇' },
  ENEMY: { icon: '⚔️', label: '小怪' },
  KING: { icon: '👑', label: '王' },
};

export const SURPRISES: Record<MazeSurprise, string> = {
  BOXES: '三個箱子',
  ACTION: '勇者動作',
};

export const BLESSING_TEXT = '勇者祝福：下一個敵人少 20 HP';

export const surpriseGoldText = ({ gold }: NonNullable<DrawnSurprise['result']>) =>
  gold > 0 ? `得到 ${gold} 金幣！` : '完成了！這次沒有金幣。';
