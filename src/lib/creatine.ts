import { parseIsoDate } from './stats';

/**
 * Creatine water: creatine pulls water into muscle, so the scale goes up without any fat gain.
 * Evidence: a 2024 meta-analysis of RCTs found +0.86 kg body mass on average (95% CI 0.76–0.96),
 * about 1.4% of the fat-free mass of typical study subjects; single trials report up to ~1.7 kg.
 * Muscle stores fill in ~6–7 days with a 20 g/day loading phase, ~28 days at 3–5 g/day (Hultman 1996).
 * We scale with the person's fat-free mass: low 1%, expected 1.4%, high 2%.
 */
export const CREATINE_PCT = { low: 0.01, mid: 0.014, high: 0.02 };
export const ASSUMED_BODY_FAT = 20; // % used when no body fat was ever logged

export interface CreatinePlan {
  /** First day taking creatine (ISO). */
  start: string;
  /** 20 g/day loading phase (fills in ~1 week) vs 3–5 g/day (~4 weeks). */
  loading: boolean;
  /** Frozen at the start, in the app's unit. */
  expected: number;
  low: number;
  high: number;
  weight: number;
  /** Body fat % used (undefined = assumed). */
  bodyFat?: number;
}

export function creatineEstimate(weight: number, bodyFat?: number) {
  const ffm = weight * (1 - (bodyFat ?? ASSUMED_BODY_FAT) / 100);
  const r = (x: number) => Math.round(x * 10) / 10;
  return { ffm: r(ffm), expected: r(ffm * CREATINE_PCT.mid), low: r(ffm * CREATINE_PCT.low), high: r(ffm * CREATINE_PCT.high) };
}

export const saturationDays = (c: Pick<CreatinePlan, 'loading'>) => (c.loading ? 7 : 28);

/** Expected extra water (app unit) on a date: 0 before the start, ramps up to `expected`. */
export function creatineWater(c: CreatinePlan | undefined, date: string): number {
  if (!c || date < c.start) return 0;
  const days = (parseIsoDate(date) - parseIsoDate(c.start)) / 864e5 + 1;
  return c.expected * Math.min(1, days / saturationDays(c));
}
