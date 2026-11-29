import { describe, expect, it } from 'vitest';
import {
  addDayToAllWeeks,
  applyRpeRamp,
  copyWeekForward,
  createProgram,
  forkProgram,
  makeDeload,
  newSlot,
  swapSlotExercise,
} from '../lib/program';
import type { Program } from '../db/types';

function withSlot(p: Program): Program {
  const slot = newSlot('ex_back_squat', 4);
  p.weeks[0].days[0].exercises.push(slot);
  return p;
}

describe('program helpers', () => {
  it('creates weeks sharing day keys', () => {
    const p = createProgram('Test', 4, ['A', 'B']);
    expect(p.weeks).toHaveLength(4);
    const keys = p.weeks.map((w) => w.days.map((d) => d.dayKey).join());
    expect(new Set(keys).size).toBe(1);
    expect(new Set(p.weeks.map((w) => w.days[0].id)).size).toBe(4);
  });

  it('copies a week forward with the same slot keys but fresh ids', () => {
    const p = copyWeekForward(withSlot(createProgram('T', 3, ['A'])), 0);
    const slots = p.weeks.map((w) => w.days[0].exercises[0]);
    expect(slots.every(Boolean)).toBe(true);
    expect(new Set(slots.map((s) => s.slotKey)).size).toBe(1);
    expect(new Set(slots.map((s) => s.id)).size).toBe(3);
    expect(new Set(slots.flatMap((s) => s.sets.map((x) => x.id))).size).toBe(12);
  });

  it('applies an RPE ramp and skips deloads', () => {
    let p = withSlot(createProgram('T', 5, ['A']));
    p.weeks[0].days[0].exercises[0].sets.forEach((s) => (s.targetRpe = 7));
    p = makeDeload(p, 4);
    p = applyRpeRamp(p, 0, 0.5);
    const rpe = p.weeks.map((w) => w.days[0].exercises[0]?.sets[0].targetRpe);
    expect(rpe.slice(0, 4)).toEqual([7, 7.5, 8, 8.5]);
    expect(p.weeks[4].isDeload).toBe(true);
  });

  it('deload halves working sets and drops RPE by 2', () => {
    const p = makeDeload(withSlot(createProgram('T', 1, ['A'])), 0);
    const sets = p.weeks[0].days[0].exercises[0].sets;
    expect(sets).toHaveLength(2);
    expect(sets[0].targetRpe).toBe(6);
  });

  it('swaps an exercise for remaining weeks only', () => {
    let p = copyWeekForward(withSlot(createProgram('T', 4, ['A'])), 0);
    const key = p.weeks[0].days[0].exercises[0].slotKey;
    p = swapSlotExercise(p, key, 'ex_hack_squat', 1, true);
    expect(p.weeks.map((w) => w.days[0].exercises[0].exerciseId)).toEqual([
      'ex_back_squat',
      'ex_hack_squat',
      'ex_hack_squat',
      'ex_hack_squat',
    ]);
  });

  it('fork regenerates identities but keeps structure', () => {
    const src = copyWeekForward(withSlot(createProgram('T', 2, ['A'])), 0);
    const f = forkProgram(src);
    expect(f.id).not.toBe(src.id);
    expect(f.parentProgramId).toBe(src.id);
    const fk = f.weeks.map((w) => w.days[0].exercises[0].slotKey);
    expect(fk[0]).toBe(fk[1]); // still linked across weeks
    expect(fk[0]).not.toBe(src.weeks[0].days[0].exercises[0].slotKey);
  });

  it('adds a day to every week with one dayKey', () => {
    const p = addDayToAllWeeks(createProgram('T', 3, ['A']), 'B');
    expect(new Set(p.weeks.map((w) => w.days[1].dayKey)).size).toBe(1);
  });
});
