import { describe, expect, it } from 'vitest';
import { emptyData, normalizeData, parseBackup, makeBackup } from './data';
import { activityKcal, daySummary, intakeTotals, macroKcal, mifflinStJeor, tefKcal } from './energy';
import { parseNum } from './format';
import type { AppData, FoodEntry } from './types';

const entry = (p: Partial<FoodEntry>): FoodEntry => ({
  id: Math.random().toString(),
  date: '2026-12-14',
  name: 'x',
  protein: 0,
  carbs: 0,
  fat: 0,
  alcohol: 0,
  quantity: 1,
  perServing: null,
  portion: '',
  foodId: null,
  kcalOverride: null,
  createdAt: 0,
  ...p,
});

describe('energia', () => {
  it('calcula kcal por 4P + 4C + 9G + 7A', () => {
    expect(macroKcal({ protein: 10, carbs: 10, fat: 10, alcohol: 10 })).toBe(40 + 40 + 90 + 70);
  });

  it('respeita ajuste manual de kcal no total consumido, mas distribui % pelos macros', () => {
    const t = intakeTotals([entry({ protein: 25, kcalOverride: 120 }), entry({ fat: 10 })]);
    expect(t.kcal).toBe(120 + 90);
    expect(t.pctByMacro.protein + t.pctByMacro.fat).toBeCloseTo(100);
  });

  it('TEF dinâmico com percentuais padrão e desligado', () => {
    const tef = { enabled: true, protein: 25, carbs: 8, fat: 2, alcohol: 15 };
    const r = tefKcal({ protein: 100, carbs: 100, fat: 50, alcohol: 10 }, tef);
    expect(r.byMacro.protein).toBeCloseTo(100);
    expect(r.byMacro.carbs).toBeCloseTo(32);
    expect(r.byMacro.fat).toBeCloseTo(9);
    expect(r.byMacro.alcohol).toBeCloseTo(10.5);
    expect(r.total).toBeCloseTo(151.5);
    expect(tefKcal({ protein: 100, carbs: 0, fat: 0, alcohol: 0 }, { ...tef, enabled: false }).total).toBe(0);
  });

  it('atividade: fator, valor fixo e desligada', () => {
    const base = { enabled: true, level: 'sedentario' as const, customMode: 'factor' as const, customFactor: 1.3, customKcal: 250 };
    expect(activityKcal(2000, base)).toBeCloseTo(400);
    expect(activityKcal(2000, { ...base, level: 'custom' })).toBeCloseTo(600);
    expect(activityKcal(2000, { ...base, level: 'custom', customMode: 'kcal' })).toBe(250);
    expect(activityKcal(2000, { ...base, enabled: false })).toBe(0);
  });

  it('Mifflin-St Jeor', () => {
    expect(mifflinStJeor({ sex: 'M', age: 30, heightCm: 180, weightKg: 80 })).toBe(1780);
    expect(mifflinStJeor({ sex: 'F', age: 30, heightCm: 165, weightKg: 60 })).toBe(1320);
  });

  it('resumo do dia: gasto = TMB + atividade + TEF + exercícios; balanço = consumido − gasto', () => {
    const d: AppData = emptyData();
    d.settings.bmr = 1700;
    d.settings.activity.enabled = false;
    d.entries = [entry({ protein: 100, carbs: 200, fat: 50 }), entry({ date: '2026-12-13', protein: 500 })];
    d.exercises = [{ id: 'e', date: '2026-12-14', name: 'Corrida', kcal: 300, durationMin: 30, createdAt: 0 }];
    const s = daySummary(d, '2026-12-14');
    expect(s.intake.kcal).toBe(400 + 800 + 450);
    expect(s.tef.total).toBeCloseTo(100 + 64 + 9);
    expect(s.expenditure).toBeCloseTo(1700 + 173 + 300);
    expect(s.balance).toBeCloseTo(1650 - 2173);
  });
});

describe('dados', () => {
  it('lê números com vírgula decimal', () => {
    expect(parseNum('62,5')).toBe(62.5);
    expect(parseNum('1.234,5')).toBe(1234.5);
    expect(parseNum('')).toBeNull();
    expect(parseNum('abc')).toBeNull();
  });

  it('backup exporta e importa sem perdas e rejeita arquivo estranho', () => {
    const d = emptyData();
    d.settings.bmr = 1812;
    d.foods = [{ id: 'f', name: 'Cerveja', portion: '350 ml', protein: 1.5, carbs: 12, fat: 0, alcohol: 14, favorite: true, usedCount: 2, createdAt: 1 }];
    d.weights = [{ id: 'w', date: '2026-12-01', weightKg: 80.4, bodyFatPct: null, note: '' }];
    const back = parseBackup(JSON.stringify(makeBackup(d)));
    expect(back).toEqual(d);
    expect(() => parseBackup('{"foo":1}')).toThrow();
    expect(() => parseBackup('não é json')).toThrow();
  });

  it('normaliza dados incompletos sem quebrar', () => {
    const n = normalizeData({ settings: { bmr: 1500 }, entries: [{ date: 'ruim' }, { date: '2026-01-02', protein: 10 }] });
    expect(n.settings.bmr).toBe(1500);
    expect(n.settings.tef.protein).toBe(25);
    expect(n.entries).toHaveLength(1);
  });
});
