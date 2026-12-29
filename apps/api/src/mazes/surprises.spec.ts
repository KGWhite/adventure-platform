import { ACTION_TASKS, BOX_COUNT, drawSurprise, nextTask } from './surprises.js';

describe('surprises', () => {
  const many = <T>(draw: () => T) => Array.from({ length: 300 }, draw);

  it('draws every option, and first those not played yet', () => {
    const drawn = many(() => drawSurprise(['BOXES', 'ACTION'], [null]).surprise);
    expect(new Set(drawn)).toEqual(new Set(['BOXES', 'ACTION']));
    const second = many(() => drawSurprise(['BOXES', 'ACTION'], ['BOXES']).surprise);
    expect(new Set(second)).toEqual(new Set(['ACTION']));
    expect(drawSurprise(['BOXES'], ['BOXES']).surprise).toBe('BOXES');
  });

  it('draws a box or task that exists', () => {
    const boxes = new Set(many(() => drawSurprise(['BOXES'], []).draw));
    expect([...boxes].sort()).toEqual(Array.from({ length: BOX_COUNT }, (_, i) => i));
    const tasks = many(() => drawSurprise(['ACTION'], []).draw);
    expect(tasks.every((task) => task in ACTION_TASKS)).toBe(true);
  });

  it('swaps a task for a different one', () => {
    const last = ACTION_TASKS.length - 1;
    expect(many(() => nextTask(last))).not.toContain(last);
    expect(many(() => nextTask(0)).every((task) => task > 0 && task <= last)).toBe(true);
  });
});
