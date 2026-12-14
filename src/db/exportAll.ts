/**
 * "Exportar planilhas": everything in the app (training AND diet) as CSV files inside one ZIP,
 * for Excel / Numbers / Google Sheets. treinos.csv keeps the re-importable history layout
 * (docs/HISTORY_FORMAT.md, "LiftLog CSV" preset). The full-fidelity backup stays the JSON one.
 */
import { toCsv } from '../lib/csv';
import { exportHistoryCsv } from '../lib/historyStore';
import { bankKcal, energyDay, entryKcal, macroKcal, withNutritionDefaults, KCAL_PER_KG } from '../lib/nutrition';
import { sundayOf, addDaysIso, weeklyWeightBlocks } from '../lib/weeks';
import { isoDate } from '../lib/stats';
import { makeZip } from '../lib/zip';
import { db, defaultNutrition, getSettings } from './db';

const BOM = '﻿'; // lets Excel read accents correctly
const r1 = (n: number | undefined) => (n == null || !Number.isFinite(n) ? '' : Math.round(n * 10) / 10);
const r2 = (n: number | undefined) => (n == null || !Number.isFinite(n) ? '' : Math.round(n * 100) / 100);
const simNao = (b: boolean) => (b ? 'sim' : 'não');

const README = `HealthLog: exportação completa (treino e dieta)

treinos.csv          Todas as séries concluídas (uma linha por série). Pode ser importado de volta no app (Ajustes → Importar histórico).
dias.csv             Um dia por linha: consumido, macros, TMB, atividade, TEF, exercícios, gasto total, balanço, meta e cofrinho.
                     Dias fechados usam o TMB e os ajustes congelados de quando fecharam.
semanas.csv          Uma semana (domingo a sábado) por linha: balanço médio, cofrinho, previsto pela dieta e média de peso.
alimentacao.csv      Cada lançamento do diário alimentar.
exercicios_kcal.csv  Calorias de exercício lançadas na Nutrição.
pesagens.csv         Pesagens, % de gordura e observações.
meus_alimentos.csv   Seus alimentos salvos (macros por porção).

Números com ponto decimal; colunas separadas por vírgula. Para restaurar o app inteiro, use o backup JSON (Fazer backup agora).
`;

export async function exportAllCsvZip(today = isoDate(Date.now())): Promise<File> {
  const [settings, entries, burns, closures, weights, foods, treinos] = await Promise.all([
    getSettings(),
    db.foodEntries.toArray(),
    db.burns.toArray(),
    db.dayClosures.toArray(),
    db.bodyweights.toArray(),
    db.foods.toArray(),
    exportHistoryCsv(),
  ]);
  const n = withNutritionDefaults(settings.nutrition, defaultNutrition());
  const unit = settings.unit;
  const cl = new Map(closures.map((c) => [c.date, c]));

  // Days with anything logged
  const dates = [...new Set([...entries.map((e) => e.date), ...burns.map((b) => b.date)])].sort();
  const days = dates.map((d) =>
    energyDay(
      d,
      n,
      cl.get(d),
      entries.filter((e) => e.date === d),
      burns.filter((b) => b.date === d),
    ),
  );

  const dias = toCsv([
    ['data', 'consumido_kcal', 'proteina_g', 'carboidrato_g', 'gordura_g', 'alcool_g', 'tmb_kcal', 'atividade_kcal', 'tef_kcal', 'exercicios_kcal', 'gasto_total_kcal', 'balanco_kcal', 'meta_balanco_kcal', 'cofrinho_kcal', 'dia_fechado'],
    ...days.map((d) => {
      const s = d.summary;
      return [
        d.date,
        r1(s.intake.kcal),
        r1(s.intake.grams.protein),
        r1(s.intake.grams.carbs),
        r1(s.intake.grams.fat),
        r1(s.intake.grams.alcohol),
        r1(s.bmr),
        r1(s.activity),
        r1(s.tef.total),
        r1(s.exercise),
        r1(s.expenditure),
        r1(s.balance),
        d.target,
        d.closed ? r1(bankKcal(d)) : '',
        simNao(d.closed),
      ];
    }),
  ]);

  // Weeks (Sunday–Saturday): diet + weight blocks
  const blocks = new Map(weeklyWeightBlocks(weights, today).map((b) => [b.start, b]));
  const weekStarts = [...new Set([...days.map((d) => sundayOf(d.date)), ...blocks.keys()])].sort();
  const semanas = toCsv([
    ['semana_inicio', 'semana_fim', 'dias_fechados_com_refeicoes', 'balanco_medio_kcal', 'cofrinho_kcal', 'previsto_pela_dieta_kg', `peso_medio_${unit}`, 'pesagens', `variacao_peso_${unit}`, 'semana_encerrada'],
    ...weekStarts.map((start) => {
      const ds = days.filter((d) => sundayOf(d.date) === start && d.closed && d.summary.intake.kcal > 0);
      const sum = ds.reduce((s, d) => s + d.summary.balance, 0);
      const w = blocks.get(start);
      const end = addDaysIso(start, 6);
      return [
        start,
        end,
        ds.length,
        ds.length ? r1(sum / ds.length) : '',
        ds.length ? r1(ds.reduce((s, d) => s + bankKcal(d), 0)) : '',
        ds.length ? r2(sum / KCAL_PER_KG) : '',
        w ? r2(w.avg) : '',
        w?.count ?? 0,
        w?.change != null ? r2(w.change) : '',
        simNao(today > end),
      ];
    }),
  ]);

  const alimentacao = toCsv([
    ['data', 'alimento', 'porcoes', 'porcao', 'proteina_g', 'carboidrato_g', 'gordura_g', 'alcool_g', 'kcal', 'kcal_digitada_a_mao'],
    ...[...entries]
      .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt)
      .map((e) => [e.date, e.name, r2(e.quantity), e.portion, r1(e.protein), r1(e.carbs), r1(e.fat), r1(e.alcohol), r1(entryKcal(e)), simNao(e.kcalOverride != null)]),
  ]);

  const exercicios = toCsv([
    ['data', 'exercicio', 'kcal', 'duracao_min', 'veio_de_um_treino'],
    ...[...burns].sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt).map((b) => [b.date, b.name, r1(b.kcal), b.durationMin ?? '', simNao(!!b.workoutId)]),
  ]);

  const pesagens = toCsv([
    ['data', 'peso', 'unidade', 'gordura_pct', 'observacao'],
    ...[...weights].sort((a, b) => a.date.localeCompare(b.date)).map((w) => [w.date, r2(w.weight), unit, r1(w.bodyFat), w.note ?? '']),
  ]);

  const meusAlimentos = toCsv([
    ['alimento', 'porcao', 'proteina_g', 'carboidrato_g', 'gordura_g', 'alcool_g', 'kcal_por_porcao', 'favorito', 'vezes_usado'],
    ...[...foods].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')).map((f) => [f.name, f.portion, r1(f.protein), r1(f.carbs), r1(f.fat), r1(f.alcohol), r1(macroKcal(f)), simNao(f.favorite === 1), f.usedCount]),
  ]);

  const zip = makeZip([
    { name: 'LEIA-ME.txt', data: README },
    { name: 'treinos.csv', data: BOM + treinos },
    { name: 'dias.csv', data: BOM + dias },
    { name: 'semanas.csv', data: BOM + semanas },
    { name: 'alimentacao.csv', data: BOM + alimentacao },
    { name: 'exercicios_kcal.csv', data: BOM + exercicios },
    { name: 'pesagens.csv', data: BOM + pesagens },
    { name: 'meus_alimentos.csv', data: BOM + meusAlimentos },
  ]);
  return new File([zip as BlobPart], `healthlog-planilhas-${today}.zip`, { type: 'application/zip' });
}
