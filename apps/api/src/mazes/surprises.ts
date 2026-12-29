import type { MazeSurprise } from '@prisma/client';

/** HP a blessing takes from the next enemy before the battle starts. */
export const BLESSING_DAMAGE = 20;

export const BOX_COUNT = 3;

/** Short, safe on the spot, and with enough choice for children who cannot jump. */
export const ACTION_TASKS = [
  '學史萊姆跳 5 下',
  '單腳站好，數到 10',
  '用雙手比出一條龍',
  '學騎士敬禮 3 次',
  '踮起腳尖，原地走 10 步',
  '擺出最帥氣的勇者姿勢',
  '閉上眼睛，深呼吸 3 次',
  '和工作人員擊掌 5 下',
];

const pick = (count: number) => Math.floor(Math.random() * count);

/** Draws from the options, first from those not played on this run yet. */
export function drawSurprise(options: MazeSurprise[], played: (MazeSurprise | null)[]) {
  const fresh = options.filter((option) => !played.includes(option));
  const pool = fresh.length > 0 ? fresh : options;
  const surprise = pool[pick(pool.length)];
  return { surprise, draw: pick(surprise === 'BOXES' ? BOX_COUNT : ACTION_TASKS.length) };
}

/** Another task than this one. */
export const nextTask = (task: number) =>
  (task + 1 + pick(ACTION_TASKS.length - 1)) % ACTION_TASKS.length;
