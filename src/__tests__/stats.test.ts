import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../db/db';
import type { Exercise, SetLog, Workout } from '../db/types';
import { detectPRs, exerciseSessions, longestStreak, movingAverage, repMaxTable, summarize, weekStart, weekStreak } from '../lib/stats';
import { computeWrapped, tonnageComparison } from '../lib/wrapped';
import { completeSet } from '../lib/workout';

const log = (p: Partial<SetLog>): SetLog => ({
  id: Math.random().toString(36), workoutId: 'w1', workoutExerciseId: 'we', exerciseId: 'ex', order: 0,
  type: 'working', weight: 100, reps: 5, completed: true, completedAt: 1, e1rm: 116.7, ...p,
});
const wk = (id: string, t: number, mins = 60): Workout => ({ id, name: id, status: 'completed', exercises: [], startedAt: t, endedAt: t + mins * 60000 });

describe('PR detection', () => {
  const hist = [log({ weight: 100, reps: 5, e1rm: 116.7 }), log({ weight: 90, reps: 8, e1rm: 114 })];
  it('first session has no PRs', () => expect(detectPRs({ weight: 50, reps: 5, e1rm: 58 }, [])).toEqual([]));
  it('heavier weight', () => expect(detectPRs({ weight: 102.5, reps: 3, e1rm: 112.75 }, hist)).toEqual(['weight']));
  it('rep PR at a weight lifted before', () => expect(detectPRs({ weight: 100, reps: 6, e1rm: 120 }, hist)).toEqual(['reps', 'e1rm']));
  it('rep PR counts heavier sets too', () => expect(detectPRs({ weight: 90, reps: 7, e1rm: 111 }, hist)).toEqual([]));
  it('ignores warm-ups in history', () =>
    expect(detectPRs({ weight: 60, reps: 5, e1rm: 70 }, [log({ type: 'warmup', weight: 60, reps: 5 }), log({ weight: 50, reps: 5, e1rm: 58 })])).toEqual(['weight', 'e1rm']));
});

describe('PRs through completeSet with a baseline date', () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
  });
  it('flags PRs live and respects the baseline', async () => {
    const old = new Date('2026-01-10T10:00:00').getTime();
    await db.setLogs.add(log({ id: 'old', exerciseId: 'ex_back_squat', weight: 140, reps: 5, e1rm: 163, completedAt: old }));
    await db.setLogs.add(log({ id: 'recent', exerciseId: 'ex_back_squat', weight: 110, reps: 5, e1rm: 128, completedAt: new Date('2026-06-01T10:00:00').getTime() }));
    const s = log({ id: 'now', exerciseId: 'ex_back_squat', weight: 120, reps: 5, completed: false, completedAt: undefined, e1rm: undefined });
    const noBaseline = await completeSet(s, { e1rmFormula: 'epley' });
    expect(noBaseline.prFlags).toBeUndefined(); // 140 from January is still the record
    const withBaseline = await completeSet(s, { e1rmFormula: 'epley', prBaselineDate: '2026-03-01' });
    expect(withBaseline.prFlags).toEqual(['weight', 'e1rm']);
  });
});

describe('sessions, rep maxes, summaries', () => {
  const ws = new Map([['a', wk('a', 1000)], ['b', wk('b', 2000)]]);
  const logs = [
    log({ workoutId: 'a', weight: 100, reps: 5, e1rm: 116.7 }),
    log({ workoutId: 'a', weight: 100, reps: 4, e1rm: 113.3, order: 1 }),
    log({ workoutId: 'b', weight: 105, reps: 3, e1rm: 115.5 }),
    log({ workoutId: 'b', type: 'warmup', weight: 60, reps: 5, e1rm: undefined, order: -1 }),
  ];
  it('groups by session', () => {
    const s = exerciseSessions(logs, ws);
    expect(s.map((x) => [x.topWeight, Math.round(x.bestE1rm), x.volume])).toEqual([[100, 117, 900], [105, 116, 315]]);
  });
  it('builds a rep max table', () => {
    expect(repMaxTable(logs, 6).map((r) => r.weight)).toEqual([105, 105, 105, 100, 100, 0]);
  });
  it('summarizes a period', () => {
    expect(summarize([...ws.values()], logs, 0, 1500)).toMatchObject({ workouts: 1, tonnage: 900, sets: 2, durationMs: 3600000 });
  });
});

describe('streaks', () => {
  const now = new Date('2026-11-25T12:00:00').getTime(); // Wednesday
  const thisWeek = weekStart(now);
  const ago = (w: number) => thisWeek - w * 7 * 864e5 + 864e5;
  it('counts consecutive weeks, allowing this week to be empty', () => {
    expect(weekStreak([wk('1', ago(1)), wk('2', ago(2)), wk('3', ago(4))], now)).toBe(2);
    expect(weekStreak([wk('0', now), wk('1', ago(1))], now)).toBe(2);
    expect(weekStreak([wk('3', ago(3))], now)).toBe(0);
  });
  it('finds the longest streak', () => {
    expect(longestStreak([wk('a', ago(10)), wk('b', ago(9)), wk('c', ago(8)), wk('d', ago(2)), wk('e', ago(1))])).toBe(3);
  });
});

describe('bodyweight moving average', () => {
  it('averages the trailing 7 calendar days', () => {
    const e = (date: string, weight: number) => ({ id: date, date, weight });
    const r = movingAverage([e('2026-01-01', 80), e('2026-01-03', 82), e('2026-01-07', 81), e('2026-01-08', 79)]);
    expect(r.map((x) => x.avg)).toEqual([80, 81, 81, 80.67]); // Jan 8 drops Jan 1
  });
});

describe('wrapped', () => {
  it('computes the year', () => {
    const t = (m: number, d: number, h = 18) => new Date(2026, m, d, h).getTime();
    const ws = [wk('a', t(0, 5)), wk('b', t(0, 12)), wk('c', t(1, 2)), wk('x', new Date(2025, 5, 1).getTime())];
    const logs = [
      log({ workoutId: 'a', exerciseId: 'sq', weight: 100, reps: 5, e1rm: 116.7 }),
      log({ workoutId: 'b', exerciseId: 'sq', weight: 105, reps: 5, e1rm: 122.5 }),
      log({ workoutId: 'c', exerciseId: 'sq', weight: 110, reps: 5, e1rm: 128.3, prFlags: ['weight'] }),
      log({ workoutId: 'x', exerciseId: 'sq', weight: 300, reps: 5 }),
    ];
    const ex = new Map<string, Exercise>([['sq', { id: 'sq', name: 'Squat', primaryMuscles: ['quads', 'glutes'], secondaryMuscles: [], equipment: 'barbell', mechanic: 'compound', isCustom: false, archived: false, createdAt: 0, updatedAt: 0 }]]);
    const w = computeWrapped(2026, ws, logs, ex);
    expect(w).toMatchObject({ workouts: 3, sets: 3, reps: 15, prs: 1, favoriteTime: 'noite' });
    expect(w.tonnage).toBe(1575);
    expect(w.months.slice(0, 3)).toEqual([2, 1, 0]);
    expect(w.gains[0]).toMatchObject({ id: 'sq', pct: 9.9 });
    expect(w.muscles.map((m) => m.muscle)).toEqual(['quads', 'glutes']);
  });
  it('compares tonnage', () => {
    expect(tonnageComparison(312_000, 'kg')).toBe('Isso equivale a uns 2,1 baleias-azuis.');
    expect(tonnageComparison(45_000, 'kg')).toBe('Isso equivale a uns 7,5 elefantes africanos.');
    expect(tonnageComparison(100, 'kg')).toBeUndefined();
  });
});
