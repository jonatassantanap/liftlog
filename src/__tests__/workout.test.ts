import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../db/db';
import { copyWeekForward, createProgram, newSlot } from '../lib/program';
import { addSet, completeSet, finishWorkout, setDefaultRest, setWorkoutRest, startProgramWorkout, swapWorkoutExercise } from '../lib/workout';

async function setup() {
  let p = createProgram('Block', 2, ['A']);
  const slot = newSlot('ex_back_squat', 2);
  slot.sets = slot.sets.map((s) => ({ ...s, repMin: 5, repMax: 8, targetRpe: 8 }));
  p.weeks[0].days[0].exercises.push(slot);
  p = copyWeekForward(p, 0);
  p.status = 'active';
  await db.programs.add(p);
  return p;
}

describe('workout flow', () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
  });

  it('starts from the program with 5/3/1 warm-ups and suggests progression next time', async () => {
    const p = await setup();
    const dayKey = p.weeks[0].days[0].dayKey;
    const id = await startProgramWorkout(p.id, 0, dayKey);
    let logs = await db.setLogs.where('workoutId').equals(id).sortBy('order');
    expect(logs.filter((l) => l.type === 'warmup')).toHaveLength(3); // squat is compound → 5/3/1 warm-ups
    expect(logs.filter((l) => l.type === 'working')).toHaveLength(2);

    for (const l of logs.filter((x) => x.type === 'working')) await completeSet({ ...l, weight: 100, reps: 8, rpe: 8 }, { e1rmFormula: 'epley' });
    const res = await finishWorkout(id);
    expect(res.advancedToWeek).toBe(1); // only day of week 1 done → week 2
    logs = await db.setLogs.where('workoutId').equals(id).toArray();
    expect(logs).toHaveLength(2); // unchecked warm-ups removed
    expect(logs[0].e1rm).toBeCloseTo(126.7, 1);

    const id2 = await startProgramWorkout(p.id, 1, dayKey);
    const next = await db.setLogs.where('workoutId').equals(id2).sortBy('order');
    const work = next.filter((l) => l.type === 'working');
    expect(work[0].suggestedWeight).toBe(102.5); // hit 8/8 on all sets → +2.5
    expect(work[0].suggestedReps).toBe(5);
    const warm = next.filter((l) => l.type === 'warmup');
    // TM = 90% of e1RM 126.7 ≈ 114 → 40/50/60% ≈ 45 / 55 / 67.5 (rounded down)
    expect(warm.map((l) => l.suggestedWeight)).toEqual([45, 55, 67.5]);
  });

  it('default rest beats the rest written in the program; "only this workout" does not stick', async () => {
    let p = createProgram('Block', 1, ['A', 'B']);
    p.weeks[0].days[0].exercises.push({ ...newSlot('ex_back_squat', 2), restSec: 90 });
    p.weeks[0].days[1].exercises.push({ ...newSlot('ex_back_squat', 2), restSec: 120 }, { ...newSlot('ex_bench_press', 2), restSec: 75 });
    p = copyWeekForward({ ...p, weeks: [...p.weeks, ...createProgram('x', 1, ['A']).weeks] }, 0);
    await db.programs.add(p);
    const [a, b] = p.weeks[0].days.map((d) => d.dayKey);
    const rest = async (id: string) => (await db.workouts.get(id))!.exercises.map((e) => e.restSec);

    const w1 = await startProgramWorkout(p.id, 0, a);
    await setWorkoutRest(w1, (await db.workouts.get(w1))!.exercises[0].id, 200);
    expect(await rest(w1)).toEqual([200]);
    expect(await rest(await startProgramWorkout(p.id, 0, b))).toEqual([120, 75]);

    await setDefaultRest('ex_back_squat', 150);
    expect(await rest(w1)).toEqual([150]); // the open workout too
    expect(await rest(await startProgramWorkout(p.id, 0, b))).toEqual([150, 75]); // other day, other exercise untouched
    expect(await rest(await startProgramWorkout(p.id, 1, a))).toEqual([150]); // next week
    expect((await db.exercises.get('ex_back_squat'))!.defaultRestSec).toBe(150);
  });

  it('a stray "Aq" set at the end of a barbell lift no longer blocks the 5/3/1 warm-ups', async () => {
    let p = createProgram('Block', 1, ['A']);
    const slot = newSlot('ex_back_squat', 3);
    slot.sets = slot.sets.map((s, i) => ({ ...s, repMin: 5, repMax: 5, type: i === 2 ? ('warmup' as const) : s.type })); // 3rd set flipped to Aq
    p.weeks[0].days[0].exercises.push(slot);
    p.status = 'active';
    await db.programs.add(p);
    const id = await startProgramWorkout(p.id, 0, p.weeks[0].days[0].dayKey);
    const logs = await db.setLogs.where('workoutId').equals(id).sortBy('order');
    expect(logs.map((l) => l.type)).toEqual(['warmup', 'warmup', 'warmup', 'working', 'working']);
    expect(logs.slice(0, 3).map((l) => l.warmupPercent)).toEqual([40, 50, 60]);
  });

  it('"+ Aquecimento" adds the 5/3/1 scheme before the work, then single warm-ups before the work', async () => {
    let p = createProgram('Block', 1, ['A']);
    p.weeks[0].days[0].exercises.push(newSlot('ex_back_squat', 2));
    p.status = 'active';
    await db.programs.add(p);
    const id = await startProgramWorkout(p.id, 0, p.weeks[0].days[0].dayKey);
    const weId = (await db.workouts.get(id))!.exercises[0].id;
    const order = async () => (await db.setLogs.where('workoutExerciseId').equals(weId).sortBy('order')).map((l) => l.type);
    // remove the automatic warm-ups, as if they had been deleted
    await db.setLogs.where('workoutExerciseId').equals(weId).filter((l) => l.type === 'warmup').delete();
    expect(await order()).toEqual(['working', 'working']);
    await addSet(id, weId, 'warmup');
    expect(await order()).toEqual(['warmup', 'warmup', 'warmup', 'working', 'working']);
    await addSet(id, weId, 'warmup');
    expect(await order()).toEqual(['warmup', 'warmup', 'warmup', 'warmup', 'working', 'working']);
  });

  it('swaps for remaining weeks and keeps the scheme', async () => {
    const p = await setup();
    const id = await startProgramWorkout(p.id, 0, p.weeks[0].days[0].dayKey);
    const w = await db.workouts.get(id);
    await swapWorkoutExercise(id, w!.exercises[0].id, 'ex_hack_squat', true);
    const w2 = await db.workouts.get(id);
    expect(w2!.exercises[0].exerciseId).toBe('ex_hack_squat');
    expect(w2!.exercises[0].swappedFromExerciseId).toBe('ex_back_squat');
    const logs = await db.setLogs.where('workoutId').equals(id).toArray();
    expect(logs.filter((l) => l.type === 'working').every((l) => l.targetRepMax === 8 && l.targetRpe === 8)).toBe(true);
    const prog = await db.programs.get(p.id);
    expect(prog!.weeks.map((wk) => wk.days[0].exercises[0].exerciseId)).toEqual(['ex_hack_squat', 'ex_hack_squat']);
  });
});
