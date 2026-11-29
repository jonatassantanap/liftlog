import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { expect, it } from 'vitest';
import { LiftLogDB } from '../db/db';

it('upgrades a Phase 1 (v1) database: keeps data, adds 5/3/1 as default warm-up', async () => {
  const name = 'liftlog-migration-test';
  const v1 = new Dexie(name);
  v1.version(1).stores({
    exercises: 'id, name, equipment, *primaryMuscles, isCustom, archived',
    programs: 'id, name, status, parentProgramId, updatedAt',
    workouts: 'id, status, startedAt, programId, [programId+weekIndex]',
    setLogs: 'id, workoutId, workoutExerciseId, exerciseId, completedAt, [exerciseId+completedAt]',
    bodyweights: 'id, &date',
    photos: 'id, date, pose',
    aiConversations: 'id, updatedAt',
    settings: 'id',
  });
  await v1.open();
  await v1.table('settings').put({
    id: 'app', unit: 'kg', warmupTemplates: [{ id: 'old', name: 'Standard ramp', steps: [{ percent: 50, reps: 5 }] }],
    defaultWarmupTemplateId: 'old',
  });
  await v1.table('programs').put({ id: 'p1', name: 'My block', status: 'active', weeks: [] });
  v1.close();

  const db = new LiftLogDB(name);
  await db.open();
  const s = await db.settings.get('app');
  expect(s!.defaultWarmupTemplateId).toBe('wu_wendler_531');
  expect(s!.warmupTemplates.map((t) => t.name)).toEqual(['Wendler 5/3/1', 'Standard ramp']);
  expect((await db.programs.get('p1'))!.name).toBe('My block');
  db.close();
});

it('v3 sets Claude Opus 5.5 as the AI model when no key was saved', async () => {
  const name = 'liftlog-migration-v3';
  const v2 = new Dexie(name);
  v2.version(2).stores({ settings: 'id', exercises: 'id', programs: 'id' });
  await v2.open();
  await v2.table('settings').put({ id: 'app', warmupTemplates: [], ai: { provider: 'openai', apiKey: '', model: 'claude-sonnet-5-5' } });
  v2.close();
  const db = new LiftLogDB(name);
  await db.open();
  expect((await db.settings.get('app'))!.ai).toEqual({ provider: 'anthropic', apiKey: '', model: 'claude-opus-5-5' });
  db.close();
});
