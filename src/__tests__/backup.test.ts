import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { exportBackup, importBackup, parseBackup } from '../db/backup';
import { db, updateSettings } from '../db/db';
import { createProgram } from '../lib/program';

describe('backup', () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
  });

  it('seeds the exercise library and settings on first open', async () => {
    expect(await db.exercises.count()).toBeGreaterThan(80);
    expect((await db.settings.get('app'))?.unit).toBe('kg');
  });

  it('round-trips data and strips the API key', async () => {
    await db.programs.add(createProgram('Block 1'));
    await updateSettings({ ai: { provider: 'anthropic', apiKey: 'secret', model: 'm' } });
    const data = JSON.parse(JSON.stringify(await exportBackup()));
    expect(data.tables.settings[0].ai.apiKey).toBe('');

    await db.programs.clear();
    await db.exercises.clear();
    const { counts } = await importBackup(data);
    expect(counts.programs).toBe(1);
    expect((await db.programs.toArray())[0].name).toBe('Block 1');
    expect(await db.exercises.count()).toBeGreaterThan(80);
    // Existing key is preserved when the backup has none
    expect((await db.settings.get('app'))?.ai.apiKey).toBe('secret');
  });

  it('round-trips nutrition data and still accepts backups made before nutrition existed', async () => {
    await db.foods.add({ id: 'f', name: 'Cerveja', portion: '350 ml', protein: 1.5, carbs: 12, fat: 0, alcohol: 14, favorite: 1, usedCount: 0, createdAt: 1 });
    await db.foodEntries.add({ id: 'e', date: '2026-12-14', name: 'Cerveja', protein: 3, carbs: 24, fat: 0, alcohol: 28, quantity: 2, perServing: null, portion: '350 ml', createdAt: 1 });
    await db.burns.add({ id: 'b', date: '2026-12-14', name: 'Corrida', kcal: 300, createdAt: 1 });
    const data = JSON.parse(JSON.stringify(await exportBackup()));
    await Promise.all([db.foods.clear(), db.foodEntries.clear(), db.burns.clear()]);
    const { counts } = await importBackup(data);
    expect([counts.foods, counts.foodEntries, counts.burns]).toEqual([1, 1, 1]);
    expect((await db.foodEntries.get('e'))!.quantity).toBe(2);

    const old = { ...data, tables: { ...data.tables } };
    delete old.tables.foods;
    delete old.tables.foodEntries;
    delete old.tables.burns;
    await importBackup(old);
    expect(await db.foodEntries.count()).toBe(0);
    expect(await db.programs.count()).toBe(0);
  });

  it('rejects invalid files', () => {
    expect(() => parseBackup({ hello: 'world' })).toThrow(/Não é um backup válido/);
  });
});
