import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../db/db';
import { seedExercises } from '../db/seed';
import { matchExercise } from '../lib/exerciseMatch';
import { parseCsv } from '../lib/csv';
import { applyMapping, buildHistoryInstructions, detectPreset, parseDate, parseDuration, parseMappingText, parseNum } from '../lib/historyImport';
import { exportHistoryCsv, importHistory, listImports, undoImport } from '../lib/historyStore';

const lib = seedExercises();
const ts = (y: number, m: number, d: number, h = 0, mi = 0) => new Date(y, m - 1, d, h, mi).getTime();

describe('csv', () => {
  it('handles quotes, commas, newlines and semicolons', () => {
    expect(parseCsv('a,b\n"x, y","he said ""hi"""\n')).toEqual([['a', 'b'], ['x, y', 'he said "hi"']]);
    expect(parseCsv('a;b\r\n1,5;"multi\nline"\r\n')).toEqual([['a', 'b'], ['1,5', 'multi\nline']]);
  });
});

describe('value parsing', () => {
  it.each([
    ['2021-03-04 18:22:10', 'DMY', ts(2021, 3, 4, 18, 22) + 10000],
    ['04/03/2021', 'DMY', ts(2021, 3, 4)],
    ['04/03/2021 7:05 pm', 'MDY', ts(2021, 4, 3, 19, 5)],
    ['3 Apr 2023, 18:22', 'DMY', ts(2023, 4, 3, 18, 22)],
    ['Apr 3, 2023 6:22 PM', 'DMY', ts(2023, 4, 3, 18, 22)],
    ['3 de abr. de 2023', 'DMY', ts(2023, 4, 3)],
  ] as const)('date %s', (v, order, expected) => expect(parseDate(v, order)?.t).toBe(expected));
  it('dates with zones and unix', () => {
    expect(parseDate('2023-04-03T18:22:00Z')?.t).toBe(Date.UTC(2023, 3, 3, 18, 22));
    expect(parseDate('1680546120')?.t).toBe(1680546120000);
  });
  it('numbers', () => {
    expect([parseNum('102,5'), parseNum('1.234,5'), parseNum('225 lbs'), parseNum('1,234'), parseNum('')]).toEqual([102.5, 1234.5, 225, 1234, undefined]);
  });
  it('durations', () => {
    expect([parseDuration('1h 5m'), parseDuration('65 min'), parseDuration('01:05:00'), parseDuration('3900')]).toEqual([3900000, 3900000, 3900000, 3900000]);
  });
});

const STRONG = `Date,Workout Name,Duration,Exercise Name,Set Order,Weight,Reps,Distance,Seconds,Notes,Workout Notes,RPE
2023-01-02 18:00:00,Push Day,1h 5m,Bench Press (Barbell),W,40,10,0,0,,,
2023-01-02 18:00:00,Push Day,1h 5m,Bench Press (Barbell),1,135,8,0,0,,,8
2023-01-02 18:00:00,Push Day,1h 5m,Bench Press (Barbell),2,135,7,0,0,"felt heavy, slept badly",,9
2023-01-02 18:00:00,Push Day,1h 5m,Triceps Pushdown (Cable - Straight Bar),1,50,12,0,0,,,
2023-01-02 18:00:00,Push Day,1h 5m,Treadmill,1,0,0,2,600,,,
2023-01-05 07:30:00,Legs,50m,Squat (Barbell),1,225,5,0,0,,,
2023-01-05 07:30:00,Legs,50m,Squat (Barbell),2,225,5,0,0,,,
`;

describe('Strong-style export (preset)', () => {
  const table = parseCsv(STRONG);
  const det = detectPreset(table[0])!;
  it('is recognised', () => expect(det.preset.id).toBe('strong'));
  it('converts lb to kg, keeps warm-ups, skips cardio, reads duration', () => {
    const p = applyMapping(table, { ...det.mapping, weightUnit: 'lb' }, 'kg');
    expect(p.workouts).toHaveLength(2);
    const push = p.workouts[0];
    expect(push.name).toBe('Push Day');
    expect(push.endedAt! - push.startedAt).toBe(65 * 60000);
    expect(push.sets.map((s) => [s.type, s.weight, s.reps])).toEqual([
      ['warmup', 18.1, 10], ['working', 61.2, 8], ['working', 61.2, 7], ['working', 22.7, 12],
    ]);
    expect(push.sets[2]).toMatchObject({ rpe: 9, notes: 'felt heavy, slept badly' });
    expect(p.skipped).toEqual({ 'No reps': 1 });
  });
  it('matches bracketed names', () => {
    expect(matchExercise('Bench Press (Barbell)', lib).exerciseId).toBe('ex_barbell_bench_press');
    expect(matchExercise('Squat (Barbell)', lib).exerciseId).toBe('ex_back_squat');
    expect(matchExercise('Triceps Pushdown (Cable - Straight Bar)', lib)).toMatchObject({ exerciseId: 'ex_triceps_pushdown', status: 'alias' });
    expect(matchExercise('Lat Pulldown (Cable)', lib)).toMatchObject({ exerciseId: 'ex_lat_pulldown', status: 'alias' });
    expect(matchExercise('Seated Leg Curl (Machine)', lib)).toMatchObject({ exerciseId: 'ex_seated_leg_curl', status: 'alias' });
    expect(matchExercise('Incline Bench Press (Dumbbell)', lib)).toMatchObject({ exerciseId: 'ex_incline_dumbbell_press', status: 'alias' });
    expect(matchExercise('Incline Bench Press (Barbell)', lib)).toMatchObject({ exerciseId: 'ex_incline_barbell_bench_press', status: 'alias' });
    expect(matchExercise('Hammer Curl (Cable)', lib)).toMatchObject({ exerciseId: 'ex_cable_curl', status: 'fuzzy' }); // never the dumbbell one
    expect(matchExercise('Bayesian Curl', lib)).toMatchObject({ exerciseId: 'ex_bayesian_cable_curl', status: 'alias' });
    expect(matchExercise('Military Press (Barbell)', lib).exerciseId).toBe('ex_overhead_press');
    expect(matchExercise('Chest Press (Machine)', lib).exerciseId).toBe('ex_machine_chest_press');
  });
});

describe('Hevy-style export (preset)', () => {
  const HEVY = `"title","start_time","end_time","description","exercise_title","superset_id","exercise_notes","set_index","set_type","weight_kg","reps","distance_km","duration_seconds","rpe"
"Upper","3 Apr 2023, 18:22","3 Apr 2023, 19:30","","Bench Press (Barbell)","","",0,"warmup",40,10,,,
"Upper","3 Apr 2023, 18:22","3 Apr 2023, 19:30","","Bench Press (Barbell)","","",1,"normal",80,8,,,8.5
"Upper","3 Apr 2023, 18:22","3 Apr 2023, 19:30","","Bench Press (Barbell)","","",2,"dropset",60,12,,,
`;
  it('is recognised and parsed', () => {
    const table = parseCsv(HEVY);
    const det = detectPreset(table[0])!;
    expect(det.preset.id).toBe('hevy');
    const p = applyMapping(table, det.mapping, 'kg');
    expect(p.workouts[0]).toMatchObject({ name: 'Upper', startedAt: ts(2023, 4, 3, 18, 22), endedAt: ts(2023, 4, 3, 19, 30) });
    expect(p.workouts[0].sets.map((s) => s.type)).toEqual(['warmup', 'working', 'drop']);
  });
});

describe('any CSV via an AI-written mapping', () => {
  const CSV = `Data;Treino;Exercício;Série;Carga (kg);Reps;Obs
14/02/2022;A;Supino reto;1;60;10;
14/02/2022;A;Supino reto;2;62,5;8;
14/02/2022;B;Agachamento livre;1;80;8;
15/02/2022;A;Supino reto;1;62,5;9;
`;
  const reply = `Sure! Here's the mapping:
\`\`\`json
{
  “format”: “liftlog-history-mapping”, “version”: 1,
  “columns”: {“date”: “Data”, “workout”: “Treino”, “exercise”: “Exercício”, “setOrder”: “Série”, “weight”: “Carga (kg)”, “reps”: “Reps”, “notes”: “Obs”},
  “dateFormat”: “DMY”, “weightUnit”: “kg”,
  “exerciseNames”: [{“source”: “Supino reto”, “liftlog”: “Barbell Bench Press”}, {“source”: “Agachamento livre”, “liftlog”: “Back Squat”}],
}
\`\`\``;
  it('reads a chat reply (smart quotes, trailing comma) and applies it', () => {
    const m = parseMappingText(reply);
    const p = applyMapping(parseCsv(CSV), m, 'kg');
    expect(p.workouts.map((w) => [w.name, w.sets.length])).toEqual([['A', 2], ['B', 1], ['A', 1]]);
    expect(p.workouts[0].sets[1].weight).toBe(62.5);
    expect(p.workouts[0].startedAt).toBe(ts(2022, 2, 14, 12));
    expect(p.workouts[1].startedAt).toBe(ts(2022, 2, 14, 12, 1)); // second workout same day
  });
  it('builds instructions with samples, not the whole file', () => {
    const t = buildHistoryInstructions(parseCsv(CSV), ['Supino reto', 'Agachamento livre'], lib, 'kg');
    expect(t).toContain('Data,Treino,Exercício');
    expect(t).toContain('- Supino reto');
    expect(t).toContain('- Back Squat (Barbell)');
  });
  it('explains a wrong column', () => {
    expect(() => applyMapping(parseCsv(CSV), { columns: { date: 'Date', exercise: 'Exercício', reps: 'Reps' } }, 'kg')).toThrow(/"Date" não encontrada/);
  });
});

describe('writing history', () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
  });
  it('imports, skips duplicates, recomputes PRs, exports and undoes', async () => {
    const table = parseCsv(STRONG);
    const det = detectPreset(table[0])!;
    const parsed = applyMapping(table, { ...det.mapping, weightUnit: 'kg' }, 'kg');
    const resolve = (n: string) => matchExercise(n, lib).exerciseId!;
    const r1 = await importHistory(parsed, resolve, [], 'strong.csv');
    expect(r1).toMatchObject({ workouts: 2, sets: 6, duplicates: 0 });
    const r2 = await importHistory(parsed, resolve, [], 'strong.csv');
    expect(r2).toMatchObject({ workouts: 0, duplicates: 2 });

    const bench = await db.setLogs.where('exerciseId').equals('ex_barbell_bench_press').sortBy('completedAt');
    expect(bench.map((s) => s.prFlags ?? [])).toEqual([[], [], []]); // first working set = baseline, 2nd isn't better
    const squat = await db.setLogs.where('exerciseId').equals('ex_back_squat').sortBy('completedAt');
    expect(squat[1].prFlags).toBeUndefined();

    const csv = await exportHistoryCsv();
    const again = parseCsv(csv);
    expect(detectPreset(again[0])!.preset.id).toBe('liftlog');
    const back = applyMapping(again, detectPreset(again[0])!.mapping, 'kg');
    expect(back.workouts.map((w) => w.sets.length)).toEqual([4, 2]);
    expect(back.workouts[0].endedAt! - back.workouts[0].startedAt).toBe(65 * 60000);

    const [batch] = await listImports();
    expect(batch.workouts).toBe(2);
    await undoImport(batch.importId);
    expect(await db.workouts.count()).toBe(0);
    expect(await db.setLogs.count()).toBe(0);
  });
});

describe('overlapping apps', () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
  });
  it('can skip workouts on days that already have one', async () => {
    const { countSameDayOverlaps } = await import('../lib/historyStore');
    const resolve = (n: string) => matchExercise(n, lib).exerciseId!;
    const a = applyMapping(parseCsv('Date,Workout Name,Exercise Name,Set Order,Weight,Reps\n2024-05-01 18:00:00,Push,Bench Press (Barbell),1,100,5\n'), detectPreset(['Date', 'Workout Name', 'Exercise Name', 'Set Order', 'Weight', 'Reps'])!.mapping, 'kg');
    await importHistory(a, resolve, [], 'boostcamp');
    const hevy = `"title","start_time","end_time","exercise_title","set_index","set_type","weight_kg","reps"
"Chest day","1 May 2024, 18:03","1 May 2024, 19:00","Bench Press (Barbell)",0,"normal",100,5
"Legs","3 May 2024, 18:00","3 May 2024, 19:00","Squat (Barbell)",0,"normal",120,5
`;
    const t = parseCsv(hevy);
    const b = applyMapping(t, detectPreset(t[0])!.mapping, 'kg');
    expect(await countSameDayOverlaps(b)).toBe(1);
    const r = await importHistory(b, resolve, [], 'hevy', { skipDaysWithWorkouts: true });
    expect(r).toMatchObject({ workouts: 1, duplicates: 1 });
  });
});
