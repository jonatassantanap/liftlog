import { describe, expect, it } from 'vitest';
import { seedExercises } from '../db/seed';
import { draftExercise, matchExercise } from '../lib/exerciseMatch';
import { applyRpeRamp, createProgram, makeDeload, newSlot } from '../lib/program';
import { buildAIInstructions, programToJson, programToMarkdown } from '../lib/programExport';
import { buildProgram, parseProgramText, parseReps, parseRest, ProgramFormatError, referencedExercises } from '../lib/programFormat';

const lib = seedExercises();
const resolve = (name: string, id?: string) => matchExercise(name, lib, id).exerciseId ?? `new:${name}`;

const SAMPLE = `# My plan

Some overview text the AI wrote.

\`\`\`json
{
  "format": "liftlog-program",
  "version": 1,
  "name": "Test Block",
  "weeks": 4,
  "progression": {"type": "double", "increment": 2.5},
  "rpeRamp": 0.5,
  "deloadWeeks": [4],
  "days": [
    {"name": "Lower", "exercises": [
      {"exercise": "Back Squat", "sets": 3, "reps": "5-7", "rpe": 7, "rest": "3 min",
       "byWeek": {"3": {"sets": 4, "reps": "4-6", "rpe": 8.5}}},
      {"exercise": "RDL", "sets": 2, "reps": 10, "rir": 3},
      {"exercise": "Leg Curl", "sets": [{"reps": "10-12", "rpe": 8}, {"reps": "12+", "type": "drop"}]}
    ]},
    {"name": "Upper", "exercises": [
      {"exercise": "DB Bench Press", "sets": 3, "reps": "8-12", "rpe": 8, "superset": "a"},
      {"exercise": "Seated Cable Row", "sets": 3, "reps": "8-12", "rpe": 8, "superset": "a",
       "byWeek": {"2": {"exercise": "Chest-Supported Row"}, "4": {"skip": true}}}
    ]}
  ]
}
\`\`\`
`;

describe('parsing', () => {
  it('reads the json block from markdown', () => {
    const f = parseProgramText(SAMPLE);
    expect(f.name).toBe('Test Block');
    expect(f.days).toHaveLength(2);
  });

  it('forgives smart quotes, comments and trailing commas', () => {
    const messy = '```json\n{\n  “name”: “Messy”,\n  // a comment\n  "weeks": "3",\n  "days": [{"name": "A", "exercises": [{"exercise": "Squat",},],},],\n}\n```';
    const f = parseProgramText(messy);
    expect(f.name).toBe('Messy');
    expect(f.weeks).toBe(3);
  });

  it('gives readable errors', () => {
    expect(() => parseProgramText('just some text')).toThrow(ProgramFormatError);
    try {
      parseProgramText('{"name":"x","weeks":2,"days":[{"name":"A","exercises":[{"sets":3}]}]}');
    } catch (e) {
      expect((e as Error).message).toMatch(/days\[1\]\.exercises\[1\]\.exercise/);
    }
  });

  it('parses reps and rest shorthands', () => {
    expect(parseReps('6–10')).toEqual({ min: 6, max: 10, amrap: false });
    expect(parseReps('8+')).toEqual({ min: 8, max: 8, amrap: true });
    expect(parseReps('AMRAP').amrap).toBe(true);
    expect(parseRest('3 min')).toBe(180);
    expect(parseRest('90s')).toBe(90);
    expect(parseRest('2-3 min')).toBe(180);
  });
});

describe('building', () => {
  const { program, warnings } = buildProgram(parseProgramText(SAMPLE), resolve);
  const squat = (w: number) => program.weeks[w].days[0].exercises[0];

  it('creates every week with shared keys', () => {
    expect(warnings).toEqual([]);
    expect(program.weeks).toHaveLength(4);
    expect(new Set(program.weeks.map((w) => w.days[0].dayKey)).size).toBe(1);
    expect(new Set(program.weeks.map((w) => squat(program.weeks.indexOf(w)).slotKey)).size).toBe(1);
    expect(squat(0).restSec).toBe(180);
  });

  it('applies the RPE ramp, byWeek overrides and auto deload', () => {
    expect(squat(0).sets.map((s) => s.targetRpe)).toEqual([7, 7, 7]);
    expect(squat(1).sets[0].targetRpe).toBe(7.5);
    expect(squat(2).sets).toHaveLength(4); // byWeek 3
    expect(squat(2).sets[0]).toMatchObject({ repMin: 4, repMax: 6, targetRpe: 8.5 }); // explicit rpe, no ramp
    expect(program.weeks[3].isDeload).toBe(true);
    expect(squat(3).sets).toHaveLength(2); // 3 → 2
    expect(squat(3).sets[0].targetRpe).toBe(5); // 7 - 2
  });

  it('handles rir, set lists, supersets, swaps and skips', () => {
    const rdl = program.weeks[0].days[0].exercises[1];
    expect(rdl.exerciseId).toBe('ex_romanian_deadlift');
    expect(rdl.sets[0].targetRpe).toBe(7);
    const curl = program.weeks[0].days[0].exercises[2];
    expect(curl.sets.map((s) => s.type)).toEqual(['working', 'drop']);
    const row = (w: number) => program.weeks[w].days[1].exercises.find((e) => e.supersetGroup === 'A' && e.exerciseId !== 'ex_dumbbell_bench_press');
    expect(program.weeks[0].days[1].exercises[0].supersetGroup).toBe('A');
    expect(row(0)?.exerciseId).toBe('ex_seated_cable_row');
    expect(row(1)?.exerciseId).toBe('ex_chest_supported_row');
    expect(program.weeks[3].days[1].exercises).toHaveLength(1);
  });

  it('lists referenced exercises including weekly swaps', () => {
    expect(referencedExercises(parseProgramText(SAMPLE)).map((r) => r.name)).toContain('Chest-Supported Row');
  });
});

describe('matching', () => {
  it.each([
    ['Barbell Bench Press', 'exact', 'ex_barbell_bench_press'],
    ['barbell bench press', 'exact', 'ex_barbell_bench_press'],
    ['RDL', 'exact', 'ex_romanian_deadlift'],
    ['DB Bench Press', 'exact', 'ex_dumbbell_bench_press'],
    ['Bench Press', 'alias', 'ex_barbell_bench_press'],
    ['OHP', 'exact', 'ex_overhead_press'],
    ['Lateral Raises', 'alias', 'ex_dumbbell_lateral_raise'],
    ['Pull-ups', 'exact', 'ex_pull_up'],
    ['Seated Hamstring Curl', 'fuzzy', 'ex_seated_leg_curl'],
  ])('%s → %s', (name, status, id) => {
    const m = matchExercise(name, lib);
    expect(m.status).toBe(status);
    expect(m.exerciseId).toBe(id);
  });

  it('reports unknown exercises and drafts them sensibly', () => {
    expect(matchExercise('Zercher Carry', lib).status).toBe('none');
    const d = draftExercise('Spider Curl');
    expect(d).toMatchObject({ equipment: 'other', mechanic: 'isolation', primaryMuscles: ['biceps'] });
    const h = draftExercise('Pin Squat', { name: 'Pin Squat', equipment: 'barbell', primary: ['Quads'], secondary: ['glutes'] });
    expect(h).toMatchObject({ equipment: 'barbell', primaryMuscles: ['quads'], secondaryMuscles: ['glutes'] });
  });
});

describe('export round trip', () => {
  it('re-imports to the same structure', () => {
    let p = createProgram('Round Trip', 5, ['A', 'B']);
    const s1 = newSlot('ex_back_squat', 3);
    s1.sets = s1.sets.map((s) => ({ ...s, repMin: 5, repMax: 7, targetRpe: 7 }));
    s1.restSec = 240;
    const s2 = newSlot('ex_dumbbell_lateral_raise', 3);
    s2.supersetGroup = 'A';
    s2.sets[2] = { ...s2.sets[2], type: 'drop' };
    p.weeks[0].days[0].exercises.push(s1, s2);
    p = applyRpeRamp(p, 0, 0.5);
    p = makeDeload(p, 4);
    p.weeks[2].days[0].exercises[0].exerciseId = 'ex_front_squat';

    const exName = (id: string) => lib.find((e) => e.id === id)!.name;
    const text = programToMarkdown(p, new Map(lib.map((e) => [e.id, e])));
    expect(text).toContain('```json');
    const back = buildProgram(parseProgramText(text), resolve).program;

    const shape = (x: typeof p) =>
      x.weeks.map((w) => ({
        deload: w.isDeload,
        days: w.days.map((d) => ({
          name: d.name,
          ex: d.exercises.map((e) => ({
            ex: exName(e.exerciseId), ss: e.supersetGroup, rest: e.restSec,
            sets: e.sets.map((s) => [s.type, s.repMin, s.repMax, s.targetRpe]),
          })),
        })),
      }));
    expect(shape(back)).toEqual(shape(p));
    expect(programToJson(p, exName).weeks).toBe(5);
  });

  it('builds instructions that contain the library and format', () => {
    const t = buildAIInstructions(lib, 'kg');
    expect(t).toContain('"format": "liftlog-program"');
    expect(t).toContain('- Back Squat (Barbell)');
    expect(t).toContain('ABOUT ME');
    // The embedded example must itself be importable.
    const example = t.slice(t.lastIndexOf('```json'));
    expect(() => parseProgramText(example)).not.toThrow();
  });
});

describe('docs example', () => {
  it('imports with every exercise matched exactly', async () => {
    const text = (await import('../../docs/examples/upper-lower-hypertrophy.md?raw')).default;
    const f = parseProgramText(text);
    const statuses = referencedExercises(f).map((r) => [r.name, matchExercise(r.name, lib).status]);
    expect(statuses.filter(([, s]) => s !== 'exact')).toEqual([]);
    const p = buildProgram(f, resolve).program;
    expect(p.weeks).toHaveLength(6);
    expect(p.weeks[5].isDeload).toBe(true);
  });
});

describe('spreadsheet instructions', () => {
  it('embeds the sheet text and the format', () => {
    const t = buildAIInstructions(lib, 'kg', { source: 'Push | Bench press | 3 | 6-8' });
    expect(t).toContain('MY PROGRAM');
    expect(t).toContain('Push | Bench press | 3 | 6-8');
    expect(t).toContain('LIFTLOG IMPORT FORMAT');
    expect(t).not.toContain('ABOUT ME');
  });
});

describe('currentWeek', () => {
  it('starts mid-program and round-trips', () => {
    const f = parseProgramText('{"name":"X","weeks":12,"currentWeek":5,"days":[{"name":"A","exercises":[{"exercise":"Leg Press","sets":3,"reps":"8-12"}]}]}');
    const p = buildProgram(f, resolve).program;
    expect(p.currentWeekIndex).toBe(4);
    const exName = (id: string) => lib.find((e) => e.id === id)!.name;
    expect(programToJson(p, exName).currentWeek).toBe(5);
  });
});
