import { z } from 'zod';
import { refreshCreatine } from '../lib/creatine';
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
    // Added with nutrition (v4); older backups don't have them.
    foods: rows.default([]),
    foodEntries: rows.default([]),
    burns: rows.default([]),
    // Closed days with frozen energy settings (v6).
    dayClosures: z.array(z.record(z.string(), z.unknown()).and(z.object({ date: z.string() }))).default([]),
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
  const [exercises, programs, workouts, setLogs, bodyweights, photos, aiConversations, settings, foods, foodEntries, burns, dayClosures] = await Promise.all([
    db.exercises.toArray(),
    db.programs.toArray(),
    db.workouts.toArray(),
    db.setLogs.toArray(),
    db.bodyweights.toArray(),
    includePhotos ? db.photos.toArray() : Promise.resolve([] as ProgressPhoto[]),
    db.aiConversations.toArray(),
    db.settings.toArray(),
    db.foods.toArray(),
    db.foodEntries.toArray(),
    db.burns.toArray(),
    db.dayClosures.toArray(),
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
      foods,
      foodEntries,
      burns,
      dayClosures,
    },
  };
}

/** Build the backup as a file (not yet saved anywhere). */
export async function backupFile(opts?: ExportOptions): Promise<File> {
  const data = await exportBackup(opts);
  const d = new Date();
  const stamp = `${d.toISOString().slice(0, 10)}-${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}`;
  return new File([JSON.stringify(data)], `healthlog-backup-${stamp}.json`, { type: 'application/json' });
}

function download(file: File) {
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = file.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const canShareFiles = (file?: File) => {
  try {
    return !!navigator.canShare?.({ files: [file ?? new File(['{}'], 'x.json', { type: 'application/json' })] });
  } catch {
    return false;
  }
};

/** Share sheet where supported, else a download. Must run inside a tap. False = cancelled. */
export async function shareOrDownload(file: File, title: string): Promise<boolean> {
  if (canShareFiles(file)) {
    try {
      await navigator.share({ files: [file], title });
    } catch (e) {
      if ((e as DOMException).name === 'AbortError') return false;
      download(file); // share refused (e.g. gesture expired) → download instead
    }
  } else {
    download(file);
  }
  return true;
}

/**
 * Save a backup off the app: the share sheet (Save to Files / iCloud Drive /
 * Google Drive / email) where supported, otherwise a download.
 * Must be called straight from a tap (browsers require a user gesture).
 * Returns false if the user cancelled.
 */
export async function saveBackupFile(file: File): Promise<boolean> {
  if (!(await shareOrDownload(file, 'Backup do HealthLog'))) return false;
  const s = await db.settings.get('app');
  if (s) await db.settings.put({ ...s, lastBackupAt: Date.now() });
  return true;
}

export async function downloadBackup(opts?: ExportOptions) {
  return saveBackupFile(await backupFile(opts));
}

export function parseBackup(json: unknown): Backup {
  const res = BackupSchema.safeParse(json);
  if (!res.success) {
    const issue = res.error.issues[0];
    throw new Error(`Não é um backup válido do HealthLog/LiftLog: ${issue.path.join('.') || 'raiz'} – ${issue.message}`);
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

  const tables = [db.exercises, db.programs, db.workouts, db.setLogs, db.bodyweights, db.photos, db.aiConversations, db.settings, db.foods, db.foodEntries, db.burns, db.dayClosures];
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
    await db.foods.bulkPut(t.foods as any);
    await db.foodEntries.bulkPut(t.foodEntries as any);
    await db.burns.bulkPut(t.burns as any);
    await db.dayClosures.bulkPut(t.dayClosures as any);
    await db.settings.bulkPut(
      (t.settings as any[]).map((s) => refreshCreatine(s.ai && !s.ai.apiKey ? { ...s, ai: { ...s.ai, apiKey: currentKey } } : s)),
    );
    /* eslint-enable @typescript-eslint/no-explicit-any */
  });

  return {
    counts: Object.fromEntries(Object.entries(t).map(([k, v]) => [k, v.length])),
  };
}
