import { describe, expect, it } from 'vitest';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { seedExercises } from '../db/seed';
import { aiProgramSchema, aiProgramToFile, type AiProgram } from '../lib/ai';
import { matchExercise } from '../lib/exerciseMatch';
import { buildProgram } from '../lib/programFormat';

const lib = seedExercises();
const resolve = (name: string) => matchExercise(name, lib).exerciseId ?? `new:${name}`;

const sample: AiProgram = {
  name: 'PPL from spreadsheet',
  description: null,
  weeks: 4,
  progression: { type: 'double', increment: 2.5, percentPerRpe: null },
  rpeRamp: null,
  deloadWeeks: [4],
  days: [
    {
      name: 'Push',
      exercises: [
        {
          exercise: 'Barbell Bench Press', sets: 3, reps: '6-8', rpe: 7, percent1RM: null, restSeconds: 180, superset: null, notes: null,
          setList: [],
          weekChanges: [
            { week: 2, sets: null, reps: null, rpe: 8, exercise: null, skip: false },
            { week: 3, sets: 4, reps: '5-7', rpe: 8.5, exercise: null, skip: false },
          ],
        },
        {
          exercise: 'Cable Lateral Raise', sets: 0, reps: '12-15', rpe: null, percent1RM: null, restSeconds: null, superset: 'A', notes: 'slow negatives',
          setList: [{ reps: '12-15', rpe: 8, type: 'working' }, { reps: '15+', rpe: null, type: 'drop' }],
          weekChanges: [],
        },
        {
          exercise: 'JM Press', sets: 2, reps: '8-10', rpe: 8, percent1RM: null, restSeconds: null, superset: 'A', notes: null,
          setList: [], weekChanges: [{ week: 4, sets: null, reps: null, rpe: null, exercise: null, skip: true }],
        },
      ],
    },
  ],
  newExercises: [{ name: 'JM Press', equipment: 'barbell', mechanic: 'compound', primary: ['triceps'], secondary: ['chest'] }],
  notes: ['Assumed RIR 2 means RPE 8.'],
};

describe('AI structured output', () => {
  it('produces a JSON schema the SDK accepts', () => {
    const fmt = betaZodOutputFormat(aiProgramSchema);
    const json = JSON.stringify(fmt);
    expect(json).toContain('"weekChanges"');
  });

  it('converts the AI program into a valid LiftLog program', () => {
    const file = aiProgramToFile(sample);
    expect(file.days[0].exercises[0].byWeek).toEqual({ '2': { rpe: 8 }, '3': { sets: 4, reps: '5-7', rpe: 8.5 } });
    const { program } = buildProgram(file, resolve);
    const bench = (w: number) => program.weeks[w].days[0].exercises[0];
    expect(bench(0).sets.map((s) => s.targetRpe)).toEqual([7, 7, 7]);
    expect(bench(1).sets[0].targetRpe).toBe(8);
    expect(bench(2).sets).toHaveLength(4);
    expect(program.weeks[3].isDeload).toBe(true);
    const raise = program.weeks[0].days[0].exercises[1];
    expect(raise.sets.map((s) => s.type)).toEqual(['working', 'drop']);
    expect(raise.supersetGroup).toBe('A');
    expect(program.weeks[3].days[0].exercises.map((e) => e.exerciseId)).not.toContain('new:JM Press');
    expect(program.weeks[0].days[0].exercises[2].exerciseId).toBe('new:JM Press');
  });
});
