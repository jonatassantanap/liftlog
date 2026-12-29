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
 * The suggested reps only count as a goal at the suggested load (or lighter). With more weight on the
 * bar (12.5×10 suggested, did 15×6), or when no load was suggested, only the prescribed minimum counts.
 */
const suggestionApplies = (l: SetLog) => l.suggestedWeight != null && l.weight <= l.suggestedWeight;

/** Reps short of what the app asked for on a finished set (0 = goal met). Shown on the set row. */
export function repsShort(log: SetLog): number {
  if (!log.completed || !log.reps || log.type === 'warmup' || log.type === 'drop') return 0;
  const min = log.targetRepMin ?? 0;
  const goal = suggestionApplies(log) ? (log.suggestedReps ?? min) : Math.min(min, log.suggestedReps ?? min);
  return Math.max(0, goal - log.reps);
}

/**
 * Reps to ask for after a failed set, or undefined when it wasn't one. The goal is the higher of the
 * suggestion (if it applies to the load used) and the prescribed minimum: doing the 9 asked after an 8 is still short of 12, so 10 is next.
 */
function repsAfterFailure(p: SetLog, t: SetPrescription): number | undefined {
  // Today's range starts higher than last time's (another phase): last session says nothing about it.
  if (p.targetRepMin != null && p.targetRepMin < t.repMin) return undefined;
  const goal = Math.max((suggestionApplies(p) && p.suggestedReps) || 0, p.targetRepMin ?? t.repMin);
  return p.reps > 0 && p.reps < goal ? Math.min(t.repMax, p.reps + 1) : undefined;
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
 *
 * Failed sets (fewer reps than the goal) are detected from the logged reps, in every rule: next time
 * the same load asks for what was done + 1, even below the prescribed range (12 → 8 asks for 9).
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

  const prevFor = (i: number) => prev[Math.min(i, prev.length - 1)];
  const retry = target.map((t, i) => (prev.length ? repsAfterFailure(prevFor(i), t) : undefined));
  // "série 3: 8 → 9", only for sets really done last time.
  const failed = retry.flatMap((n, i) => (n != null && prev[i] ? [`série ${i + 1}: ${prev[i].reps} → ${n}`] : []));
  const failReason = failed.length ? `Faltaram reps da última vez. Mesma carga, 1 rep a mais (${failed.join('; ')})` : undefined;

  // %1RM prescriptions take priority when we know the e1RM.
  if (opts.bestE1rm && target.some((s) => s.percent1RM != null)) {
    return {
      kind: 'percent',
      reason: `Baseado no 1RM estimado de ${String(roundTo(opts.bestE1rm, 0.5)).replace('.', ',')}`,
      sets: target.map((s, i) => {
        const weight = s.percent1RM != null ? floorTo((opts.bestE1rm! * s.percent1RM) / 100, step) : undefined;
        // Same load that failed last time → build the reps up from there.
        return { weight, reps: (weight != null && weight === prevFor(i)?.weight ? retry[i] : undefined) ?? s.repMax };
      }),
    };
  }

  if (!prev.length) {
    return { kind: 'none', reason: 'Sem sessão anterior: escolha uma carga inicial', sets: target.map((s) => ({ reps: s.repMax })) };
  }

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
        reason: failReason ?? 'Mesma carga: faça 1 rep a mais que da última vez',
        sets: target.map((t, i) => {
          const p = prevFor(i);
          return { weight: p.weight, reps: retry[i] ?? Math.min(t.repMax, Math.max(t.repMin, p.reps + 1)) };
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
      return { kind: 'hold', reason: failReason ?? 'Faltaram reps da última vez: repita a carga', sets: target.map((t, i) => ({ weight: prevFor(i).weight, reps: retry[i] ?? t.repMax })) };
    }

    case 'rpe': {
      let dir = 0;
      const sets = target.map((t, i) => {
        const p = prevFor(i);
        if (t.targetRpe == null || p.rpe == null) {
          // No RPE to work with: hold the weight at the same rep target.
          return { weight: p.weight, reps: retry[i] ?? t.repMax };
        }
        // Normalise for a different rep target via e1RM, then adjust for RPE miss.
        const repsAdj = p.reps !== t.repMax ? weightForReps(e1rm(p.weight, p.reps, opts.formula), t.repMax, opts.formula) / p.weight : 1;
        const rpeAdj = 1 + ((t.targetRpe - p.rpe) * rule.percentPerRpe) / 100;
        dir += Math.sign(t.targetRpe - p.rpe);
        return { weight: roundTo(p.weight * repsAdj * rpeAdj, step), reps: t.repMax };
      });
      return {
        kind: dir > 0 ? 'increase' : dir < 0 ? 'decrease' : 'hold',
        reason: dir > 0 ? 'Última sessão mais fácil que o alvo → mais carga' : dir < 0 ? 'Última sessão mais difícil que o alvo → menos carga' : failReason ?? 'RPE no alvo → mantenha',
        sets,
      };
    }

    default:
      return { kind: 'hold', reason: failReason ?? `Da última vez: série mais pesada ${String(topWeight).replace('.', ',')}`, sets: target.map((t, i) => ({ weight: prevFor(i).weight, reps: retry[i] ?? t.repMax })) };
  }
}
