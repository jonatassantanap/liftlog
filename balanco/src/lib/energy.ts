import type { ActivityLevel, ActivitySettings, AppData, FoodEntry, Macros, MacroKey, Profile, TefSettings } from './types';
import { MACRO_KEYS } from './types';
import { fmt } from './format';

/** kcal por grama. */
export const KCAL_PER_G: Macros = { protein: 4, carbs: 4, fat: 9, alcohol: 7 };

export const DEFAULT_TEF: Macros = { protein: 25, carbs: 8, fat: 2, alcohol: 15 };

export const MACRO_LABEL: Record<MacroKey, string> = {
  protein: 'Proteína',
  carbs: 'Carboidrato',
  fat: 'Gordura',
  alcohol: 'Álcool',
};

export const MACRO_SHORT: Record<MacroKey, string> = { protein: 'P', carbs: 'C', fat: 'G', alcohol: 'A' };

export const ACTIVITY_LEVELS: { id: Exclude<ActivityLevel, 'custom'>; label: string; factor: number; hint: string }[] = [
  { id: 'sedentario', label: 'Sedentário', factor: 1.2, hint: 'Trabalho sentado, pouca caminhada' },
  { id: 'leve', label: 'Levemente ativo', factor: 1.375, hint: 'Caminha um pouco no dia a dia' },
  { id: 'moderado', label: 'Moderadamente ativo', factor: 1.55, hint: 'Em pé/andando boa parte do dia' },
  { id: 'muito', label: 'Muito ativo', factor: 1.725, hint: 'Trabalho físico ou muito movimento' },
  { id: 'extremo', label: 'Extremamente ativo', factor: 1.9, hint: 'Trabalho braçal pesado' },
];

export const zeroMacros = (): Macros => ({ protein: 0, carbs: 0, fat: 0, alcohol: 0 });

const round1 = (n: number) => Math.round(n * 10) / 10;

/** Calorias pelos fatores 4P + 4C + 9G + 7A. */
export function macroKcal(m: Macros): number {
  return MACRO_KEYS.reduce((sum, k) => sum + (m[k] || 0) * KCAL_PER_G[k], 0);
}

export function entryKcal(e: FoodEntry): number {
  return e.kcalOverride ?? macroKcal(e);
}

export function scaleMacros(m: Macros, factor: number): Macros {
  return {
    protein: round1(m.protein * factor),
    carbs: round1(m.carbs * factor),
    fat: round1(m.fat * factor),
    alcohol: round1(m.alcohol * factor),
  };
}

export interface IntakeTotals {
  grams: Macros;
  /** kcal de cada macro (gramas × fator). */
  kcalByMacro: Macros;
  /** % das calorias vindas de cada macro (soma 100 quando há consumo). */
  pctByMacro: Macros;
  /** Total consumido, respeitando ajustes manuais de kcal. */
  kcal: number;
}

export function intakeTotals(entries: FoodEntry[]): IntakeTotals {
  const grams = zeroMacros();
  let kcal = 0;
  for (const e of entries) {
    for (const k of MACRO_KEYS) grams[k] += e[k] || 0;
    kcal += entryKcal(e);
  }
  const kcalByMacro = zeroMacros();
  for (const k of MACRO_KEYS) kcalByMacro[k] = grams[k] * KCAL_PER_G[k];
  const macroSum = macroKcal(grams);
  const pctByMacro = zeroMacros();
  if (macroSum > 0) for (const k of MACRO_KEYS) pctByMacro[k] = (kcalByMacro[k] / macroSum) * 100;
  return { grams, kcalByMacro, pctByMacro, kcal };
}

/** TEF = Σ (gramas × kcal/g × % TEF). Calculado sobre os gramas dos macros. */
export function tefKcal(grams: Macros, tef: TefSettings): { total: number; byMacro: Macros } {
  const byMacro = zeroMacros();
  if (!tef.enabled) return { total: 0, byMacro };
  for (const k of MACRO_KEYS) byMacro[k] = grams[k] * KCAL_PER_G[k] * (Math.max(0, tef[k]) / 100);
  return { total: MACRO_KEYS.reduce((s, k) => s + byMacro[k], 0), byMacro };
}

export function activityFactor(a: ActivitySettings): number | null {
  if (a.level === 'custom') return a.customMode === 'factor' ? a.customFactor : null;
  return ACTIVITY_LEVELS.find((l) => l.id === a.level)?.factor ?? 1.2;
}

export function activityLabel(a: ActivitySettings): string {
  if (!a.enabled) return 'desativado';
  if (a.level === 'custom') {
    return a.customMode === 'factor' ? `personalizado ×${fmt(a.customFactor, 3)}` : 'personalizado (kcal fixa)';
  }
  const l = ACTIVITY_LEVELS.find((x) => x.id === a.level);
  return l ? `${l.label} ×${fmt(l.factor, 3)}` : '';
}

/** Gasto extra do estilo de vida, somado à TMB: TMB × (fator − 1), ou kcal fixa. */
export function activityKcal(bmr: number, a: ActivitySettings): number {
  if (!a.enabled) return 0;
  if (a.level === 'custom' && a.customMode === 'kcal') return Math.max(0, a.customKcal);
  const f = activityFactor(a) ?? 1;
  return Math.max(0, bmr * (f - 1));
}

/** Mifflin-St Jeor: 10×peso + 6,25×altura − 5×idade + 5 (H) / −161 (M). */
export function mifflinStJeor(p: Profile): number | null {
  if (!(p.weightKg > 0 && p.heightCm > 0 && p.age > 0)) return null;
  const base = 10 * p.weightKg + 6.25 * p.heightCm - 5 * p.age;
  return Math.round(base + (p.sex === 'M' ? 5 : -161));
}

export interface DaySummary {
  date: string;
  entries: FoodEntry[];
  intake: IntakeTotals;
  bmr: number;
  activity: number;
  tef: { total: number; byMacro: Macros };
  exercise: number;
  expenditure: number;
  /** Consumido − Gasto (negativo = déficit). */
  balance: number;
}

export function daySummary(data: AppData, date: string): DaySummary {
  const entries = data.entries.filter((e) => e.date === date);
  const intake = intakeTotals(entries);
  const s = data.settings;
  const bmr = s.bmr;
  const activity = activityKcal(bmr, s.activity);
  const tef = tefKcal(intake.grams, s.tef);
  const exercise = data.exercises.filter((x) => x.date === date).reduce((sum, x) => sum + (x.kcal || 0), 0);
  const expenditure = bmr + activity + tef.total + exercise;
  return { date, entries, intake, bmr, activity, tef, exercise, expenditure, balance: intake.kcal - expenditure };
}
