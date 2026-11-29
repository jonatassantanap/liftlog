import { z } from 'zod';
import { db } from './db';
import type { ProgressPhoto } from './types';

export const BACKUP_FORMAT = 'liftlog-backup';
export const BACKUP_VERSION = 1;

type SerializedPhoto = Omit<ProgressPhoto, 'blob' | 'thumb'> & { blob: string; thumb?: string };

const rows = z.array(z.record(z.string(), z.unknown()).and(z.object({ id: z.string() })));

const BackupSchema = z.object({
  format: z.literal(BACKUP_FORMAT),
  version: z.number().int().min(1).max(BACKUP_VERSION),
  exportedAt: z.number(),
  tables: z.object({
    exercises: rows,
    programs: rows,
    workouts: rows,
    setLogs: rows,
    bodyweights: rows,
    photos: rows,
    aiConversations: rows,
    settings: rows,
  }),
});

export type Backup = z.infer<typeof BackupSchema>;

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result as string);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

async function dataUrlToBlob(url: string): Promise<Blob> {
  const [head, data] = url.split(',', 2);
  const mime = /data:([^;]+)/.exec(head)?.[1] ?? 'application/octet-stream';
  const bin = atob(data);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

export interface ExportOptions {
  includePhotos?: boolean;
  /** Omit the AI API key from the exported settings (default true). */
  stripApiKey?: boolean;
}

export async function exportBackup({ includePhotos = true, stripApiKey = true }: ExportOptions = {}) {
  const [exercises, programs, workouts, setLogs, bodyweights, photos, aiConversations, settings] = await Promise.all([
    db.exercises.toArray(),
    db.programs.toArray(),
    db.workouts.toArray(),
    db.setLogs.toArray(),
    db.bodyweights.toArray(),
    includePhotos ? db.photos.toArray() : Promise.resolve([] as ProgressPhoto[]),
    db.aiConversations.toArray(),
    db.settings.toArray(),
  ]);

  const serializedPhotos: SerializedPhoto[] = await Promise.all(
    photos.map(async (p) => ({
      ...p,
      blob: await blobToDataUrl(p.blob),
      thumb: p.thumb ? await blobToDataUrl(p.thumb) : undefined,
    })),
  );

  const safeSettings = stripApiKey ? settings.map((s) => ({ ...s, ai: { ...s.ai, apiKey: '' } })) : settings;

  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: Date.now(),
    tables: {
      exercises,
      programs,
      workouts,
      setLogs,
      bodyweights,
      photos: serializedPhotos,
      aiConversations,
      settings: safeSettings,
    },
  };
}

export async function downloadBackup(opts?: ExportOptions) {
  const data = await exportBackup(opts);
  const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `liftlog-backup-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function parseBackup(json: unknown): Backup {
  const res = BackupSchema.safeParse(json);
  if (!res.success) {
    const issue = res.error.issues[0];
    throw new Error(`Not a valid LiftLog backup: ${issue.path.join('.') || 'root'} – ${issue.message}`);
  }
  return res.data;
}

/**
 * Replace all local data with the backup contents (atomic). If the backup's
 * settings have no API key, the current key is preserved.
 */
export async function importBackup(json: unknown): Promise<{ counts: Record<string, number> }> {
  const backup = parseBackup(json);
  const t = backup.tables;
  const photos = await Promise.all(
    (t.photos as unknown as SerializedPhoto[]).map(async (p) => ({
      ...p,
      blob: await dataUrlToBlob(p.blob),
      thumb: p.thumb ? await dataUrlToBlob(p.thumb) : undefined,
    })),
  );
  const currentKey = (await db.settings.get('app'))?.ai?.apiKey ?? '';

  const tables = [db.exercises, db.programs, db.workouts, db.setLogs, db.bodyweights, db.photos, db.aiConversations, db.settings];
  await db.transaction('rw', tables, async () => {
    await Promise.all(tables.map((tb) => tb.clear()));
    /* eslint-disable @typescript-eslint/no-explicit-any */
    await db.exercises.bulkPut(t.exercises as any);
    await db.programs.bulkPut(t.programs as any);
    await db.workouts.bulkPut(t.workouts as any);
    await db.setLogs.bulkPut(t.setLogs as any);
    await db.bodyweights.bulkPut(t.bodyweights as any);
    await db.photos.bulkPut(photos as any);
    await db.aiConversations.bulkPut(t.aiConversations as any);
    await db.settings.bulkPut(
      (t.settings as any[]).map((s) => (s.ai && !s.ai.apiKey ? { ...s, ai: { ...s.ai, apiKey: currentKey } } : s)),
    );
    /* eslint-enable @typescript-eslint/no-explicit-any */
  });

  return {
    counts: Object.fromEntries(Object.entries(t).map(([k, v]) => [k, v.length])),
  };
}
