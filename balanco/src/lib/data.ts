import { DEFAULT_TEF } from './energy';
import { isValidISODate, today, uid } from './dates';
import type { ActivityLevel, AppData, CustomFood, Exercise, FoodEntry, Macros, Settings, WeightLog } from './types';

export function defaultSettings(): Settings {
  return {
    bmr: 1600,
    bmrConfigured: false,
    profile: { sex: 'M', age: 30, heightCm: 175, weightKg: 75 },
    activity: { enabled: true, level: 'sedentario', customMode: 'factor', customFactor: 1.3, customKcal: 300 },
    tef: { enabled: true, ...DEFAULT_TEF },
  };
}

export function emptyData(): AppData {
  return { version: 1, settings: defaultSettings(), entries: [], foods: [], exercises: [], weights: [] };
}

// ---------- Normalização (usada ao carregar e ao importar backup) ----------

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const num = (v: unknown, def: number, min = -Infinity, max = Infinity): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : def;
const numOrNull = (v: unknown, min = 0): number | null =>
  typeof v === 'number' && Number.isFinite(v) && v >= min ? v : null;
const str = (v: unknown, def = ''): string => (typeof v === 'string' ? v : def);
const bool = (v: unknown, def: boolean): boolean => (typeof v === 'boolean' ? v : def);
const id = (v: unknown): string => (typeof v === 'string' && v ? v : uid());

function macros(o: Obj): Macros {
  return {
    protein: num(o.protein, 0, 0),
    carbs: num(o.carbs, 0, 0),
    fat: num(o.fat, 0, 0),
    alcohol: num(o.alcohol, 0, 0),
  };
}

const LEVELS: ActivityLevel[] = ['sedentario', 'leve', 'moderado', 'muito', 'extremo', 'custom'];

function settings(v: unknown): Settings {
  const d = defaultSettings();
  if (!isObj(v)) return d;
  const p = isObj(v.profile) ? v.profile : {};
  const a = isObj(v.activity) ? v.activity : {};
  const t = isObj(v.tef) ? v.tef : {};
  return {
    bmr: Math.round(num(v.bmr, d.bmr, 0, 10000)),
    bmrConfigured: bool(v.bmrConfigured, typeof v.bmr === 'number'),
    profile: {
      sex: p.sex === 'F' ? 'F' : 'M',
      age: num(p.age, d.profile.age, 0, 120),
      heightCm: num(p.heightCm, d.profile.heightCm, 0, 260),
      weightKg: num(p.weightKg, d.profile.weightKg, 0, 400),
    },
    activity: {
      enabled: bool(a.enabled, d.activity.enabled),
      level: LEVELS.includes(a.level as ActivityLevel) ? (a.level as ActivityLevel) : d.activity.level,
      customMode: a.customMode === 'kcal' ? 'kcal' : 'factor',
      customFactor: num(a.customFactor, d.activity.customFactor, 1, 3),
      customKcal: num(a.customKcal, d.activity.customKcal, 0, 10000),
    },
    tef: {
      enabled: bool(t.enabled, d.tef.enabled),
      protein: num(t.protein, d.tef.protein, 0, 100),
      carbs: num(t.carbs, d.tef.carbs, 0, 100),
      fat: num(t.fat, d.tef.fat, 0, 100),
      alcohol: num(t.alcohol, d.tef.alcohol, 0, 100),
    },
  };
}

function list<T>(v: unknown, map: (o: Obj) => T | null): T[] {
  if (!Array.isArray(v)) return [];
  const out: T[] = [];
  for (const item of v) {
    if (!isObj(item)) continue;
    const r = map(item);
    if (r) out.push(r);
  }
  return out;
}

/** Converte qualquer objeto (vindo do armazenamento ou de um arquivo) em AppData válido. */
export function normalizeData(v: unknown): AppData {
  if (!isObj(v)) return emptyData();
  return {
    version: 1,
    settings: settings(v.settings),
    entries: list<FoodEntry>(v.entries, (o) =>
      isValidISODate(o.date)
        ? {
            id: id(o.id),
            date: o.date,
            name: str(o.name, 'Alimento'),
            ...macros(o),
            quantity: num(o.quantity, 1, 0),
            perServing: isObj(o.perServing) ? macros(o.perServing) : null,
            portion: str(o.portion),
            foodId: typeof o.foodId === 'string' ? o.foodId : null,
            kcalOverride: numOrNull(o.kcalOverride),
            createdAt: num(o.createdAt, Date.now()),
          }
        : null,
    ),
    foods: list<CustomFood>(v.foods, (o) =>
      str(o.name).trim()
        ? {
            id: id(o.id),
            name: str(o.name).trim(),
            portion: str(o.portion),
            ...macros(o),
            favorite: bool(o.favorite, false),
            usedCount: num(o.usedCount, 0, 0),
            createdAt: num(o.createdAt, Date.now()),
          }
        : null,
    ),
    exercises: list<Exercise>(v.exercises, (o) =>
      isValidISODate(o.date)
        ? {
            id: id(o.id),
            date: o.date,
            name: str(o.name, 'Exercício'),
            kcal: num(o.kcal, 0, 0),
            durationMin: numOrNull(o.durationMin),
            createdAt: num(o.createdAt, Date.now()),
          }
        : null,
    ),
    weights: list<WeightLog>(v.weights, (o) =>
      isValidISODate(o.date) && typeof o.weightKg === 'number' && o.weightKg > 0
        ? {
            id: id(o.id),
            date: o.date,
            weightKg: o.weightKg,
            bodyFatPct: numOrNull(o.bodyFatPct),
            note: str(o.note),
          }
        : null,
    ),
  };
}

// ---------- Backup ----------

export interface BackupFile {
  app: 'balanco';
  exportedAt: string;
  data: AppData;
}

export function makeBackup(data: AppData): BackupFile {
  return { app: 'balanco', exportedAt: new Date().toISOString(), data };
}

/** Lê o texto de um arquivo de backup. Lança Error com mensagem em português se for inválido. */
export function parseBackup(text: string): AppData {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error('O arquivo não é um JSON válido.');
  }
  if (!isObj(raw)) throw new Error('Formato de backup não reconhecido.');
  const payload = isObj(raw.data) ? raw.data : raw;
  if (!('settings' in payload) && !('entries' in payload) && !('foods' in payload) && !('weights' in payload)) {
    throw new Error('Este arquivo não parece ser um backup do Balanço.');
  }
  return normalizeData(payload);
}

export function backupFileName(): string {
  return `balanco-backup-${today()}.json`;
}

export function downloadBackup(data: AppData): void {
  const blob = new Blob([JSON.stringify(makeBackup(data), null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = backupFileName();
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
