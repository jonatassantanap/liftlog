import type { BodyweightEntry, SetLog, Workout } from '../db/types';

export type PRKind = 'weight' | 'reps' | 'e1rm';

const isWork = (l: SetLog) => l.completed && l.type !== 'warmup' && l.weight >= 0 && l.reps > 0;

/**
 * PR flags for `set` against earlier sets of the same exercise.
 * No history → no flags (a first session isn't a PR).
 *  - weight: heaviest weight ever
 *  - reps:   more reps than ever at this weight or heavier
 *  - e1rm:   best estimated 1RM
 */
export function detectPRs(set: Pick<SetLog, 'weight' | 'reps' | 'e1rm'>, prior: SetLog[]): PRKind[] {
  const hist = prior.filter(isWork);
  if (!hist.length || set.reps <= 0) return [];
  const flags: PRKind[] = [];
  const maxW = Math.max(...hist.map((h) => h.weight));
  if (set.weight > maxW) flags.push('weight');
  const atOrAbove = hist.filter((h) => h.weight >= set.weight);
  // Rep PR only when the weight has been lifted before (otherwise it's a weight PR).
  if (atOrAbove.length && set.reps > Math.max(...atOrAbove.map((h) => h.reps))) flags.push('reps');
  const maxE = Math.max(0, ...hist.map((h) => h.e1rm ?? 0));
  if ((set.e1rm ?? 0) > maxE + 1e-6 && maxE > 0) flags.push('e1rm');
  return flags;
}

export const PR_LABEL: Record<PRKind, string> = { weight: 'Maior carga', reps: 'Recorde de reps', e1rm: 'Recorde de 1RM est.' };

// ---------------------------------------------------------------- dates

export const DAY = 864e5;

/** Local-time Monday 00:00 of the week containing `t`. */
export function weekStart(t: number): number {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  const dow = (d.getDay() + 6) % 7; // Mon = 0
  d.setDate(d.getDate() - dow);
  return d.getTime();
}

export function addWeeks(t: number, n: number): number {
  const d = new Date(t);
  d.setDate(d.getDate() + 7 * n);
  return d.getTime();
}

export const isoDate = (t: number) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export const parseIsoDate = (s: string) => {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d).getTime();
};

// ---------------------------------------------------------------- sessions

export interface SessionStat {
  workoutId: string;
  date: number;
  topWeight: number;
  topSet: SetLog;
  bestE1rm: number;
  volume: number;
  sets: SetLog[];
}

/** One entry per workout for an exercise, oldest first. */
export function exerciseSessions(logs: SetLog[], workouts: Map<string, Workout>): SessionStat[] {
  const by = new Map<string, SetLog[]>();
  for (const l of logs) {
    if (!l.completed) continue;
    const w = workouts.get(l.workoutId);
    if (w && w.status !== 'completed' && w.status !== 'active') continue;
    by.set(l.workoutId, [...(by.get(l.workoutId) ?? []), l]);
  }
  const out: SessionStat[] = [];
  for (const [workoutId, all] of by) {
    const sets = [...all].sort((a, b) => a.order - b.order);
    const work = sets.filter(isWork);
    if (!work.length) continue;
    const topSet = work.reduce((m, l) => (l.weight > m.weight || (l.weight === m.weight && l.reps > m.reps) ? l : m), work[0]);
    out.push({
      workoutId,
      date: workouts.get(workoutId)?.startedAt ?? Math.min(...work.map((l) => l.completedAt ?? 0)),
      topWeight: topSet.weight,
      topSet,
      bestE1rm: Math.max(...work.map((l) => l.e1rm ?? 0)),
      volume: work.reduce((v, l) => v + l.weight * l.reps, 0),
      sets,
    });
  }
  return out.sort((a, b) => a.date - b.date);
}

/** Best weight lifted for at least N reps, N = 1..maxReps. */
export function repMaxTable(logs: SetLog[], maxReps = 12): Array<{ reps: number; weight: number; date?: number }> {
  const work = logs.filter(isWork);
  return Array.from({ length: maxReps }, (_, i) => {
    const r = i + 1;
    const best = work.filter((l) => l.reps >= r).reduce<SetLog | null>((m, l) => (!m || l.weight > m.weight ? l : m), null);
    return { reps: r, weight: best?.weight ?? 0, date: best?.completedAt };
  });
}

export interface Records {
  e1rm?: SetLog;
  weight?: SetLog;
  /** Most reps in one set (with its weight). */
  reps?: SetLog;
  volumeSession?: SessionStat;
}

export function personalRecords(logs: SetLog[], sessions: SessionStat[]): Records {
  const work = logs.filter(isWork);
  const pick = (score: (l: SetLog) => number) =>
    work.reduce<SetLog | undefined>((m, l) => (!m || score(l) > score(m) ? l : m), undefined);
  return {
    e1rm: pick((l) => l.e1rm ?? 0),
    weight: pick((l) => l.weight * 1000 + l.reps),
    reps: pick((l) => l.reps * 10000 + l.weight),
    volumeSession: sessions.reduce<SessionStat | undefined>((m, s) => (!m || s.volume > m.volume ? s : m), undefined),
  };
}

// ---------------------------------------------------------------- weekly recap

export interface PeriodSummary {
  workouts: number;
  durationMs: number;
  tonnage: number;
  sets: number;
  prs: number;
}

export function summarize(workouts: Workout[], logs: SetLog[], from: number, to: number): PeriodSummary {
  const ws = workouts.filter((w) => w.status === 'completed' && w.startedAt >= from && w.startedAt < to);
  const ids = new Set(ws.map((w) => w.id));
  const work = logs.filter((l) => ids.has(l.workoutId) && isWork(l));
  return {
    workouts: ws.length,
    durationMs: ws.reduce((t, w) => t + Math.max(0, (w.endedAt ?? w.startedAt) - w.startedAt), 0),
    tonnage: work.reduce((t, l) => t + l.weight * l.reps, 0),
    sets: work.length,
    prs: work.filter((l) => l.prFlags?.length).length,
  };
}

/** Consecutive weeks with ≥1 completed workout, ending this week (or last week if this week is still empty). */
export function weekStreak(workouts: Workout[], now = Date.now()): number {
  const weeks = new Set(workouts.filter((w) => w.status === 'completed').map((w) => weekStart(w.startedAt)));
  let cur = weekStart(now);
  if (!weeks.has(cur)) cur = addWeeks(cur, -1);
  let n = 0;
  while (weeks.has(cur)) {
    n++;
    cur = addWeeks(cur, -1);
  }
  return n;
}

export function longestStreak(workouts: Workout[]): number {
  const weeks = [...new Set(workouts.filter((w) => w.status === 'completed').map((w) => weekStart(w.startedAt)))].sort((a, b) => a - b);
  let best = 0;
  let run = 0;
  let prev = -Infinity;
  for (const w of weeks) {
    run = Math.abs(addWeeks(prev, 1) - w) < DAY ? run + 1 : 1; // tolerate DST shifts
    best = Math.max(best, run);
    prev = w;
  }
  return best;
}

// ---------------------------------------------------------------- bodyweight

/** Trailing 7-day average (calendar days, inclusive) for each entry, oldest first. */
export function movingAverage(entries: BodyweightEntry[], days = 7): Array<{ date: string; t: number; weight: number; avg: number; bodyFat?: number; note?: string }> {
  const sorted = [...entries].sort((a, b) => a.date.localeCompare(b.date)).map((e) => ({ ...e, t: parseIsoDate(e.date) }));
  return sorted.map((e, i) => {
    const window = sorted.slice(0, i + 1).filter((x) => e.t - x.t < days * DAY - 1);
    return {
      date: e.date,
      t: e.t,
      weight: e.weight,
      bodyFat: e.bodyFat,
      note: e.note,
      avg: Math.round((window.reduce((s, x) => s + x.weight, 0) / window.length) * 100) / 100,
    };
  });
}

// ---------------------------------------------------------------- formatting

export function fmtTonnage(kg: number, unit: string): string {
  if (kg >= 1_000_000) return `${(kg / 1_000_000).toFixed(2)}M ${unit}`;
  if (kg >= 100_000) return `${(kg / 1000).toFixed(0)}k ${unit}`;
  if (kg >= 10_000) return `${(kg / 1000).toFixed(1)}k ${unit}`;
  return `${Math.round(kg).toLocaleString('pt-BR')} ${unit}`;
}

export function fmtHours(ms: number): string {
  const m = Math.round(ms / 60000);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  return `${h}h ${String(m % 60).padStart(2, '0')}m`;
}
