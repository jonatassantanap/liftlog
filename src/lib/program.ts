import { uid } from './id';
import type {
  Program,
  ProgramDay,
  ProgramExercise,
  ProgramWeek,
  SetPrescription,
  SetType,
} from '../db/types';

// ---------------------------------------------------------------- factories

export function newSet(type: SetType = 'working', base?: Partial<SetPrescription>): SetPrescription {
  return { repMin: 8, repMax: 12, targetRpe: type === 'warmup' ? undefined : 8, ...base, id: uid(), type };
}

export function newSlot(exerciseId: string, setCount = 3): ProgramExercise {
  return {
    id: uid(),
    slotKey: uid(),
    exerciseId,
    sets: Array.from({ length: setCount }, () => newSet()),
  };
}

export function newDay(name: string): ProgramDay {
  return { id: uid(), dayKey: uid(), name, exercises: [] };
}

export function newWeek(days: ProgramDay[] = []): ProgramWeek {
  return { id: uid(), isDeload: false, days };
}

export function createProgram(name: string, weekCount = 4, dayNames = ['Dia A', 'Dia B', 'Dia C']): Program {
  const now = Date.now();
  const template = dayNames.map(newDay);
  const weeks = Array.from({ length: weekCount }, () => newWeek(template.map(cloneDayKeepKeys)));
  return {
    id: uid(),
    name,
    status: 'draft',
    source: 'manual',
    progression: { type: 'double', weightIncrement: 2.5 },
    weeks,
    currentWeekIndex: 0,
    createdAt: now,
    updatedAt: now,
  };
}

// ---------------------------------------------------------------- cloning

/** Deep clone with fresh row ids but the same dayKey/slotKey identity. */
export function cloneDayKeepKeys(day: ProgramDay): ProgramDay {
  return {
    ...day,
    id: uid(),
    exercises: day.exercises.map(cloneSlotKeepKey),
  };
}

export function cloneSlotKeepKey(slot: ProgramExercise): ProgramExercise {
  return {
    ...slot,
    id: uid(),
    progression: slot.progression ? { ...slot.progression } : undefined,
    sets: slot.sets.map((s) => ({ ...s, id: uid() })),
  };
}

export function cloneWeek(week: ProgramWeek): ProgramWeek {
  return { ...week, id: uid(), days: week.days.map(cloneDayKeepKeys) };
}

/** Duplicate a day within a week as a brand-new training day (new keys). */
export function duplicateDayAsNew(day: ProgramDay): ProgramDay {
  return {
    ...day,
    id: uid(),
    dayKey: uid(),
    name: `${day.name} (cópia)`,
    exercises: day.exercises.map((e) => ({ ...cloneSlotKeepKey(e), slotKey: uid() })),
  };
}

/** Fork an entire program for a new block. All identities are regenerated. */
export function forkProgram(p: Program, name = `${p.name} (cópia)`): Program {
  const now = Date.now();
  const dayKeyMap = new Map<string, string>();
  const slotKeyMap = new Map<string, string>();
  const remap = (m: Map<string, string>, k: string) => {
    if (!m.has(k)) m.set(k, uid());
    return m.get(k)!;
  };
  return {
    ...structuredClone(p),
    id: uid(),
    name,
    status: 'draft',
    parentProgramId: p.id,
    currentWeekIndex: 0,
    startedAt: undefined,
    createdAt: now,
    updatedAt: now,
    weeks: p.weeks.map((w) => ({
      ...w,
      id: uid(),
      days: w.days.map((d) => ({
        ...d,
        id: uid(),
        dayKey: remap(dayKeyMap, d.dayKey),
        exercises: d.exercises.map((e) => ({
          ...cloneSlotKeepKey(e),
          slotKey: remap(slotKeyMap, e.slotKey),
        })),
      })),
    })),
  };
}

// ---------------------------------------------------------------- week tools

/** Replace every later week with a copy of week `from` (keeps deload flags). */
export function copyWeekForward(p: Program, from: number): Program {
  const src = p.weeks[from];
  return {
    ...p,
    weeks: p.weeks.map((w, i) => (i > from ? { ...cloneWeek(src), isDeload: w.isDeload, name: w.name } : w)),
  };
}

export function addWeek(p: Program): Program {
  const last = p.weeks[p.weeks.length - 1];
  const week = last ? { ...cloneWeek(last), isDeload: false, name: undefined } : newWeek();
  return { ...p, weeks: [...p.weeks, week] };
}

export function removeWeek(p: Program, index: number): Program {
  if (p.weeks.length <= 1) return p;
  const weeks = p.weeks.filter((_, i) => i !== index);
  return { ...p, weeks, currentWeekIndex: Math.min(p.currentWeekIndex, weeks.length - 1) };
}

const clampRpe = (v: number) => Math.max(5, Math.min(10, Math.round(v * 2) / 2));

/**
 * Classic RIR taper: from week `from`, add `stepPerWeek` RPE to every working
 * set each subsequent non-deload week (e.g. RIR 3 → 2 → 1 → 0).
 */
export function applyRpeRamp(p: Program, from: number, stepPerWeek: number): Program {
  let k = 0;
  return {
    ...p,
    weeks: p.weeks.map((w, i) => {
      if (i <= from || w.isDeload) return w;
      k += 1;
      const src = p.weeks[from];
      const base = cloneWeek(src);
      return {
        ...base,
        id: w.id,
        name: w.name,
        isDeload: false,
        days: base.days.map((d) => ({
          ...d,
          exercises: d.exercises.map((e) => ({
            ...e,
            sets: e.sets.map((s) =>
              s.type !== 'warmup' && s.targetRpe != null ? { ...s, targetRpe: clampRpe(s.targetRpe + stepPerWeek * k) } : s,
            ),
          })),
        })),
      };
    }),
  };
}

/** Turn a week into a deload: ~half the working sets, RPE −2. */
export function makeDeload(p: Program, index: number): Program {
  return {
    ...p,
    weeks: p.weeks.map((w, i) => {
      if (i !== index) return w;
      return {
        ...w,
        isDeload: true,
        days: w.days.map((d) => ({
          ...d,
          exercises: d.exercises.map((e) => {
            const working = e.sets.filter((s) => s.type !== 'warmup');
            const keep = Math.max(1, Math.ceil(working.length / 2));
            let kept = 0;
            return {
              ...e,
              sets: e.sets
                .filter((s) => s.type === 'warmup' || kept++ < keep)
                .map((s) => (s.targetRpe != null ? { ...s, targetRpe: clampRpe(s.targetRpe - 2) } : s)),
            };
          }),
        })),
      };
    }),
  };
}

/** Add a training day to every week (same dayKey across weeks). */
export function addDayToAllWeeks(p: Program, name: string): Program {
  const day = newDay(name);
  return { ...p, weeks: p.weeks.map((w) => ({ ...w, days: [...w.days, cloneDayKeepKeys(day)] })) };
}

export function removeDayFromAllWeeks(p: Program, dayKey: string): Program {
  return { ...p, weeks: p.weeks.map((w) => ({ ...w, days: w.days.filter((d) => d.dayKey !== dayKey) })) };
}

/**
 * Swap the exercise in a slot for the given week and (optionally) every
 * later week, keeping the set/rep/RPE scheme intact.
 */
export function swapSlotExercise(
  p: Program,
  slotKey: string,
  newExerciseId: string,
  fromWeek: number,
  allRemaining: boolean,
): Program {
  return {
    ...p,
    weeks: p.weeks.map((w, i) =>
      i === fromWeek || (allRemaining && i > fromWeek)
        ? {
            ...w,
            days: w.days.map((d) => ({
              ...d,
              exercises: d.exercises.map((e) => (e.slotKey === slotKey ? { ...e, exerciseId: newExerciseId } : e)),
            })),
          }
        : w,
    ),
  };
}

// ---------------------------------------------------------------- misc

export const rirFromRpe = (rpe: number) => Math.max(0, 10 - rpe);

export function summarizeSets(sets: SetPrescription[]): string {
  const working = sets.filter((s) => s.type !== 'warmup');
  if (!working.length) return 'Sem séries válidas';
  const first = working[0];
  const same = working.every((s) => s.type === first.type && s.repMin === first.repMin && s.repMax === first.repMax && s.targetRpe === first.targetRpe);
  const reps = (s: SetPrescription) =>
    s.type === 'amrap' ? (s.repMin > 1 ? `${s.repMin}+` : 'AMRAP') : s.repMin === s.repMax ? `${s.repMin}` : `${s.repMin}–${s.repMax}`;
  if (same) {
    const rpe = first.targetRpe != null ? ` @${first.targetRpe}` : '';
    const pct = first.percent1RM != null ? ` · ${first.percent1RM}%` : '';
    return `${working.length} × ${reps(first)}${rpe}${pct}`;
  }
  return working.map(reps).join(', ');
}

export const SUPERSET_LABELS = ['A', 'B', 'C', 'D', 'E', 'F'];
