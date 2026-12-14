import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { exportBackup, importBackup } from '../db/backup';
import { db } from '../db/db';
import { refreezeDay, syncClosures, updateNutrition } from '../db/nutritionStore';
import type { BodyweightEntry, FoodEntry } from '../db/types';
import { bankKcal, bankTotal, energyDay, withNutritionDefaults } from '../lib/nutrition';
import { addDaysIso, sundayOf, weekLabel, weeklyWeightBlocks } from '../lib/weeks';

const food = (date: string, carbs: number): FoodEntry => ({
  id: `${date}-${carbs}-${Math.random()}`,
  date,
  name: 'x',
  protein: 0,
  carbs,
  fat: 0,
  alcohol: 0,
  quantity: 1,
  perServing: null,
  portion: '',
  createdAt: 0,
});

describe('Sunday–Saturday weeks', () => {
  it('finds the Sunday of a week and labels it', () => {
    expect(sundayOf('2026-12-14')).toBe('2026-12-13'); // Monday → Sunday before
    expect(sundayOf('2026-12-13')).toBe('2026-12-13'); // Sunday itself
    expect(sundayOf('2026-12-19')).toBe('2026-12-13'); // Saturday
    expect(sundayOf('2027-01-01')).toBe('2026-12-27');
    expect(addDaysIso('2026-12-31', 1)).toBe('2027-01-01');
    expect(weekLabel('2026-12-13')).toMatch(/^13–19 dez/);
    expect(weekLabel('2026-12-27')).toMatch(/^27 dez.*2 jan/);
  });

  it('averages weight per block; a closed week is fixed, the current one is partial', () => {
    const w = (date: string, weight: number): BodyweightEntry => ({ id: date, date, weight });
    const blocks = weeklyWeightBlocks(
      [w('2026-11-30', 82), w('2026-12-02', 81), w('2026-12-06', 81.5), w('2026-12-12', 80.5), w('2026-12-14', 80)],
      '2026-12-14',
    );
    expect(blocks.map((b) => b.start)).toEqual(['2026-11-29', '2026-12-06', '2026-12-13']);
    expect(blocks[0]).toMatchObject({ avg: 81.5, count: 2, closed: true });
    expect(blocks[1]).toMatchObject({ avg: 81, count: 2, closed: true, change: -0.5, gapWeeks: 1 });
    expect(blocks[2]).toMatchObject({ avg: 80, count: 1, closed: false, change: -1 });
  });
});

describe('closed days (cofrinho)', () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
    await updateNutrition((n) => ({ ...n, bmr: 2000, activity: { ...n.activity, enabled: false }, tef: { ...n.tef, enabled: false } }));
  });

  const dayOf = async (date: string) => {
    const n = withNutritionDefaults((await db.settings.get('app'))!.nutrition, (await db.settings.get('app'))!.nutrition);
    return energyDay(date, n, await db.dayClosures.get(date), await db.foodEntries.where('date').equals(date).toArray(), []);
  };

  it('closes past days with food, not today; changing the BMR later does not change them', async () => {
    await db.foodEntries.bulkAdd([food('2026-12-12', 400), food('2026-12-13', 450), food('2026-12-14', 100)]); // 1600, 1800, 400 kcal
    expect(await syncClosures('2026-12-14')).toEqual(['2026-12-12', '2026-12-13']);
    expect(await syncClosures('2026-12-14')).toEqual([]); // idempotent
    expect((await dayOf('2026-12-12')).summary.balance).toBe(-400);

    await updateNutrition((n) => ({ ...n, bmr: 2500 }));
    expect((await dayOf('2026-12-12')).summary.balance).toBe(-400); // frozen
    expect((await dayOf('2026-12-14')).summary.balance).toBe(400 - 2500); // today follows the new BMR

    // Correcting a closed day's food still counts, with its frozen BMR.
    await db.foodEntries.add(food('2026-12-12', 100));
    expect((await dayOf('2026-12-12')).summary.balance).toBe(0);

    // Explicit re-freeze takes the current settings.
    await refreezeDay('2026-12-12');
    expect((await dayOf('2026-12-12')).summary.balance).toBe(2000 - 2500);
  });

  it('cofrinho = target − balance of closed days with food', async () => {
    await updateNutrition((n) => ({ ...n, goal: { enabled: true, mode: 'deficit', kcal: 500 } }));
    await db.foodEntries.bulkAdd([food('2026-12-12', 300), food('2026-12-13', 450), food('2026-12-14', 100)]); // 1200, 1800, 400
    await syncClosures('2026-12-14');
    const days = await Promise.all(['2026-12-12', '2026-12-13', '2026-12-14'].map(dayOf));
    expect(days.map(bankKcal)).toEqual([300, -300, 1100]); // −500−(−800), −500−(−200), today (open)
    expect(bankTotal(days)).toEqual({ kcal: 0, days: 2 }); // today is not in the cofrinho yet
  });

  it('backups keep the frozen days', async () => {
    await db.foodEntries.add(food('2026-12-12', 400));
    await syncClosures('2026-12-14');
    const data = JSON.parse(JSON.stringify(await exportBackup()));
    await db.dayClosures.clear();
    await importBackup(data);
    expect((await db.dayClosures.get('2026-12-12'))?.settings.bmr).toBe(2000);
  });
});
