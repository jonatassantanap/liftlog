import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo } from 'react';
import { daySummary, withNutritionDefaults } from '../lib/nutrition';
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
