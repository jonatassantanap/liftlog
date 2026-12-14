import type { E1rmFormula } from '../db/types';

/** Estimated one-rep max. Returns the weight itself for singles. */
export function e1rm(weight: number, reps: number, formula: E1rmFormula = 'epley'): number {
  if (!weight || !reps || reps < 1) return 0;
  if (reps === 1) return weight;
  if (formula === 'brzycki') {
    // Brzycki breaks down past ~12 reps; clamp so the result stays finite.
    return weight * (36 / (37 - Math.min(reps, 30)));
  }
  return weight * (1 + reps / 30);
}

/** Weight for `reps` given an e1RM (inverse of the formula). */
export function weightForReps(oneRm: number, reps: number, formula: E1rmFormula = 'epley'): number {
  if (reps <= 1) return oneRm;
  if (formula === 'brzycki') return (oneRm * (37 - Math.min(reps, 30))) / 36;
  return oneRm / (1 + reps / 30);
}

export const round1 = (n: number) => Math.round(n * 10) / 10;

export function roundTo(n: number, step: number): number {
  if (!step || step <= 0) return round1(n);
  return Math.round(Math.round(n / step) * step * 1000) / 1000;
}

export function floorTo(n: number, step: number): number {
  if (!step || step <= 0) return round1(n);
  return Math.round(Math.floor(n / step + 1e-9) * step * 1000) / 1000;
}

/** RPE → reps in reserve label, e.g. 8 → "sobram 2 reps", 10 → "Falha". */
export function rirLabel(rpe: number): string {
  const rir = 10 - rpe;
  if (rir <= 0) return 'Falha (0 RIR)';
  return `sobra${rir === 1 ? '' : 'm'} ${String(rir).replace('.', ',')} rep${rir === 1 ? '' : 's'}`;
}
