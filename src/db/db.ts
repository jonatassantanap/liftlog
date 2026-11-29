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

    this.on('populate', (tx) => {
      tx.table('exercises').bulkAdd(seedExercises());
      tx.table('settings').add(defaultSettings());
    });
  }
}

export function defaultSettings(): Settings {
  const barId = uid();
  const warmupId = uid();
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
      {
        id: warmupId,
        name: 'Standard ramp',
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
        steps: [
          { percent: 50, reps: 8 },
          { percent: 75, reps: 4 },
        ],
      },
    ],
    defaultWarmupTemplateId: warmupId,
    e1rmFormula: 'epley',
    intensityDisplay: 'rpe',
    restTimerSound: true,
    restTimerVibrate: true,
    ai: { provider: 'anthropic', apiKey: '', model: 'claude-sonnet-5-5' },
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
