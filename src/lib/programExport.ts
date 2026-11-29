import type { Exercise, Program, ProgramExercise, ProgressionRule, SetPrescription } from '../db/types';
import { EQUIPMENT_LABEL } from './labels';
import { FORMAT_ID, FORMAT_VERSION } from './programFormat';
import { summarizeSets } from './program';

type Json = Record<string, unknown>;

function progressionJson(p?: ProgressionRule): Json | undefined {
  if (!p) return undefined;
  if (p.type === 'double' || p.type === 'linear') return { type: p.type, increment: p.weightIncrement };
  if (p.type === 'rpe') return { type: 'rpe', percentPerRpe: p.percentPerRpe };
  return { type: 'none' };
}

const repsStr = (s: SetPrescription) =>
  s.type === 'amrap' ? (s.repMin > 1 ? `${s.repMin}+` : 'AMRAP') : s.repMin === s.repMax ? s.repMin : `${s.repMin}-${s.repMax}`;

/** Compact set description: {sets:3, reps:"6-10", rpe:8} when uniform, else a list. */
function setsJson(sets: SetPrescription[]): Json {
  const first = sets[0];
  const uniform =
    first &&
    sets.every(
      (s) => s.type === 'working' && s.repMin === first.repMin && s.repMax === first.repMax && s.targetRpe === first.targetRpe && s.percent1RM === first.percent1RM,
    );
  if (uniform) {
    return clean({ sets: sets.length, reps: repsStr(first), rpe: first.targetRpe, percent: first.percent1RM });
  }
  return {
    sets: sets.map((s) => clean({ reps: repsStr(s), rpe: s.targetRpe, percent: s.percent1RM, type: s.type === 'working' || s.type === 'amrap' ? undefined : s.type })),
  };
}

function clean(o: Json): Json {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== '' && v !== null));
}

const setsKey = (sets: SetPrescription[]) => JSON.stringify(setsJson(sets));

/** Program → LiftLog Program Format JSON (lossless for structure and per-week differences). */
export function programToJson(p: Program, exName: (id: string) => string): Json {
  const days = (p.weeks[0]?.days ?? []).map((day) => {
    // Every slot that appears in this day in any week, in first-seen order.
    const slots: ProgramExercise[] = [];
    for (const w of p.weeks) {
      for (const e of w.days.find((d) => d.dayKey === day.dayKey)?.exercises ?? []) {
        if (!slots.some((s) => s.slotKey === e.slotKey)) slots.push(e);
      }
    }
    const exercises = slots.map((slotAny) => {
      const base = day.exercises.find((e) => e.slotKey === slotAny.slotKey) ?? slotAny;
      const out: Json = clean({
        exercise: exName(base.exerciseId),
        ...setsJson(base.sets),
        rest: base.restSec,
        superset: base.supersetGroup,
        notes: base.notes,
        progression: progressionJson(base.progression),
      });
      const byWeek: Json = {};
      p.weeks.forEach((w, wi) => {
        const inWeek = w.days.find((d) => d.dayKey === day.dayKey)?.exercises.find((e) => e.slotKey === base.slotKey);
        if (!inWeek) {
          byWeek[String(wi + 1)] = { skip: true };
          return;
        }
        if (inWeek === base) return;
        const diff: Json = {};
        if (inWeek.exerciseId !== base.exerciseId) diff.exercise = exName(inWeek.exerciseId);
        if (setsKey(inWeek.sets) !== setsKey(base.sets)) Object.assign(diff, setsJson(inWeek.sets));
        if (inWeek.restSec !== base.restSec && inWeek.restSec != null) diff.rest = inWeek.restSec;
        if (inWeek.supersetGroup !== base.supersetGroup && inWeek.supersetGroup) diff.superset = inWeek.supersetGroup;
        if (Object.keys(diff).length) byWeek[String(wi + 1)] = diff;
      });
      if (Object.keys(byWeek).length) out.byWeek = byWeek;
      return out;
    });
    return { name: day.name, exercises };
  });

  const deloadWeeks = p.weeks.map((w, i) => (w.isDeload ? i + 1 : 0)).filter(Boolean);
  return clean({
    format: FORMAT_ID,
    version: FORMAT_VERSION,
    name: p.name,
    description: p.description,
    weeks: p.weeks.length,
    currentWeek: p.currentWeekIndex > 0 ? p.currentWeekIndex + 1 : undefined,
    progression: progressionJson(p.progression),
    deloadWeeks: deloadWeeks.length ? deloadWeeks : undefined,
    // Deload changes are already written out per week.
    autoDeload: deloadWeeks.length ? false : undefined,
    days,
  });
}

export function programToMarkdown(p: Program, exMap: Map<string, Exercise>): string {
  const name = (id: string) => exMap.get(id)?.name ?? id;
  const json = programToJson(p, name);
  const lines: string[] = [`# ${p.name}`, ''];
  if (p.description) lines.push(p.description, '');
  lines.push(`${p.weeks.length} weeks · ${p.weeks[0]?.days.length ?? 0} days per week`, '');
  (p.weeks[0]?.days ?? []).forEach((d) => {
    lines.push(`## ${d.name}`);
    d.exercises.forEach((e) => lines.push(`- ${e.supersetGroup ? `(${e.supersetGroup}) ` : ''}${name(e.exerciseId)} — ${summarizeSets(e.sets)}`));
    lines.push('');
  });
  const deloads = p.weeks.map((w, i) => (w.isDeload ? i + 1 : 0)).filter(Boolean);
  if (deloads.length) lines.push(`Deload: week ${deloads.join(', ')}`, '');
  lines.push('_Week 1 shown. Later weeks are in the data below._', '', '```json', JSON.stringify(json, null, 2), '```', '');
  return lines.join('\n');
}

export function downloadText(filename: string, text: string, type = 'text/markdown') {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Fallback for browsers that block the async clipboard API
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  }
}

export const fileSafe = (s: string) => s.replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-').toLowerCase() || 'program';

// ---------------------------------------------------------------- instructions for an AI chat

const EXAMPLE = {
  format: 'liftlog-program',
  version: 1,
  name: 'Upper/Lower Hypertrophy',
  description: '4 days per week, 6-week block with a deload.',
  weeks: 6,
  progression: { type: 'double', increment: 2.5 },
  rpeRamp: 0.5,
  deloadWeeks: [6],
  days: [
    {
      name: 'Upper A',
      exercises: [
        { exercise: 'Barbell Bench Press', sets: 3, reps: '6-8', rpe: 7, rest: 180 },
        { exercise: 'Chest-Supported Row', sets: 3, reps: '8-12', rpe: 7, rest: 120 },
        { exercise: 'Dumbbell Lateral Raise', sets: 3, reps: '12-15', rpe: 8, superset: 'A' },
        { exercise: 'Triceps Pushdown', sets: 3, reps: '10-15', rpe: 8, superset: 'A' },
      ],
    },
    {
      name: 'Lower A',
      exercises: [
        {
          exercise: 'Back Squat',
          sets: 3,
          reps: '5-7',
          rpe: 7,
          rest: 240,
          byWeek: { '4': { sets: 4 }, '5': { sets: 4, reps: '4-6' } },
        },
        { exercise: 'Romanian Deadlift', sets: 3, reps: '8-10', rir: 3 },
        {
          exercise: 'Seated Leg Curl',
          sets: [{ reps: '10-12', rpe: 8 }, { reps: '10-12', rpe: 9 }, { reps: '12+', type: 'drop' }],
        },
      ],
    },
  ],
};

export function buildAIInstructions(library: Exercise[], unit: 'kg' | 'lb', opts: { current?: string; source?: string } = {}): string {
  const { current, source } = opts;
  const names = library
    .filter((e) => !e.archived)
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((e) => `- ${e.name} (${EQUIPMENT_LABEL[e.equipment]})`)
    .join('\n');

  const intro = source
    ? `I use a workout app called LiftLog. Below is a training program from a spreadsheet or document. Please convert it into LiftLog's import format, described below. Keep the author's days, exercises, sets, reps, effort targets and week-to-week changes. Tell me about anything you had to guess.

MY PROGRAM (each line is a spreadsheet row, cells separated by " | "):
${source}
`
    : current
    ? `I use a workout app called LiftLog. Below is my current program in LiftLog's import format. Please modify it as I describe, then give me the complete updated program in the same format.

WHAT I WANT CHANGED (edit this before sending):
-

MY CURRENT PROGRAM:
${current}
`
    : `I use a workout app called LiftLog. Please design a training program for me and give it to me in LiftLog's import format, described below. Ask me questions first if anything important is missing.

ABOUT ME (edit this before sending):
- Goal (strength, muscle, both):
- Training days per week and session length:
- Experience level:
- Equipment available:
- Injuries or exercises to avoid:
- Program length in weeks:
`;

  return `${intro}
=== LIFTLOG IMPORT FORMAT ===
Reply with ONE Markdown document: a short readable overview, then exactly ONE \`\`\`json code block with the program. Valid JSON only: no comments, no trailing commas.

Top-level fields:
- "format": "liftlog-program", "version": 1 (required as written)
- "name" (text), "description" (text, optional)
- "weeks": number of weeks in the block, including deloads
- "days": the training days, each {"name", "exercises": [...]}. Days are written once and repeat every week.
- "progression" (optional): how loads progress between sessions. {"type":"double","increment":2.5} = add reps until the top of the range on every set, then add weight. Other types: "linear" (with "increment"), "rpe" (with "percentPerRpe"), "none".
- "rpeRamp" (optional): RPE added to every working set each week, e.g. 0.5 turns @7 into 7.5, 8, 8.5...
- "deloadWeeks" (optional): e.g. [6]. On those weeks LiftLog automatically halves the sets and lowers RPE by 2.
- "currentWeek" (optional): week to start on, when continuing a program part-way through (e.g. 5).

Each exercise:
- "exercise": name. Use names EXACTLY from the library list below whenever possible.
- "sets": number of sets, plus "reps" ("8" or a range "6-10"; "8+" means AMRAP), and an effort target as either "rpe" (6-10, where 10 = failure) or "rir" (reps in reserve, 0-4).
- Or "sets" as a list when sets differ, e.g. [{"reps":"5","rpe":8},{"reps":"8+","type":"amrap"}]. Set "type" can be "working" (default), "amrap" or "drop".
- "percent" (optional): percent of 1-rep max instead of RPE, e.g. 75.
- "rest" (optional): seconds between sets.
- "superset" (optional): a letter. Exercises next to each other with the same letter in a day are done as a superset.
- "notes" (optional): cues, tempo, setup.
- "progression" (optional): overrides the program-level progression for this exercise.
- "byWeek" (optional): changes for specific weeks, keyed by week number. Example: {"4":{"sets":4,"reps":"4-6","rpe":8.5}}. Can also contain "exercise" to rotate an exercise, or {"skip":true} to leave it out that week.

Rules:
- Do NOT write weights. LiftLog suggests loads from my logged history (units: ${unit}).
- Do NOT add warm-up sets for barbell lifts. LiftLog adds 5/3/1-style warm-ups automatically.
- If you need an exercise that isn't in the library, add a top-level "newExercises" list: [{"name":"Pin Squat","equipment":"barbell","mechanic":"compound","primary":["quads"],"secondary":["glutes"]}]. Equipment: ${['barbell', 'dumbbell', 'machine', 'cable', 'smith', 'bodyweight', 'kettlebell', 'ez_bar', 'trap_bar', 'band', 'other'].join(', ')}. Muscles: chest, lats, upper_back, traps, front_delts, side_delts, rear_delts, biceps, triceps, forearms, abs, obliques, lower_back, glutes, quads, hamstrings, adductors, abductors, calves, neck.

Example:
\`\`\`json
${JSON.stringify(EXAMPLE, null, 2)}
\`\`\`

=== MY EXERCISE LIBRARY ===
${names}
`;
}
