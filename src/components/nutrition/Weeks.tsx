import { useLiveQuery } from 'dexie-react-hooks';
import { PiggyBank, RotateCcw } from 'lucide-react';
import { useMemo } from 'react';
import { db } from '../../db/db';
import { useSettings } from '../../db/hooks';
import { updateNutrition, useEnergyDays, useNutrition } from '../../db/nutritionStore';
import { KCAL_PER_KG, balanceWord, bankKcal, bankTotal, bankWord, type EnergyDay } from '../../lib/nutrition';
import { fmtNum, fmtSigned } from '../../lib/num';
import { isoDate, parseIsoDate } from '../../lib/stats';
import { addDaysIso, sundayOf, weekLabel, weeklyWeightBlocks } from '../../lib/weeks';
import { Button, Card, EmptyState, cx } from '../ui';
import { ExportCard } from '../ExportButtons';

const fmtBank = (k: number) => `${Math.round(k) > 0 ? '+' : Math.round(k) < 0 ? '−' : ''}${fmtNum(Math.abs(k))}`;
const fmtDate = (d: string) => new Date(parseIsoDate(d)).toLocaleDateString('pt-BR', { day: 'numeric', month: 'short', year: 'numeric' });

export function WeeksTab() {
  const today = isoDate(Date.now());
  const thisWeek = sundayOf(today);
  const n = useNutrition();
  const unit = useSettings().unit;
  const recent = useEnergyDays(addDaysIso(thisWeek, -7 * 11), today);
  const sinceAll = useEnergyDays(n.bankSince ?? '0000-01-01', today);
  const weights = useLiveQuery(() => db.bodyweights.toArray(), []);
  const blocks = useMemo(() => new Map(weeklyWeightBlocks(weights ?? [], today).map((b) => [b.start, b])), [weights, today]);

  const weeks = useMemo(() => {
    const m = new Map<string, EnergyDay[]>();
    for (const d of recent ?? []) m.set(sundayOf(d.date), [...(m.get(sundayOf(d.date)) ?? []), d]);
    const starts = new Set([...m.keys(), ...[...blocks.keys()].filter((k) => k >= addDaysIso(thisWeek, -7 * 11))]);
    return [...starts].sort().reverse().map((start) => ({ start, days: m.get(start) ?? [] }));
  }, [recent, blocks, thisWeek]);

  if (!recent || !sinceAll) return null;
  // A reset ("Zerar") mid-week also restarts this week's count.
  const weekFrom = n.bankSince && n.bankSince > thisWeek ? n.bankSince : thisWeek;
  const week = bankTotal((recent ?? []).filter((d) => d.date >= weekFrom));
  const total = bankTotal(sinceAll);
  const daysLeft = 7 - Math.round((parseIsoDate(today) - parseIsoDate(thisWeek)) / 864e5); // today..Saturday
  const perDay = week.kcal / daysLeft;

  return (
    <>
      <Card className="space-y-3">
        <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-zinc-300">
          <PiggyBank size={18} /> Cofrinho desta semana
        </h2>
        <div className="flex items-baseline gap-2">
          <span className={cx('text-4xl font-black tabular-nums', week.kcal >= 0 ? 'text-accent' : 'text-orange-400')}>{fmtBank(week.kcal)}</span>
          <span className="text-sm text-muted">kcal {bankWord(week.kcal)}</span>
        </div>
        <p className="text-xs text-muted">
          {weekLabel(thisWeek)}{weekFrom !== thisWeek && ` (zerado em ${fmtDate(weekFrom)})`} · {week.days} {week.days === 1 ? 'dia fechado' : 'dias fechados'}.{' '}
          {n.goal.enabled
            ? `Em relação à meta (${n.goal.mode === 'deficit' ? 'déficit' : 'superávit'} de ${fmtNum(n.goal.kcal)} kcal/dia).`
            : 'Sem meta definida: conta o balanço puro (déficit guarda, superávit tira).'}
        </p>
        {week.days > 0 && Math.round(perDay) !== 0 && (
          <p className="rounded-xl bg-bg p-3 text-sm">
            Para fechar a semana na linha, nos {daysLeft} {daysLeft === 1 ? 'dia que resta' : 'dias que restam'} (com hoje) dá para comer{' '}
            <b className="tabular-nums">≈ {fmtNum(Math.abs(perDay))} kcal/dia {perDay > 0 ? 'a mais' : 'a menos'}</b> do que a meta.
          </p>
        )}
        <div className="space-y-2 border-t border-line/60 pt-3 text-sm">
          <p>
            Total {n.bankSince ? `desde ${fmtDate(n.bankSince)}` : 'acumulado'}:{' '}
            <b className={cx('tabular-nums', total.kcal >= 0 ? 'text-accent' : 'text-orange-400')}>{fmtBank(total.kcal)} kcal</b>
            <span className="block text-xs text-muted">
              ≈ {fmtNum(Math.abs(total.kcal / KCAL_PER_KG), 2)} kg {total.kcal >= 0 ? 'a mais de perda' : 'a menos de perda'} do que a meta previa · {total.days} dias
            </span>
          </p>
          <div className="flex gap-2">
            <Button
              className="flex-1"
              disabled={n.bankSince === today}
              onClick={async () => {
                if (
                  !confirm(
                    'Zerar o cofrinho?\n\nO saldo (desta semana e o total) volta a 0 e passa a contar a partir de hoje. Útil quando você ajusta o TMB e não quer carregar a "dívida" antiga.\n\nNenhum registro é apagado e dá para desfazer.',
                  )
                )
                  return;
                await updateNutrition((x) => ({ ...x, bankSincePrev: x.bankSince ?? null, bankSince: today }));
              }}
            >
              <RotateCcw size={16} /> {n.bankSince === today ? 'Cofrinho zerado hoje' : 'Zerar cofrinho'}
            </Button>
            {n.bankSincePrev !== undefined && (
              <Button
                onClick={async () => {
                  if (!confirm('Desfazer o último "Zerar"? O saldo antigo volta a contar.')) return;
                  await updateNutrition((x) => ({ ...x, bankSince: x.bankSincePrev ?? undefined, bankSincePrev: undefined }));
                }}
              >
                Desfazer
              </Button>
            )}
          </div>
        </div>
        <p className="text-[11px] leading-snug text-zinc-500">
          Quando um dia novo começa, o dia anterior é fechado com o TMB, a atividade, o TEF e a meta daquele momento. Mudar o TMB depois não altera dias fechados.
          Corrigir uma refeição de um dia fechado ainda conta (com os ajustes congelados dele).
        </p>
      </Card>

      <h2 className="px-1 pt-2 text-sm font-bold uppercase tracking-wide text-zinc-300">Semana a semana (dom–sáb)</h2>
      {!weeks.length && <EmptyState icon={<PiggyBank size={48} />} title="Nada por aqui ainda" body="Lance as refeições do dia e registre o peso na aba Corpo. Cada semana aparece aqui com o balanço e a média de peso." />}
      {weeks.map(({ start, days }) => {
        // Closed days only: today is still half-logged and would look like a big deficit.
        const logged = days.filter((d) => d.closed && d.summary.intake.kcal > 0);
        const openToday = days.some((d) => !d.closed && d.summary.intake.kcal > 0);
        const sum = logged.reduce((s, d) => s + d.summary.balance, 0);
        const avg = logged.length ? sum / logged.length : 0;
        const bank = days.filter((d) => d.closed).reduce((s, d) => s + bankKcal(d), 0);
        const w = blocks.get(start);
        const current = start === thisWeek;
        return (
          <Card key={start} className="space-y-1.5">
            <div className="flex items-baseline justify-between gap-2">
              <h3 className="font-bold">{weekLabel(start)}</h3>
              {current && <span className="rounded-full bg-accent/15 px-2 py-0.5 text-[11px] font-semibold text-accent">em andamento</span>}
            </div>
            {logged.length ? (
              <>
                <Row
                  label="Balanço médio"
                  value={`${Math.round(avg) === 0 ? '0' : `${balanceWord(avg)} de ${fmtNum(Math.abs(Math.round(avg)))}`} kcal/dia`}
                  sub={`${logged.length} ${logged.length === 1 ? 'dia fechado' : 'dias fechados'} com refeições${openToday ? ' (hoje entra amanhã)' : ''}`}
                />
                <Row label="Cofrinho" value={`${fmtBank(bank)} kcal`} tone={bank >= 0 ? 'good' : 'warn'} />
                <Row label="Previsto pela dieta" value={`${fmtSigned(sum / KCAL_PER_KG, 2)} kg`} sub="só dos dias lançados" />
              </>
            ) : (
              <p className="text-xs text-muted">{openToday ? 'Nenhum dia fechado ainda nesta semana: hoje entra amanhã.' : 'Sem refeições lançadas.'}</p>
            )}
            <Row
              label="Peso (média da semana)"
              value={w ? `${fmtNum(w.avg, 2)} ${unit}` : '—'}
              sub={
                w
                  ? `${w.count} ${w.count === 1 ? 'pesagem' : 'pesagens'}${w.change != null ? ` · ${fmtSigned(w.change, 2)} ${unit} vs ${w.gapWeeks === 1 ? 'semana anterior' : `${w.gapWeeks} semanas antes`}` : ''}${!w.closed ? ' · parcial' : ''}`
                  : 'sem pesagens'
              }
            />
          </Card>
        );
      })}
      <ExportCard />
    </>
  );
}

function Row({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: 'good' | 'warn' }) {
  return (
    <div className="flex items-baseline justify-between gap-3 text-sm">
      <span className="min-w-0 text-zinc-300">
        {label}
        {sub && <span className="block text-xs text-zinc-500">{sub}</span>}
      </span>
      <span className={cx('shrink-0 text-right font-semibold tabular-nums', tone === 'good' && 'text-accent', tone === 'warn' && 'text-orange-400')}>{value}</span>
    </div>
  );
}
