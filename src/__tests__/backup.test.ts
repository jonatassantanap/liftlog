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

  it('rejects invalid files', () => {
    expect(() => parseBackup({ hello: 'world' })).toThrow(/Not a valid LiftLog backup/);
  });
});
