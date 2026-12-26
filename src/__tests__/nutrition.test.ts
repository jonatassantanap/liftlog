import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { describe, expect, it } from 'vitest';
import { LiftLogDB, defaultNutrition } from '../db/db';
import type { Food, FoodEntry } from '../db/types';
import {
  activityKcal,
  averageBalance,
  daySummary,
  goalBalance,
  goalIntake,
  intakeTotals,
  macroKcal,
  mifflinStJeor,
  tefKcal,
  weeklyKg,
  withNutritionDefaults,
  sortFoodsByLastLogged,
} from '../lib/nutrition';
import { fmtNum, fmtSigned, parseNum } from '../lib/num';

const entry = (p: Partial<FoodEntry>): FoodEntry => ({
  id: Math.random().toString(),
  date: '2026-12-14',
  name: 'x',
  protein: 0,
  carbs: 0,
  fat: 0,
  alcohol: 0,
  quantity: 1,
  perServing: null,
  portion: '',
  createdAt: 0,
  ...p,
});

describe('nutrition', () => {
  it('kcal = 4P + 4C + 9F + 7A', () => {
    expect(macroKcal({ protein: 10, carbs: 10, fat: 10, alcohol: 10 })).toBe(240);
  });

  it('hand-typed kcal counts in the total; % split still comes from the macros', () => {
    const t = intakeTotals([entry({ protein: 25, kcalOverride: 120 }), entry({ fat: 10 })]);
    expect(t.kcal).toBe(210);
    expect(t.pctByMacro.protein + t.pctByMacro.fat).toBeCloseTo(100);
  });

  it('dynamic TEF with default percentages, and off', () => {
    const tef = { enabled: true, protein: 25, carbs: 8, fat: 2, alcohol: 15 };
    const r = tefKcal({ protein: 100, carbs: 100, fat: 50, alcohol: 10 }, tef);
    expect(r.total).toBeCloseTo(100 + 32 + 9 + 10.5);
    expect(tefKcal({ protein: 100, carbs: 0, fat: 0, alcohol: 0 }, { ...tef, enabled: false }).total).toBe(0);
  });

  it('activity: factor, custom factor, fixed kcal, off', () => {
    const a = { enabled: true, level: 'sedentary' as const, customMode: 'factor' as const, customFactor: 1.3, customKcal: 250 };
    expect(activityKcal(2000, a)).toBeCloseTo(400);
    expect(activityKcal(2000, { ...a, level: 'custom' })).toBeCloseTo(600);
    expect(activityKcal(2000, { ...a, level: 'custom', customMode: 'kcal' })).toBe(250);
    expect(activityKcal(2000, { ...a, enabled: false })).toBe(0);
  });

  it('Mifflin-St Jeor', () => {
    expect(mifflinStJeor({ sex: 'M', age: 30, heightCm: 180, weightKg: 80 })).toBe(1780);
    expect(mifflinStJeor({ sex: 'F', age: 30, heightCm: 165, weightKg: 60 })).toBe(1320);
  });

  it('day: expenditure = BMR + activity + TEF + exercise; balance = eaten − expenditure', () => {
    const n = { ...defaultNutrition(), bmr: 1700 };
    n.activity.enabled = false;
    const s = daySummary(n, [entry({ protein: 100, carbs: 200, fat: 50 })], [{ id: 'b', date: '2026-12-14', name: 'Corrida', kcal: 300, createdAt: 0 }]);
    expect(s.intake.kcal).toBe(1650);
    expect(s.tef.total).toBeCloseTo(173);
    expect(s.expenditure).toBeCloseTo(2173);
    expect(s.balance).toBeCloseTo(-523);
  });

  it('fills missing nested settings from defaults', () => {
    const n = withNutritionDefaults({ bmr: 1800, tef: { enabled: false } } as never, defaultNutrition());
    expect(n.bmr).toBe(1800);
    expect(n.tef.enabled).toBe(false);
    expect(n.tef.protein).toBe(25);
  });

  it('daily goal: pace and how much is left to eat', () => {
    expect(goalBalance({ enabled: true, mode: 'deficit', kcal: 500 })).toBe(-500);
    expect(goalBalance({ enabled: true, mode: 'surplus', kcal: 300 })).toBe(300);
    expect(weeklyKg(-500)).toBeCloseTo(-0.4545, 3);
    expect(weeklyKg(-1100)).toBeCloseTo(-1, 6);

    const n = { ...defaultNutrition(), bmr: 1700, goal: { enabled: true, mode: 'deficit' as const, kcal: 500 } };
    const burns = [{ id: 'b', date: '2026-12-14', name: 'Corrida', kcal: 300, createdAt: 0 }];
    const meal = { protein: 100, carbs: 200, fat: 50 }; // 1650 kcal
    const s = daySummary(n, [entry(meal)], burns);
    const target = goalIntake(n, s);
    // Eating exactly the target (same food mix, so same TEF share) lands on the goal, TEF included.
    const f = target / s.intake.kcal;
    const atTarget = daySummary(n, [entry({ protein: meal.protein * f, carbs: meal.carbs * f, fat: meal.fat * f })], burns);
    expect(atTarget.balance).toBeCloseTo(-500, 6);
    // Nothing eaten yet: still a sensible estimate (typical mix), above fixed − 500.
    const empty = daySummary(n, [], burns);
    expect(goalIntake(n, empty)).toBeGreaterThan(1700 + empty.activity + 300 - 500);
  });

  it('average balance only counts days with food logged', () => {
    const n = defaultNutrition();
    const logged = daySummary(n, [entry({ carbs: 250 })], []);
    const empty = daySummary(n, [], []);
    expect(averageBalance([empty, empty])).toBeNull();
    const avg = averageBalance([logged, empty, logged])!;
    expect(avg.days).toBe(2);
    expect(avg.balance).toBeCloseTo(logged.balance);
  });

  it('pt-BR number helpers', () => {
    expect(parseNum('62,5')).toBe(62.5);
    expect(fmtNum(1234.5, 1)).toBe('1.234,5');
    expect(fmtSigned(-0.3, 1)).toBe('−0,3');
  });
});

it('v4 adds nutrition tables and default energy settings to an existing database', async () => {
  const name = 'liftlog-migration-v4';
  const v3 = new Dexie(name);
  v3.version(3).stores({ settings: 'id', exercises: 'id', programs: 'id', bodyweights: 'id, &date' });
  await v3.open();
  await v3.table('settings').put({ id: 'app', unit: 'kg', warmupTemplates: [] });
  await v3.table('bodyweights').put({ id: 'w', date: '2026-12-01', weight: 80 });
  v3.close();
  const db = new LiftLogDB(name);
  await db.open();
  expect((await db.settings.get('app'))!.nutrition.bmr).toBe(1600);
  expect(await db.bodyweights.count()).toBe(1);
  await db.foodEntries.add(entry({ id: 'e' }));
  expect(await db.foodEntries.where('date').equals('2026-12-14').count()).toBe(1);
  db.close();
});

it('v5 adds an (off) daily goal to existing energy settings without touching the BMR', async () => {
  const name = 'liftlog-migration-v5';
  const v4 = new Dexie(name);
  v4.version(4).stores({ settings: 'id', foods: 'id, name, favorite', foodEntries: 'id, date, foodId', burns: 'id, date, workoutId' });
  await v4.open();
  const { goal: _drop, ...old } = { ...defaultNutrition(), bmr: 1820, bmrConfigured: true };
  void _drop;
  await v4.table('settings').put({ id: 'app', unit: 'kg', warmupTemplates: [], nutrition: old });
  v4.close();
  const db = new LiftLogDB(name);
  await db.open();
  const n = (await db.settings.get('app'))!.nutrition;
  expect(n.bmr).toBe(1820);
  expect(n.goal).toEqual({ enabled: false, mode: 'deficit', kcal: 500 });
  db.close();
});

it('saved foods: last logged first, never logged after (favourites, then name)', () => {
  const f = (id: string, over: Partial<Food> = {}): Food => ({ id, name: id, portion: '100 g', protein: 1, carbs: 0, fat: 0, alcohol: 0, favorite: 0, usedCount: 0, createdAt: 0, ...over });
  const foods = [f('b'), f('a'), f('fav', { favorite: 1 }), f('old', { favorite: 1, usedCount: 9 }), f('recent')];
  const entries = [
    { foodId: 'old', createdAt: 20 },
    { foodId: 'recent', createdAt: 30 },
    { foodId: 'recent', createdAt: 10 },
    { createdAt: 99 }, // typed by hand
  ];
  expect(sortFoodsByLastLogged(foods, entries).map((x) => x.id)).toEqual(['recent', 'old', 'fav', 'a', 'b']);
});
