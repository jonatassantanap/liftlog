/**
 * Sunday–Saturday week blocks (owner's choice) for bodyweight averages and the
 * calorie "cofrinho". Dates are local ISO days ("2026-12-14"). Training stats keep
 * their own Monday weeks (stats.ts weekStart).
 */
import { creatineWater, type CreatinePlan } from './creatine';
import type { BodyweightEntry } from '../db/types';
import { isoDate, parseIsoDate } from './stats';

export function addDaysIso(date: string, n: number): string {
  const d = new Date(parseIsoDate(date));
  d.setDate(d.getDate() + n);
  return isoDate(d.getTime());
}

/** The Sunday that starts the block containing `date`. */
export function sundayOf(date: string): string {
  return addDaysIso(date, -new Date(parseIsoDate(date)).getDay());
}

/** "7–13 dez." / "28 dez.–3 jan." */
export function weekLabel(start: string): string {
  const end = addDaysIso(start, 6);
  const s = new Date(parseIsoDate(start));
  const e = new Date(parseIsoDate(end));
  const month = (d: Date) => d.toLocaleDateString('pt-BR', { month: 'short' });
  return s.getMonth() === e.getMonth() ? `${s.getDate()}–${e.getDate()} ${month(e)}` : `${s.getDate()} ${month(s)}–${e.getDate()} ${month(e)}`;
}

export interface WeightBlock {
  /** Sunday */
  start: string;
  /** Saturday */
  end: string;
  avg: number;
  count: number;
  /** The week is over (today is after its Saturday): its average no longer changes. */
  closed: boolean;
  /** avg − previous block's avg (the previous block that has weigh-ins). */
  change?: number;
  /** Weeks between this block and that previous one (1 = consecutive). */
  gapWeeks?: number;
  entries: BodyweightEntry[];
}

/** Average weight per Sunday–Saturday block, oldest first. Weeks without weigh-ins are skipped. */
export function weeklyWeightBlocks(entries: BodyweightEntry[], today: string): WeightBlock[] {
  const byWeek = new Map<string, BodyweightEntry[]>();
  for (const e of [...entries].sort((a, b) => a.date.localeCompare(b.date))) {
    const k = sundayOf(e.date);
    byWeek.set(k, [...(byWeek.get(k) ?? []), e]);
  }
  const blocks: WeightBlock[] = [];
  for (const [start, es] of [...byWeek.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    const end = addDaysIso(start, 6);
    const avg = Math.round((es.reduce((s, e) => s + e.weight, 0) / es.length) * 100) / 100;
    const prev = blocks[blocks.length - 1];
    blocks.push({
      start,
      end,
      avg,
      count: es.length,
      closed: today > end,
      change: prev ? Math.round((avg - prev.avg) * 100) / 100 : undefined,
      gapWeeks: prev ? Math.round((parseIsoDate(start) - parseIsoDate(prev.start)) / (7 * 864e5)) : undefined,
      entries: es,
    });
  }
  return blocks;
}

/** Same Sunday–Saturday blocks for body fat: `avg`/`change`/`count` are in % and only count the days it was measured. */
export function weeklyFatBlocks(entries: BodyweightEntry[], today: string): WeightBlock[] {
  return weeklyWeightBlocks(
    entries.flatMap((e) => (e.bodyFat != null ? [{ ...e, weight: e.bodyFat }] : [])),
    today,
  );
}

/** Sunday 00:00 (local) of the week containing `now`. */
export function sundayStartMs(now: number): number {
  return parseIsoDate(sundayOf(isoDate(now)));
}

/**
 * Weekly backup reminder (owner's rule): from the first time the app is opened on/after Sunday,
 * remind until a backup is made that week (any backup: file or Google Drive).
 */
export function weeklyBackupDue(lastBackupAt: number | undefined, now: number): boolean {
  return (lastBackupAt ?? 0) < sundayStartMs(now);
}

/** Owner's daily rule: the first thing logged on a day triggers a backup, unless one was already made that day. */
export function dailyBackupDue(lastBackupAt: number | undefined, now: number): boolean {
  return (lastBackupAt ?? 0) < parseIsoDate(isoDate(now));
}

// ---------------------------------------------------------------- programmed weight change

export interface WeightPlan {
  /** First day of the plan (ISO date). */
  start: string;
  /** Weight on the start date, in the app's unit. */
  startWeight: number;
  /** Change per week in the app's unit: negative = loss, positive = gain. */
  weeklyChange: number;
}

/**
 * Planned weight on a date (straight line from the start), plus the expected creatine water when
 * creatine started after the plan (the scale goes up without fat; it shouldn't count as "above").
 * Undefined before the start.
 */
export function projectedWeight(plan: WeightPlan, date: string, creatine?: CreatinePlan): number | undefined {
  if (date < plan.start) return undefined;
  const days = (parseIsoDate(date) - parseIsoDate(plan.start)) / 864e5;
  // Creatine already running when the plan started is in the start weight: only count the rest.
  const water = creatineWater(creatine, date) - creatineWater(creatine, plan.start);
  return plan.startWeight + (plan.weeklyChange * days) / 7 + water;
}

/** Actual − planned (negative = below the plan). Undefined before the start. */
export function planDiff(plan: WeightPlan, weight: number, date: string, creatine?: CreatinePlan): number | undefined {
  const p = projectedWeight(plan, date, creatine);
  return p == null ? undefined : Math.round((weight - p) * 100) / 100;
}

/** A week's average vs the plan: mean of (weight − plan) over the weigh-ins on/after the start. */
export function weekPlanDiff(plan: WeightPlan, entries: Array<{ date: string; weight: number }>, creatine?: CreatinePlan): number | undefined {
  const d = entries.map((e) => planDiff(plan, e.weight, e.date, creatine)).filter((x): x is number => x != null);
  return d.length ? Math.round((d.reduce((a, b) => a + b, 0) / d.length) * 100) / 100 : undefined;
}

/**
 * The week's average as it stood on `date` (weigh-ins of that week up to that day) vs the plan.
 * Owner's rule: "acima/abaixo" always judges the average, never a single day's weight. `plan` is the
 * plan's average over the same days, so avg − plan = diff.
 */
export function weekPlanAt(
  plan: WeightPlan,
  weekEntries: Array<{ date: string; weight: number }>,
  date: string,
  creatine?: CreatinePlan,
): { avg: number; plan: number; diff: number } | undefined {
  const counted = weekEntries.filter((e) => e.date >= plan.start && e.date <= date);
  const diff = weekPlanDiff(plan, counted, creatine);
  if (diff == null) return undefined;
  const avg = Math.round((counted.reduce((s, e) => s + e.weight, 0) / counted.length) * 100) / 100;
  return { avg, plan: Math.round((avg - diff) * 100) / 100, diff };
}

/** Being below the plan is good when losing, above is good when gaining. */
export function planIsOnTrack(plan: WeightPlan, diff: number): boolean {
  return plan.weeklyChange <= 0 ? diff <= 0.05 : diff >= -0.05;
}
