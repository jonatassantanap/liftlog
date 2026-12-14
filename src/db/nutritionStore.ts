import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo } from 'react';
import { averageBalance, closureSnapshot, daySummary, energyDay, settingsForDay, withNutritionDefaults, type EnergyDay } from '../lib/nutrition';
import { isoDate } from '../lib/stats';
import { addDaysIso } from '../lib/weeks';
import { db, defaultNutrition, getSettings } from './db';
import type { DayClosure, NutritionSettings } from './types';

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

/**
 * Close every past day that has food logged and isn't closed yet, freezing the current energy
 * settings into it. Runs when the app opens, when it comes back to the foreground, when the
 * date changes and whenever the set of logged days changes. Returns the dates it closed.
 */
export async function syncClosures(today = isoDate(Date.now())): Promise<string[]> {
  return db.transaction('rw', [db.foodEntries, db.dayClosures, db.settings], async () => {
    const dates = (await db.foodEntries.orderBy('date').uniqueKeys()) as string[];
    const closed = new Set((await db.dayClosures.toCollection().primaryKeys()) as string[]);
    const toClose = dates.filter((d) => d < today && !closed.has(d));
    if (!toClose.length) return [];
    const snap = closureSnapshot(withNutritionDefaults((await getSettings()).nutrition, DEFAULTS));
    const now = Date.now();
    await db.dayClosures.bulkPut(toClose.map((date) => ({ date, settings: snap, closedAt: now })));
    return toClose;
  });
}

/** Re-freeze a closed day with the current settings (the owner's explicit choice). */
export async function refreezeDay(date: string): Promise<void> {
  const n = withNutritionDefaults((await getSettings()).nutrition, DEFAULTS);
  await db.dayClosures.put({ date, settings: closureSnapshot(n), closedAt: Date.now() });
}

/** A day's food, exercise calories and energy summary, loaded live. Closed days use their frozen settings. */
export function useDay(date: string) {
  const current = useNutrition();
  const closure = useLiveQuery(async () => (await db.dayClosures.get(date)) ?? null, [date]);
  const entries = useLiveQuery(() => db.foodEntries.where('date').equals(date).sortBy('createdAt'), [date]);
  const burns = useLiveQuery(() => db.burns.where('date').equals(date).sortBy('createdAt'), [date]);
  const n = useMemo(() => settingsForDay(current, closure), [current, closure]);
  const summary = useMemo(() => daySummary(n, entries ?? [], burns ?? []), [n, entries, burns]);
  return { n, current, closure, entries, burns, summary };
}

/** Every day from `from` to `to` (inclusive) that has food or exercise logged, computed live. */
export function useEnergyDays(from: string, to: string): EnergyDay[] | undefined {
  const n = useNutrition();
  const data = useLiveQuery(async () => {
    const [entries, burns, closures] = await Promise.all([
      db.foodEntries.where('date').between(from, to, true, true).toArray(),
      db.burns.where('date').between(from, to, true, true).toArray(),
      db.dayClosures.where('date').between(from, to, true, true).toArray(),
    ]);
    return { entries, burns, closures };
  }, [from, to]);
  return useMemo(() => {
    if (!data) return undefined;
    const cl = new Map<string, DayClosure>(data.closures.map((c) => [c.date, c]));
    const dates = [...new Set([...data.entries.map((e) => e.date), ...data.burns.map((b) => b.date)])].sort();
    return dates.map((d) =>
      energyDay(
        d,
        n,
        cl.get(d),
        data.entries.filter((e) => e.date === d),
        data.burns.filter((b) => b.date === d),
      ),
    );
  }, [n, data]);
}

/**
 * Average daily balance over the `days` days *before* `date` (the day in progress is left out:
 * half a day of food would look like a big deficit). Only days with food logged count.
 */
export function useRecentAverage(date: string, days = 7) {
  const list = useEnergyDays(addDaysIso(date, -days), addDaysIso(date, -1));
  return useMemo(() => (list ? averageBalance(list.map((d) => d.summary)) : undefined), [list]);
}
