import { EQUIPMENT, MUSCLE_GROUPS, type Equipment, type Exercise, type Mechanic, type MuscleGroup } from '../db/types';
import type { NewExerciseSpec } from './programFormat';

export type MatchStatus = 'exact' | 'alias' | 'fuzzy' | 'none';

export interface ExerciseMatch {
  name: string;
  status: MatchStatus;
  exerciseId?: string;
  score: number;
}

// Abbreviations and spelling variants → canonical words.
const WORD_SUBS: Record<string, string> = {
  db: 'dumbbell',
  dbs: 'dumbbell',
  bb: 'barbell',
  kb: 'kettlebell',
  ez: 'ez',
  ohp: 'overhead press',
  rdl: 'romanian deadlift',
  rdls: 'romanian deadlift',
  sldl: 'stiff leg deadlift',
  bss: 'bulgarian split squat',
  ghr: 'nordic curl',
  pulldowns: 'pulldown',
  pullup: 'pull up',
  pullups: 'pull up',
  chinup: 'chin up',
  chinups: 'chin up',
  pushup: 'push up',
  pushups: 'push up',
  situp: 'sit up',
  skullcrushers: 'skull crusher',
  skullcrusher: 'skull crusher',
  tricep: 'triceps',
  bicep: 'biceps',
  lateral: 'lateral',
  laterals: 'lateral raise',
  delt: 'delt',
  delts: 'delt',
  flye: 'fly',
  flyes: 'fly',
  flies: 'fly',
  extensions: 'extension',
  raises: 'raise',
  curls: 'curl',
  rows: 'row',
  presses: 'press',
  squats: 'squat',
  lunges: 'lunge',
  shrugs: 'shrug',
  dips: 'dip',
  thrusts: 'thrust',
  deadlifts: 'deadlift',
  pullthrough: 'pull through',
  standing: 'standing',
};

const IRREGULAR: Record<string, string> = { ups: 'up', calves: 'calf', abs: 'abs', triceps: 'triceps', biceps: 'biceps' };

/** Crude singular form, applied identically to both sides of a comparison. */
function singular(w: string): string {
  if (IRREGULAR[w]) return IRREGULAR[w];
  if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss')) return w.slice(0, -1);
  return w;
}

const STOP = new Set(['the', 'a', 'with', 'on', 'and', 'of', 'to', 'grip', 'exercise']);

export function normalizeName(name: string): string[] {
  const words = name
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .flatMap((w) => (WORD_SUBS[w] ?? singular(w)).split(' '))
    .filter((w) => w && !STOP.has(w));
  return words;
}

const key = (name: string) => normalizeName(name).join(' ');

// Common short names → library ids.
const ALIASES: Record<string, string> = {
  'bench press': 'ex_barbell_bench_press',
  bench: 'ex_barbell_bench_press',
  'flat bench press': 'ex_barbell_bench_press',
  'flat barbell bench press': 'ex_barbell_bench_press',
  'incline bench press': 'ex_incline_barbell_bench_press',
  'incline bench': 'ex_incline_barbell_bench_press',
  'incline press': 'ex_incline_dumbbell_press',
  'dumbbell incline press': 'ex_incline_dumbbell_press',
  'bayesian curl': 'ex_bayesian_cable_curl',
  'incline dumbbell bench press': 'ex_incline_dumbbell_press',
  'dumbbell press': 'ex_dumbbell_bench_press',
  'flat dumbbell press': 'ex_dumbbell_bench_press',
  squat: 'ex_back_squat',
  'barbell squat': 'ex_back_squat',
  'barbell back squat': 'ex_back_squat',
  'high bar squat': 'ex_back_squat',
  'low bar squat': 'ex_back_squat',
  'ssb squat': 'ex_safety_bar_squat',
  deadlift: 'ex_deadlift',
  'conventional deadlift': 'ex_deadlift',
  'barbell deadlift': 'ex_deadlift',
  'hex bar deadlift': 'ex_trap_bar_deadlift',
  'overhead press': 'ex_overhead_press',
  'military press': 'ex_overhead_press',
  'standing press': 'ex_overhead_press',
  'barbell overhead press': 'ex_overhead_press',
  'shoulder press': 'ex_seated_dumbbell_shoulder_press',
  'dumbbell shoulder press': 'ex_seated_dumbbell_shoulder_press',
  'romanian deadlift': 'ex_romanian_deadlift',
  'barbell romanian deadlift': 'ex_romanian_deadlift',
  'row': 'ex_barbell_row',
  'bent over row': 'ex_barbell_row',
  'barbell bent over row': 'ex_barbell_row',
  'cable row': 'ex_seated_cable_row',
  'one arm dumbbell row': 'ex_dumbbell_row',
  'single arm dumbbell row': 'ex_dumbbell_row',
  'pull up': 'ex_pull_up',
  'chin up': 'ex_chin_up',
  pulldown: 'ex_lat_pulldown',
  'lat pull down': 'ex_lat_pulldown',
  'wide grip lat pulldown': 'ex_lat_pulldown',
  'lateral raise': 'ex_dumbbell_lateral_raise',
  'side raise': 'ex_dumbbell_lateral_raise',
  'side lateral raise': 'ex_dumbbell_lateral_raise',
  'rear delt fly': 'ex_rear_delt_fly',
  'reverse fly': 'ex_rear_delt_fly',
  'rear delt raise': 'ex_rear_delt_fly',
  'leg curl': 'ex_seated_leg_curl',
  'hamstring curl': 'ex_seated_leg_curl',
  'calf raise': 'ex_standing_calf_raise',
  'calf raises': 'ex_standing_calf_raise',
  'triceps pushdown': 'ex_triceps_pushdown',
  'rope pushdown': 'ex_triceps_pushdown',
  'cable pushdown': 'ex_triceps_pushdown',
  'triceps extension': 'ex_overhead_cable_triceps_extension',
  'overhead triceps extension': 'ex_overhead_cable_triceps_extension',
  'skull crusher': 'ex_skull_crusher',
  'lying triceps extension': 'ex_skull_crusher',
  'biceps curl': 'ex_dumbbell_curl',
  curl: 'ex_dumbbell_curl',
  'hip thrust': 'ex_barbell_hip_thrust',
  'shrug': 'ex_dumbbell_shrug',
  dip: 'ex_dip',
  'push up': 'ex_push_up',
  'leg raise': 'ex_hanging_leg_raise',
  'face pull': 'ex_face_pull',
  'chest fly': 'ex_cable_fly',
  'pec fly': 'ex_pec_deck',
  'split squat': 'ex_bulgarian_split_squat',
  lunge: 'ex_walking_lunge',
  'stiff leg deadlift': 'ex_stiff_leg_deadlift',
  'stiff legged deadlift': 'ex_stiff_leg_deadlift',
  'farmers walk': 'ex_farmers_carry',
  'farmer walk': 'ex_farmers_carry',
};

const ALIAS_BY_KEY = new Map(Object.entries(ALIASES).map(([k, v]) => [key(k), v]));

function similarity(a: string[], b: string[]): number {
  if (!a.length || !b.length) return 0;
  const A = new Set(a);
  const B = new Set(b);
  let inter = 0;
  for (const w of A) if (B.has(w)) inter++;
  return (2 * inter) / (A.size + B.size); // Dice coefficient on words
}

/** Equipment named in an exercise name ("(Dumbbell)", "Cable", "Smith Machine"...), if any. */
export function equipmentIn(name: string): Equipment | undefined {
  const n = name.toLowerCase();
  if (/smith/.test(n)) return 'smith';
  if (/trap.?bar|hex.?bar/.test(n)) return 'trap_bar';
  if (/\bez.?bar\b|\(ez\)/.test(n)) return 'ez_bar';
  if (/dumbbell|\bdb\b/.test(n)) return 'dumbbell';
  if (/kettlebell|\bkb\b/.test(n)) return 'kettlebell';
  if (/barbell|\bbb\b/.test(n)) return 'barbell';
  if (/cable|\brope\b/.test(n)) return 'cable';
  if (/machine|plate.?loaded|\blever\b/.test(n)) return 'machine';
  if (/\bband\b/.test(n)) return 'band';
  return undefined;
}

/** A name that says "Dumbbell" must not match a barbell exercise, etc. */
function compatible(eq: Equipment | undefined, ex: Exercise | undefined): boolean {
  return !eq || !ex || ex.equipment === eq;
}

/** Word-order-insensitive key; "bench" is dropped next to incline/decline ("Dumbbell Incline Bench Press"). */
function sortedKey(name: string): string {
  const w = normalizeName(name);
  const drop = w.includes('incline') || w.includes('decline');
  return w.filter((x) => !(drop && x === 'bench')).sort().join(' ');
}

/** Match a name from an imported file against the library (including custom exercises). */
export function matchExercise(name: string, library: Exercise[], id?: string): ExerciseMatch {
  const active = library.filter((e) => !e.archived);
  if (id) {
    const byId = library.find((e) => e.id === id);
    if (byId) return { name, status: 'exact', exerciseId: byId.id, score: 1 };
  }
  const lower = name.trim().toLowerCase();
  const exact = active.find((e) => e.name.toLowerCase() === lower) ?? library.find((e) => e.name.toLowerCase() === lower);
  if (exact) return { name, status: 'exact', exerciseId: exact.id, score: 1 };

  const k = key(name);
  const sameKey = active.find((e) => key(e.name) === k);
  if (sameKey) return { name, status: 'exact', exerciseId: sameKey.id, score: 1 };

  const eq = equipmentIn(name);
  const byIdMap = new Map(library.map((e) => [e.id, e]));

  // Same words in another order ("Dumbbell Incline Bench Press" = "Incline Dumbbell Press").
  const sk = sortedKey(name);
  const sameWords = active.find((e) => sortedKey(e.name) === sk && compatible(eq, e));
  if (sameWords) return { name, status: 'alias', exerciseId: sameWords.id, score: 0.95 };

  // Other apps often write equipment in brackets: "Bench Press (Barbell)", "Lat Pulldown (Cable)".
  const paren = /^(.*?)\s*\(([^)]+)\)\s*$/.exec(name);
  if (paren) {
    const reordered = matchExercise(`${paren[2]} ${paren[1]}`, library);
    if ((reordered.status === 'exact' || reordered.status === 'alias') && compatible(eq, byIdMap.get(reordered.exerciseId!))) {
      return { ...reordered, name, status: 'alias' };
    }
    const bare = matchExercise(paren[1], library);
    if ((bare.status === 'exact' || bare.status === 'alias') && compatible(eq, byIdMap.get(bare.exerciseId!))) {
      return { ...bare, name, status: 'alias', score: 0.95 };
    }
  }

  const aliasId = ALIAS_BY_KEY.get(k);
  if (aliasId && library.some((e) => e.id === aliasId) && compatible(eq, byIdMap.get(aliasId))) {
    return { name, status: 'alias', exerciseId: aliasId, score: 0.95 };
  }

  // Fuzzy: best word overlap among exercises with compatible equipment.
  const words = normalizeName(name);
  let best: { ex: Exercise; score: number } | null = null;
  for (const e of active) {
    if (!compatible(eq, e)) continue;
    const s = similarity(words, normalizeName(e.name));
    if (!best || s > best.score) best = { ex: e, score: s };
  }
  if (best && best.score >= 0.6) return { name, status: 'fuzzy', exerciseId: best.ex.id, score: best.score };
  return { name, status: 'none', score: best?.score ?? 0 };
}

// ---------------------------------------------------------------- creating unknown exercises

const MUSCLE_SYNONYMS: Record<string, MuscleGroup> = {
  pecs: 'chest',
  pectorals: 'chest',
  back: 'lats',
  latissimus: 'lats',
  'upper back': 'upper_back',
  rhomboids: 'upper_back',
  trapezius: 'traps',
  shoulders: 'side_delts',
  delts: 'side_delts',
  deltoids: 'side_delts',
  'front delts': 'front_delts',
  'anterior delts': 'front_delts',
  'side delts': 'side_delts',
  'lateral delts': 'side_delts',
  'rear delts': 'rear_delts',
  'posterior delts': 'rear_delts',
  core: 'abs',
  abdominals: 'abs',
  'lower back': 'lower_back',
  'spinal erectors': 'lower_back',
  erectors: 'lower_back',
  glute: 'glutes',
  quadriceps: 'quads',
  quad: 'quads',
  hamstring: 'hamstrings',
  hams: 'hamstrings',
  calf: 'calves',
  bicep: 'biceps',
  tricep: 'triceps',
  forearm: 'forearms',
  grip: 'forearms',
  adductor: 'adductors',
  abductor: 'abductors',
};

export function toMuscle(s: string): MuscleGroup | undefined {
  const k = s.trim().toLowerCase().replace(/[_-]/g, ' ');
  const direct = MUSCLE_GROUPS.find((m) => m === k.replace(/ /g, '_'));
  return direct ?? MUSCLE_SYNONYMS[k];
}

function toEquipment(s?: string, name = ''): Equipment {
  const k = (s ?? '').toLowerCase().replace(/[\s-]+/g, '_');
  const direct = EQUIPMENT.find((e) => e === k);
  if (direct) return direct;
  const n = `${k} ${name}`.toLowerCase();
  if (/smith/.test(n)) return 'smith';
  if (/trap.?bar|hex/.test(n)) return 'trap_bar';
  if (/\bez\b/.test(n)) return 'ez_bar';
  if (/dumbbell|\bdb\b/.test(n)) return 'dumbbell';
  if (/kettlebell|\bkb\b/.test(n)) return 'kettlebell';
  if (/cable|rope|pulley/.test(n)) return 'cable';
  if (/machine|press machine|leg press|pec deck|hack/.test(n)) return 'machine';
  if (/band/.test(n)) return 'band';
  if (/barbell|\bbb\b|bar\b/.test(n)) return 'barbell';
  if (/body.?weight|pull.?up|chin.?up|push.?up|dip|plank|nordic/.test(n)) return 'bodyweight';
  return 'other';
}

const NAME_MUSCLES: Array<[RegExp, MuscleGroup[]]> = [
  [/curl/, ['biceps']],
  [/leg curl|hamstring curl|nordic/, ['hamstrings']],
  [/triceps|pushdown|skull/, ['triceps']],
  [/lateral|side raise/, ['side_delts']],
  [/rear delt|reverse fly|face pull/, ['rear_delts']],
  [/overhead press|shoulder press|military/, ['front_delts']],
  [/bench|chest|fly|push.?up|dip/, ['chest']],
  [/pulldown|pull.?up|chin.?up|pullover/, ['lats']],
  [/row/, ['upper_back', 'lats']],
  [/squat|leg press|lunge|step.?up|leg extension/, ['quads', 'glutes']],
  [/deadlift|good morning|hinge/, ['hamstrings', 'glutes']],
  [/hip thrust|glute|bridge/, ['glutes']],
  [/calf/, ['calves']],
  [/shrug/, ['traps']],
  [/crunch|ab |abs|plank|leg raise|sit.?up/, ['abs']],
];

/** Draft a custom exercise for a name the library doesn't know. */
export function draftExercise(name: string, hint?: NewExerciseSpec): Omit<Exercise, 'id' | 'createdAt' | 'updatedAt'> {
  const lower = name.toLowerCase();
  const fromHint = (list?: string[]) => (list ?? []).map(toMuscle).filter((m): m is MuscleGroup => !!m);
  let primary = fromHint(hint?.primary);
  if (!primary.length) {
    // Later, more specific patterns win (e.g. "leg curl" over "curl").
    const hits = NAME_MUSCLES.filter(([re]) => re.test(lower));
    primary = hits.length ? hits[hits.length - 1][1] : [];
  }
  const mechanic: Mechanic =
    hint?.mechanic?.toLowerCase().startsWith('iso') ? 'isolation' : hint?.mechanic?.toLowerCase().startsWith('comp') ? 'compound' : /curl|raise|fly|extension|pushdown|kickback|shrug|crunch/.test(lower) ? 'isolation' : 'compound';
  return {
    name: name.trim(),
    equipment: toEquipment(hint?.equipment, name),
    mechanic,
    primaryMuscles: primary,
    secondaryMuscles: fromHint(hint?.secondary).filter((m) => !primary.includes(m)),
    isCustom: true,
    archived: false,
  };
}
