import { describe, expect, it } from 'vitest';
import { planDiff, planIsOnTrack, projectedWeight, weekPlanDiff, type WeightPlan } from '../lib/weeks';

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
  it('below is on track when losing, above when gaining', () => {
    expect(planIsOnTrack(plan, -0.3)).toBe(true);
    expect(planIsOnTrack(plan, 0.3)).toBe(false);
    const gain = { ...plan, weeklyChange: 0.25 };
    expect(planIsOnTrack(gain, 0.3)).toBe(true);
    expect(planIsOnTrack(gain, -0.3)).toBe(false);
  });
});
