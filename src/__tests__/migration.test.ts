import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { expect, it } from 'vitest';
import { LiftLogDB } from '../db/db';

it('upgrades a Phase 1 (v1) database: keeps data, adds 5/3/1 as default warm-up', async () => {
  const name = 'liftlog-migration-test';
  const v1 = new Dexie(name);
  v1.version(1).stores({
    exercises: 'id, name, equipment, *primaryMuscles, isCustom, archived',
    programs: 'id, name, status, parentProgramId, updatedAt',
    workouts: 'id, status, startedAt, programId, [programId+weekIndex]',
    setLogs: 'id, workoutId, workoutExerciseId, exerciseId, completedAt, [exerciseId+completedAt]',
    bodyweights: 'id, &date',
    photos: 'id, date, pose',
    aiConversations: 'id, updatedAt',
    settings: 'id',
  });
  await v1.open();
  await v1.table('settings').put({
    id: 'app', unit: 'kg', warmupTemplates: [{ id: 'old', name: 'Standard ramp', steps: [{ percent: 50, reps: 5 }] }],
    defaultWarmupTemplateId: 'old',
  });
  await v1.table('programs').put({ id: 'p1', name: 'My block', status: 'active', weeks: [] });
  v1.close();

  const db = new LiftLogDB(name);
  await db.open();
  const s = await db.settings.get('app');
  expect(s!.defaultWarmupTemplateId).toBe('wu_wendler_531');
  expect(s!.warmupTemplates.map((t) => t.name)).toEqual(['Wendler 5/3/1', 'Standard ramp']);
  expect((await db.programs.get('p1'))!.name).toBe('My block');
  db.close();
});

it('v3 sets Claude Opus 5.5 as the AI model when no key was saved', async () => {
  const name = 'liftlog-migration-v3';
  const v2 = new Dexie(name);
  v2.version(2).stores({ settings: 'id', exercises: 'id', programs: 'id' });
  await v2.open();
  await v2.table('settings').put({ id: 'app', warmupTemplates: [], ai: { provider: 'openai', apiKey: '', model: 'claude-sonnet-5-5' } });
  v2.close();
  const db = new LiftLogDB(name);
  await db.open();
  expect((await db.settings.get('app'))!.ai).toEqual({ provider: 'anthropic', apiKey: '', model: 'claude-opus-5-5' });
  db.close();
});

it('v7 adds the starter foods once, keeping foods already saved with the same name', async () => {
  const name = 'liftlog-migration-v7';
  const v6 = new Dexie(name);
  v6.version(6).stores({ settings: 'id', foods: 'id, name, favorite' });
  await v6.open();
  await v6.table('foods').put({ id: 'mine', name: 'ketchup', portion: '1 sachê', protein: 0, carbs: 2, fat: 0, alcohol: 0, favorite: 1, usedCount: 4, createdAt: 1 });
  v6.close();
  const db = new LiftLogDB(name);
  await db.open();
  const foods = await db.foods.toArray();
  expect(foods).toHaveLength(60); // 5 (v7) + 2 beers (v8) + popcorn (v9) + 12 party (v10) + pasta (v11) + 11 (v12) + sandwich (v13) + barbecue (v14) + 11 (v15; Santo Casamenteiro already there) + wine (v16) + 2 panettones (v17) + tasting menu (v18) + torrone (v19) + negroni (v20) + 2 rices (v21) + pasta + bolognese (v23) + mixed penne (v26) + parmesan (v27) + chicken curry (v28) + 2 fitness pennes (v29)
  expect(foods.find((f) => f.id === 'mine')!.portion).toBe('1 sachê');
  const req = foods.find((f) => f.name === 'Requeijão cremoso')!;
  expect(req.protein * 4 + req.carbs * 4 + req.fat * 9).toBeCloseTo(79.2, 0);
  db.close();
});

it('v8 adds Pilsen and IPA per 100 ml, alcohol counted at 7 kcal/g', async () => {
  const name = 'liftlog-migration-v8';
  const v7 = new Dexie(name);
  v7.version(7).stores({ settings: 'id', foods: 'id, name, favorite' });
  await v7.open();
  v7.close();
  const db = new LiftLogDB(name);
  await db.open();
  const beers = (await db.foods.toArray()).filter((f) => f.name.startsWith('Cerveja'));
  expect(beers.map((b) => b.portion)).toEqual(['100 ml', '100 ml']);
  const kcal = (b: (typeof beers)[number]) => 4 * b.protein + 4 * b.carbs + 9 * b.fat + 7 * b.alcohol;
  expect(kcal(beers.find((b) => b.name === 'Cerveja Pilsen')!)).toBeCloseTo(41, 0);
  expect(kcal(beers.find((b) => b.name === 'Cerveja IPA')!)).toBeCloseTo(56, 0);
  db.close();
});

it('v9 adds the caramel popcorn per 100 g', async () => {
  const name = 'liftlog-migration-v9';
  const v8 = new Dexie(name);
  v8.version(8).stores({ settings: 'id', foods: 'id, name, favorite' });
  await v8.open();
  v8.close();
  const db = new LiftLogDB(name);
  await db.open();
  const p = (await db.foods.toArray()).find((f) => f.name === 'Pipoca caramelizada Pipoka')!;
  expect(p.portion).toBe('100 g');
  expect(4 * p.protein + 4 * p.carbs + 9 * p.fat).toBeCloseTo(241.1, 1);
  db.close();
});

it('v10 adds kids-party foods per unit, with plausible kcal', async () => {
  const name = 'liftlog-migration-v10';
  const v9 = new Dexie(name);
  v9.version(9).stores({ settings: 'id', foods: 'id, name, favorite' });
  await v9.open();
  v9.close();
  const db = new LiftLogDB(name);
  await db.open();
  const foods = await db.foods.toArray();
  const kcal = (n: string) => {
    const f = foods.find((x) => x.name === n)!;
    return 4 * f.protein + 4 * f.carbs + 9 * f.fat;
  };
  expect(foods).toHaveLength(52); // + pasta (v11) + 11 foods (v12) + sandwich (v13) + barbecue (v14) + 11 (v15; Santo Casamenteiro already there) + wine (v16) + 2 panettones (v17) + tasting menu (v18) + torrone (v19) + negroni (v20) + 2 rices (v21) + pasta + bolognese (v23) + mixed penne (v26) + parmesan (v27) + chicken curry (v28) + 2 fitness pennes (v29)
  expect(kcal('Coxinha (festa)')).toBeCloseTo(71, 0);
  expect(kcal('Brigadeiro')).toBeCloseTo(61, 0);
  expect(kcal('Mini hambúrguer (festa)')).toBeCloseTo(108.5, 0);
  expect(kcal('Macarrão alho e óleo 100g')).toBeCloseTo(205.6, 0);
  // v12: recipe totals ÷ weight match the source app's kcal per 100 g
  expect(kcal('Frango curry 100g') / 100).toBeCloseTo(4220 / 2098, 1);
  expect(kcal('Shakshuka 100g') / 100).toBeCloseTo(1753 / 2255, 1);
  expect(kcal('Acém na pressão 100g')).toBeCloseTo(207.7, 0);
  expect(kcal('Sanduíche')).toBeCloseTo(227.1, 1);
  expect(kcal('Molho barbecue caseiro 100g')).toBeCloseTo(136, 0);
  expect(foods.filter((f) => f.name === 'Queijo Santo Casamenteiro 100g')).toHaveLength(1);
  expect(kcal('Queijo mussarela 100g')).toBeCloseTo(329.2, 0);
  expect(kcal('Braseola 100g')).toBeCloseTo(152.5, 0);
  db.close();
});

it('v16 adds dry wine per 100 ml, alcohol counted at 7 kcal/g', async () => {
  const name = 'liftlog-migration-v16';
  const v15 = new Dexie(name);
  v15.version(15).stores({ settings: 'id', foods: 'id, name, favorite' });
  await v15.open();
  v15.close();
  const db = new LiftLogDB(name);
  await db.open();
  const foods = await db.foods.toArray();
  const w = foods.find((f) => f.name === 'Vinho seco')!;
  expect(w.portion).toBe('100 ml');
  expect(4 * w.protein + 4 * w.carbs + 9 * w.fat + 7 * w.alcohol).toBeCloseTo(82.9, 1);
  db.close();
});

it('v17 adds panetone and chocotone per 100 g, keeping foods already saved', async () => {
  const name = 'liftlog-migration-v17';
  const v16 = new Dexie(name);
  v16.version(16).stores({ settings: 'id', foods: 'id, name, favorite' });
  await v16.open();
  await v16.table('foods').add({ id: 'mine', name: 'panetone 100g', portion: '100 g', protein: 1, carbs: 1, fat: 1, alcohol: 0, favorite: 0, usedCount: 0, createdAt: 1 });
  v16.close();
  const db = new LiftLogDB(name);
  await db.open();
  const foods = await db.foods.toArray();
  expect(foods.map((f) => f.name).filter((n) => /tone/i.test(n)).sort()).toEqual(['Chocotone 100g', 'panetone 100g']);
  const c = foods.find((f) => f.name === 'Chocotone 100g')!;
  expect(4 * c.protein + 4 * c.carbs + 9 * c.fat).toBeCloseTo(391, 0);
  db.close();
});

it('v18 adds the Izakaya Nankin tasting menu at 80%', async () => {
  const name = 'liftlog-migration-v18';
  const v17 = new Dexie(name);
  v17.version(17).stores({ settings: 'id', foods: 'id, name, favorite' });
  await v17.open();
  v17.close();
  const db = new LiftLogDB(name);
  await db.open();
  const foods = await db.foods.toArray();
  expect(foods).toHaveLength(12); // + torrone (v19) + negroni (v20) + 2 rices (v21) + pasta + bolognese (v23) + mixed penne (v26) + parmesan (v27) + chicken curry (v28) + 2 fitness pennes (v29)
  const m = foods.find((f) => f.name.startsWith('Menu'))!;
  expect(m.name).toBe('Menu degustação Izakaya Nankin (80%)');
  expect(4 * m.protein + 4 * m.carbs + 9 * m.fat).toBeCloseTo(1156.8, 1);
  db.close();
});

it('v19 adds the 20 g torrone portion at 81 kcal', async () => {
  const name = 'liftlog-migration-v19';
  const v18 = new Dexie(name);
  v18.version(18).stores({ settings: 'id', foods: 'id, name, favorite' });
  await v18.open();
  v18.close();
  const db = new LiftLogDB(name);
  await db.open();
  const foods = await db.foods.toArray();
  expect(foods.map((f) => f.name)).toContain('Torrone 20g');
  const t = foods.find((f) => f.name === 'Torrone 20g')!;
  expect(Math.round(4 * t.protein + 4 * t.carbs + 9 * t.fat)).toBe(81);
  db.close();
});

it('v20 adds the 90 ml Negroni, alcohol counted at 7 kcal/g', async () => {
  const name = 'liftlog-migration-v20';
  const v19 = new Dexie(name);
  v19.version(19).stores({ settings: 'id', foods: 'id, name, favorite' });
  await v19.open();
  v19.close();
  const db = new LiftLogDB(name);
  await db.open();
  const foods = await db.foods.toArray();
  expect(foods.map((f) => f.name)).toContain('Negroni 90ml');
  const n = foods.find((f) => f.name === 'Negroni 90ml')!;
  expect(Math.round(4 * n.carbs + 7 * n.alcohol)).toBe(176);
  db.close();
});

it('v21 adds white rice and arroz à grega per 100 g', async () => {
  const name = 'liftlog-migration-v21';
  const v20 = new Dexie(name);
  v20.version(20).stores({ settings: 'id', foods: 'id, name, favorite' });
  await v20.open();
  v20.close();
  const db = new LiftLogDB(name);
  await db.open();
  const foods = await db.foods.toArray();
  const kcal = (n: string) => {
    const f = foods.find((x) => x.name === n)!;
    return Math.round(4 * f.protein + 4 * f.carbs + 9 * f.fat);
  };
  expect(kcal('Arroz branco cozido 100g')).toBe(124);
  expect(kcal('Arroz à grega 100g')).toBe(120);
  db.close();
});

it('v22 recomputes a saved creatine estimate to 3% of the starting weight', async () => {
  const name = 'liftlog-migration-v22';
  const v21 = new Dexie(name);
  v21.version(21).stores({ settings: 'id', foods: 'id, name, favorite' });
  await v21.open();
  await v21.table('settings').put({ id: 'app', creatine: { start: '2026-12-16', loading: false, expected: 0.9, low: 0.7, high: 1.4, weight: 90, bodyFat: 25 } });
  v21.close();
  const db = new LiftLogDB(name);
  await db.open();
  expect((await db.settings.get('app'))!.creatine).toMatchObject({ start: '2026-12-16', loading: false, weight: 90, expected: 2.7, low: 0.9, high: 2.7 });
  db.close();
});

it('v23 adds the traditional bolognese and cooked pasta, keeping the leaner sauce', async () => {
  const name = 'liftlog-migration-v23';
  const v22 = new Dexie(name);
  v22.version(22).stores({ settings: 'id', foods: 'id, name, favorite' });
  await v22.open();
  const own = { id: 'own', name: 'Molho bolonhesa 100g', portion: '100 g', protein: 19.6, carbs: 1, fat: 12.5, alcohol: 0, favorite: 0, usedCount: 3, createdAt: 1 };
  await v22.table('foods').put(own);
  v22.close();
  const db = new LiftLogDB(name);
  await db.open();
  const foods = await db.foods.toArray();
  const kcal = (n: string) => {
    const f = foods.find((x) => x.name === n)!;
    return Math.round(4 * f.protein + 4 * f.carbs + 9 * f.fat);
  };
  expect(foods).toHaveLength(8); // + mixed penne (v26) + parmesan (v27) + chicken curry (v28) + 2 fitness pennes (v29)
  expect(foods.find((f) => f.id === 'own')).toEqual(own);
  expect(kcal('Macarrão grano duro cozido 100g')).toBe(155);
  expect(kcal('Molho bolonhesa tradicional 100g')).toBe(157); // 197 in v23, 149 in v24
  db.close();
});

it('v24 and v25 correct the traditional bolognese in place, but not if edited by hand', async () => {
  const sauce = { id: 'food_v23_1', name: 'Molho bolonhesa tradicional 100g', portion: '100 g', protein: 10.4, carbs: 3.8, fat: 15.6, alcohol: 0, favorite: 1, usedCount: 2, createdAt: 1 };
  for (const [suffix, saved, expected] of [
    ['a', sauce, { ...sauce, protein: 13.4, carbs: 3.5, fat: 9.9 }],
    ['b', { ...sauce, fat: 8 }, { ...sauce, fat: 8 }],
  ] as const) {
    const name = `liftlog-migration-v24${suffix}`;
    const v23 = new Dexie(name);
    v23.version(23).stores({ settings: 'id', foods: 'id, name, favorite' });
    await v23.open();
    await v23.table('foods').put(saved);
    v23.close();
    const db = new LiftLogDB(name);
    await db.open();
    expect(await db.foods.where('name').equals(sauce.name).toArray()).toEqual([expected]);
    db.close();
  }
});

it('v25 corrects the sauce on a phone already on v24', async () => {
  const name = 'liftlog-migration-v25';
  const sauce = { id: 'food_v23_1', name: 'Molho bolonhesa tradicional 100g', portion: '100 g', protein: 11.5, carbs: 3.9, fat: 9.7, alcohol: 0, favorite: 1, usedCount: 2, createdAt: 1 };
  const v24 = new Dexie(name);
  v24.version(24).stores({ settings: 'id', foods: 'id, name, favorite' });
  await v24.open();
  await v24.table('foods').put(sauce);
  v24.close();
  const db = new LiftLogDB(name);
  await db.open();
  expect(await db.foods.where('name').equals(sauce.name).toArray()).toEqual([{ ...sauce, protein: 13.4, carbs: 3.5, fat: 9.9 }]);
  db.close();
});

it('v26 adds the penne already mixed with the sauce, leaving the separate items alone', async () => {
  const name = 'liftlog-migration-v26';
  const sauce = { id: 'food_v23_1', name: 'Molho bolonhesa tradicional 100g', portion: '100 g', protein: 13.4, carbs: 3.5, fat: 9.9, alcohol: 0, favorite: 1, usedCount: 2, createdAt: 1 };
  const v25 = new Dexie(name);
  v25.version(25).stores({ settings: 'id', foods: 'id, name, favorite' });
  await v25.open();
  await v25.table('foods').put(sauce);
  v25.close();
  const db = new LiftLogDB(name);
  await db.open();
  const foods = await db.foods.toArray();
  expect(foods).toHaveLength(6); // + parmesan (v27) + chicken curry (v28) + 2 fitness pennes (v29)
  expect(foods.find((f) => f.id === sauce.id)).toEqual(sauce);
  const p = foods.find((f) => f.name === 'Penne à bolonhesa tradicional 100g')!;
  expect(Math.round(4 * p.protein + 4 * p.carbs + 9 * p.fat)).toBe(156);
  db.close();
});

it('v27 adds grated parmesan per 100 g', async () => {
  const name = 'liftlog-migration-v27';
  const v26 = new Dexie(name);
  v26.version(26).stores({ settings: 'id', foods: 'id, name, favorite' });
  await v26.open();
  v26.close();
  const db = new LiftLogDB(name);
  await db.open();
  const foods = await db.foods.toArray();
  expect(foods.map((f) => f.name)).toEqual(['Queijo parmesão ralado 100g', 'Arroz com frango curry', 'Penne Bolonhesa Fitness Seleta', 'Penne Bolonhesa Fitness Legumes Inteiros']); // + chicken curry (v28) + 2 fitness pennes (v29)
  expect(Math.round(4 * foods[0].protein + 4 * foods[0].carbs + 9 * foods[0].fat)).toBe(451);
  db.close();
});

it('v28 adds the chicken curry with rice per 100 g', async () => {
  const name = 'liftlog-migration-v28';
  const v27 = new Dexie(name);
  v27.version(27).stores({ settings: 'id', foods: 'id, name, favorite' });
  await v27.open();
  v27.close();
  const db = new LiftLogDB(name);
  await db.open();
  const foods = await db.foods.toArray();
  expect(foods).toHaveLength(3); // + 2 fitness pennes (v29)
  expect(foods[0]).toMatchObject({ name: 'Arroz com frango curry', portion: '100 g', protein: 9.9, carbs: 11.2, fat: 2.8, alcohol: 0 });
  db.close();
});

it('v29 adds the two fitness pennes per 100 g without touching saved foods', async () => {
  const name = 'liftlog-migration-v29';
  const own = { id: 'own', name: 'penne bolonhesa fitness seleta', portion: '1 prato', protein: 40, carbs: 40, fat: 10, alcohol: 0, favorite: 1, usedCount: 3, createdAt: 1 };
  for (const saved of [[], [own]]) {
    const v28 = new Dexie(name);
    v28.version(28).stores({ settings: 'id', foods: 'id, name, favorite' });
    await v28.open();
    await v28.table('foods').bulkPut(saved);
    v28.close();
    const db = new LiftLogDB(name);
    await db.open();
    const foods = await db.foods.toArray();
    expect(foods).toHaveLength(2);
    if (saved.length) expect(foods.find((f) => f.id === 'own')).toEqual(own);
    else expect(foods[0]).toMatchObject({ name: 'Penne Bolonhesa Fitness Seleta', portion: '100 g pronto para comer', protein: 11, carbs: 11.7, fat: 3.3, alcohol: 0 });
    expect(foods.find((f) => f.name === 'Penne Bolonhesa Fitness Legumes Inteiros')).toMatchObject({ portion: '100 g pronto para comer', protein: 10.7, carbs: 10.4, fat: 3.3, alcohol: 0 });
    await db.delete();
  }
});
