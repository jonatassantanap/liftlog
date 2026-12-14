import { db, getSettings } from '../db/db';
import type { Exercise, SetLog, Settings, Workout, WorkoutExercise } from '../db/types';
import { toCsv } from './csv';
import { e1rm } from './e1rm';
import type { ParsedHistory } from './historyImport';
import { uid } from './id';
import type { PRKind } from './stats';

export const localDay = (t: number) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
};

/** How many parsed workouts fall on a day that already has a completed workout. */
export async function countSameDayOverlaps(parsed: ParsedHistory): Promise<number> {
  const days = new Set((await db.workouts.toArray()).filter((w) => w.status === 'completed').map((w) => localDay(w.startedAt)));
  return parsed.workouts.filter((w) => days.has(localDay(w.startedAt))).length;
}

export interface ImportResult {
  importId: string;
  workouts: number;
  sets: number;
  duplicates: number;
  createdExercises: number;
}

/**
 * Write parsed history. `resolve` maps a source exercise name to an exercise
 * id (existing, or a new custom exercise passed in `newExercises`).
 * Workouts that already exist (same start minute and name) are skipped, so
 * importing the same file twice doesn't duplicate anything.
 */
export async function importHistory(
  parsed: ParsedHistory,
  resolve: (sourceName: string) => string,
  newExercises: Exercise[],
  label: string,
  opts: { skipDaysWithWorkouts?: boolean; onProgress?: (msg: string) => void } = {},
): Promise<ImportResult> {
  const progress = opts.onProgress ?? (() => {});
  progress('Verificando treinos que já estão no app…');
  const settings = await getSettings();
  const importId = uid();
  const existing = await db.workouts.toArray();
  const seen = new Set(existing.map((w) => `${Math.round(w.startedAt / 60000)}|${w.name.trim().toLowerCase()}`));
  const busyDays = new Set(existing.filter((w) => w.status === 'completed').map((w) => localDay(w.startedAt)));

  const workouts: Workout[] = [];
  const logs: SetLog[] = [];
  let duplicates = 0;
  for (const pw of parsed.workouts) {
    const k = `${Math.round(pw.startedAt / 60000)}|${pw.name.trim().toLowerCase()}`;
    if (seen.has(k) || (opts.skipDaysWithWorkouts && busyDays.has(localDay(pw.startedAt)))) {
      duplicates++;
      continue;
    }
    seen.add(k);
    const id = uid();
    const weByExercise = new Map<string, WorkoutExercise>();
    pw.sets.forEach((s, i) => {
      const exerciseId = resolve(s.exercise);
      let we = weByExercise.get(exerciseId);
      if (!we) {
        we = { id: uid(), exerciseId };
        weByExercise.set(exerciseId, we);
      }
      logs.push({
        id: uid(),
        workoutId: id,
        workoutExerciseId: we.id,
        exerciseId,
        order: i,
        type: s.type,
        weight: s.weight,
        reps: s.reps,
        rpe: s.rpe,
        completed: true,
        // Spread sets a minute apart so history stays in order.
        completedAt: pw.startedAt + i * 60000,
        e1rm: s.type === 'warmup' ? undefined : Math.round(e1rm(s.weight, s.reps, settings.e1rmFormula) * 10) / 10 || undefined,
      });
    });
    workouts.push({
      id,
      name: pw.name,
      status: 'completed',
      exercises: [...weByExercise.values()],
      startedAt: pw.startedAt,
      endedAt: pw.endedAt,
      notes: undefined,
      importId,
      importLabel: label,
    });
  }

  progress(`Salvando ${workouts.length} treinos (${logs.length} séries)…`);
  await db.transaction('rw', db.workouts, db.setLogs, db.exercises, async () => {
    const used = new Set(logs.map((l) => l.exerciseId));
    const toCreate = newExercises.filter((e) => used.has(e.id));
    if (toCreate.length) await db.exercises.bulkAdd(toCreate);
    await db.workouts.bulkAdd(workouts);
    await db.setLogs.bulkAdd(logs);
  });
  await recomputePRs([...new Set(logs.map((l) => l.exerciseId))], settings, (done, total) =>
    progress(`Atualizando recordes (${done}/${total} exercícios)…`),
  );
  return {
    importId,
    workouts: workouts.length,
    sets: logs.length,
    duplicates,
    createdExercises: newExercises.filter((e) => logs.some((l) => l.exerciseId === e.id)).length,
  };
}

/**
 * Recompute PR flags for whole exercise histories in time order — the same
 * rules as live detection (heaviest, rep PR at ≥ weight, best e1RM; nothing
 * before the PR baseline date counts; a first-ever set is never a PR).
 */
export async function recomputePRs(
  exerciseIds: string[],
  settings: Pick<Settings, 'prBaselineDate'>,
  onProgress?: (done: number, total: number) => void,
): Promise<void> {
  if (!exerciseIds.length) return;
  const baseline = settings.prBaselineDate ? new Date(`${settings.prBaselineDate}T00:00:00`).getTime() : -Infinity;
  // One read and one write for all exercises: per-exercise writes made every
  // open screen refresh dozens of times, which was very slow on phones.
  const all = await db.setLogs.where('exerciseId').anyOf(exerciseIds).toArray();
  const byExercise = new Map<string, SetLog[]>();
  for (const s of all) if (s.completed && s.completedAt != null) byExercise.set(s.exerciseId, [...(byExercise.get(s.exerciseId) ?? []), s]);
  const changed: SetLog[] = [];
  let n = 0;
  for (const exerciseId of exerciseIds) {
    onProgress?.(++n, exerciseIds.length);
    const sets = (byExercise.get(exerciseId) ?? []).sort((x, y) => x.completedAt! - y.completedAt!);
    let maxW = -Infinity;
    let maxE = 0;
    let any = false;
    const repsAtWeight = new Map<number, number>(); // weight → max reps
    for (const s of sets) {
      const counts = s.type !== 'warmup' && s.reps > 0 && s.completedAt! >= baseline;
      const flags: PRKind[] = [];
      if (counts && any) {
        if (s.weight > maxW) flags.push('weight');
        let best = -1;
        for (const [w, r] of repsAtWeight) if (w >= s.weight && r > best) best = r;
        if (best >= 0 && s.reps > best) flags.push('reps');
        if ((s.e1rm ?? 0) > maxE + 1e-6 && maxE > 0) flags.push('e1rm');
      }
      if (counts) {
        any = true;
        maxW = Math.max(maxW, s.weight);
        maxE = Math.max(maxE, s.e1rm ?? 0);
        repsAtWeight.set(s.weight, Math.max(repsAtWeight.get(s.weight) ?? 0, s.reps));
      }
      const next = flags.length ? flags : undefined;
      if (JSON.stringify(next) !== JSON.stringify(s.prFlags)) changed.push({ ...s, prFlags: next });
    }
  }
  if (changed.length) await db.setLogs.bulkPut(changed);
}

export interface ImportBatch {
  importId: string;
  label: string;
  workouts: number;
  from: number;
  to: number;
}

export async function listImports(): Promise<ImportBatch[]> {
  const ws = (await db.workouts.toArray()).filter((w) => w.importId);
  const by = new Map<string, Workout[]>();
  for (const w of ws) by.set(w.importId!, [...(by.get(w.importId!) ?? []), w]);
  return [...by.entries()].map(([importId, list]) => ({
    importId,
    label: list[0].importLabel ?? 'Histórico importado',
    workouts: list.length,
    from: Math.min(...list.map((w) => w.startedAt)),
    to: Math.max(...list.map((w) => w.startedAt)),
  }));
}

export async function undoImport(importId: string): Promise<number> {
  const ws = (await db.workouts.toArray()).filter((w) => w.importId === importId);
  const ids = ws.map((w) => w.id);
  const affected = new Set<string>();
  await db.transaction('rw', db.workouts, db.setLogs, async () => {
    const logs = await db.setLogs.where('workoutId').anyOf(ids).toArray();
    logs.forEach((l) => affected.add(l.exerciseId));
    await db.setLogs.bulkDelete(logs.map((l) => l.id));
    await db.workouts.bulkDelete(ids);
  });
  await recomputePRs([...affected], await getSettings());
  return ids.length;
}

/** All completed sets as a CSV (re-importable by LiftLog, readable by spreadsheets). */
export async function exportHistoryCsv(): Promise<string> {
  const [workouts, logs, exercises, settings] = await Promise.all([db.workouts.toArray(), db.setLogs.toArray(), db.exercises.toArray(), getSettings()]);
  const wMap = new Map(workouts.filter((w) => w.status === 'completed').map((w) => [w.id, w]));
  const exName = new Map(exercises.map((e) => [e.id, e.name]));
  const pad = (n: number) => String(n).padStart(2, '0');
  const fmt = (t: number) => {
    const d = new Date(t);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  };
  const rows = logs
    .filter((l) => l.completed && wMap.has(l.workoutId))
    .sort((a, b) => wMap.get(a.workoutId)!.startedAt - wMap.get(b.workoutId)!.startedAt || a.order - b.order)
    .map((l) => {
      const w = wMap.get(l.workoutId)!;
      return [
        fmt(w.startedAt),
        w.name,
        exName.get(l.exerciseId) ?? l.exerciseId,
        l.order + 1,
        l.type,
        l.weight,
        settings.unit,
        l.reps,
        l.rpe,
        '',
        w.endedAt ? Math.round((w.endedAt - w.startedAt) / 60000) : '',
      ];
    });
  return toCsv([['date', 'workout', 'exercise', 'set_order', 'set_type', 'weight', 'unit', 'reps', 'rpe', 'notes', 'duration_min'], ...rows]);
}
