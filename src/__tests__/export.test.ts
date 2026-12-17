import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../db/db';
import { exportAllCsvZip } from '../db/exportAll';
import { syncClosures, updateNutrition } from '../db/nutritionStore';
import { parseIsoDate } from '../lib/stats';
import { dailyBackupDue, weeklyBackupDue } from '../lib/weeks';
import { crc32, makeZip } from '../lib/zip';

describe('zip', () => {
  it('standard CRC-32 and a well-formed archive', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
    const z = makeZip([{ name: 'a.txt', data: 'olá' }, { name: 'b.csv', data: 'x,y\n1,2\n' }]);
    const v = new DataView(z.buffer);
    expect(v.getUint32(0, true)).toBe(0x04034b50); // first local header
    expect(v.getUint32(z.length - 22, true)).toBe(0x06054b50); // end of central directory
    expect(v.getUint16(z.length - 22 + 10, true)).toBe(2); // two entries
  });
});

describe('export everything (training + diet)', () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
  });

  it('puts diet, days, weeks, weights and training into the zip', async () => {
    await updateNutrition((n) => ({ ...n, bmr: 2000, activity: { ...n.activity, enabled: false }, tef: { ...n.tef, enabled: false }, goal: { enabled: true, mode: 'deficit', kcal: 500 } }));
    await db.foodEntries.add({ id: 'f', date: '2026-12-12', name: 'Pão de queijo', protein: 0, carbs: 400, fat: 0, alcohol: 0, quantity: 1, perServing: null, portion: '', createdAt: 0 });
    await db.burns.add({ id: 'b', date: '2026-12-12', name: 'Corrida', kcal: 300, createdAt: 0 });
    await db.bodyweights.add({ id: 'w', date: '2026-12-12', weight: 80.6, bodyFat: 18.5 });
    await syncClosures('2026-12-14');
    const file = await exportAllCsvZip('2026-12-14');
    expect(file.name).toBe('healthlog-planilhas-2026-12-14.zip');
    const text = new TextDecoder().decode(new Uint8Array(await file.arrayBuffer())); // stored = readable bytes
    for (const name of ['LEIA-ME.txt', 'treinos.csv', 'dias.csv', 'semanas.csv', 'alimentacao.csv', 'exercicios_kcal.csv', 'pesagens.csv', 'meus_alimentos.csv']) expect(text).toContain(name);
    expect(text).toContain('2026-12-12,1600,0,400,0,0,2000,0,0,300,2300,-700,-500,200,sim'); // dias.csv: cofrinho +200
    expect(text).toContain('Pão de queijo');
    expect(text).toContain('2026-12-12,80.6,kg,18.5,');
    expect(text).toContain('date,workout,exercise,set_order'); // re-importable training layout
  });
});

describe('weekly backup reminder', () => {
  const at = (iso: string, h = 12) => parseIsoDate(iso) + h * 3600e3;
  it('is due from Sunday 00:00 until a backup is made that week', () => {
    // Week of Sun 13 – Sat 19 Dec 2026
    expect(weeklyBackupDue(at('2026-12-12'), at('2026-12-13', 8))).toBe(true); // backup Saturday → due Sunday
    expect(weeklyBackupDue(at('2026-12-13', 9), at('2026-12-13', 10))).toBe(false); // backed up Sunday
    expect(weeklyBackupDue(at('2026-12-13', 9), at('2026-12-19', 23))).toBe(false); // still fine Saturday night
    expect(weeklyBackupDue(at('2026-12-13', 9), at('2026-12-20', 0.1))).toBe(true); // next Sunday
    expect(weeklyBackupDue(undefined, at('2026-12-15'))).toBe(true); // never backed up
  });

  it('daily: due from midnight until a backup is made that day', () => {
    expect(dailyBackupDue(at('2026-12-16', 23), at('2026-12-17', 0.1))).toBe(true);
    expect(dailyBackupDue(at('2026-12-17', 7), at('2026-12-17', 22))).toBe(false);
    expect(dailyBackupDue(undefined, at('2026-12-17'))).toBe(true);
  });
});
