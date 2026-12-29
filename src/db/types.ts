/**
 * LiftLog database schema.
 *
 * All tables are defined up front (including those used in later phases) so
 * the IndexedDB schema stays stable and backups are forward-compatible.
 *
 * Conventions
 * - IDs are strings (crypto.randomUUID). Seeded library exercises use stable
 *   slug IDs ("ex_barbell_bench_press") so AI imports can match them.
 * - Timestamps are epoch milliseconds. Calendar dates are "YYYY-MM-DD".
 * - Weights are stored in the unit chosen in Settings (kg or lb).
 * - RPE is the canonical intensity value; RIR is derived as 10 - RPE.
 */

export type ID = string;

// ---------------------------------------------------------------- exercises

export const MUSCLE_GROUPS = [
  'chest',
  'lats',
  'upper_back',
  'traps',
  'front_delts',
  'side_delts',
  'rear_delts',
  'biceps',
  'triceps',
  'forearms',
  'abs',
  'obliques',
  'lower_back',
  'glutes',
  'quads',
  'hamstrings',
  'adductors',
  'abductors',
  'calves',
  'neck',
] as const;
export type MuscleGroup = (typeof MUSCLE_GROUPS)[number];

export const EQUIPMENT = [
  'barbell',
  'dumbbell',
  'machine',
  'cable',
  'smith',
  'bodyweight',
  'kettlebell',
  'ez_bar',
  'trap_bar',
  'band',
  'other',
] as const;
export type Equipment = (typeof EQUIPMENT)[number];

export type Mechanic = 'compound' | 'isolation';

export interface Exercise {
  id: ID;
  name: string;
  primaryMuscles: MuscleGroup[];
  secondaryMuscles: MuscleGroup[];
  equipment: Equipment;
  mechanic: Mechanic;
  /** Overrides the global default rest when this exercise is logged. */
  defaultRestSec?: number;
  /** Loading increment override (e.g. 1 for dumbbells that jump 1 kg). */
  weightIncrement?: number;
  /** 5/3/1 training max. Blank = 90% of best recent e1RM. */
  trainingMax?: number;
  notes?: string;
  isCustom: boolean;
  archived: boolean;
  createdAt: number;
  updatedAt: number;
}

// ---------------------------------------------------------------- programs

export type SetType = 'warmup' | 'working' | 'drop' | 'amrap';

export interface SetPrescription {
  id: ID;
  type: SetType;
  repMin: number;
  repMax: number;
  /** 6–10. RIR is shown as 10 - targetRpe. */
  targetRpe?: number;
  /** Percent of the exercise's e1RM (e.g. 75). */
  percent1RM?: number;
}

export type ProgressionRule =
  | { type: 'none' }
  /** Hit repMax on every working set → add weight; else add reps. */
  | { type: 'double'; weightIncrement: number }
  /** Adjust load by `percentPerRpe` for each RPE point off target. */
  | { type: 'rpe'; percentPerRpe: number }
  /** Add a fixed amount every successful session. */
  | { type: 'linear'; weightIncrement: number };

export interface ProgramExercise {
  id: ID;
  /**
   * Shared across weeks for "the same slot" (e.g. W1 Day A slot 1 and W2
   * Day A slot 1). Used by "swap for all remaining weeks" and progression.
   */
  slotKey: ID;
  exerciseId: ID;
  /** Exercises in the same day sharing a group label form a superset. */
  supersetGroup?: string;
  restSec?: number;
  notes?: string;
  /** Overrides the program-level progression rule. */
  progression?: ProgressionRule;
  warmupTemplateId?: ID;
  sets: SetPrescription[];
}

export interface ProgramDay {
  id: ID;
  /** Shared across weeks for the same training day (e.g. "Push A"). */
  dayKey: ID;
  name: string;
  exercises: ProgramExercise[];
}

export interface ProgramWeek {
  id: ID;
  name?: string;
  isDeload: boolean;
  days: ProgramDay[];
}

export type ProgramStatus = 'draft' | 'active' | 'archived';
export type ProgramSource = 'manual' | 'ai' | 'import';

export interface Program {
  id: ID;
  name: string;
  description?: string;
  status: ProgramStatus;
  source: ProgramSource;
  /** Set when this program was forked from another. */
  parentProgramId?: ID;
  progression: ProgressionRule;
  weeks: ProgramWeek[];
  /** Pointer used by the logger to suggest the next session. */
  currentWeekIndex: number;
  startedAt?: number;
  createdAt: number;
  updatedAt: number;
}

// ---------------------------------------------------------------- workouts (Phase 2)

export interface WorkoutExercise {
  id: ID;
  exerciseId: ID;
  /** Program slot this came from, if any. */
  slotKey?: ID;
  /** If swapped mid-workout, the original prescribed exercise. */
  swappedFromExerciseId?: ID;
  supersetGroup?: string;
  restSec?: number;
  notes?: string;
  /** Why the suggested weights are what they are (progression engine). */
  suggestion?: string;
}

export type WorkoutStatus = 'active' | 'completed' | 'discarded';

export interface Workout {
  id: ID;
  name: string;
  programId?: ID;
  weekIndex?: number;
  dayKey?: ID;
  status: WorkoutStatus;
  exercises: WorkoutExercise[];
  startedAt: number;
  endedAt?: number;
  notes?: string;
  /** Set when this workout came from a history import (lets the import be undone). */
  importId?: ID;
  importLabel?: string;
}

/** One row per logged set; kept flat for fast per-exercise analytics. */
export interface SetLog {
  id: ID;
  workoutId: ID;
  workoutExerciseId: ID;
  exerciseId: ID;
  order: number;
  type: SetType;
  /** Drop sets reference the set they follow. */
  parentSetId?: ID;
  weight: number;
  reps: number;
  rpe?: number;
  // Prescription snapshot (for progression decisions)
  targetRepMin?: number;
  targetRepMax?: number;
  targetRpe?: number;
  /** Shown as a hint; tapping ✓ on an empty set uses these values. */
  suggestedWeight?: number;
  suggestedReps?: number;
  /** Auto-generated warm-up: percent of training max (or working weight). */
  warmupPercent?: number;
  completed: boolean;
  completedAt?: number;
  /** Cached estimated 1RM using the formula in Settings. */
  e1rm?: number;
  prFlags?: Array<'weight' | 'reps' | 'e1rm'>;
}

// ---------------------------------------------------------------- body (Phase 4)

export interface BodyweightEntry {
  id: ID;
  date: string; // YYYY-MM-DD (unique)
  weight: number;
  /** Body-fat percentage (optional). */
  bodyFat?: number;
  note?: string;
}

export type PhotoPose = 'front' | 'side' | 'back' | 'other';

export interface ProgressPhoto {
  id: ID;
  date: string;
  pose: PhotoPose;
  blob: Blob;
  thumb?: Blob;
  note?: string;
  createdAt: number;
}

// ---------------------------------------------------------------- nutrition / energy balance

/** Grams of the four macronutrients tracked (no micronutrients). */
export interface Macros {
  protein: number;
  carbs: number;
  fat: number;
  alcohol: number;
}

/** A saved food or drink ("Meus alimentos"); macros are per portion. */
export interface Food extends Macros {
  id: ID;
  name: string;
  portion: string;
  /** 1 = favourite, 0 = not (number so Dexie can index it). */
  favorite: 0 | 1;
  usedCount: number;
  createdAt: number;
}

/** One line of the food diary; macros are the grams actually eaten. */
export interface FoodEntry extends Macros {
  id: ID;
  date: string; // YYYY-MM-DD
  name: string;
  /** Number of portions when logged from a saved food. */
  quantity: number;
  /** Copy of the food's per-portion macros at logging time (null = typed by hand). */
  perServing: Macros | null;
  portion: string;
  foodId?: ID;
  /** kcal typed by hand; undefined = 4P + 4C + 9F + 7A. */
  kcalOverride?: number;
  createdAt: number;
}

/** Calories burned by exercise on a day (counts toward energy expenditure). */
export interface BurnEntry {
  id: ID;
  date: string;
  name: string;
  kcal: number;
  durationMin?: number;
  /** Set when it was logged from a completed workout (avoids double entries). */
  workoutId?: ID;
  createdAt: number;
}

export type ActivityLevel = 'sedentary' | 'light' | 'moderate' | 'very' | 'extreme' | 'custom';

export interface NutritionSettings {
  /** Manual BMR in kcal/day. The owner's value: never changed automatically. */
  bmr: number;
  bmrConfigured: boolean;
  /** Inputs for the optional Mifflin-St Jeor suggestion (weight always in kg). */
  profile: { sex: 'M' | 'F'; age: number; heightCm: number; weightKg: number };
  activity: {
    enabled: boolean;
    level: ActivityLevel;
    customMode: 'factor' | 'kcal';
    customFactor: number;
    customKcal: number;
  };
  /** Thermic effect of food: % of each macro's calories (0–100). */
  tef: Macros & { enabled: boolean };
  /** Daily energy-balance target: e.g. a 500 kcal deficit. Drives the expected rate of weight change. */
  goal: { enabled: boolean; mode: 'deficit' | 'surplus'; kcal: number };
  /** The cofrinho counts closed days from this date on (set by "Zerar cofrinho"). */
  bankSince?: string;
  /** bankSince before the last "Zerar", so it can be undone. null = there was none. */
  bankSincePrev?: string | null;
}

/**
 * A finished day of the food diary. When a later day starts, the day is "closed": the energy
 * settings of that moment (BMR, activity, TEF, goal) are frozen here, so changing the BMR later
 * never rewrites past balances. The day's food can still be corrected; it is recomputed with
 * these frozen settings.
 */
export interface DayClosure {
  /** ISO day, primary key */
  date: string;
  settings: Pick<NutritionSettings, 'bmr' | 'activity' | 'tef' | 'goal'>;
  closedAt: number;
}

// ---------------------------------------------------------------- AI (Phase 3)

export interface AIMessage {
  role: 'user' | 'assistant';
  content: string;
  createdAt: number;
}

export interface AIConversation {
  id: ID;
  title: string;
  messages: AIMessage[];
  /** Program created/updated from this conversation. */
  programId?: ID;
  createdAt: number;
  updatedAt: number;
}

// ---------------------------------------------------------------- settings

export type WeightUnit = 'kg' | 'lb';
export type E1rmFormula = 'epley' | 'brzycki';

export interface Barbell {
  id: ID;
  name: string;
  weight: number;
}

export interface PlateInventory {
  weight: number;
  /** Total plates owned (both sides combined). */
  count: number;
}

export interface WarmupStep {
  /** Percent of the first working set's weight. 0 = empty bar. */
  percent: number;
  reps: number;
}

export interface WarmupTemplate {
  id: ID;
  name: string;
  /**
   * What the step percentages refer to. 'trainingMax' follows Wendler 5/3/1
   * (40/50/60% of TM); 'working' = percent of the first working set.
   */
  basis?: 'trainingMax' | 'working';
  steps: WarmupStep[];
}

export interface AISettings {
  provider: 'anthropic' | 'openai';
  apiKey: string;
  model: string;
}

export type RestVolume = 'low' | 'medium' | 'high' | 'max';

export interface Settings {
  id: 'app';
  unit: WeightUnit;
  defaultRestSec: number;
  barbells: Barbell[];
  defaultBarbellId: ID;
  plates: PlateInventory[];
  warmupTemplates: WarmupTemplate[];
  defaultWarmupTemplateId: ID;
  e1rmFormula: E1rmFormula;
  /** PRs are computed only from sets after this date (history is kept). */
  prBaselineDate?: string;
  intensityDisplay: 'rpe' | 'rir';
  restTimerSound: boolean;
  restTimerVibrate: boolean;
  /** Loudness of the end-of-rest beep. Undefined = 'high' (the original level). */
  restTimerVolume?: RestVolume;
  /** Play the rest as one audio track so the beep also sounds with the app in the background (iPhone). Pauses other apps' music. Default on. */
  restTimerBackground?: boolean;
  /**
   * Android: use that long track too (keeps the page awake, but pauses the music). Default off: on
   * Android the end-of-rest beep is a short clip (<5 s), which only ducks the music for a moment.
   */
  restTimerTrackAndroid?: boolean;
  /** Offer a backup after each finished workout. */
  backupAfterWorkout: boolean;
  /** Back up on the first log of each day (silent on Google Drive when signed in). Undefined = on. */
  dailyBackup?: boolean;
  lastBackupAt?: number;
  /** OAuth client ID the owner created in Google Cloud (not a secret). */
  googleClientId?: string;
  /** Upload to Google Drive automatically after a workout when signed in. */
  driveAutoBackup: boolean;
  lastDriveBackupAt?: number;
  ai: AISettings;
  nutrition: NutritionSettings;
  /** Programmed weight change shown in Corpo (owner asked). Unset = off. */
  weightPlan?: { start: string; startWeight: number; weeklyChange: number };
  /** "Comecei creatina": expected water gain, frozen at the start (lib/creatine.ts). */
  creatine?: { start: string; loading: boolean; expected: number; low: number; high: number; weight: number };
}
