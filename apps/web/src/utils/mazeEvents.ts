import type { MazeEvent } from '../types/maze.js';

export const MAZE_EVENTS: Record<MazeEvent, { icon: string; label: string }> = {
  STORY: { icon: '📜', label: '故事' },
  CHEST: { icon: '🎁', label: '小寶箱' },
  ENEMY: { icon: '⚔️', label: '小怪' },
  KING: { icon: '👑', label: '王' },
};
