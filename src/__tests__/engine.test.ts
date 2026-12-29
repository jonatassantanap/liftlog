import { describe, expect, it } from 'vitest';
import type { SetLog, SetPrescription } from '../db/types';
import { e1rm, rirLabel, weightForReps } from '../lib/e1rm';
import { calculatePlates, smallestJump } from '../lib/plates';
import { repsShort, suggestNext } from '../lib/progression';
import { buildWarmups, resolveTrainingMax } from '../lib/warmup';
import { WENDLER_TEMPLATE } from '../db/db';

const KG_PLATES = [
  { weight: 25, count: 8 },
  { weight: 20, count: 4 },
  { weight: 15, count: 2 },
  { weight: 10, count: 4 },
  { weight: 5, count: 4 },
  { weight: 2.5, count: 4 },
  { weight: 1.25, count: 4 },
];

const presc = (n: number, repMin: number, repMax: number, targetRpe?: number): SetPrescription[] =>
  Array.from({ length: n }, (_, i) => ({ id: `p${i}`, type: 'working', repMin, repMax, targetRpe }));

const logs = (sets: Array<[number, number, number?]>): SetLog[] =>
  sets.map(([weight, reps, rpe], i) => ({
    id: `l${i}`, workoutId: 'w', workoutExerciseId: 'we', exerciseId: 'ex', order: i,
    type: 'working', weight, reps, rpe, completed: true, completedAt: i,
  }));

describe('e1rm', () => {
  it('epley and brzycki', () => {
    expect(e1rm(100, 1)).toBe(100);
    expect(e1rm(100, 10)).toBeCloseTo(133.33, 1);
    expect(e1rm(100, 10, 'brzycki')).toBeCloseTo(133.33, 1);
    expect(weightForReps(e1rm(100, 5), 5)).toBeCloseTo(100);
  });
  it('rir labels', () => {
    expect(rirLabel(8)).toBe('sobram 2 reps');
    expect(rirLabel(10)).toMatch(/Falha/);
  });
});

describe('plates', () => {
  it('loads 140 kg on a 20 kg bar', () => {
    const r = calculatePlates(140, 20, KG_PLATES);
    expect(r.perSide).toEqual([25, 25, 10]);
    expect(r.remainder).toBe(0);
  });
  it('respects inventory and reports the closest weight', () => {
    const r = calculatePlates(100, 20, [{ weight: 20, count: 2 }, { weight: 5, count: 2 }]);
    expect(r.achieved).toBe(70);
    expect(r.remainder).toBe(30);
  });
  it('handles fractional plates', () => {
    expect(calculatePlates(62.5, 20, KG_PLATES).perSide).toEqual([20, 1.25]);
    expect(smallestJump(KG_PLATES)).toBe(2.5);
  });
});

describe('5/3/1 warm-ups', () => {
  it('uses 40/50/60% of training max', () => {
    const tm = resolveTrainingMax({ savedTM: 100 })!;
    const w = buildWarmups(WENDLER_TEMPLATE, { trainingMax: tm, workingWeight: 85, barWeight: 20, step: 2.5 });
    expect(w.map((x) => [x.weight, x.reps])).toEqual([[40, 5], [50, 5], [60, 3]]);
  });
  it('derives TM from e1RM and never exceeds the working weight', () => {
    expect(resolveTrainingMax({ bestE1rm: 150 })).toBeCloseTo(135);
    const w = buildWarmups(WENDLER_TEMPLATE, { trainingMax: 200, workingWeight: 100, barWeight: 20, step: 2.5 });
    expect(w.every((x) => x.weight < 100)).toBe(true);
  });
  it('never goes below the bar', () => {
    const w = buildWarmups(WENDLER_TEMPLATE, { trainingMax: 40, workingWeight: 40, barWeight: 20, step: 2.5 });
    expect(w[0].weight).toBe(20);
  });
});

describe('progression', () => {
  const rule = { type: 'double' as const, weightIncrement: 2.5 };
  it('double: adds weight when the top of the range is hit on all sets', () => {
    const s = suggestNext({ rule, prescription: presc(3, 8, 12), previous: logs([[60, 12], [60, 12], [60, 12]]), step: 2.5 });
    expect(s.kind).toBe('increase');
    expect(s.sets).toEqual([{ weight: 62.5, reps: 8 }, { weight: 62.5, reps: 8 }, { weight: 62.5, reps: 8 }]);
  });
  it('double: otherwise holds weight and adds a rep', () => {
    const s = suggestNext({ rule, prescription: presc(3, 8, 12), previous: logs([[60, 12], [60, 10], [60, 9]]), step: 2.5 });
    expect(s.kind).toBe('reps');
    expect(s.sets.map((x) => x.reps)).toEqual([12, 11, 10]);
    expect(s.sets.every((x) => x.weight === 60)).toBe(true);
  });
  describe('failed sets', () => {
    const goal = (rows: SetLog[], min: number, suggested: number[]) => rows.map((l, i) => ({ ...l, targetRepMin: min, suggestedWeight: l.weight, suggestedReps: suggested[i] }));
    const reps = (s: { sets: { reps?: number }[] }) => s.sets.map((x) => x.reps);
    const failed = goal(logs([[60, 12], [60, 12], [60, 8]]), 12, [12, 12, 12]);
    it('asks for one more than was done, below the range, in every rule', () => {
      for (const r of [rule, { type: 'linear' as const, weightIncrement: 2.5 }, { type: 'none' as const }, { type: 'rpe' as const, percentPerRpe: 3 }]) {
        const s = suggestNext({ rule: r, prescription: presc(3, 12, 12), previous: failed, step: 2.5 });
        expect(reps(s)).toEqual([12, 12, 9]);
        expect(s.sets.every((x) => x.weight === 60)).toBe(true);
        expect(s.reason).toContain('série 3: 8 → 9');
      }
    });
    it('keeps building up week after week, then adds weight', () => {
      const wk3 = goal(logs([[60, 12], [60, 12], [60, 9]]), 12, [12, 12, 9]);
      expect(reps(suggestNext({ rule, prescription: presc(3, 12, 12), previous: wk3, step: 2.5 }))).toEqual([12, 12, 10]);
      const ok = goal(logs([[60, 12], [60, 12], [60, 12]]), 12, [12, 12, 12]);
      expect(suggestNext({ rule, prescription: presc(3, 12, 12), previous: ok, step: 2.5 }).sets[2]).toEqual({ weight: 62.5, reps: 12 });
    });
    it('ignores the miss when today is a higher-rep phase', () => {
      const p = goal(logs([[60, 4]]), 5, [8]);
      expect(reps(suggestNext({ rule, prescription: presc(1, 10, 12), previous: p, step: 2.5 }))).toEqual([10]);
    });
    it('more weight than suggested: only the prescribed minimum counts', () => {
      // 6–10 range, app suggested 12.5×10, did 15×6
      const [up] = goal(logs([[15, 6]]), 6, [10]).map((l) => ({ ...l, suggestedWeight: 12.5 }));
      expect(repsShort(up)).toBe(0);
      expect(repsShort({ ...up, reps: 4 })).toBe(2);
      expect(repsShort({ ...up, weight: 12.5 })).toBe(4);
      expect(repsShort({ ...up, suggestedWeight: undefined })).toBe(0); // first session: no load suggested
      const s = suggestNext({ rule, prescription: presc(1, 6, 10), previous: [up], step: 2.5 });
      expect(s.sets).toEqual([{ weight: 15, reps: 7 }]);
      expect(s.reason).not.toContain('Faltaram');
    });
    it('%1RM: builds up only at the load that failed', () => {
      const p = presc(3, 12, 12).map((x) => ({ ...x, percent1RM: 60 }));
      expect(reps(suggestNext({ rule, prescription: p, previous: failed, bestE1rm: 100, step: 2.5 }))).toEqual([12, 12, 9]);
      expect(reps(suggestNext({ rule, prescription: p, previous: failed, bestE1rm: 90, step: 2.5 }))).toEqual([12, 12, 12]);
    });
  });
  it('rpe: lighter when the last session was harder than target', () => {
    const s = suggestNext({
      rule: { type: 'rpe', percentPerRpe: 3 },
      prescription: presc(1, 5, 5, 8),
      previous: logs([[100, 5, 9]]),
      step: 2.5,
    });
    expect(s.kind).toBe('decrease');
    expect(s.sets[0].weight).toBe(97.5);
  });
  it('percent of 1RM uses e1RM', () => {
    const p = presc(1, 5, 5).map((x) => ({ ...x, percent1RM: 75 }));
    const s = suggestNext({ rule, prescription: p, previous: [], bestE1rm: 140, step: 2.5 });
    expect(s.sets[0].weight).toBe(105);
  });
  it('no history → no weight', () => {
    const s = suggestNext({ rule, prescription: presc(2, 8, 12), previous: [], step: 2.5 });
    expect(s.kind).toBe('none');
    expect(s.sets[0].weight).toBeUndefined();
  });
});
