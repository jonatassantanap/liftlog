import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo } from 'react';
import { averageBalance, daySummary, withNutritionDefaults } from '../lib/nutrition';
import { addDays } from '../components/nutrition/dates';
import { db, defaultNutrition, getSettings } from './db';
import type { NutritionSettings } from './types';

const DEFAULTS = defaultNutrition();

/** Live energy settings, gaps filled from defaults. */
export function useNutrition(): NutritionSettings {
  const s = useLiveQuery(() => db.settings.get('app'), []);
  return useMemo(() => withNutritionDefaults(s?.nutrition, DEFAULTS), [s]);
}

/**
 * Read-modify-write inside one transaction, so quick repeated taps
 * (e.g. +1 kcal on the BMR) never overwrite each other.
 */
export async function updateNutrition(fn: (n: NutritionSettings) => NutritionSettings): Promise<void> {
  await db.transaction('rw', db.settings, async () => {
    const s = await getSettings();
    await db.settings.put({ ...s, nutrition: fn(withNutritionDefaults(s.nutrition, DEFAULTS)), id: 'app' });
  });
}

/** A day's food, exercise calories and energy summary, loaded live. */
export function useDay(date: string) {
  const n = useNutrition();
  const entries = useLiveQuery(() => db.foodEntries.where('date').equals(date).sortBy('createdAt'), [date]);
  const burns = useLiveQuery(() => db.burns.where('date').equals(date).sortBy('createdAt'), [date]);
  const summary = useMemo(() => daySummary(n, entries ?? [], burns ?? []), [n, entries, burns]);
  return { n, entries, burns, summary };
}

/**
 * Average daily balance over the `days` days *before* `date` (the day in progress is left out:
 * half a day of food would look like a big deficit). Only days with food logged count.
 */
export function useRecentAverage(date: string, days = 7) {
  const n = useNutrition();
  const from = addDays(date, -days);
  const to = addDays(date, -1);
  const entries = useLiveQuery(() => db.foodEntries.where('date').between(from, to, true, true).toArray(), [from, to]);
  const burns = useLiveQuery(() => db.burns.where('date').between(from, to, true, true).toArray(), [from, to]);
  return useMemo(() => {
    if (!entries || !burns) return undefined;
    const dates = Array.from({ length: days }, (_, i) => addDays(date, -days + i));
    return averageBalance(dates.map((d) => daySummary(n, entries.filter((e) => e.date === d), burns.filter((b) => b.date === d))));
  }, [n, entries, burns, date, days]);
}
