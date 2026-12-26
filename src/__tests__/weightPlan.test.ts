import { describe, expect, it } from 'vitest';
import { planDiff, planIsOnTrack, projectedWeight, weekPlanAt, weekPlanDiff, type WeightPlan } from '../lib/weeks';

const plan: WeightPlan = { start: '2026-12-06', startWeight: 90, weeklyChange: -0.5 };

describe('weight plan', () => {
  it('projects a straight line from the start date', () => {
    expect(projectedWeight(plan, '2026-12-05')).toBeUndefined();
    expect(projectedWeight(plan, '2026-12-06')).toBe(90);
    expect(projectedWeight(plan, '2026-12-13')).toBeCloseTo(89.5);
    expect(projectedWeight(plan, '2027-01-03')).toBeCloseTo(88);
  });
  it('compares each weigh-in with the plan on its date', () => {
    expect(planDiff(plan, 89.2, '2026-12-13')).toBe(-0.3); // 0,3 below
    expect(planDiff(plan, 90, '2026-12-13')).toBe(0.5); // 0,5 above
    expect(planDiff(plan, 95, '2026-12-01')).toBeUndefined();
  });
  it('averages a week over weigh-ins on or after the start', () => {
    const d = weekPlanDiff(plan, [
      { date: '2026-12-05', weight: 99 }, // before the start: ignored
      { date: '2026-12-06', weight: 90.2 }, // +0,2
      { date: '2026-12-13', weight: 89.1 }, // −0,4
    ]);
    expect(d).toBe(-0.1);
  });
  it('judges the running week average, not the single day', () => {
    const flat: WeightPlan = { start: '2026-12-07', startWeight: 90, weeklyChange: 0 };
    const week = [
      { date: '2026-12-06', weight: 99 }, // before the start: ignored
      { date: '2026-12-07', weight: 89 },
      { date: '2026-12-08', weight: 89.2 },
      { date: '2026-12-09', weight: 90.6 }, // a high day: +0,6 alone, but the average is still below
    ];
    expect(weekPlanAt(flat, week, '2026-12-06')).toBeUndefined();
    expect(weekPlanAt(flat, week, '2026-12-08')).toEqual({ avg: 89.1, plan: 90, diff: -0.9 });
    expect(weekPlanAt(flat, week, '2026-12-09')).toEqual({ avg: 89.6, plan: 90, diff: -0.4 });
  });
  it('below is on track when losing, above when gaining', () => {
    expect(planIsOnTrack(plan, -0.3)).toBe(true);
    expect(planIsOnTrack(plan, 0.3)).toBe(false);
    const gain = { ...plan, weeklyChange: 0.25 };
    expect(planIsOnTrack(gain, 0.3)).toBe(true);
    expect(planIsOnTrack(gain, -0.3)).toBe(false);
  });
});

import { creatineEstimate, creatineWater, type CreatinePlan } from '../lib/creatine';

describe('creatine water', () => {
  it('scales with fat-free mass from the last body fat %', () => {
    // 90 kg at 25% fat → 67.5 kg lean → 1.4% ≈ 0.9 kg (range 0.7–1.4)
    expect(creatineEstimate(90, 25)).toEqual({ ffm: 67.5, expected: 0.9, low: 0.7, high: 1.4 });
    // no body fat logged → assumes 20%
    expect(creatineEstimate(90).ffm).toBe(72);
  });
  const c: CreatinePlan = { start: '2026-12-16', loading: false, expected: 0.84, low: 0.6, high: 1.2, weight: 90, bodyFat: 25 };
  it('ramps up over ~4 weeks (1 week with loading)', () => {
    expect(creatineWater(c, '2026-12-15')).toBe(0);
    expect(creatineWater(c, '2026-12-22')).toBeCloseTo(0.21); // 16th–22nd = 7 of 28 days
    expect(creatineWater(c, '2027-02-01')).toBeCloseTo(0.84);
    expect(creatineWater({ ...c, loading: true }, '2026-12-22')).toBeCloseTo(0.84);
  });
  it('the weight plan adds the expected water, so it does not count as "above"', () => {
    const p = { ...plan, start: '2026-12-06' };
    // 28+ days after starting creatine: plan line is 0.84 higher
    const date = '2027-01-20';
    expect(projectedWeight(p, date, c)! - projectedWeight(p, date)!).toBeCloseTo(0.84);
    expect(planDiff(p, projectedWeight(p, date)! + 0.84, date, c)).toBe(0);
  });
});
