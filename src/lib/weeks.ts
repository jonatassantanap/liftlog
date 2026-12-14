/**
 * Sunday–Saturday week blocks (owner's choice) for bodyweight averages and the
 * calorie "cofrinho". Dates are local ISO days ("2026-12-14"). Training stats keep
 * their own Monday weeks (stats.ts weekStart).
 */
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
