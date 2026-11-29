/**
 * Workout-history import from other apps' CSV exports.
 *
 * Instead of asking an AI to rewrite years of rows (slow, size-limited and
 * error-prone), the AI — or a built-in preset — only produces a small
 * *mapping*: which column is what, the weight unit, set-type spellings and
 * exercise-name matches. LiftLog then converts every row locally.
 * Format documented in docs/HISTORY_FORMAT.md.
 */
import { z } from 'zod';
import type { Exercise, SetType, WeightUnit } from '../db/types';
import { libraryList } from './ai';
import { toCsv } from './csv';
import { extractJson, lenientJsonParse, ProgramFormatError } from './programFormat';

export const HISTORY_MAPPING_FORMAT = 'liftlog-history-mapping';

const col = z.string().trim().min(1).nullish();

export const historyMappingSchema = z.object({
  format: z.string().nullish(),
  version: z.union([z.number(), z.string()]).nullish(),
  columns: z.object({
    date: z.string().trim().min(1),
    time: col,
    workout: col,
    exercise: z.string().trim().min(1),
    weight: col,
    reps: col,
    rpe: col,
    rir: col,
    setOrder: col,
    setType: col,
    notes: col,
    duration: col,
    endTime: col,
    unit: col,
  }),
  dateFormat: z.enum(['auto', 'DMY', 'MDY', 'YMD', 'unix-seconds', 'unix-ms']).nullish(),
  weightUnit: z.enum(['kg', 'lb']).nullish(),
  setTypeValues: z
    .object({ warmup: z.array(z.string()).nullish(), drop: z.array(z.string()).nullish(), failure: z.array(z.string()).nullish() })
    .nullish(),
  exerciseNames: z.array(z.object({ source: z.string(), liftlog: z.string() })).nullish(),
  notes: z.array(z.string()).nullish(),
});

export type HistoryMapping = z.infer<typeof historyMappingSchema>;

// ---------------------------------------------------------------- presets

interface Preset {
  id: string;
  label: string;
  detect: (headers: string[]) => boolean;
  mapping: (headers: string[]) => HistoryMapping;
}

const has = (headers: string[], ...names: string[]) => names.every((n) => headers.some((h) => h.trim().toLowerCase() === n.toLowerCase()));

export const PRESETS: Preset[] = [
  {
    id: 'liftlog',
    label: 'LiftLog CSV export',
    detect: (h) => has(h, 'date', 'workout', 'exercise', 'set_order', 'set_type', 'weight', 'unit', 'reps'),
    mapping: () => ({
      columns: { date: 'date', workout: 'workout', exercise: 'exercise', setOrder: 'set_order', setType: 'set_type', weight: 'weight', unit: 'unit', reps: 'reps', rpe: 'rpe', notes: 'notes', duration: 'duration_min' },
      dateFormat: 'auto',
    }),
  },
  {
    id: 'hevy',
    label: 'Hevy export',
    detect: (h) => has(h, 'exercise_title', 'set_index', 'reps', 'start_time') && (has(h, 'weight_kg') || has(h, 'weight_lbs')),
    mapping: (h) => ({
      columns: {
        date: 'start_time',
        endTime: has(h, 'end_time') ? 'end_time' : null,
        workout: has(h, 'title') ? 'title' : null,
        exercise: 'exercise_title',
        setOrder: 'set_index',
        setType: has(h, 'set_type') ? 'set_type' : null,
        weight: has(h, 'weight_kg') ? 'weight_kg' : 'weight_lbs',
        reps: 'reps',
        rpe: has(h, 'rpe') ? 'rpe' : null,
        notes: has(h, 'exercise_notes') ? 'exercise_notes' : null,
      },
      weightUnit: has(h, 'weight_kg') ? 'kg' : 'lb',
      setTypeValues: { warmup: ['warmup'], drop: ['dropset'], failure: ['failure'] },
      dateFormat: 'auto',
    }),
  },
  {
    id: 'strong',
    label: 'Strong export',
    detect: (h) => has(h, 'Date', 'Workout Name', 'Exercise Name', 'Set Order', 'Weight', 'Reps'),
    mapping: (h) => ({
      columns: {
        date: 'Date',
        workout: 'Workout Name',
        exercise: 'Exercise Name',
        setOrder: 'Set Order',
        weight: 'Weight',
        reps: 'Reps',
        rpe: has(h, 'RPE') ? 'RPE' : null,
        notes: has(h, 'Notes') ? 'Notes' : null,
        duration: has(h, 'Duration') ? 'Duration' : null,
        unit: has(h, 'Weight Unit') ? 'Weight Unit' : null,
      },
      dateFormat: 'auto',
    }),
  },
];

export function detectPreset(headers: string[]): { preset: Preset; mapping: HistoryMapping } | undefined {
  const p = PRESETS.find((x) => x.detect(headers));
  return p ? { preset: p, mapping: p.mapping(headers) } : undefined;
}

// ---------------------------------------------------------------- value parsing

/** "102,5" → 102.5, "225 lbs" → 225, "" → undefined. */
export function parseNum(v: string | undefined): number | undefined {
  if (v == null) return undefined;
  let s = v.trim();
  if (!s) return undefined;
  if (/^-?\d{1,3}(\.\d{3})+,\d+$/.test(s)) s = s.replace(/\./g, '').replace(',', '.'); // 1.234,5
  else if (/^-?\d+,\d{1,2}$/.test(s) || /^-?\d+,\d{4,}$/.test(s)) s = s.replace(',', '.'); // 102,5 (decimal comma; ",ddd" = thousands)
  const m = /-?\d+(\.\d+)?/.exec(s.replace(/(\d),(\d{3})\b/g, '$1$2'));
  return m ? Number(m[0]) : undefined;
}

const MONTHS: Record<string, number> = {
  jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, sept: 8, oct: 9, nov: 10, dec: 11,
  // Portuguese / Spanish short forms
  fev: 1, abr: 3, mai: 4, ago: 7, set: 8, out: 9, dez: 11, ene: 0, dic: 11,
};

export interface ParsedDate {
  t: number;
  hasTime: boolean;
}

function hm(h?: string, m?: string, s?: string, ampm?: string): [number, number, number] {
  let H = Number(h ?? 0);
  if (ampm) {
    const pm = ampm.toLowerCase() === 'pm';
    if (pm && H < 12) H += 12;
    if (!pm && H === 12) H = 0;
  }
  return [H, Number(m ?? 0), Number(s ?? 0)];
}

const TIME = String.raw`(?:[ ,T]+(\d{1,2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?\s*([ap]m)?)?`;

/** Parse one date cell. `order` resolves numeric dates like 04/03/2021. */
export function parseDate(raw: string, order: 'DMY' | 'MDY' | 'YMD' | 'unix-seconds' | 'unix-ms' = 'DMY'): ParsedDate | undefined {
  const v = raw.trim();
  if (!v) return undefined;
  if (order === 'unix-seconds' || order === 'unix-ms' || /^\d{10}(\d{3})?$/.test(v)) {
    const n = Number(v);
    if (!Number.isFinite(n)) return undefined;
    return { t: order === 'unix-seconds' || v.length === 10 ? n * 1000 : n, hasTime: true };
  }
  // ISO with explicit zone → let the engine handle it
  if (/^\d{4}-\d{2}-\d{2}T.*(Z|[+-]\d{2}:?\d{2})$/.test(v)) {
    const t = Date.parse(v);
    return Number.isNaN(t) ? undefined : { t, hasTime: true };
  }
  let m = new RegExp(`^(\\d{4})[-/.](\\d{1,2})[-/.](\\d{1,2})${TIME}$`, 'i').exec(v);
  if (m) {
    const [H, M, S] = hm(m[4], m[5], m[6], m[7]);
    return { t: new Date(+m[1], +m[2] - 1, +m[3], H, M, S).getTime(), hasTime: !!m[4] };
  }
  m = new RegExp(`^(\\d{1,2})[-/.](\\d{1,2})[-/.](\\d{2,4})${TIME}$`, 'i').exec(v);
  if (m) {
    const [a, b] = [+m[1], +m[2]];
    const [day, mon] = order === 'MDY' ? [b, a] : [a, b];
    let y = +m[3];
    if (y < 100) y += 2000;
    if (mon < 1 || mon > 12 || day < 1 || day > 31) return undefined;
    const [H, M, S] = hm(m[4], m[5], m[6], m[7]);
    return { t: new Date(y, mon - 1, day, H, M, S).getTime(), hasTime: !!m[4] };
  }
  // "3 Apr 2023, 18:22" / "3 de abr. de 2023"
  m = new RegExp(`^(\\d{1,2})\\.?\\s+(?:de\\s+)?([a-zç]{3,})\\.?,?\\s+(?:de\\s+)?(\\d{4})${TIME}$`, 'i').exec(v);
  if (m && MONTHS[m[2].slice(0, 3).toLowerCase()] != null) {
    const [H, M, S] = hm(m[4], m[5], m[6], m[7]);
    return { t: new Date(+m[3], MONTHS[m[2].slice(0, 3).toLowerCase()], +m[1], H, M, S).getTime(), hasTime: !!m[4] };
  }
  // "Apr 3, 2023 6:22 PM"
  m = new RegExp(`^([a-z]{3,})\\.?\\s+(\\d{1,2}),?\\s+(\\d{4})${TIME}$`, 'i').exec(v);
  if (m && MONTHS[m[1].slice(0, 3).toLowerCase()] != null) {
    const [H, M, S] = hm(m[4], m[5], m[6], m[7]);
    return { t: new Date(+m[3], MONTHS[m[1].slice(0, 3).toLowerCase()], +m[2], H, M, S).getTime(), hasTime: !!m[4] };
  }
  const t = Date.parse(v);
  return Number.isNaN(t) ? undefined : { t, hasTime: /\d:\d/.test(v) };
}

/** Decide DMY vs MDY for a column of numeric dates. */
export function inferDateOrder(values: string[]): { order: 'DMY' | 'MDY'; ambiguous: boolean } {
  let dmy = false;
  let mdy = false;
  for (const v of values) {
    const m = /^(\d{1,2})[-/.](\d{1,2})[-/.]\d{2,4}/.exec(v.trim());
    if (!m) continue;
    if (+m[1] > 12) dmy = true;
    if (+m[2] > 12) mdy = true;
  }
  if (dmy && !mdy) return { order: 'DMY', ambiguous: false };
  if (mdy && !dmy) return { order: 'MDY', ambiguous: false };
  const numeric = values.some((v) => /^\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4}/.test(v.trim()));
  return { order: 'DMY', ambiguous: numeric };
}

/** "1h 5m", "65 min", "01:05:00", "3900" (seconds) → ms. */
export function parseDuration(v?: string): number | undefined {
  if (!v?.trim()) return undefined;
  const s = v.trim().toLowerCase();
  const clock = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(s);
  if (clock) return clock[3] != null ? (+clock[1] * 3600 + +clock[2] * 60 + +clock[3]) * 1000 : (+clock[1] * 60 + +clock[2]) * 60000;
  const h = /(\d+(?:\.\d+)?)\s*h/.exec(s);
  const m = /(\d+(?:\.\d+)?)\s*m(?!s)/.exec(s);
  const sec = /(\d+)\s*s\b/.exec(s);
  if (h || m || sec) return ((h ? +h[1] * 3600 : 0) + (m ? +m[1] * 60 : 0) + (sec ? +sec[1] : 0)) * 1000;
  const n = Number(s);
  return Number.isFinite(n) && n > 0 ? n * 1000 : undefined;
}

// ---------------------------------------------------------------- applying a mapping

export interface ParsedSet {
  exercise: string;
  type: SetType;
  weight: number;
  reps: number;
  rpe?: number;
  notes?: string;
  order: number;
}

export interface ParsedWorkout {
  key: string;
  name: string;
  startedAt: number;
  endedAt?: number;
  sets: ParsedSet[];
}

export interface ParsedHistory {
  workouts: ParsedWorkout[];
  rows: number;
  skipped: Record<string, number>;
  exerciseCounts: Map<string, number>;
  warnings: string[];
}

const DEFAULT_TYPES = {
  warmup: ['warmup', 'warm-up', 'warm up', 'w', 'aquecimento'],
  drop: ['drop', 'dropset', 'drop set', 'drop-set', 'd'],
  failure: ['failure', 'f'],
};

/** Apply a mapping to CSV rows (first row = headers). Weights are converted to `targetUnit`. */
export function applyMapping(table: string[][], mapping: HistoryMapping, targetUnit: WeightUnit): ParsedHistory {
  const [header, ...rows] = table;
  const idx = (name?: string | null) => {
    if (!name) return -1;
    const i = header.findIndex((h) => h.trim() === name.trim());
    return i >= 0 ? i : header.findIndex((h) => h.trim().toLowerCase() === name.trim().toLowerCase());
  };
  const c = mapping.columns;
  const I = {
    date: idx(c.date), time: idx(c.time), workout: idx(c.workout), exercise: idx(c.exercise), weight: idx(c.weight), reps: idx(c.reps),
    rpe: idx(c.rpe), rir: idx(c.rir), setOrder: idx(c.setOrder), setType: idx(c.setType), notes: idx(c.notes), duration: idx(c.duration),
    endTime: idx(c.endTime), unit: idx(c.unit),
  };
  const missing = (['date', 'exercise'] as const).filter((k) => I[k] < 0).map((k) => `"${c[k]}"`);
  if (I.reps < 0) missing.push(`"${c.reps ?? 'reps'}"`);
  if (missing.length) throw new ProgramFormatError(`Column${missing.length > 1 ? 's' : ''} ${missing.join(', ')} not found in the file. Columns are: ${header.join(', ')}`);

  const warnings: string[] = [];
  const skipped: Record<string, number> = {};
  const skip = (reason: string) => (skipped[reason] = (skipped[reason] ?? 0) + 1);
  const cell = (r: string[], i: number) => (i >= 0 ? (r[i] ?? '').trim() : '');

  let order: 'DMY' | 'MDY' | 'YMD' | 'unix-seconds' | 'unix-ms' = 'DMY';
  if (mapping.dateFormat && mapping.dateFormat !== 'auto') order = mapping.dateFormat;
  else {
    const inf = inferDateOrder(rows.slice(0, 2000).map((r) => cell(r, I.date)));
    order = inf.order;
    if (inf.ambiguous) warnings.push('Dates like 04/03/2021 could be day/month or month/day; LiftLog assumed day/month. Check the dates below.');
  }

  const sets = { ...DEFAULT_TYPES, ...Object.fromEntries(Object.entries(mapping.setTypeValues ?? {}).filter(([, v]) => v?.length)) } as typeof DEFAULT_TYPES;
  const lower = (a: string[]) => a.map((x) => x.toLowerCase());
  const typeOf = (v: string): SetType | undefined => {
    const s = v.toLowerCase();
    if (!s) return undefined;
    if (lower(sets.warmup).includes(s)) return 'warmup';
    if (lower(sets.drop).includes(s)) return 'drop';
    return 'working';
  };
  const fileUnit = mapping.weightUnit ?? targetUnit;
  const convert = (w: number, unit: WeightUnit) => {
    if (unit === targetUnit) return Math.round(w * 100) / 100;
    const kg = unit === 'lb' ? w * 0.45359237 : w;
    return Math.round((targetUnit === 'kg' ? kg : kg / 0.45359237) * 10) / 10;
  };

  const groups = new Map<string, ParsedWorkout & { rowIndex: number }>();
  const exerciseCounts = new Map<string, number>();
  const dateOnlyCount = new Map<number, number>();
  rows.forEach((r, ri) => {
    const exercise = cell(r, I.exercise);
    if (!exercise) return skip('No exercise name');
    const dateRaw = cell(r, I.date) + (I.time >= 0 ? ` ${cell(r, I.time)}` : '');
    const d = parseDate(dateRaw, order);
    if (!d) return skip('Unreadable date');
    const reps = parseNum(cell(r, I.reps));
    const weightRaw = parseNum(cell(r, I.weight));
    if (!reps || reps <= 0) return skip(weightRaw || cell(r, I.weight) ? 'No reps' : 'No reps or weight (cardio, notes, timers)');
    const workoutName = cell(r, I.workout);
    const key = `${dateRaw}|${workoutName}`;
    let g = groups.get(key);
    if (!g) {
      let startedAt = d.t;
      if (!d.hasTime) {
        // Date only: noon, spaced a minute apart for several workouts on one day.
        const day = new Date(d.t).setHours(12, 0, 0, 0);
        const n = dateOnlyCount.get(day) ?? 0;
        dateOnlyCount.set(day, n + 1);
        startedAt = day + n * 60000;
      }
      const end = I.endTime >= 0 ? parseDate(cell(r, I.endTime), order)?.t : undefined;
      const durRaw = cell(r, I.duration);
      let durMs = parseDuration(durRaw);
      // LiftLog's own CSV export writes the duration as plain minutes.
      if (durMs && c.duration === 'duration_min' && /^\d+(\.\d+)?$/.test(durRaw)) durMs = Number(durRaw) * 60000;
      g = { key, name: workoutName || 'Imported workout', startedAt, endedAt: end ?? (durMs ? startedAt + durMs : undefined), sets: [], rowIndex: ri };
      groups.set(key, g);
    }
    const unitCell = cell(r, I.unit).toLowerCase();
    const unit: WeightUnit = unitCell.startsWith('lb') ? 'lb' : unitCell.startsWith('kg') ? 'kg' : fileUnit;
    const setOrderRaw = cell(r, I.setOrder);
    let type = typeOf(cell(r, I.setType));
    if (!type && /^[a-z]$/i.test(setOrderRaw)) type = typeOf(setOrderRaw); // Strong: "W" / "D" in Set Order
    const rpe = parseNum(cell(r, I.rpe)) ?? (parseNum(cell(r, I.rir)) != null ? 10 - parseNum(cell(r, I.rir))! : undefined);
    g.sets.push({
      exercise,
      type: type ?? 'working',
      weight: convert(weightRaw ?? 0, unit),
      reps: Math.round(reps),
      rpe: rpe != null && rpe >= 1 && rpe <= 10 ? rpe : undefined,
      notes: cell(r, I.notes) || undefined,
      order: parseNum(setOrderRaw) ?? g.sets.length,
    });
    exerciseCounts.set(exercise, (exerciseCounts.get(exercise) ?? 0) + 1);
  });

  const workouts = [...groups.values()]
    .map(({ rowIndex: _ri, ...w }) => {
      // Keep exercises in file order; sort sets within an exercise by set order.
      const firstSeen = new Map<string, number>();
      w.sets.forEach((s, i) => !firstSeen.has(s.exercise) && firstSeen.set(s.exercise, i));
      w.sets.sort((a, b) => firstSeen.get(a.exercise)! - firstSeen.get(b.exercise)! || a.order - b.order);
      return w;
    })
    .sort((a, b) => a.startedAt - b.startedAt);

  if (mapping.weightUnit == null && I.unit < 0) warnings.push(`The file doesn't say kg or lb; LiftLog assumed ${targetUnit}. Change it below if that's wrong.`);
  return { workouts, rows: rows.length, skipped, exerciseCounts, warnings };
}

// ---------------------------------------------------------------- reading an AI reply

export function parseMappingText(text: string): HistoryMapping {
  const data = lenientJsonParse(extractJson(text));
  const res = historyMappingSchema.safeParse(data);
  if (!res.success) {
    const i = res.error.issues[0];
    throw new ProgramFormatError(`The mapping isn't valid: ${i.path.join('.') || 'root'} – ${i.message}`);
  }
  return res.data;
}

// ---------------------------------------------------------------- instructions for an AI chat

export function sampleRows(table: string[][], n = 15): string[][] {
  const [header, ...rows] = table;
  if (rows.length <= n) return [header, ...rows];
  // first rows + a few from the middle and end, to show variety
  const pick = [...rows.slice(0, n - 4), rows[Math.floor(rows.length / 3)], rows[Math.floor(rows.length / 2)], rows[Math.floor((2 * rows.length) / 3)], rows[rows.length - 1]];
  return [header, ...pick];
}

export function buildHistoryInstructions(table: string[][], exerciseNames: string[], library: Exercise[], appUnit: WeightUnit): string {
  const example: HistoryMapping = {
    format: HISTORY_MAPPING_FORMAT,
    version: 1,
    columns: { date: 'Date', time: null, workout: 'Workout Name', exercise: 'Exercise', weight: 'Weight', reps: 'Reps', rpe: 'RPE', rir: null, setOrder: 'Set', setType: null, notes: 'Notes', duration: null, endTime: null, unit: null },
    dateFormat: 'DMY',
    weightUnit: 'kg',
    setTypeValues: { warmup: ['W'], drop: ['D'], failure: [] },
    exerciseNames: [
      { source: 'Bench Press (Barbell)', liftlog: 'Barbell Bench Press' },
      { source: 'Supino reto', liftlog: 'Barbell Bench Press' },
    ],
    notes: ['Assumed the Weight column is in kg because values look like kg.'],
  };
  return `I'm moving my workout history into an app called LiftLog. Below are the column headers and some sample rows from my CSV export, plus the list of exercise names it uses. Please DON'T rewrite the data. Reply with ONE \`\`\`json code block containing a "mapping" that tells LiftLog how to read the file. LiftLog converts all the rows itself.

=== MAPPING FORMAT ===
{
  "format": "liftlog-history-mapping", "version": 1,
  "columns": {                       // exact header names from my file, or null if absent
    "date": required: workout date or date+time (same value for every set of a workout),
    "time": separate time column if the date has none, else null,
    "workout": workout/session name column (helps split several workouts on one day), else null,
    "exercise": required,
    "weight": weight lifted per set (null if none, e.g. bodyweight-only),
    "reps": required: reps per set,
    "rpe": RPE column or null, "rir": reps-in-reserve column or null,
    "setOrder": set number column or null, "setType": set type column (warm-up/drop/normal) or null,
    "notes": notes column or null, "duration": workout duration column or null,
    "endTime": workout end time column or null, "unit": per-row weight unit column (kg/lb) or null
  },
  "dateFormat": "DMY" | "MDY" | "YMD" | "unix-seconds" | "unix-ms" | "auto",  // order of day/month in dates like 04/03/2021
  "weightUnit": "kg" | "lb",           // unit of the weight column (guess from header and values; my app uses ${appUnit})
  "setTypeValues": {"warmup": [...], "drop": [...], "failure": [...]},  // exact spellings used in my file
  "exerciseNames": [{"source": "<name in my file>", "liftlog": "<exact name from the LiftLog library below>"}],
                                       // one entry per exercise name of mine that matches a library exercise; leave out ones with no equivalent
  "notes": ["anything you assumed or I should check"]
}
Valid JSON only in your reply: no comments, no trailing commas.

Example:
\`\`\`json
${JSON.stringify(example, null, 2)}
\`\`\`

=== MY FILE: HEADERS AND SAMPLE ROWS ===
${toCsv(sampleRows(table))}

=== EXERCISE NAMES IN MY FILE (${exerciseNames.length}) ===
${exerciseNames.map((n) => `- ${n}`).join('\n')}

=== LIFTLOG EXERCISE LIBRARY ===
${libraryList(library)}
`;
}
