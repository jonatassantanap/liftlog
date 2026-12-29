import { parseIsoDate } from './stats';

/**
 * Creatine water: creatine pulls water into muscle, so the scale goes up without any fat gain.
 * The owner chose to expect up to ~3% of the starting body weight (upper end of what is reported,
 * mostly with a loading phase). For reference, a 2024 meta-analysis of RCTs found +0.86 kg on average.
 * Muscle stores fill in ~6–7 days with a 20 g/day loading phase, ~28 days at 3–5 g/day (Hultman 1996).
 * The plan ramps up to the 3%; the range shown starts at 1%.
 */
export const CREATINE_PCT = { low: 0.01, max: 0.03 };

export interface CreatinePlan {
  /** First day taking creatine (ISO). */
  start: string;
  /** 20 g/day loading phase (fills in ~1 week) vs 3–5 g/day (~4 weeks). */
  loading: boolean;
  /** Frozen at the start, in the app's unit. */
  expected: number;
  low: number;
  high: number;
  /** Body weight at the start. */
  weight: number;
}

export function creatineEstimate(weight: number) {
  const r = (x: number) => Math.round(x * 10) / 10;
  const max = r(weight * CREATINE_PCT.max);
  return { expected: max, low: r(weight * CREATINE_PCT.low), high: max };
}

/** Creatine settings saved under the older estimate (1.4% of lean mass) → same start, new expected water. */
export function refreshCreatine<T extends { creatine?: CreatinePlan }>(s: T): T {
  return s.creatine?.weight ? { ...s, creatine: { ...s.creatine, ...creatineEstimate(s.creatine.weight) } } : s;
}

export const saturationDays = (c: Pick<CreatinePlan, 'loading'>) => (c.loading ? 7 : 28);

/** Expected extra water (app unit) on a date: 0 before the start, ramps up to `expected`. */
export function creatineWater(c: CreatinePlan | undefined, date: string): number {
  if (!c || date < c.start) return 0;
  const days = (parseIsoDate(date) - parseIsoDate(c.start)) / 864e5 + 1;
  return c.expected * Math.min(1, days / saturationDays(c));
}
