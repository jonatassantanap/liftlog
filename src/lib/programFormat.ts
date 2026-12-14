/**
 * LiftLog Program Format (v1)
 *
 * A Markdown document with one ```json block. The JSON describes the training
 * days once; weeks are generated from that template with optional RPE ramps,
 * deload weeks and per-week overrides (`byWeek`). See docs/PROGRAM_FORMAT.md.
 */
import { z } from 'zod';
import type { Program, ProgramDay, ProgramExercise, ProgressionRule, SetPrescription, SetType } from '../db/types';
import { uid } from './id';

export const FORMAT_ID = 'liftlog-program';
export const FORMAT_VERSION = 1;

// ---------------------------------------------------------------- schema

const num = z.union([z.number(), z.string().trim().regex(/^-?\d+(\.\d+)?$/).transform(Number)]);
const reps = z.union([z.number(), z.string().trim().min(1)]);

const progressionSchema = z
  .object({
    type: z.enum(['double', 'linear', 'rpe', 'none']),
    increment: num.optional(),
    weightIncrement: num.optional(),
    percentPerRpe: num.optional(),
  })
  .strip();

const setSchema = z
  .object({
    reps,
    rpe: num.optional(),
    rir: num.optional(),
    percent: num.optional(),
    type: z.enum(['working', 'warmup', 'drop', 'amrap']).optional(),
  })
  .strip();

const exerciseFields = {
  exercise: z.string().trim().min(1),
  id: z.string().optional(),
  sets: z.union([num, z.array(setSchema).min(1)]).optional(),
  reps: reps.optional(),
  rpe: num.optional(),
  rir: num.optional(),
  percent: num.optional(),
  rest: z.union([num, z.string()]).optional(),
  superset: z.string().trim().max(2).optional(),
  notes: z.string().optional(),
  progression: progressionSchema.optional(),
};

const overrideSchema = z
  .object({ ...exerciseFields, exercise: exerciseFields.exercise.optional(), skip: z.boolean().optional() })
  .strip();

const exerciseSchema = z
  .object({ ...exerciseFields, byWeek: z.record(z.string(), overrideSchema).optional() })
  .strip();

const daySchema = z.object({ name: z.string().trim().min(1), exercises: z.array(exerciseSchema) }).strip();

const newExerciseSchema = z
  .object({
    name: z.string().trim().min(1),
    equipment: z.string().optional(),
    mechanic: z.string().optional(),
    primary: z.array(z.string()).optional(),
    secondary: z.array(z.string()).optional(),
  })
  .strip();

export const programFileSchema = z
  .object({
    format: z.string().optional(),
    version: num.optional(),
    name: z.string().trim().min(1),
    description: z.string().optional(),
    weeks: num.pipe(z.number().int().min(1).max(52)),
    /** Week to start on (1-based), e.g. when continuing a program mid-way. */
    currentWeek: num.optional(),
    progression: progressionSchema.optional(),
    rpeRamp: num.optional(),
    deloadWeeks: z.array(num).optional(),
    autoDeload: z.boolean().optional(),
    days: z.array(daySchema).min(1),
    newExercises: z.array(newExerciseSchema).optional(),
  })
  .strip();

export type ProgramFile = z.infer<typeof programFileSchema>;
export type ExerciseSpec = z.infer<typeof exerciseSchema>;
export type NewExerciseSpec = z.infer<typeof newExerciseSchema>;
type Override = z.infer<typeof overrideSchema>;

// ---------------------------------------------------------------- reading text

export class ProgramFormatError extends Error {}

/** Find the JSON payload in a Markdown/text document. */
export function extractJson(text: string): string {
  const t = text.replace(/^﻿/, '');
  const blocks = [...t.matchAll(/```[ \t]*([\w-]*)[^\n]*\n([\s\S]*?)```/g)];
  const preferred = blocks.find((b) => /^(json|liftlog|jsonc|json5)$/i.test(b[1])) ?? blocks.find((b) => b[2].trim().startsWith('{'));
  if (preferred) return preferred[2];
  const start = t.indexOf('{');
  const end = t.lastIndexOf('}');
  if (start >= 0 && end > start) return t.slice(start, end + 1);
  throw new ProgramFormatError('Nenhum programa encontrado. O texto deve ter um bloco ```json (ou ser o próprio JSON).');
}

/** JSON.parse that forgives what chat apps and phones commonly do to JSON. */
export function lenientJsonParse(src: string): unknown {
  const attempts = [
    (s: string) => s,
    // comments and trailing commas
    (s: string) => s.replace(/^\s*\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '').replace(/,(\s*[}\]])/g, '$1'),
    // smart quotes (iOS "smart punctuation" when pasting)
    (s: string) =>
      s
        .replace(/[“”„‟″]/g, '"')
        .replace(/[‘’]/g, "'")
        .replace(/^\s*\/\/.*$/gm, '')
        .replace(/,(\s*[}\]])/g, '$1'),
  ];
  let firstError: Error | null = null;
  for (const fix of attempts) {
    try {
      return JSON.parse(fix(src));
    } catch (e) {
      firstError ??= e as Error;
    }
  }
  throw new ProgramFormatError(`O bloco do programa não é um JSON válido (${firstError?.message ?? 'erro de leitura'}).`);
}

export function parseProgramText(text: string): ProgramFile {
  const data = lenientJsonParse(extractJson(text));
  const res = programFileSchema.safeParse(data);
  if (!res.success) {
    const msgs = res.error.issues.slice(0, 5).map((i) => `• ${formatPath(i.path)}: ${i.message}`);
    throw new ProgramFormatError(`O programa tem ${res.error.issues.length} problema(s):\n${msgs.join('\n')}`);
  }
  if (res.data.format && res.data.format !== FORMAT_ID) {
    throw new ProgramFormatError(`Formato desconhecido "${res.data.format}" (esperado "${FORMAT_ID}").`);
  }
  return res.data;
}

function formatPath(path: PropertyKey[]): string {
  if (!path.length) return 'program';
  return path.map((p, i) => (typeof p === 'number' ? `[${p + 1}]` : i ? `.${String(p)}` : String(p))).join('');
}

// ---------------------------------------------------------------- spec → prescriptions

const clampRpe = (v: number) => Math.max(5, Math.min(10, Math.round(v * 2) / 2));

/** "8" | 8 | "6-10" | "6–10" | "AMRAP" | "10+" → range and type hint. */
export function parseReps(r: number | string | undefined): { min: number; max: number; amrap: boolean } {
  if (r == null) return { min: 8, max: 12, amrap: false };
  if (typeof r === 'number') return { min: Math.max(1, Math.round(r)), max: Math.max(1, Math.round(r)), amrap: false };
  const s = r.toLowerCase();
  const amrap = /amrap|max|\+/.test(s);
  const nums = (s.match(/\d+/g) ?? []).map(Number).filter((n) => n > 0);
  if (!nums.length) return { min: amrap ? 1 : 8, max: amrap ? 20 : 12, amrap };
  const min = Math.min(...nums.slice(0, 2));
  const max = Math.max(...nums.slice(0, 2));
  return { min, max, amrap };
}

/** Rest as seconds: 90, "90", "90s", "2 min", "2-3 min" (upper bound). */
export function parseRest(r: number | string | undefined): number | undefined {
  if (r == null || r === '') return undefined;
  if (typeof r === 'number') return r;
  const nums = (r.match(/\d+(\.\d+)?/g) ?? []).map(Number);
  if (!nums.length) return undefined;
  const v = Math.max(...nums);
  return /min|m\b|'/.test(r.toLowerCase()) ? Math.round(v * 60) : Math.round(v);
}

function intensity(rpe?: number, rir?: number): number | undefined {
  if (rpe != null) return clampRpe(rpe);
  if (rir != null) return clampRpe(10 - rir);
  return undefined;
}

function toSet(s: { reps?: number | string; rpe?: number; rir?: number; percent?: number; type?: SetType }): SetPrescription {
  const r = parseReps(s.reps);
  return {
    id: uid(),
    type: s.type ?? (r.amrap ? 'amrap' : 'working'),
    repMin: r.min,
    repMax: r.max,
    targetRpe: intensity(s.rpe, s.rir),
    percent1RM: s.percent,
  };
}

function expandSets(spec: Partial<ExerciseSpec>): SetPrescription[] {
  if (Array.isArray(spec.sets)) return spec.sets.map(toSet);
  const n = Math.max(1, Math.min(20, Math.round((spec.sets as number | undefined) ?? 3)));
  return Array.from({ length: n }, () => toSet({ reps: spec.reps, rpe: spec.rpe, rir: spec.rir, percent: spec.percent }));
}

export function toProgressionRule(p: ProgramFile['progression'] | undefined, unit: 'kg' | 'lb'): ProgressionRule | undefined {
  if (!p) return undefined;
  const inc = p.increment ?? p.weightIncrement ?? (unit === 'kg' ? 2.5 : 5);
  switch (p.type) {
    case 'double':
      return { type: 'double', weightIncrement: inc };
    case 'linear':
      return { type: 'linear', weightIncrement: inc };
    case 'rpe':
      return { type: 'rpe', percentPerRpe: p.percentPerRpe ?? 3 };
    default:
      return { type: 'none' };
  }
}

function deloadSets(sets: SetPrescription[]): SetPrescription[] {
  const keep = Math.max(1, Math.ceil(sets.filter((s) => s.type !== 'warmup').length / 2));
  let kept = 0;
  return sets
    .filter((s) => s.type === 'warmup' || kept++ < keep)
    .map((s) => (s.targetRpe != null ? { ...s, targetRpe: clampRpe(s.targetRpe - 2) } : s));
}

const hasIntensityOverride = (o?: Override) => !!o && (o.rpe != null || o.rir != null || Array.isArray(o.sets));

// ---------------------------------------------------------------- build

export interface BuildResult {
  program: Program;
  warnings: string[];
}

/**
 * Build a Program from a parsed file. `resolve` maps an exercise name (and
 * optional id) from the file to an exercise id in the user's library.
 */
export function buildProgram(file: ProgramFile, resolve: (name: string, id?: string) => string, unit: 'kg' | 'lb' = 'kg'): BuildResult {
  const warnings: string[] = [];
  const weekCount = file.weeks;
  const deload = new Set((file.deloadWeeks ?? []).map(Number).filter((w) => w >= 1 && w <= weekCount));
  const autoDeload = file.autoDeload !== false;
  const ramp = file.rpeRamp ?? 0;
  const dayKeys = file.days.map(() => uid());
  const slotKeys = file.days.map((d) => d.exercises.map(() => uid()));

  for (const d of file.days) {
    for (const e of d.exercises) {
      for (const k of Object.keys(e.byWeek ?? {})) {
        const w = Number(k);
        if (!Number.isInteger(w) || w < 1 || w > weekCount) warnings.push(`${e.exercise}: byWeek "${k}" não é uma semana deste programa — ignorado.`);
      }
    }
  }

  let rampStep = 0;
  const weeks = Array.from({ length: weekCount }, (_, wi) => {
    const weekNo = wi + 1;
    const isDeload = deload.has(weekNo);
    if (wi > 0 && !isDeload) rampStep++;
    const days: ProgramDay[] = file.days.map((d, di) => ({
      id: uid(),
      dayKey: dayKeys[di],
      name: d.name,
      exercises: d.exercises.flatMap((spec, ei): ProgramExercise[] => {
        const o = spec.byWeek?.[String(weekNo)];
        if (o?.skip) return [];
        const merged: Partial<ExerciseSpec> = { ...spec, ...stripUndefined(o ?? {}) };
        // A byWeek sets-count/reps change without its own intensity keeps the base intensity.
        let sets = expandSets(merged);
        if (ramp && !isDeload && !hasIntensityOverride(o)) {
          sets = sets.map((s) => (s.type !== 'warmup' && s.targetRpe != null ? { ...s, targetRpe: clampRpe(s.targetRpe + ramp * rampStep) } : s));
        }
        if (isDeload && autoDeload && !o) sets = deloadSets(sets);
        const name = merged.exercise ?? spec.exercise;
        return [
          {
            id: uid(),
            slotKey: slotKeys[di][ei],
            exerciseId: resolve(name, o?.exercise ? o.id : (merged.id ?? spec.id)),
            supersetGroup: merged.superset ? merged.superset.toUpperCase().slice(0, 1) : undefined,
            restSec: parseRest(merged.rest),
            notes: merged.notes || undefined,
            progression: toProgressionRule(merged.progression, unit),
            sets,
          },
        ];
      }),
    }));
    return { id: uid(), isDeload, days };
  });

  const now = Date.now();
  return {
    warnings,
    program: {
      id: uid(),
      name: file.name,
      description: file.description,
      status: 'draft',
      source: 'import',
      progression: toProgressionRule(file.progression, unit) ?? { type: 'double', weightIncrement: unit === 'kg' ? 2.5 : 5 },
      weeks,
      currentWeekIndex: Math.max(0, Math.min(weekCount - 1, Math.round((file.currentWeek ?? 1) - 1))),
      createdAt: now,
      updatedAt: now,
    },
  };
}

function stripUndefined<T extends object>(o: T): Partial<T> {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as Partial<T>;
}

/** Every distinct exercise name referenced by the file (base + byWeek swaps). */
export function referencedExercises(file: ProgramFile): Array<{ name: string; id?: string }> {
  const seen = new Map<string, { name: string; id?: string }>();
  const add = (name?: string, id?: string) => {
    if (!name) return;
    const k = name.trim().toLowerCase();
    if (!seen.has(k)) seen.set(k, { name: name.trim(), id });
  };
  for (const d of file.days)
    for (const e of d.exercises) {
      add(e.exercise, e.id);
      for (const o of Object.values(e.byWeek ?? {})) add(o.exercise, o.id);
    }
  return [...seen.values()];
}
