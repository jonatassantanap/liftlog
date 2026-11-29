import type { WarmupTemplate } from '../db/types';
import { e1rm, floorTo } from './e1rm';

export interface WarmupSet {
  percent: number;
  reps: number;
  weight: number;
}

/**
 * Training max for 5/3/1-style warm-ups:
 *  1. the exercise's saved training max, else
 *  2. 90% of the best recent e1RM, else
 *  3. 90% of the e1RM implied by today's first working set.
 */
export function resolveTrainingMax(opts: {
  savedTM?: number;
  bestE1rm?: number;
  workingWeight?: number;
  workingReps?: number;
}): number | undefined {
  if (opts.savedTM) return opts.savedTM;
  if (opts.bestE1rm) return 0.9 * opts.bestE1rm;
  if (opts.workingWeight && opts.workingReps) return 0.9 * e1rm(opts.workingWeight, opts.workingReps);
  return undefined;
}

/**
 * Build warm-up sets. Steps that would reach the working weight are dropped
 * (no warm-up heavier than the work). Percent 0 = empty bar.
 */
export function buildWarmups(
  template: WarmupTemplate,
  ctx: { trainingMax?: number; workingWeight?: number; barWeight: number; step: number },
): WarmupSet[] {
  const base = template.basis === 'trainingMax' ? ctx.trainingMax ?? ctx.workingWeight : ctx.workingWeight;
  return template.steps
    .map((s) => {
      const raw = s.percent === 0 || !base ? (s.percent === 0 ? ctx.barWeight : 0) : (base * s.percent) / 100;
      const weight = raw ? Math.max(ctx.barWeight, floorTo(raw, ctx.step)) : 0;
      return { percent: s.percent, reps: s.reps, weight };
    })
    .filter((w) => !ctx.workingWeight || !w.weight || w.weight < ctx.workingWeight);
}
