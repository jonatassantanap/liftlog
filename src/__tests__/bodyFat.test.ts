import { expect, it } from 'vitest';
import { weeklyFatBlocks } from '../lib/weeks';

it('body fat: Sunday–Saturday averages over the days it was measured', () => {
  const e = (date: string, bodyFat?: number) => ({ id: date, date, weight: 80, bodyFat });
  const blocks = weeklyFatBlocks([e('2026-12-15', 21), e('2026-12-13', 20), e('2026-12-16'), e('2026-12-20', 20), e('2026-12-28')], '2026-12-22');
  expect(blocks.map((b) => [b.start, b.avg, b.count, b.closed, b.change])).toEqual([
    ['2026-12-13', 20.5, 2, true, undefined],
    ['2026-12-20', 20, 1, false, -0.5],
  ]);
});
