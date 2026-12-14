/** Gramas dos 4 macronutrientes considerados pelo app. */
export interface Macros {
  protein: number;
  carbs: number;
  fat: number;
  alcohol: number;
}

export type MacroKey = keyof Macros;
export const MACRO_KEYS: MacroKey[] = ['protein', 'carbs', 'fat', 'alcohol'];

/** Um lançamento no diário alimentar (os gramas já são do total consumido). */
export interface FoodEntry extends Macros {
  id: string;
  date: string; // AAAA-MM-DD
  name: string;
  /** Quantidade de porções, quando veio de um alimento salvo. */
  quantity: number;
  /** Macros de uma porção (cópia do alimento salvo no momento do lançamento). */
  perServing: Macros | null;
  portion: string;
  foodId: string | null;
  /** kcal digitada à mão; null = calcular por 4P + 4C + 9G + 7A. */
  kcalOverride: number | null;
  createdAt: number;
}

export interface CustomFood extends Macros {
  id: string;
  name: string;
  portion: string;
  favorite: boolean;
  usedCount: number;
  createdAt: number;
}

export interface Exercise {
  id: string;
  date: string;
  name: string;
  kcal: number;
  durationMin: number | null;
  createdAt: number;
}

export interface WeightLog {
  id: string;
  date: string;
  weightKg: number;
  bodyFatPct: number | null;
  note: string;
}

export type ActivityLevel = 'sedentario' | 'leve' | 'moderado' | 'muito' | 'extremo' | 'custom';

export interface Profile {
  sex: 'M' | 'F';
  age: number;
  heightCm: number;
  weightKg: number;
}

export interface ActivitySettings {
  enabled: boolean;
  level: ActivityLevel;
  customMode: 'factor' | 'kcal';
  customFactor: number;
  customKcal: number;
}

/** Percentuais (0–100) de TEF por macronutriente. */
export interface TefSettings extends Macros {
  enabled: boolean;
}

export interface Settings {
  /** TMB manual em kcal/dia: valor soberano, nunca alterado automaticamente. */
  bmr: number;
  bmrConfigured: boolean;
  profile: Profile;
  activity: ActivitySettings;
  tef: TefSettings;
}

export interface AppData {
  version: 1;
  settings: Settings;
  entries: FoodEntry[];
  foods: CustomFood[];
  exercises: Exercise[];
  weights: WeightLog[];
}
