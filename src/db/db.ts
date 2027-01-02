import { BOLOGNESE_V24, BOLOGNESE_V25, STARTER_FOODS_V8, STARTER_FOODS_V9, STARTER_FOODS_V10, STARTER_FOODS_V11, STARTER_FOODS_V12, STARTER_FOODS_V13, STARTER_FOODS_V14, STARTER_FOODS_V15, STARTER_FOODS_V16, STARTER_FOODS_V17, STARTER_FOODS_V18, STARTER_FOODS_V19, STARTER_FOODS_V20, STARTER_FOODS_V21, STARTER_FOODS_V23, STARTER_FOODS_V26, STARTER_FOODS_V27, STARTER_FOODS_V28, STARTER_FOODS_V29, missingStarterFoods } from './starterFoods';
import Dexie, { type EntityTable } from 'dexie';
import { seedExercises } from './seed';
import { refreshCreatine } from '../lib/creatine';
import { uid } from '../lib/id';
import type {
  AIConversation,
  BodyweightEntry,
  BurnEntry,
  DayClosure,
  Exercise,
  Food,
  FoodEntry,
  NutritionSettings,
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
  foods!: EntityTable<Food, 'id'>;
  foodEntries!: EntityTable<FoodEntry, 'id'>;
  burns!: EntityTable<BurnEntry, 'id'>;
  dayClosures!: EntityTable<DayClosure, 'date'>;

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

    // v4: nutrition (food diary, saved foods, exercise calories) + energy settings.
    this.version(4)
      .stores({
        foods: 'id, name, favorite',
        foodEntries: 'id, date, foodId',
        burns: 'id, date, workoutId',
      })
      .upgrade(async (tx) => {
        await tx
          .table('settings')
          .toCollection()
          .modify((st: Settings) => {
            if (!st.nutrition) st.nutrition = defaultNutrition();
          });
      });

    // v5: daily deficit/surplus target (off until the owner sets it).
    this.version(5).upgrade(async (tx) => {
      await tx
        .table('settings')
        .toCollection()
        .modify((st: Settings) => {
          if (st.nutrition && !st.nutrition.goal) st.nutrition.goal = defaultNutrition().goal;
        });
    });

    // v6: closed food-diary days with frozen energy settings (the calorie "cofrinho").
    this.version(6).stores({ dayClosures: 'date' });

    // v7: foods the owner asked for in "Meus alimentos" (skips names already saved).
    this.version(7).upgrade(async (tx) => {
      const names = (await tx.table('foods').toArray()).map((f: { name: string }) => f.name);
      await tx.table('foods').bulkAdd(missingStarterFoods(names, Date.now()));
    });

    // v8: Pilsen and IPA beer per 100 ml (owner asked).
    this.version(8).upgrade(async (tx) => {
      const names = (await tx.table('foods').toArray()).map((f: { name: string }) => f.name);
      await tx.table('foods').bulkAdd(missingStarterFoods(names, Date.now(), STARTER_FOODS_V8, 'v8'));
    });

    this.version(9).upgrade(async (tx) => {
      const names = (await tx.table('foods').toArray()).map((f: { name: string }) => f.name);
      await tx.table('foods').bulkAdd(missingStarterFoods(names, Date.now(), STARTER_FOODS_V9, 'v9'));
    });

    this.version(10).upgrade(async (tx) => {
      const names = (await tx.table('foods').toArray()).map((f: { name: string }) => f.name);
      await tx.table('foods').bulkAdd(missingStarterFoods(names, Date.now(), STARTER_FOODS_V10, 'v10'));
    });

    this.version(11).upgrade(async (tx) => {
      const names = (await tx.table('foods').toArray()).map((f: { name: string }) => f.name);
      await tx.table('foods').bulkAdd(missingStarterFoods(names, Date.now(), STARTER_FOODS_V11, 'v11'));
    });

    this.version(12).upgrade(async (tx) => {
      const names = (await tx.table('foods').toArray()).map((f: { name: string }) => f.name);
      await tx.table('foods').bulkAdd(missingStarterFoods(names, Date.now(), STARTER_FOODS_V12, 'v12'));
    });

    this.version(13).upgrade(async (tx) => {
      const names = (await tx.table('foods').toArray()).map((f: { name: string }) => f.name);
      await tx.table('foods').bulkAdd(missingStarterFoods(names, Date.now(), STARTER_FOODS_V13, 'v13'));
    });

    this.version(14).upgrade(async (tx) => {
      const names = (await tx.table('foods').toArray()).map((f: { name: string }) => f.name);
      await tx.table('foods').bulkAdd(missingStarterFoods(names, Date.now(), STARTER_FOODS_V14, 'v14'));
    });

    this.version(15).upgrade(async (tx) => {
      const names = (await tx.table('foods').toArray()).map((f: { name: string }) => f.name);
      await tx.table('foods').bulkAdd(missingStarterFoods(names, Date.now(), STARTER_FOODS_V15, 'v15'));
    });

    this.version(16).upgrade(async (tx) => {
      const names = (await tx.table('foods').toArray()).map((f: { name: string }) => f.name);
      await tx.table('foods').bulkAdd(missingStarterFoods(names, Date.now(), STARTER_FOODS_V16, 'v16'));
    });

    this.version(17).upgrade(async (tx) => {
      const names = (await tx.table('foods').toArray()).map((f: { name: string }) => f.name);
      await tx.table('foods').bulkAdd(missingStarterFoods(names, Date.now(), STARTER_FOODS_V17, 'v17'));
    });

    this.version(18).upgrade(async (tx) => {
      const names = (await tx.table('foods').toArray()).map((f: { name: string }) => f.name);
      await tx.table('foods').bulkAdd(missingStarterFoods(names, Date.now(), STARTER_FOODS_V18, 'v18'));
    });

    this.version(19).upgrade(async (tx) => {
      const names = (await tx.table('foods').toArray()).map((f: { name: string }) => f.name);
      await tx.table('foods').bulkAdd(missingStarterFoods(names, Date.now(), STARTER_FOODS_V19, 'v19'));
    });

    this.version(20).upgrade(async (tx) => {
      const names = (await tx.table('foods').toArray()).map((f: { name: string }) => f.name);
      await tx.table('foods').bulkAdd(missingStarterFoods(names, Date.now(), STARTER_FOODS_V20, 'v20'));
    });

    this.version(21).upgrade(async (tx) => {
      const names = (await tx.table('foods').toArray()).map((f: { name: string }) => f.name);
      await tx.table('foods').bulkAdd(missingStarterFoods(names, Date.now(), STARTER_FOODS_V21, 'v21'));
    });

    // v22: creatine now expects up to 3% of the starting body weight (was 1.4% of lean mass).
    this.version(22).upgrade(async (tx) => {
      await tx
        .table('settings')
        .toCollection()
        .modify((s: Settings) => {
          if (s.creatine) s.creatine = refreshCreatine(s).creatine;
        });
    });

    this.version(23).upgrade(async (tx) => {
      const names = (await tx.table('foods').toArray()).map((f: { name: string }) => f.name);
      await tx.table('foods').bulkAdd(missingStarterFoods(names, Date.now(), STARTER_FOODS_V23, 'v23'));
    });

    // v24, v25: correct the sauce in place, unless its macros were edited by hand. Diary entries keep their copy.
    for (const [version, { name, from, to }] of [[24, BOLOGNESE_V24], [25, BOLOGNESE_V25]] as const) {
      this.version(version).upgrade(async (tx) => {
        await tx
          .table('foods')
          .filter((f: Food) => f.name === name && f.protein === from.protein && f.carbs === from.carbs && f.fat === from.fat)
          .modify(to);
      });
    }

    this.version(26).upgrade(async (tx) => {
      const names = (await tx.table('foods').toArray()).map((f: { name: string }) => f.name);
      await tx.table('foods').bulkAdd(missingStarterFoods(names, Date.now(), STARTER_FOODS_V26, 'v26'));
    });

    this.version(27).upgrade(async (tx) => {
      const names = (await tx.table('foods').toArray()).map((f: { name: string }) => f.name);
      await tx.table('foods').bulkAdd(missingStarterFoods(names, Date.now(), STARTER_FOODS_V27, 'v27'));
    });

    this.version(28).upgrade(async (tx) => {
      const names = (await tx.table('foods').toArray()).map((f: { name: string }) => f.name);
      await tx.table('foods').bulkAdd(missingStarterFoods(names, Date.now(), STARTER_FOODS_V28, 'v28'));
    });

    this.version(29).upgrade(async (tx) => {
      const names = (await tx.table('foods').toArray()).map((f: { name: string }) => f.name);
      await tx.table('foods').bulkAdd(missingStarterFoods(names, Date.now(), STARTER_FOODS_V29, 'v29'));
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

export function defaultNutrition(): NutritionSettings {
  return {
    bmr: 1600,
    bmrConfigured: false,
    profile: { sex: 'M', age: 30, heightCm: 175, weightKg: 75 },
    activity: { enabled: true, level: 'sedentary', customMode: 'factor', customFactor: 1.3, customKcal: 300 },
    tef: { enabled: true, protein: 25, carbs: 8, fat: 2, alcohol: 15 },
    goal: { enabled: false, mode: 'deficit', kcal: 500 },
  };
}

export function defaultSettings(): Settings {
  const barId = uid();
  return {
    id: 'app',
    unit: 'kg',
    defaultRestSec: 120,
    barbells: [
      { id: barId, name: 'Barra olímpica', weight: 20 },
      { id: uid(), name: 'Barra feminina', weight: 15 },
      { id: uid(), name: 'Barra W (EZ)', weight: 10 },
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
        name: 'Rampa padrão',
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
        name: 'Curto (isolado / 2º exercício)',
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
    nutrition: defaultNutrition(),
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
