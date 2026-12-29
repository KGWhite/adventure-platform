import { ACTION_TASKS, CHOICE_COUNT, drawSurprise, judge, nextTask, RIDDLES } from './surprises.js';

describe('surprises', () => {
  const many = <T>(draw: () => T) => Array.from({ length: 300 }, draw);

  it('draws every option, and first those not played yet', () => {
    const drawn = many(() => drawSurprise(['BOXES', 'ACTION'], [null]).surprise);
    expect(new Set(drawn)).toEqual(new Set(['BOXES', 'ACTION']));
    const second = many(() => drawSurprise(['BOXES', 'ACTION'], ['BOXES']).surprise);
    expect(new Set(second)).toEqual(new Set(['ACTION']));
    expect(drawSurprise(['BOXES'], ['BOXES']).surprise).toBe('BOXES');
  });

  it('draws a box, hand, task or riddle that exists', () => {
    const boxes = new Set(many(() => drawSurprise(['BOXES'], []).draw));
    expect([...boxes].sort()).toEqual(Array.from({ length: CHOICE_COUNT }, (_, i) => i));
    const tasks = many(() => drawSurprise(['ACTION'], []).draw);
    expect(tasks.every((task) => task in ACTION_TASKS)).toBe(true);
    const riddles = many(() => drawSurprise(['RIDDLE'], []).draw);
    expect(riddles.every((riddle) => riddle in RIDDLES)).toBe(true);
    const hands = new Set(many(() => drawSurprise(['RPS'], []).draw));
    expect(hands.size).toBe(CHOICE_COUNT);
  });

  it('swaps a task for a different one', () => {
    const last = ACTION_TASKS.length - 1;
    expect(many(() => nextTask(last))).not.toContain(last);
    expect(many(() => nextTask(0)).every((task) => task > 0 && task <= last)).toBe(true);
  });

  it('plays rock paper scissors and repeats a tie', () => {
    const [scissors, rock, paper] = [0, 1, 2];
    const against = (slime: number, hand: number) => judge('RPS', slime, hand, 0);
    expect(against(scissors, rock)).toBe('won');
    expect(against(rock, paper)).toBe('won');
    expect(against(paper, scissors)).toBe('won');
    expect(against(rock, scissors)).toBe('lost');
    expect(against(paper, rock)).toBe('lost');
    expect(against(scissors, paper)).toBe('lost');
    expect(judge('RPS', rock, rock, 5)).toBe('again');
  });

  it('allows one wrong answer to a riddle', () => {
    const { answer } = RIDDLES[0];
    const wrong = (answer + 1) % CHOICE_COUNT;
    expect(judge('RIDDLE', 0, answer, 0)).toBe('won');
    expect(judge('RIDDLE', 0, wrong, 0)).toBe('again');
    expect(judge('RIDDLE', 0, answer, 1)).toBe('won');
    expect(judge('RIDDLE', 0, wrong, 1)).toBe('lost');
  });
});
