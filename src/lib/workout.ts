import Dexie from 'dexie';
import { db, getSettings } from '../db/db';
import type { Exercise, Program, ProgramExercise, SetLog, SetPrescription, Settings, Workout, WorkoutExercise } from '../db/types';
import { e1rm } from './e1rm';
import { uid } from './id';
import { PLATE_LOADED } from './labels';
import { smallestJump } from './plates';
import { swapSlotExercise } from './program';
import { suggestNext } from './progression';
import { detectPRs } from './stats';
import { buildWarmups, resolveTrainingMax } from './warmup';

// ---------------------------------------------------------------- helpers

/** Rounding step for loads on this exercise. */
export function loadStep(ex: Exercise | undefined, s: Settings): number {
  if (ex?.weightIncrement) return ex.weightIncrement;
  const kg = s.unit === 'kg';
  if (!ex) return kg ? 2.5 : 5;
  if (PLATE_LOADED.includes(ex.equipment)) return smallestJump(s.plates) || (kg ? 2.5 : 5);
  if (ex.equipment === 'dumbbell' || ex.equipment === 'kettlebell') return kg ? 2 : 5;
  if (ex.equipment === 'bodyweight') return kg ? 1 : 2.5;
  return kg ? 2.5 : 5;
}

export function barWeightFor(ex: Exercise | undefined, s: Settings): number {
  if (!ex || !PLATE_LOADED.includes(ex.equipment)) return 0;
  if (ex.equipment === 'ez_bar') return s.barbells.find((b) => /ez/i.test(b.name))?.weight ?? s.barbells.find((b) => b.id === s.defaultBarbellId)?.weight ?? 0;
  return s.barbells.find((b) => b.id === s.defaultBarbellId)?.weight ?? 0;
}

/** Completed sets from the most recent finished session of this exercise (excluding `excludeWorkoutId`). */
export async function previousSession(exerciseId: string, excludeWorkoutId?: string): Promise<SetLog[]> {
  const logs = await db.setLogs
    .where('[exerciseId+completedAt]')
    .between([exerciseId, Dexie.minKey], [exerciseId, Dexie.maxKey])
    .reverse()
    .toArray();
  for (const l of logs) {
    if (!l.completed || l.workoutId === excludeWorkoutId) continue;
    const w = await db.workouts.get(l.workoutId);
    if (w?.status !== 'completed') continue;
    return logs.filter((x) => x.workoutId === l.workoutId && x.completed).sort((a, b) => a.order - b.order);
  }
  return [];
}

/** Best e1RM in the last `days` days. */
export async function bestRecentE1rm(exerciseId: string, days = 120, excludeWorkoutId?: string): Promise<number | undefined> {
  const since = Date.now() - days * 864e5;
  const logs = await db.setLogs
    .where('[exerciseId+completedAt]')
    .between([exerciseId, since], [exerciseId, Dexie.maxKey])
    .toArray();
  const best = Math.max(0, ...logs.filter((l) => l.completed && l.type !== 'warmup' && l.workoutId !== excludeWorkoutId).map((l) => l.e1rm ?? 0));
  return best || undefined;
}

// ---------------------------------------------------------------- building a workout

interface BuildCtx {
  workoutId: string;
  settings: Settings;
  program?: Program;
}

/** Create the WorkoutExercise + SetLogs (warm-ups and suggested working sets) for one exercise. */
async function buildExercise(
  ctx: BuildCtx,
  exerciseId: string,
  prescription: SetPrescription[],
  slot?: ProgramExercise,
): Promise<{ we: WorkoutExercise; logs: SetLog[] }> {
  const { settings: s } = ctx;
  const ex = await db.exercises.get(exerciseId);
  const step = loadStep(ex, s);
  const rule = slot?.progression ?? ctx.program?.progression ?? { type: 'double' as const, weightIncrement: s.unit === 'kg' ? 2.5 : 5 };
  const [previous, best] = await Promise.all([previousSession(exerciseId, ctx.workoutId), bestRecentE1rm(exerciseId, 120, ctx.workoutId)]);
  const sug = suggestNext({ rule, prescription, previous, bestE1rm: best, step, formula: s.e1rmFormula });

  const we: WorkoutExercise = {
    id: uid(),
    exerciseId,
    slotKey: slot?.slotKey,
    supersetGroup: slot?.supersetGroup,
    restSec: slot?.restSec ?? ex?.defaultRestSec,
    notes: slot?.notes,
    suggestion: sug.reason,
  };

  const logs: SetLog[] = [];
  // Warm-ups: explicit slot template, else the default (5/3/1) template for
  // barbell-type compound lifts — the heavy main lifts it was designed for.
  const autoWarmup = ex?.mechanic === 'compound' && PLATE_LOADED.includes(ex.equipment);
  const templateId = slot?.warmupTemplateId ?? (autoWarmup ? s.defaultWarmupTemplateId : undefined);
  const template = s.warmupTemplates.find((t) => t.id === templateId);
  const firstWork = prescription.find((p) => p.type !== 'warmup');
  const workingWeight = sug.sets[0]?.weight;
  // Warm-ups always come first. With a template (5/3/1 on barbell compounds) the template wins over
  // warm-up sets written in the program: those are often a working set switched to "Aq" by a tap on
  // its number in the builder, and used to block the 5/3/1 scheme and sit at the end.
  if (template) {
    const tm = resolveTrainingMax({ savedTM: ex?.trainingMax, bestE1rm: best, workingWeight, workingReps: firstWork?.repMax });
    for (const w of buildWarmups(template, { trainingMax: tm, workingWeight, barWeight: barWeightFor(ex, s), step })) {
      logs.push(newLog(ctx.workoutId, we, logs.length, { type: 'warmup', warmupPercent: w.percent, suggestedWeight: w.weight || undefined, suggestedReps: w.reps }));
    }
  } else {
    for (const p of prescription.filter((x) => x.type === 'warmup')) {
      logs.push(newLog(ctx.workoutId, we, logs.length, { type: 'warmup', targetRepMin: p.repMin, targetRepMax: p.repMax, suggestedReps: p.repMax }));
    }
  }

  let wi = 0;
  for (const p of prescription.filter((x) => x.type !== 'warmup')) {
    const sg = sug.sets[wi++];
    logs.push(
      newLog(ctx.workoutId, we, logs.length, {
        type: p.type,
        targetRepMin: p.repMin,
        targetRepMax: p.repMax,
        targetRpe: p.targetRpe,
        suggestedWeight: sg?.weight,
        suggestedReps: sg?.reps ?? p.repMax,
      }),
    );
  }
  return { we, logs };
}

function newLog(workoutId: string, we: WorkoutExercise, order: number, patch: Partial<SetLog>): SetLog {
  return {
    id: uid(),
    workoutId,
    workoutExerciseId: we.id,
    exerciseId: we.exerciseId,
    order,
    type: 'working',
    weight: 0,
    reps: 0,
    completed: false,
    ...patch,
  };
}

export async function startProgramWorkout(programId: string, weekIndex: number, dayKey: string): Promise<string> {
  const settings = await getSettings();
  const program = await db.programs.get(programId);
  const day = program?.weeks[weekIndex]?.days.find((d) => d.dayKey === dayKey);
  if (!program || !day) throw new Error('Dia do programa não encontrado');
  const workoutId = uid();
  const ctx: BuildCtx = { workoutId, settings, program };
  const built: Array<{ we: WorkoutExercise; logs: SetLog[] }> = [];
  for (const slot of day.exercises) built.push(await buildExercise(ctx, slot.exerciseId, slot.sets, slot));
  const workout: Workout = {
    id: workoutId,
    name: `${day.name} · W${weekIndex + 1}`,
    programId,
    weekIndex,
    dayKey,
    status: 'active',
    exercises: built.map((b) => b.we),
    startedAt: Date.now(),
  };
  await db.transaction('rw', db.workouts, db.setLogs, async () => {
    await db.workouts.add(workout);
    await db.setLogs.bulkAdd(built.flatMap((b) => b.logs));
  });
  return workoutId;
}

export async function startEmptyWorkout(): Promise<string> {
  const id = uid();
  const d = new Date();
  await db.workouts.add({
    id,
    name: `Treino · ${d.toLocaleDateString('pt-BR', { weekday: 'short', day: 'numeric', month: 'short' })}`,
    status: 'active',
    exercises: [],
    startedAt: d.getTime(),
  });
  return id;
}

export async function getActiveWorkout(): Promise<Workout | undefined> {
  return db.workouts.where('status').equals('active').first();
}

/** Add an exercise mid-workout (3 sets, suggestions from history). */
export async function addExerciseToWorkout(workoutId: string, exerciseId: string): Promise<void> {
  const settings = await getSettings();
  const workout = await db.workouts.get(workoutId);
  if (!workout) return;
  const ex = await db.exercises.get(exerciseId);
  const [lo, hi] = ex?.mechanic === 'isolation' ? [10, 15] : [6, 10];
  const prescription: SetPrescription[] = Array.from({ length: 3 }, () => ({ id: uid(), type: 'working', repMin: lo, repMax: hi }));
  const { we, logs } = await buildExercise({ workoutId, settings }, exerciseId, prescription);
  await db.transaction('rw', db.workouts, db.setLogs, async () => {
    await db.workouts.update(workoutId, { exercises: [...workout.exercises, we] });
    await db.setLogs.bulkAdd(logs);
  });
}

export async function removeExerciseFromWorkout(workoutId: string, weId: string): Promise<void> {
  const workout = await db.workouts.get(workoutId);
  if (!workout) return;
  await db.transaction('rw', db.workouts, db.setLogs, async () => {
    await db.workouts.update(workoutId, { exercises: workout.exercises.filter((e) => e.id !== weId) });
    await db.setLogs.where('workoutExerciseId').equals(weId).delete();
  });
}

export async function moveExerciseInWorkout(workoutId: string, weId: string, dir: -1 | 1): Promise<void> {
  const workout = await db.workouts.get(workoutId);
  if (!workout) return;
  const i = workout.exercises.findIndex((e) => e.id === weId);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= workout.exercises.length) return;
  const exercises = [...workout.exercises];
  [exercises[i], exercises[j]] = [exercises[j], exercises[i]];
  await db.workouts.update(workoutId, { exercises });
}

/**
 * Swap the exercise for this session (keeps the set/rep/RPE scheme) and,
 * optionally, for every remaining week of the program.
 */
export async function swapWorkoutExercise(workoutId: string, weId: string, newExerciseId: string, remainingWeeks: boolean): Promise<void> {
  const settings = await getSettings();
  const workout = await db.workouts.get(workoutId);
  const we = workout?.exercises.find((e) => e.id === weId);
  if (!workout || !we) return;
  const oldLogs = (await db.setLogs.where('workoutExerciseId').equals(weId).sortBy('order')).filter((l) => l.type !== 'warmup' || l.completed);
  const prescription: SetPrescription[] = oldLogs
    .filter((l) => l.type !== 'warmup')
    .map((l) => ({ id: uid(), type: l.type, repMin: l.targetRepMin ?? 8, repMax: l.targetRepMax ?? 12, targetRpe: l.targetRpe }));
  const program = workout.programId ? await db.programs.get(workout.programId) : undefined;
  const slot = program?.weeks[workout.weekIndex ?? 0]?.days.find((d) => d.dayKey === workout.dayKey)?.exercises.find((e) => e.slotKey === we.slotKey);

  const built = await buildExercise({ workoutId, settings, program }, newExerciseId, prescription, slot ? { ...slot, warmupTemplateId: undefined } : undefined);
  const newWe: WorkoutExercise = {
    ...built.we,
    id: we.id,
    slotKey: we.slotKey,
    supersetGroup: we.supersetGroup,
    swappedFromExerciseId: we.swappedFromExerciseId ?? we.exerciseId,
  };
  const logs = built.logs.map((l) => ({ ...l, workoutExerciseId: we.id }));

  await db.transaction('rw', db.workouts, db.setLogs, db.programs, async () => {
    await db.setLogs.where('workoutExerciseId').equals(we.id).delete();
    await db.setLogs.bulkAdd(logs);
    await db.workouts.update(workoutId, { exercises: workout.exercises.map((e) => (e.id === we.id ? newWe : e)) });
    if (remainingWeeks && program && we.slotKey) {
      await db.programs.put({ ...swapSlotExercise(program, we.slotKey, newExerciseId, workout.weekIndex ?? 0, true), updatedAt: Date.now() });
    }
  });
}

/** Rest for this exercise in this workout only. */
export async function setWorkoutRest(workoutId: string, weId: string, sec: number): Promise<void> {
  await db.workouts.where('id').equals(workoutId).modify((w) => {
    for (const e of w.exercises) if (e.id === weId) e.restSec = sec;
  });
}

/**
 * Make `sec` the exercise's default rest everywhere. A rest written in a program slot beats the
 * exercise default, so those slots (every program, week and day) and any open workout get it too.
 */
export async function setDefaultRest(exerciseId: string, sec: number): Promise<void> {
  const now = Date.now();
  await db.transaction('rw', db.exercises, db.programs, db.workouts, async () => {
    await db.exercises.update(exerciseId, { defaultRestSec: sec, updatedAt: now });
    for (const p of await db.programs.toArray()) {
      let changed = false;
      for (const slot of p.weeks.flatMap((w) => w.days).flatMap((d) => d.exercises)) {
        // Slots without their own rest already follow the exercise default.
        if (slot.exerciseId !== exerciseId || slot.restSec == null || slot.restSec === sec) continue;
        slot.restSec = sec;
        changed = true;
      }
      if (changed) await db.programs.put({ ...p, updatedAt: now });
    }
    await db.workouts.where('status').equals('active').modify((w) => {
      for (const e of w.exercises) if (e.exerciseId === exerciseId) e.restSec = sec;
    });
  });
}

// ---------------------------------------------------------------- sets

/** Earlier completed sets of this exercise since the PR baseline (for PR detection). */
async function priorSets(log: SetLog, before: number, baseline?: string): Promise<SetLog[]> {
  const from = baseline ? new Date(`${baseline}T00:00:00`).getTime() : Dexie.minKey;
  const rows = await db.setLogs
    .where('[exerciseId+completedAt]')
    .between([log.exerciseId, from], [log.exerciseId, before], true, false)
    .toArray();
  return rows.filter((r) => r.id !== log.id);
}

/** Recompute e1RM and PR flags for a completed set. */
export async function withStats(log: SetLog, settings: Pick<Settings, 'e1rmFormula' | 'prBaselineDate'>): Promise<SetLog> {
  if (!log.completed || log.type === 'warmup') return { ...log, e1rm: undefined, prFlags: undefined };
  const est = Math.round(e1rm(log.weight, log.reps, settings.e1rmFormula) * 10) / 10 || undefined;
  const prior = await priorSets(log, log.completedAt ?? Date.now(), settings.prBaselineDate);
  const flags = detectPRs({ weight: log.weight, reps: log.reps, e1rm: est }, prior);
  return { ...log, e1rm: est, prFlags: flags.length ? flags : undefined };
}

export async function completeSet(log: SetLog, settings: Pick<Settings, 'e1rmFormula' | 'prBaselineDate'>): Promise<SetLog> {
  const done = await withStats(
    {
      ...log,
      weight: log.weight || log.suggestedWeight || 0,
      reps: log.reps || log.suggestedReps || 0,
      completed: true,
      completedAt: Date.now(),
    },
    settings,
  );
  await db.setLogs.put(done);
  return done;
}

export async function uncompleteSet(log: SetLog): Promise<void> {
  await db.setLogs.update(log.id, { completed: false, completedAt: undefined, e1rm: undefined, prFlags: undefined });
}

export async function addSet(workoutId: string, weId: string, type: SetLog['type'] = 'working', afterId?: string): Promise<void> {
  if (type === 'warmup') return addWarmup(workoutId, weId);
  const logs = await db.setLogs.where('workoutExerciseId').equals(weId).sortBy('order');
  const we = (await db.workouts.get(workoutId))?.exercises.find((e) => e.id === weId);
  if (!we) return;
  const anchorIdx = afterId ? logs.findIndex((l) => l.id === afterId) : logs.length - 1;
  const anchor = logs[anchorIdx] ?? logs[logs.length - 1];
  const lastWork = [...logs].reverse().find((l) => l.type !== 'warmup');
  const src = type === 'drop' ? anchor : lastWork;
  const log = newLog(workoutId, we, 0, {
    type,
    parentSetId: type === 'drop' ? anchor?.id : undefined,
    targetRepMin: src?.targetRepMin,
    targetRepMax: src?.targetRepMax,
    targetRpe: type === 'drop' ? undefined : src?.targetRpe,
    // Drop sets: suggest ~20% less than the set they follow.
    suggestedWeight:
      type === 'drop' && (src?.weight || src?.suggestedWeight)
        ? Math.round(((src.weight || src.suggestedWeight!) * 0.8) / 2.5) * 2.5
        : src?.weight || src?.suggestedWeight,
    suggestedReps: src?.reps || src?.suggestedReps,
  });
  const insertAt = type === 'drop' && anchorIdx >= 0 ? anchorIdx + 1 : logs.length;
  const ordered = [...logs.slice(0, insertAt), log, ...logs.slice(insertAt)].map((l, i) => ({ ...l, order: i }));
  await db.setLogs.bulkPut(ordered);
}

export async function deleteSet(log: SetLog): Promise<void> {
  await db.transaction('rw', db.setLogs, async () => {
    await db.setLogs.delete(log.id);
    // Drop sets hanging off this set go with it.
    await db.setLogs.where('workoutExerciseId').equals(log.workoutExerciseId).filter((l) => l.parentSetId === log.id).delete();
  });
}

/**
 * "+ Aquecimento": warm-ups go before the first working set. With none yet, add the whole default
 * scheme (5/3/1: 40/50/60% of the training max); otherwise one more, just before the work.
 */
export async function addWarmup(workoutId: string, weId: string): Promise<void> {
  const settings = await getSettings();
  const logs = await db.setLogs.where('workoutExerciseId').equals(weId).sortBy('order');
  const we = (await db.workouts.get(workoutId))?.exercises.find((e) => e.id === weId);
  if (!we) return;
  const firstWorkIdx = logs.findIndex((l) => l.type !== 'warmup');
  const insertAt = firstWorkIdx < 0 ? logs.length : firstWorkIdx;
  const firstWork = logs[firstWorkIdx];
  const workingWeight = firstWork?.weight || firstWork?.suggestedWeight;
  const hasWarm = logs.some((l) => l.type === 'warmup');
  const template = settings.warmupTemplates.find((t) => t.id === settings.defaultWarmupTemplateId);
  let added: SetLog[];
  if (!hasWarm && template) {
    const ex = await db.exercises.get(we.exerciseId);
    const best = await bestRecentE1rm(we.exerciseId, 120, workoutId);
    const tm = resolveTrainingMax({ savedTM: ex?.trainingMax, bestE1rm: best, workingWeight, workingReps: firstWork?.targetRepMax });
    const sets = buildWarmups(template, { trainingMax: tm, workingWeight, barWeight: barWeightFor(ex, settings), step: loadStep(ex, settings) });
    added = sets.map((w) => newLog(workoutId, we, 0, { type: 'warmup', warmupPercent: w.percent, suggestedWeight: w.weight || undefined, suggestedReps: w.reps }));
  } else {
    const lastWarm = logs.slice(0, insertAt).reverse().find((l) => l.type === 'warmup');
    added = [newLog(workoutId, we, 0, { type: 'warmup', suggestedWeight: lastWarm?.weight || lastWarm?.suggestedWeight, suggestedReps: lastWarm?.reps || lastWarm?.suggestedReps || 5 })];
  }
  if (!added.length) added = [newLog(workoutId, we, 0, { type: 'warmup', suggestedReps: 5 })];
  const ordered = [...logs.slice(0, insertAt), ...added, ...logs.slice(insertAt)].map((l, i) => ({ ...l, order: i }));
  await db.setLogs.bulkPut(ordered);
}

/** Recompute un-done warm-up weights after the working weight changes. */
export async function refreshWarmups(workoutId: string, weId: string): Promise<void> {
  const settings = await getSettings();
  const logs = await db.setLogs.where('workoutExerciseId').equals(weId).sortBy('order');
  const warm = logs.filter((l) => l.type === 'warmup' && !l.completed && l.warmupPercent != null);
  const firstWork = logs.find((l) => l.type !== 'warmup');
  const workingWeight = firstWork?.weight || firstWork?.suggestedWeight;
  if (!warm.length || !workingWeight) return;
  const ex = await db.exercises.get(logs[0].exerciseId);
  const template = settings.warmupTemplates.find((t) => t.id === settings.defaultWarmupTemplateId);
  const best = await bestRecentE1rm(logs[0].exerciseId, 120, workoutId);
  const tm = resolveTrainingMax({ savedTM: ex?.trainingMax, bestE1rm: best, workingWeight, workingReps: firstWork?.targetRepMax });
  const step = loadStep(ex, settings);
  const bar = barWeightFor(ex, settings);
  const base = template?.basis === 'trainingMax' ? tm ?? workingWeight : workingWeight;
  await db.setLogs.bulkPut(
    warm.map((l) => {
      const raw = l.warmupPercent === 0 ? bar : (base * (l.warmupPercent ?? 0)) / 100;
      const w = Math.max(bar, Math.floor(raw / step + 1e-9) * step);
      return { ...l, suggestedWeight: Math.min(w, workingWeight) || undefined };
    }),
  );
}

// ---------------------------------------------------------------- finishing

export async function finishWorkout(workoutId: string): Promise<{ advancedToWeek?: number }> {
  const workout = await db.workouts.get(workoutId);
  if (!workout) return {};
  await db.transaction('rw', db.workouts, db.setLogs, async () => {
    await db.setLogs.where('workoutId').equals(workoutId).filter((l) => !l.completed).delete();
    // Drop exercises with no completed sets
    const remaining = new Set((await db.setLogs.where('workoutId').equals(workoutId).toArray()).map((l) => l.workoutExerciseId));
    await db.workouts.update(workoutId, {
      status: 'completed',
      endedAt: Date.now(),
      exercises: workout.exercises.filter((e) => remaining.has(e.id)),
    });
  });
  return advanceProgramIfWeekDone(workout);
}

async function advanceProgramIfWeekDone(workout: Workout): Promise<{ advancedToWeek?: number }> {
  if (!workout.programId || workout.weekIndex == null) return {};
  const program = await db.programs.get(workout.programId);
  if (!program || program.currentWeekIndex !== workout.weekIndex) return {};
  const done = await completedDayKeys(program.id, workout.weekIndex);
  const week = program.weeks[workout.weekIndex];
  // Days with no exercises can't be trained, so they don't block the week.
  const trainable = week.days.filter((d) => d.exercises.length > 0);
  if (trainable.every((d) => done.has(d.dayKey)) && workout.weekIndex < program.weeks.length - 1) {
    await db.programs.update(program.id, { currentWeekIndex: workout.weekIndex + 1, updatedAt: Date.now() });
    return { advancedToWeek: workout.weekIndex + 1 };
  }
  return {};
}

export async function completedDayKeys(programId: string, weekIndex: number): Promise<Set<string>> {
  const ws = await db.workouts.where('[programId+weekIndex]').equals([programId, weekIndex]).toArray();
  return new Set(ws.filter((w) => w.status === 'completed' && w.dayKey).map((w) => w.dayKey!));
}

export async function discardWorkout(workoutId: string): Promise<void> {
  await db.transaction('rw', db.workouts, db.setLogs, async () => {
    await db.setLogs.where('workoutId').equals(workoutId).delete();
    await db.workouts.delete(workoutId);
  });
}
