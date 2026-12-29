import type { MazeSurprise } from '@prisma/client';

/** HP a blessing takes from the next enemy before the battle starts. */
export const BLESSING_DAMAGE = 20;

/** Boxes, hands and elements all come in threes. */
export const CHOICE_COUNT = 3;

/** Element cards by their number as a choice */
export const ELEMENTS = ['FIRE', 'WATER', 'WIND'];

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

/** For young children: one element is clearly right. `answer` is its place in ELEMENTS. */
export const RIDDLES = [
  { question: '橋著火了，要用什麼滅火？', answer: 1 },
  { question: '小花口渴了，要給它什麼？', answer: 1 },
  { question: '小魚想回家，牠的家在哪裡？', answer: 1 },
  { question: '山洞好黑，要用什麼照亮？', answer: 0 },
  { question: '想烤棉花糖，要用什麼？', answer: 0 },
  { question: '雪怪最怕熱，要用什麼打敗牠？', answer: 0 },
  { question: '帆船停在海上不動，需要什麼？', answer: 2 },
  { question: '蒲公英的種子想飛去旅行，需要什麼？', answer: 2 },
  { question: '眼前都是霧，要用什麼吹散？', answer: 2 },
];

const DRAWS: Record<MazeSurprise, number> = {
  BOXES: CHOICE_COUNT,
  ACTION: ACTION_TASKS.length,
  RPS: CHOICE_COUNT,
  RIDDLE: RIDDLES.length,
};

const pick = (count: number) => Math.floor(Math.random() * count);

/** Draws from the options, first from those not played on this run yet. */
export function drawSurprise(options: MazeSurprise[], played: (MazeSurprise | null)[]) {
  const fresh = options.filter((option) => !played.includes(option));
  const pool = fresh.length > 0 ? fresh : options;
  const surprise = pool[pick(pool.length)];
  return { surprise, draw: pick(DRAWS[surprise]) };
}

/** Another task than this one. */
export const nextTask = (task: number) =>
  (task + 1 + pick(ACTION_TASKS.length - 1)) % ACTION_TASKS.length;

/** The slime's next hand after a tie. */
export const nextHand = () => pick(CHOICE_COUNT);

/**
 * How a choice turns out: 'again' for a tie or the first wrong answer to a
 * riddle. Hands are scissors, rock and paper, so each beats the one before it.
 */
export function judge(
  surprise: MazeSurprise,
  draw: number,
  choice: number,
  earlierTries: number,
): 'won' | 'lost' | 'again' {
  switch (surprise) {
    case 'ACTION':
      return 'won';
    case 'BOXES':
      return choice === draw ? 'won' : 'lost';
    case 'RPS':
      if (choice === draw) return 'again';
      return choice === (draw + 1) % CHOICE_COUNT ? 'won' : 'lost';
    case 'RIDDLE':
      if (choice === RIDDLES[draw].answer) return 'won';
      return earlierTries === 0 ? 'again' : 'lost';
  }
}
