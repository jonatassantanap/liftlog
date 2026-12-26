// Energy balance: intake from the food diary vs. estimated expenditure
// (manual BMR + lifestyle activity + dynamic TEF + exercise). Pure functions.
import type { ActivityLevel, BurnEntry, DayClosure, Food, FoodEntry, Macros, NutritionSettings } from '../db/types';
import { fmtNum } from './num';

export const MACRO_KEYS = ['protein', 'carbs', 'fat', 'alcohol'] as const;
export type MacroKey = (typeof MACRO_KEYS)[number];

/** kcal per gram. */
export const KCAL_PER_G: Macros = { protein: 4, carbs: 4, fat: 9, alcohol: 7 };
export const DEFAULT_TEF: Macros = { protein: 25, carbs: 8, fat: 2, alcohol: 15 };

export const MACRO_LABEL: Record<MacroKey, string> = { protein: 'Proteína', carbs: 'Carboidrato', fat: 'Gordura', alcohol: 'Álcool' };
export const MACRO_SHORT: Record<MacroKey, string> = { protein: 'P', carbs: 'C', fat: 'G', alcohol: 'A' };

export const ACTIVITY_LEVELS: { id: Exclude<ActivityLevel, 'custom'>; label: string; factor: number; hint: string }[] = [
  { id: 'sedentary', label: 'Sedentário', factor: 1.2, hint: 'Trabalho sentado, pouca caminhada' },
  { id: 'light', label: 'Levemente ativo', factor: 1.375, hint: 'Caminha um pouco no dia a dia' },
  { id: 'moderate', label: 'Moderadamente ativo', factor: 1.55, hint: 'Em pé/andando boa parte do dia' },
  { id: 'very', label: 'Muito ativo', factor: 1.725, hint: 'Trabalho físico ou muito movimento' },
  { id: 'extreme', label: 'Extremamente ativo', factor: 1.9, hint: 'Trabalho braçal pesado' },
];

export const zeroMacros = (): Macros => ({ protein: 0, carbs: 0, fat: 0, alcohol: 0 });
const round1 = (n: number) => Math.round(n * 10) / 10;

/** 4P + 4C + 9F + 7A. */
export function macroKcal(m: Macros): number {
  return MACRO_KEYS.reduce((sum, k) => sum + (m[k] || 0) * KCAL_PER_G[k], 0);
}

export function entryKcal(e: FoodEntry): number {
  return e.kcalOverride ?? macroKcal(e);
}

export function scaleMacros(m: Macros, factor: number): Macros {
  return { protein: round1(m.protein * factor), carbs: round1(m.carbs * factor), fat: round1(m.fat * factor), alcohol: round1(m.alcohol * factor) };
}

export interface IntakeTotals {
  grams: Macros;
  kcalByMacro: Macros;
  /** Share of macro calories (sums to 100 when anything was eaten). */
  pctByMacro: Macros;
  /** Total eaten, honouring hand-typed kcal. */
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
  const sum = macroKcal(grams);
  const pctByMacro = zeroMacros();
  if (sum > 0) for (const k of MACRO_KEYS) pctByMacro[k] = (kcalByMacro[k] / sum) * 100;
  return { grams, kcalByMacro, pctByMacro, kcal };
}

/** TEF = Σ grams × kcal/g × TEF% (from the macro grams, even if kcal was typed by hand). */
export function tefKcal(grams: Macros, tef: NutritionSettings['tef']): { total: number; byMacro: Macros } {
  const byMacro = zeroMacros();
  if (!tef.enabled) return { total: 0, byMacro };
  for (const k of MACRO_KEYS) byMacro[k] = grams[k] * KCAL_PER_G[k] * (Math.max(0, tef[k]) / 100);
  return { total: MACRO_KEYS.reduce((s, k) => s + byMacro[k], 0), byMacro };
}

/** Lifestyle calories added on top of BMR: BMR × (factor − 1), or a fixed kcal value. */
export function activityKcal(bmr: number, a: NutritionSettings['activity']): number {
  if (!a.enabled) return 0;
  if (a.level === 'custom') return Math.max(0, a.customMode === 'kcal' ? a.customKcal : bmr * (a.customFactor - 1));
  const f = ACTIVITY_LEVELS.find((l) => l.id === a.level)?.factor ?? 1.2;
  return Math.max(0, bmr * (f - 1));
}

export function activityLabel(a: NutritionSettings['activity']): string {
  if (!a.enabled) return 'desativado';
  if (a.level === 'custom') return a.customMode === 'factor' ? `personalizado ×${fmtNum(a.customFactor, 3)}` : 'personalizado (kcal fixa)';
  const l = ACTIVITY_LEVELS.find((x) => x.id === a.level);
  return l ? `${l.label} ×${fmtNum(l.factor, 3)}` : '';
}

/** Mifflin-St Jeor: 10×kg + 6,25×cm − 5×age + 5 (M) / −161 (F). Only a suggestion. */
export function mifflinStJeor(p: NutritionSettings['profile']): number | null {
  if (!(p.weightKg > 0 && p.heightCm > 0 && p.age > 0)) return null;
  return Math.round(10 * p.weightKg + 6.25 * p.heightCm - 5 * p.age + (p.sex === 'M' ? 5 : -161));
}

export interface DaySummary {
  intake: IntakeTotals;
  bmr: number;
  activity: number;
  tef: { total: number; byMacro: Macros };
  exercise: number;
  expenditure: number;
  /** Eaten − expenditure (negative = deficit). */
  balance: number;
}

export function daySummary(n: NutritionSettings, entries: FoodEntry[], burns: BurnEntry[]): DaySummary {
  const intake = intakeTotals(entries);
  const activity = activityKcal(n.bmr, n.activity);
  const tef = tefKcal(intake.grams, n.tef);
  const exercise = burns.reduce((s, b) => s + (b.kcal || 0), 0);
  const expenditure = n.bmr + activity + tef.total + exercise;
  return { intake, bmr: n.bmr, activity, tef, exercise, expenditure, balance: intake.kcal - expenditure };
}

/** Settings may predate a field: fill gaps from defaults (deep for the nested groups). */
export function withNutritionDefaults(n: Partial<NutritionSettings> | undefined, d: NutritionSettings): NutritionSettings {
  return {
    ...d,
    ...n,
    profile: { ...d.profile, ...n?.profile },
    activity: { ...d.activity, ...n?.activity },
    tef: { ...d.tef, ...n?.tef },
    goal: { ...d.goal, ...n?.goal },
  };
}

// ---------------------------------------------------------------- goal

/** Common rule of thumb: ~7700 kcal of accumulated deficit ≈ 1 kg of body weight. */
export const KCAL_PER_KG = 7700;

/** Target balance (eaten − spent): −500 for a 500 kcal deficit, +300 for a surplus. */
export function goalBalance(goal: NutritionSettings['goal']): number {
  return goal.mode === 'deficit' ? -Math.abs(goal.kcal) : Math.abs(goal.kcal);
}

/** Expected weight change per week (kg; negative = loss) for an average daily balance. */
export function weeklyKg(dailyBalance: number): number {
  return (dailyBalance * 7) / KCAL_PER_KG;
}

/** Share of eaten kcal that comes back as TEF: today's real mix, else a typical one (30/45/25 % P/C/G). */
export function tefRatio(s: DaySummary, tef: NutritionSettings['tef']): number {
  if (!tef.enabled) return 0;
  if (s.intake.kcal > 0) return s.tef.total / s.intake.kcal;
  return (0.3 * tef.protein + 0.45 * tef.carbs + 0.25 * tef.fat) / 100;
}

/**
 * How much can be eaten today to land exactly on the goal.
 * TEF grows with what you eat, so solve  I − (fixed + r·I) = goal  →  I = (fixed + goal) / (1 − r).
 */
export function goalIntake(n: NutritionSettings, s: DaySummary): number {
  const fixed = s.bmr + s.activity + s.exercise;
  const r = Math.min(0.5, tefRatio(s, n.tef));
  return Math.max(0, (fixed + goalBalance(n.goal)) / (1 - r));
}

/** Average balance over the days that have food logged (empty days would look like huge deficits). */
export function averageBalance(days: DaySummary[]): { days: number; balance: number } | null {
  const logged = days.filter((d) => d.intake.kcal > 0);
  if (!logged.length) return null;
  return { days: logged.length, balance: logged.reduce((t, d) => t + d.balance, 0) / logged.length };
}

export const LB_PER_KG = 2.20462;

export function balanceWord(balance: number): string {
  const r = Math.round(balance);
  return r === 0 ? 'equilíbrio' : r < 0 ? 'déficit' : 'superávit';
}

/** "−1.699" / "+250" / "0" */
export function fmtBalance(balance: number): string {
  const r = Math.round(balance);
  return `${r > 0 ? '+' : r < 0 ? '−' : ''}${fmtNum(Math.abs(r))}`;
}

// ---------------------------------------------------------------- closed days & cofrinho

/** The part of the settings that gets frozen when a day closes. */
export function closureSnapshot(n: NutritionSettings): DayClosure['settings'] {
  return structuredClone({ bmr: n.bmr, activity: n.activity, tef: n.tef, goal: n.goal });
}

/** Settings to compute a day with: its frozen snapshot if closed, else the current ones. */
export function settingsForDay(n: NutritionSettings, closure: DayClosure | null | undefined): NutritionSettings {
  return closure ? { ...n, ...closure.settings, goal: { ...n.goal, ...closure.settings.goal } } : n;
}

export interface EnergyDay {
  date: string;
  summary: DaySummary;
  /** Target balance that applied to this day (−500 for a 500 kcal deficit goal; 0 without a goal). */
  target: number;
  closed: boolean;
}

export function energyDay(date: string, n: NutritionSettings, closure: DayClosure | null | undefined, entries: FoodEntry[], burns: BurnEntry[]): EnergyDay {
  const eff = settingsForDay(n, closure);
  return { date, summary: daySummary(eff, entries, burns), target: eff.goal.enabled ? goalBalance(eff.goal) : 0, closed: !!closure };
}

/**
 * What a day puts in the cofrinho: kcal below the day's target (positive = saved, negative = ate over).
 * Days with no food logged put nothing in (an empty diary isn't a real deficit).
 */
export function bankKcal(d: EnergyDay): number {
  return d.summary.intake.kcal > 0 ? d.target - d.summary.balance : 0;
}

/** Sum of the cofrinho over closed days. */
export function bankTotal(days: EnergyDay[]): { kcal: number; days: number } {
  const closed = days.filter((d) => d.closed && d.summary.intake.kcal > 0);
  return { kcal: closed.reduce((s, d) => s + bankKcal(d), 0), days: closed.length };
}

/** "+350 guardadas" / "−200 (comeu além)" wording helpers. */
export function bankWord(kcal: number): string {
  const r = Math.round(kcal);
  return r === 0 ? 'zerado' : r > 0 ? 'guardadas' : 'acima da meta';
}

/**
 * Last logged first, by when the entry was made (not the diary day it went to). Foods never logged
 * come after: favourites, most used, then name.
 */
export function sortFoodsByLastLogged(foods: Food[], entries: Pick<FoodEntry, 'foodId' | 'createdAt'>[]): Food[] {
  const last = new Map<string, number>();
  for (const e of entries) if (e.foodId) last.set(e.foodId, Math.max(last.get(e.foodId) ?? 0, e.createdAt));
  const at = (f: Food) => last.get(f.id) ?? 0;
  return [...foods].sort((a, b) => at(b) - at(a) || b.favorite - a.favorite || b.usedCount - a.usedCount || a.name.localeCompare(b.name, 'pt-BR'));
}
