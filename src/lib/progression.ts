import type { E1rmFormula, ProgressionRule, SetLog, SetPrescription } from '../db/types';
import { e1rm, floorTo, roundTo, weightForReps } from './e1rm';

export interface SetSuggestion {
  weight?: number;
  reps?: number;
}

export interface ExerciseSuggestion {
  /** One entry per prescribed non-warm-up set, in order. */
  sets: SetSuggestion[];
  /** Short human explanation shown in the UI. */
  reason: string;
  kind: 'increase' | 'reps' | 'hold' | 'decrease' | 'percent' | 'none';
}

/**
 * Suggest weights/reps for today's working sets from the previous session.
 *
 * - double:  all working sets hit the top of the rep range → add weight and
 *            reset to the bottom; otherwise keep weight and aim for +1 rep.
 * - linear:  all working sets hit at least the bottom of the range → add weight.
 * - rpe:     move the load by `percentPerRpe`% per RPE point off target.
 * - none:    repeat last session.
 * Sets prescribed as %1RM use the best e1RM when available.
 */
export function suggestNext(opts: {
  rule: ProgressionRule;
  prescription: SetPrescription[];
  previous: SetLog[];
  bestE1rm?: number;
  /** Rounding step for loads (plate jump, dumbbell step...). */
  step: number;
  formula?: E1rmFormula;
}): ExerciseSuggestion {
  const { rule, step } = opts;
  const target = opts.prescription.filter((s) => s.type !== 'warmup');
  const prev = opts.previous.filter((s) => s.completed && s.type !== 'warmup' && s.type !== 'drop' && s.weight > 0);

  // %1RM prescriptions take priority when we know the e1RM.
  if (opts.bestE1rm && target.some((s) => s.percent1RM != null)) {
    return {
      kind: 'percent',
      reason: `Baseado no 1RM estimado de ${String(roundTo(opts.bestE1rm, 0.5)).replace('.', ',')}`,
      sets: target.map((s) => ({
        weight: s.percent1RM != null ? floorTo((opts.bestE1rm! * s.percent1RM) / 100, step) : undefined,
        reps: s.repMax,
      })),
    };
  }

  if (!prev.length) {
    return { kind: 'none', reason: 'Sem sessão anterior: escolha uma carga inicial', sets: target.map((s) => ({ reps: s.repMax })) };
  }

  const prevFor = (i: number) => prev[Math.min(i, prev.length - 1)];
  const topWeight = Math.max(...prev.map((s) => s.weight));

  switch (rule.type) {
    case 'double': {
      const allTop = target.every((t, i) => {
        const p = prev[i];
        return p && p.reps >= t.repMax && (t.targetRpe == null || p.rpe == null || p.rpe <= t.targetRpe + 0.5);
      });
      if (allTop) {
        return {
          kind: 'increase',
          reason: `Bateu o topo da faixa em todas as séries → +${String(rule.weightIncrement).replace('.', ',')}`,
          sets: target.map((t, i) => ({ weight: roundTo(prevFor(i).weight + rule.weightIncrement, step || rule.weightIncrement), reps: t.repMin })),
        };
      }
      return {
        kind: 'reps',
        reason: 'Mesma carga: faça 1 rep a mais que da última vez',
        sets: target.map((t, i) => {
          const p = prevFor(i);
          return { weight: p.weight, reps: Math.min(t.repMax, Math.max(t.repMin, p.reps + 1)) };
        }),
      };
    }

    case 'linear': {
      const allHit = target.every((t, i) => prev[i] && prev[i].reps >= t.repMin);
      if (allHit) {
        return {
          kind: 'increase',
          reason: `Todas as séries completas → +${String(rule.weightIncrement).replace('.', ',')}`,
          sets: target.map((t, i) => ({ weight: roundTo(prevFor(i).weight + rule.weightIncrement, step || rule.weightIncrement), reps: t.repMax })),
        };
      }
      return { kind: 'hold', reason: 'Faltaram reps da última vez: repita a carga', sets: target.map((t, i) => ({ weight: prevFor(i).weight, reps: t.repMax })) };
    }

    case 'rpe': {
      let dir = 0;
      const sets = target.map((t, i) => {
        const p = prevFor(i);
        if (t.targetRpe == null || p.rpe == null) {
          // No RPE to work with: hold the weight at the same rep target.
          return { weight: p.weight, reps: t.repMax };
        }
        // Normalise for a different rep target via e1RM, then adjust for RPE miss.
        const repsAdj = p.reps !== t.repMax ? weightForReps(e1rm(p.weight, p.reps, opts.formula), t.repMax, opts.formula) / p.weight : 1;
        const rpeAdj = 1 + ((t.targetRpe - p.rpe) * rule.percentPerRpe) / 100;
        dir += Math.sign(t.targetRpe - p.rpe);
        return { weight: roundTo(p.weight * repsAdj * rpeAdj, step), reps: t.repMax };
      });
      return {
        kind: dir > 0 ? 'increase' : dir < 0 ? 'decrease' : 'hold',
        reason: dir > 0 ? 'Última sessão mais fácil que o alvo → mais carga' : dir < 0 ? 'Última sessão mais difícil que o alvo → menos carga' : 'RPE no alvo → mantenha',
        sets,
      };
    }

    default:
      return { kind: 'hold', reason: `Da última vez: série mais pesada ${String(topWeight).replace('.', ',')}`, sets: target.map((t, i) => ({ weight: prevFor(i).weight, reps: t.repMax })) };
  }
}
