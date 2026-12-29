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
  RPS: '史萊姆猜拳',
  RIDDLE: '元素謎題',
};

/** What a child can choose, in the order the server counts them. */
export const CHOICES: Record<Exclude<MazeSurprise, 'ACTION'>, { icon: string; label: string }[]> = {
  BOXES: [
    { icon: '🎁', label: '左邊' },
    { icon: '🎁', label: '中間' },
    { icon: '🎁', label: '右邊' },
  ],
  RPS: [
    { icon: '✌️', label: '剪刀' },
    { icon: '✊', label: '石頭' },
    { icon: '🖐️', label: '布' },
  ],
  RIDDLE: [
    { icon: '🔥', label: '火' },
    { icon: '💧', label: '水' },
    { icon: '🌪️', label: '風' },
  ],
};

/** What the child is asked to do. */
export function surprisePrompt({ surprise, task }: DrawnSurprise): string {
  if (surprise === 'BOXES') return '選一個箱子！';
  if (surprise === 'RPS') return '剪刀、石頭、布！';
  return task ?? '';
}

/** Why the child may choose again, or null on the first try. */
export function tryAgainText({ surprise, tries }: DrawnSurprise): string | null {
  if (surprise === 'ACTION' || tries.length === 0) return null;
  const { label } = CHOICES[surprise][tries[tries.length - 1]];
  return surprise === 'RPS' ? `平手！史萊姆也出${label}，再猜一次！` : `不是${label}，再想一次！`;
}

/** How a game ended, or null for surprises without an answer and skipped ones. */
export function surpriseOutcome({ surprise, result }: DrawnSurprise): string | null {
  if (!result || result.answer === null || surprise === 'ACTION') return null;
  const { label } = CHOICES[surprise][result.answer];
  if (surprise === 'RPS') return `史萊姆出${label}，${result.blessed ? '你贏了' : '史萊姆贏了'}！`;
  return result.blessed ? `答對了，就是${label}！` : `答案是${label}。`;
}

export const BLESSING_TEXT = '勇者祝福：下一個敵人少 20 HP';

export const surpriseGoldText = ({ gold }: NonNullable<DrawnSurprise['result']>) =>
  gold > 0 ? `得到 ${gold} 金幣！` : '完成了！這次沒有金幣。';
