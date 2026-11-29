import Dexie, { type EntityTable } from 'dexie';
import { seedExercises } from './seed';
import { uid } from '../lib/id';
import type {
  AIConversation,
  BodyweightEntry,
  Exercise,
  Program,
  ProgressPhoto,
  SetLog,
  Settings,
  WarmupTemplate,
  Workout,
} from './types';

export class LiftLogDB extends Dexie {
  exercises!: EntityTable<Exercise, 'id'>;
  programs!: EntityTable<Program, 'id'>;
  workouts!: EntityTable<Workout, 'id'>;
  setLogs!: EntityTable<SetLog, 'id'>;
  bodyweights!: EntityTable<BodyweightEntry, 'id'>;
  photos!: EntityTable<ProgressPhoto, 'id'>;
  aiConversations!: EntityTable<AIConversation, 'id'>;
  settings!: EntityTable<Settings, 'id'>;

  constructor(name = 'liftlog') {
    super(name);
    // Only indexed fields are listed; all other fields are stored as-is.
    this.version(1).stores({
      exercises: 'id, name, equipment, *primaryMuscles, isCustom, archived',
      programs: 'id, name, status, parentProgramId, updatedAt',
      workouts: 'id, status, startedAt, programId, [programId+weekIndex]',
      setLogs: 'id, workoutId, workoutExerciseId, exerciseId, completedAt, [exerciseId+completedAt]',
      bodyweights: 'id, &date',
      photos: 'id, date, pose',
      aiConversations: 'id, updatedAt',
      settings: 'id',
    });

    // v2: Wendler 5/3/1 warm-up template becomes the default.
    this.version(2)
      .stores({})
      .upgrade(async (tx) => {
        await tx
          .table('settings')
          .toCollection()
          .modify((st: Settings) => {
            if (!st.warmupTemplates.some((t) => t.id === WENDLER_TEMPLATE.id)) {
              st.warmupTemplates = [{ ...WENDLER_TEMPLATE }, ...st.warmupTemplates];
            }
            st.defaultWarmupTemplateId = WENDLER_TEMPLATE.id;
          });
      });

    // v3: AI runs on Claude; default model is Claude Opus 5.5 (only if no key was ever set).
    this.version(3)
      .stores({})
      .upgrade(async (tx) => {
        await tx
          .table('settings')
          .toCollection()
          .modify((st: Settings) => {
            if (!st.ai?.apiKey) st.ai = { provider: 'anthropic', apiKey: '', model: 'claude-opus-5-5' };
            else st.ai.provider = 'anthropic';
          });
      });

    this.on('populate', (tx) => {
      tx.table('exercises').bulkAdd(seedExercises());
      tx.table('settings').add(defaultSettings());
    });
  }
}

export const WENDLER_TEMPLATE: WarmupTemplate = {
  id: 'wu_wendler_531',
  name: 'Wendler 5/3/1',
  basis: 'trainingMax',
  steps: [
    { percent: 40, reps: 5 },
    { percent: 50, reps: 5 },
    { percent: 60, reps: 3 },
  ],
};

export function defaultSettings(): Settings {
  const barId = uid();
  return {
    id: 'app',
    unit: 'kg',
    defaultRestSec: 120,
    barbells: [
      { id: barId, name: 'Olympic bar', weight: 20 },
      { id: uid(), name: "Women's bar", weight: 15 },
      { id: uid(), name: 'EZ bar', weight: 10 },
    ],
    defaultBarbellId: barId,
    plates: [
      { weight: 25, count: 8 },
      { weight: 20, count: 4 },
      { weight: 15, count: 2 },
      { weight: 10, count: 4 },
      { weight: 5, count: 4 },
      { weight: 2.5, count: 4 },
      { weight: 1.25, count: 4 },
    ],
    warmupTemplates: [
      { ...WENDLER_TEMPLATE },
      {
        id: uid(),
        name: 'Standard ramp',
        basis: 'working',
        steps: [
          { percent: 0, reps: 10 },
          { percent: 40, reps: 8 },
          { percent: 60, reps: 5 },
          { percent: 80, reps: 3 },
        ],
      },
      {
        id: uid(),
        name: 'Short (isolation / 2nd lift)',
        basis: 'working',
        steps: [
          { percent: 50, reps: 8 },
          { percent: 75, reps: 4 },
        ],
      },
    ],
    defaultWarmupTemplateId: WENDLER_TEMPLATE.id,
    e1rmFormula: 'epley',
    intensityDisplay: 'rpe',
    restTimerSound: true,
    restTimerVibrate: true,
    backupAfterWorkout: true,
    driveAutoBackup: true,
    ai: { provider: 'anthropic', apiKey: '', model: 'claude-opus-5-5' },
  };
}

export const db = new LiftLogDB();

export async function getSettings(): Promise<Settings> {
  const s = await db.settings.get('app');
  if (s) return { ...defaultSettings(), ...s };
  const d = defaultSettings();
  await db.settings.put(d);
  return d;
}

export async function updateSettings(patch: Partial<Omit<Settings, 'id'>>): Promise<void> {
  const current = await getSettings();
  await db.settings.put({ ...current, ...patch, id: 'app' });
}
