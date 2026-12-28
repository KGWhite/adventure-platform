import { startOfTaiwanDay } from './training.service.js';

describe('startOfTaiwanDay', () => {
  it('starts a new day at midnight in Taiwan, not in UTC', () => {
    const startOf = (time: string) => startOfTaiwanDay(Date.parse(time)).toISOString();

    expect(startOf('2026-12-28T15:59:59.999Z')).toBe('2026-12-27T16:00:00.000Z');
    expect(startOf('2026-12-28T16:00:00.000Z')).toBe('2026-12-28T16:00:00.000Z');
  });
});
