import type { Exercise, MuscleGroup, SetLog, Workout } from '../db/types';
import { longestStreak, summarize, type PeriodSummary } from './stats';

export interface Wrapped extends PeriodSummary {
  year: number;
  reps: number;
  activeWeeks: number;
  longestStreak: number;
  favoriteDay?: string;
  favoriteTime?: string;
  topExercises: Array<{ id: string; sets: number; sessions: number }>;
  muscles: Array<{ muscle: MuscleGroup; sets: number }>;
  gains: Array<{ id: string; from: number; to: number; pct: number }>;
  months: number[];
}

const DAYS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];

function mode<T>(xs: T[]): T | undefined {
  const c = new Map<T, number>();
  for (const x of xs) c.set(x, (c.get(x) ?? 0) + 1);
  return [...c.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
}

export function computeWrapped(year: number, workouts: Workout[], logs: SetLog[], exercises: Map<string, Exercise>): Wrapped {
  const from = new Date(year, 0, 1).getTime();
  const to = new Date(year + 1, 0, 1).getTime();
  const ws = workouts.filter((w) => w.status === 'completed' && w.startedAt >= from && w.startedAt < to);
  const ids = new Set(ws.map((w) => w.id));
  const wMap = new Map(ws.map((w) => [w.id, w]));
  const work = logs.filter((l) => ids.has(l.workoutId) && l.completed && l.type !== 'warmup' && l.reps > 0);
  const base = summarize(ws, logs, from, to);

  const byEx = new Map<string, SetLog[]>();
  for (const l of work) byEx.set(l.exerciseId, [...(byEx.get(l.exerciseId) ?? []), l]);
  const topExercises = [...byEx.entries()]
    .map(([id, ls]) => ({ id, sets: ls.length, sessions: new Set(ls.map((l) => l.workoutId)).size }))
    .sort((a, b) => b.sessions - a.sessions || b.sets - a.sets)
    .slice(0, 5);

  const muscleCount = new Map<MuscleGroup, number>();
  for (const l of work) for (const m of exercises.get(l.exerciseId)?.primaryMuscles ?? []) muscleCount.set(m, (muscleCount.get(m) ?? 0) + 1);
  const muscles = [...muscleCount.entries()].map(([muscle, sets]) => ({ muscle, sets })).sort((a, b) => b.sets - a.sets).slice(0, 6);

  // Strength gains: best e1RM of the first session vs best later in the year (≥3 sessions).
  const gains = [...byEx.entries()]
    .map(([id, ls]) => {
      const sessions = [...new Set(ls.map((l) => l.workoutId))]
        .map((wid) => ({ t: wMap.get(wid)!.startedAt, best: Math.max(...ls.filter((l) => l.workoutId === wid).map((l) => l.e1rm ?? 0)) }))
        .sort((a, b) => a.t - b.t);
      if (sessions.length < 3 || !sessions[0].best) return null;
      const fromV = sessions[0].best;
      const toV = Math.max(...sessions.map((s) => s.best));
      return { id, from: fromV, to: toV, pct: Math.round(((toV - fromV) / fromV) * 1000) / 10 };
    })
    .filter((g): g is NonNullable<typeof g> => !!g && g.pct > 0)
    .sort((a, b) => b.pct - a.pct)
    .slice(0, 3);

  const hours = ws.map((w) => new Date(w.startedAt).getHours());
  const favHour = mode(hours.map((h) => (h < 12 ? 'manhã' : h < 17 ? 'tarde' : 'noite')));
  const months = Array.from({ length: 12 }, (_, m) => ws.filter((w) => new Date(w.startedAt).getMonth() === m).length);
  const activeWeeks = new Set(ws.map((w) => Math.floor((w.startedAt - from) / (7 * 864e5)))).size;

  return {
    ...base,
    year,
    reps: work.reduce((r, l) => r + l.reps, 0),
    activeWeeks,
    longestStreak: longestStreak(ws),
    favoriteDay: ws.length ? DAYS[mode(ws.map((w) => new Date(w.startedAt).getDay()))!] : undefined,
    favoriteTime: favHour,
    topExercises,
    muscles,
    gains,
    months,
  };
}

/** Fun comparison for total tonnage. */
export function tonnageComparison(total: number, unit: 'kg' | 'lb'): string | undefined {
  const kg = unit === 'kg' ? total : total * 0.4536;
  const things: Array<[number, string, string]> = [
    [150_000, 'baleia-azul', 'baleias-azuis'],
    [6_000, 'elefante africano', 'elefantes africanos'],
    [1_500, 'carro', 'carros'],
    [500, 'piano de cauda', 'pianos de cauda'],
  ];
  for (const [w, one, many] of things) {
    const n = kg / w;
    if (n >= 1) return `Isso equivale a uns ${n >= 10 ? Math.round(n) : n.toFixed(1).replace(/\.0$/, '').replace('.', ',')} ${n < 1.05 ? one : many}.`;
  }
  return undefined;
}
