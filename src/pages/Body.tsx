import { useLiveQuery } from 'dexie-react-hooks';
import { Camera, Check, Columns2, ImagePlus, Loader2, Pencil, Pill, Scale, TrendingDown, Trash2, X } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { WeightTrend } from '../components/charts';
import { SettingsButton } from '../components/BottomNav';
import { Button, Card, Chip, DecimalInput, EmptyState, Field, IconButton, Input, Modal, NumberInput, PageHeader, Select, cx } from '../components/ui';
import { fmtNum, fmtSigned, parseNum, toField } from '../lib/num';
import { db } from '../db/db';
import { useSettings } from '../db/hooks';
import { updateSettings } from '../db/db';
import type { PhotoPose, ProgressPhoto } from '../db/types';
import { uid } from '../lib/id';
import { resizeImage, useObjectUrl } from '../lib/images';
import { DAY, isoDate, parseIsoDate } from '../lib/stats';
import { addDaysIso, planIsOnTrack, projectedWeight, weekLabel, weekPlanAt, weeklyFatBlocks, weeklyWeightBlocks, type WeightPlan } from '../lib/weeks';
import { ASSUMED_BODY_FAT, creatineEstimate, creatineWater, saturationDays, type CreatinePlan } from '../lib/creatine';

const POSES: PhotoPose[] = ['front', 'side', 'back', 'other'];
const POSE_LABEL: Record<PhotoPose, string> = { front: 'Frente', side: 'Lado', back: 'Costas', other: 'Outra' };
const fmtDate = (d: string) => new Date(parseIsoDate(d)).toLocaleDateString('pt-BR', { day: 'numeric', month: 'short', year: 'numeric' });

export default function BodyPage() {
  const [tab, setTab] = useState<'weight' | 'photos'>('weight');
  return (
    <>
      <PageHeader title="Corpo" right={<SettingsButton />} />
      <div className="sticky top-14 z-10 border-b border-line/60 bg-bg/95 backdrop-blur">
        <div className="mx-auto flex max-w-2xl gap-1 px-4 py-2">
          {(['weight', 'photos'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTab(t)}
              className={cx('flex flex-1 items-center justify-center gap-2 rounded-lg py-2 text-sm font-semibold', tab === t ? 'bg-zinc-100 text-zinc-900' : 'text-zinc-400')}
            >
              {t === 'weight' ? <Scale size={16} /> : <Camera size={16} />}
              {t === 'weight' ? 'Peso' : 'Fotos'}
            </button>
          ))}
        </div>
      </div>
      <main className="mx-auto max-w-2xl space-y-4 px-4 py-4">{tab === 'weight' ? <WeightTab /> : <PhotosTab />}</main>
    </>
  );
}

// ---------------------------------------------------------------- bodyweight

const RANGES = [
  { key: '1m', label: '1M', days: 31 },
  { key: '3m', label: '3M', days: 92 },
  { key: '1y', label: '1A', days: 366 },
  { key: 'all', label: 'Tudo', days: Infinity },
] as const;

function WeightTab() {
  const { unit, weightPlan: plan, creatine } = useSettings();
  const [creatineOpen, setCreatineOpen] = useState(false);
  const entries = useLiveQuery(() => db.bodyweights.orderBy('date').toArray(), []);
  const [planOpen, setPlanOpen] = useState(false);
  const [date, setDate] = useState(isoDate(Date.now()));
  const existing = entries?.find((e) => e.date === date);
  const [value, setValue] = useState<number | undefined>(undefined);
  const [fat, setFat] = useState<string | undefined>(undefined);
  const [note, setNote] = useState<string | undefined>(undefined);
  const [range, setRange] = useState<(typeof RANGES)[number]['key']>('3m');

  const today = isoDate(Date.now());
  // Sunday–Saturday blocks: a finished week's average never drifts like a rolling 7-day one.
  const blocks = useMemo(() => weeklyWeightBlocks(entries ?? [], today), [entries, today]);
  const series = useMemo(
    () =>
      blocks.flatMap((b) =>
        b.entries.map((e) => ({ date: e.date, t: parseIsoDate(e.date), weight: e.weight, avg: b.avg, plan: plan && projectedWeight(plan, e.date, creatine), bodyFat: e.bodyFat, note: e.note })),
      ),
    [blocks, plan, creatine],
  );
  const fatBlocks = useMemo(() => weeklyFatBlocks(entries ?? [], today), [entries, today]);
  const fatSeries = useMemo(() => fatBlocks.flatMap((b) => b.entries.map((e) => ({ t: parseIsoDate(e.date), weight: e.weight, avg: b.avg }))), [fatBlocks]);
  const days = RANGES.find((r) => r.key === range)!.days;
  const inRange = (p: { t: number }) => !Number.isFinite(days) || p.t >= Date.now() - days * DAY;
  const shown = series.filter(inRange);
  const shownFat = fatSeries.filter(inRange);
  const latest = series[series.length - 1];
  const current = blocks.find((b) => !b.closed);
  const lastClosed = [...blocks].reverse().find((b) => b.closed);

  const save = async () => {
    const w = value ?? existing?.weight;
    if (!w || w <= 0) return;
    const fatText = fat ?? toField(existing?.bodyFat, 1);
    const bf = parseNum(fatText);
    const noteText = (note ?? existing?.note ?? '').trim();
    await db.bodyweights.put({
      id: existing?.id ?? uid(),
      date,
      weight: Math.round(w * 100) / 100,
      bodyFat: bf != null && bf > 0 && bf < 80 ? bf : undefined,
      note: noteText || undefined,
    });
    setValue(undefined);
    setFat(undefined);
    setNote(undefined);
  };

  return (
    <>
      <Card className="space-y-3">
        <div className="grid grid-cols-[1fr_1fr] gap-2">
          <Field label={`Peso (${unit})`}>
            <NumberInput
              value={value ?? existing?.weight}
              onValue={setValue}
              step={0.1}
              min={0}
              placeholder={latest ? String(latest.weight).replace('.', ',') : ''}
              className="h-12 text-xl font-bold"
              onKeyDown={(e) => e.key === 'Enter' && save()}
            />
          </Field>
          <Field label="Data">
            <Input
              type="date"
              value={date}
              max={isoDate(Date.now())}
              onChange={(e) => {
                if (!e.target.value) return;
                setDate(e.target.value);
                setFat(undefined);
                setNote(undefined);
              }}
              className="h-12"
            />
          </Field>
          <Field label="% gordura (opcional)">
            <DecimalInput value={fat ?? toField(existing?.bodyFat, 1)} onText={setFat} suffix="%" />
          </Field>
          <Field label="Observação (opcional)">
            <Input value={note ?? existing?.note ?? ''} onChange={(e) => setNote(e.target.value)} placeholder="Ex.: em jejum" />
          </Field>
        </div>
        <Button variant="primary" className="w-full" onClick={save} disabled={!(value ?? existing?.weight)}>
          <Check size={18} /> {existing ? 'Atualizar' : 'Registrar peso'}
        </Button>
      </Card>

      {!entries?.length ? (
        <EmptyState icon={<Scale size={48} />} title="Nenhuma pesagem ainda" body="Registre o peso algumas vezes por semana (no mesmo horário). A média de cada semana (domingo a sábado) suaviza as oscilações de água do dia a dia. O peso não altera o seu TMB da Nutrição." />
      ) : (
        <>
          <div className="grid grid-cols-3 gap-2 text-center">
            <Tile label="Último" value={latest ? fmtNum(latest.weight, 2) : '—'} sub={latest ? new Date(parseIsoDate(latest.date)).toLocaleDateString('pt-BR', { day: 'numeric', month: 'short' }) : ''} />
            <Tile
              label="Esta semana"
              value={current ? fmtNum(current.avg, 2) : '—'}
              sub={current ? `parcial (${current.count})` : 'sem pesagens'}
            />
            <Tile
              label="Semana passada"
              value={lastClosed ? fmtNum(lastClosed.avg, 2) : '—'}
              sub={lastClosed?.change != null ? `${fmtSigned(lastClosed.change, 2)} vs a anterior` : lastClosed ? weekLabel(lastClosed.start) : 'nenhuma fechada'}
            />
          </div>

          <div className="flex gap-1.5" role="group" aria-label="Período dos gráficos">
            {RANGES.map((r) => (
              <Chip key={r.key} active={range === r.key} onClick={() => setRange(r.key)}>
                {r.label}
              </Chip>
            ))}
          </div>
          <Card className="space-y-2">
            <h2 className="text-sm font-bold uppercase tracking-wide text-zinc-300">Peso ({unit})</h2>
            {shown.length ? <WeightTrend data={shown} unit={unit} withPlan={!!plan} planLabel={creatine && plan ? 'Plano (+ água da creatina)' : 'Plano'} marker={creatine ? { t: parseIsoDate(creatine.start), label: 'Creatina' } : undefined} /> : <p className="py-10 text-center text-sm text-muted">Nenhuma pesagem neste período.</p>}
          </Card>
          <FatCard blocks={fatBlocks} shown={shownFat} />

          <PlanCard plan={plan} creatine={creatine} unit={unit} blocks={blocks} onEdit={() => setPlanOpen(true)} />
          <CreatineCard creatine={creatine} plan={plan} unit={unit} onEdit={() => setCreatineOpen(true)} />

          <section className="space-y-2">
            <h2 className="px-1 text-sm font-bold uppercase tracking-wide text-zinc-300">Semanas (domingo a sábado)</h2>
            {[...blocks].reverse().slice(0, 26).map((b) => {
              const fatWeek = fatBlocks.find((f) => f.start === b.start);
              return (
              <div key={b.start} className="overflow-hidden rounded-2xl border border-line/60 bg-surface">
                <div className="flex items-baseline gap-2 border-b border-line/50 bg-surface-2/50 px-4 py-2">
                  <span className="min-w-0 flex-1 text-sm font-bold">
                    {weekLabel(b.start)}
                    {!b.closed && <span className="ml-2 text-xs font-semibold text-accent">em andamento</span>}
                  </span>
                  <span className="text-sm font-black tabular-nums">
                    {fmtNum(b.avg, 2)} {unit}
                  </span>
                  <span className="w-16 text-right text-xs text-muted tabular-nums">{b.change != null ? fmtSigned(b.change, 2) : ''}</span>
                </div>
                {fatWeek && (
                  <div className="flex items-baseline gap-2 border-b border-line/40 bg-surface-2/30 px-4 py-1.5 text-xs">
                    <span className="flex-1 text-muted">Média de gordura</span>
                    <b className="tabular-nums">{fmtNum(fatWeek.avg, 1)}%</b>
                    <span className="w-16 text-right text-muted tabular-nums">{fatWeek.change != null ? fmtSigned(fatWeek.change, 1) : ''}</span>
                  </div>
                )}
                {plan && <PlanLine plan={plan} week={weekPlanAt(plan, b.entries, b.end, creatine)} unit={unit} label="Média vs plano" className="border-b border-line/40 bg-surface-2/30 px-4 py-1.5" />}
                <ul className="divide-y divide-line/40">
                  {[...b.entries].reverse().map((e) => (
                    <li key={e.id} className="flex items-center gap-3 px-4 py-1.5">
                      <button type="button" className="min-w-0 flex-1 text-left text-sm" onClick={() => setDate(e.date)}>
                        {fmtDate(e.date)}
                        {(e.bodyFat != null || e.note) && (
                          <span className="block truncate text-xs text-muted">
                            {e.bodyFat != null && `${fmtNum(e.bodyFat, 1)}% gordura`}
                            {e.bodyFat != null && e.note && ' · '}
                            {e.note}
                          </span>
                        )}
                      </button>
                      <span className="text-right">
                        <span className="block font-semibold tabular-nums">
                          {fmtNum(e.weight, 2)} {unit}
                        </span>
                        {plan && <PlanBadge plan={plan} diff={weekPlanAt(plan, b.entries, e.date, creatine)?.diff} />}
                      </span>
                      <IconButton
                        label="Excluir pesagem"
                        onClick={async () => {
                          if (confirm(`Excluir ${fmtNum(e.weight, 2)} ${unit} de ${fmtDate(e.date)}?`)) await db.bodyweights.delete(e.id);
                        }}
                      >
                        <Trash2 size={16} />
                      </IconButton>
                    </li>
                  ))}
                </ul>
              </div>
              );
            })}
          </section>
        </>
      )}
      <CreatineModal open={creatineOpen} onClose={() => setCreatineOpen(false)} creatine={creatine} unit={unit} entries={entries ?? []} />
      <PlanModal open={planOpen} onClose={() => setPlanOpen(false)} plan={plan} unit={unit} entries={entries ?? []} blocks={blocks} />
    </>
  );
}

// ---------------------------------------------------------------- body fat

/** Body fat % on its own chart, under the weight one and with the same period. */
function FatCard({ blocks, shown }: { blocks: ReturnType<typeof weeklyFatBlocks>; shown: Array<{ t: number; weight: number; avg: number }> }) {
  const current = blocks.find((b) => !b.closed);
  const last = [...blocks].reverse().find((b) => b.closed);
  return (
    <Card className="space-y-2">
      <h2 className="text-sm font-bold uppercase tracking-wide text-zinc-300">Gordura corporal (%)</h2>
      {!blocks.length ? (
        <p className="py-6 text-center text-sm text-muted">Preencha “% gordura” ao registrar o peso para ver aqui a média de cada semana.</p>
      ) : (
        <>
          <p className="text-xs text-muted">
            {current && (
              <>
                Esta semana: <b className="text-zinc-200 tabular-nums">{fmtNum(current.avg, 1)}%</b> (parcial, {current.count})
              </>
            )}
            {current && last && ' · '}
            {last && (
              <>
                Semana de {weekLabel(last.start)}: <b className="text-zinc-200 tabular-nums">{fmtNum(last.avg, 1)}%</b>
              </>
            )}
          </p>
          {shown.length ? <WeightTrend data={shown} unit="%" dayLabel="Medição" title="Percentual de gordura" /> : <p className="py-10 text-center text-sm text-muted">Nenhuma medição de gordura neste período.</p>}
        </>
      )}
    </Card>
  );
}

// ---------------------------------------------------------------- programmed weight change

const fmtKg = (v: number) => fmtNum(Math.abs(v), 2);

function diffWords(plan: WeightPlan, diff: number, unit = '') {
  if (Math.abs(diff) < 0.05) return { text: 'no plano', good: true };
  return { text: `${fmtKg(diff)}${unit && ` ${unit}`} ${diff < 0 ? 'abaixo' : 'acima'}`, good: planIsOnTrack(plan, diff) };
}

/** Small "média 0,30 abaixo" under a weigh-in: the week's average up to that day vs the plan (not that day's weight). */
function PlanBadge({ plan, diff }: { plan: WeightPlan; diff: number | undefined }) {
  if (diff == null) return null;
  const w = diffWords(plan, diff);
  return <span className={cx('block text-[11px] font-semibold tabular-nums', w.good ? 'text-accent' : 'text-orange-400')}>média {w.text}</span>;
}

function PlanLine({ plan, week, unit, label, detail, className }: { plan: WeightPlan; week: ReturnType<typeof weekPlanAt>; detail?: boolean; unit: string; label: string; className?: string }) {
  if (!week) return null;
  const w = diffWords(plan, week.diff, unit);
  return (
    <p className={cx('flex items-baseline gap-2 text-xs', className)}>
      <span className="flex-1 text-muted">
        {label}
        {detail && (
          <span className="block text-[11px] tabular-nums">
            média {fmtNum(week.avg, 2)} · plano {fmtNum(week.plan, 2)}
          </span>
        )}
      </span>
      <b className={cx('tabular-nums', w.good ? 'text-accent' : 'text-orange-400')}>
        {w.text}
      </b>
    </p>
  );
}

function PlanCard({ plan, creatine, unit, blocks, onEdit }: { plan?: WeightPlan; creatine?: CreatinePlan; unit: string; blocks: ReturnType<typeof weeklyWeightBlocks>; onEdit: () => void }) {
  if (!plan)
    return (
      <Card className="space-y-2">
        <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-zinc-300">
          <TrendingDown size={16} /> Perda de peso programada
        </h2>
        <p className="text-sm text-muted">Defina quanto quer perder por semana e a data de início. A média da semana mostra se você está abaixo ou acima do plano, e quanto.</p>
        <Button variant="primary" className="w-full" onClick={onEdit}>
          <TrendingDown size={18} /> Programar perda de peso
        </Button>
      </Card>
    );
  const today = isoDate(Date.now());
  const lastClosed = [...blocks].reverse().find((b) => b.closed && weekPlanAt(plan, b.entries, b.end, creatine));
  const current = blocks.find((b) => !b.closed);
  const lossWord = plan.weeklyChange <= 0 ? 'Perda' : 'Ganho';
  return (
    <Card className="space-y-2">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-zinc-300">
            <TrendingDown size={16} /> {lossWord} programad{plan.weeklyChange <= 0 ? 'a' : 'o'}: {fmtKg(plan.weeklyChange)} {unit}/semana
          </h2>
          <p className="text-xs text-muted">
            Desde {fmtDate(plan.start)}, partindo de {fmtNum(plan.startWeight, 1)} {unit}. Hoje o plano está em{' '}
            <b className="text-zinc-200 tabular-nums">
              {projectedWeight(plan, today, creatine) != null ? `${fmtNum(projectedWeight(plan, today, creatine)!, 2)} ${unit}` : `— (começa em ${fmtDate(plan.start)})`}
            </b>
            .
          </p>
        </div>
        <IconButton label="Editar plano" onClick={onEdit}>
          <Pencil size={18} />
        </IconButton>
      </div>
      {current && <PlanLine plan={plan} week={weekPlanAt(plan, current.entries, today, creatine)} detail unit={unit} label="Esta semana até agora" className="rounded-lg bg-bg px-3 py-2 text-sm" />}
      {lastClosed && <PlanLine plan={plan} week={weekPlanAt(plan, lastClosed.entries, lastClosed.end, creatine)} detail unit={unit} label={`Semana de ${weekLabel(lastClosed.start)}`} className="rounded-lg bg-bg px-3 py-2 text-sm" />}
      <p className="text-[11px] leading-snug text-zinc-500">
        {plan.weeklyChange <= 0 ? 'Abaixo do plano (verde) = perdendo mais rápido que o previsto; acima (laranja) = mais devagar.' : 'Acima do plano (verde) = ganhando mais rápido que o previsto; abaixo (laranja) = mais devagar.'}{' '}
        A comparação usa sempre a média da semana (domingo até aquele dia), não o peso de um dia só, com a média do plano nos mesmos dias.
        {creatine && ' O plano já soma a água esperada da creatina, então ela não conta como "acima".'}
      </p>
    </Card>
  );
}

// ---------------------------------------------------------------- creatine

const fmt1 = (v: number) => fmtNum(v, 1);

function CreatineCard({ creatine, plan, unit, onEdit }: { creatine?: CreatinePlan; plan?: WeightPlan; unit: string; onEdit: () => void }) {
  const today = isoDate(Date.now());
  if (!creatine)
    return (
      <Card className="flex items-center gap-3">
        <Pill size={20} className="shrink-0 text-muted" />
        <p className="min-w-0 flex-1 text-sm text-muted">Vai começar creatina? O app calcula quanto de água ela deve somar na balança e não deixa isso parecer gordura.</p>
        <Button size="sm" onClick={onEdit}>
          Comecei creatina
        </Button>
      </Card>
    );
  const full = addDaysIso(creatine.start, saturationDays(creatine) - 1);
  const now = creatineWater(creatine, today);
  const started = today >= creatine.start;
  return (
    <Card className="space-y-2">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-zinc-300">
            <Pill size={16} /> Creatina {started ? 'desde' : 'a partir de'}{' '}
            {new Date(parseIsoDate(creatine.start)).toLocaleDateString('pt-BR', { day: 'numeric', month: 'short' })}
          </h2>
          <p className="text-xs text-muted">{creatine.loading ? 'Com saturação (20 g/dia por ~1 semana)' : 'Dose diária (3–5 g), sem saturação'}</p>
        </div>
        <IconButton label="Editar creatina" onClick={onEdit}>
          <Pencil size={18} />
        </IconButton>
      </div>
      <div className="grid grid-cols-2 gap-2 text-center">
        <div className="rounded-xl bg-bg p-2">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">Água esperada</p>
          <p className="text-xl font-black tabular-nums">
            +{fmt1(creatine.expected)} {unit}
          </p>
          <p className="text-[11px] text-muted tabular-nums">
            faixa {fmt1(creatine.low)}–{fmt1(creatine.high)} · completa ~{fmtDate(full)}
          </p>
        </div>
        <div className="rounded-xl bg-bg p-2">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">Esperado hoje</p>
          <p className="text-xl font-black tabular-nums">
            +{fmt1(now)} {unit}
          </p>
          <p className="text-[11px] text-muted">{!started ? 'ainda não começou' : now >= creatine.expected ? 'músculo saturado' : 'subindo aos poucos'}</p>
        </div>
      </div>
      <p className="text-[11px] leading-snug text-zinc-500">
        É água dentro do músculo, não gordura, e não mexe no cofrinho. Calculado com {fmt1(creatine.weight)} {unit} e{' '}
        {creatine.bodyFat != null ? `${fmt1(creatine.bodyFat)}% de gordura (último registrado)` : `${ASSUMED_BODY_FAT}% de gordura (estimado: nenhum % registrado)`}: ~1,4% da massa magra (faixa 1–2%), em linha com a média
        de +0,86 kg dos estudos. {plan ? 'O plano de peso já desconta essa água.' : 'A linha "Creatina" no gráfico marca o início.'} Se parar de tomar, essa água sai em ~4–6 semanas.
      </p>
    </Card>
  );
}

function CreatineModal({
  open,
  onClose,
  creatine,
  unit,
  entries,
}: {
  open: boolean;
  onClose: () => void;
  creatine?: CreatinePlan;
  unit: string;
  entries: Array<{ date: string; weight: number; bodyFat?: number }>;
}) {
  const [start, setStart] = useState('');
  const [loading, setLoading] = useState(false);
  const [wasOpen, setWasOpen] = useState(false);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setStart(creatine?.start ?? addDaysIso(isoDate(Date.now()), 1));
      setLoading(creatine?.loading ?? false);
    }
  }
  const latest = entries[entries.length - 1];
  const lastFat = [...entries].reverse().find((e) => e.bodyFat != null)?.bodyFat;
  const weight = creatine?.weight ?? latest?.weight;
  const bodyFat = creatine ? creatine.bodyFat : lastFat;
  const est = weight ? creatineEstimate(weight, bodyFat) : undefined;

  const save = async () => {
    if (!est || !weight || !start) return;
    await updateSettings({ creatine: { start, loading, expected: est.expected, low: est.low, high: est.high, weight, bodyFat } });
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Creatina"
      footer={
        <>
          {creatine && (
            <Button
              variant="danger"
              onClick={async () => {
                if (!confirm('Remover a creatina do app? O gráfico e o plano deixam de contar a água dela.')) return;
                await updateSettings({ creatine: undefined });
                onClose();
              }}
            >
              <Trash2 size={18} /> Remover
            </Button>
          )}
          <Button variant="primary" className="flex-1" disabled={!est || !start} onClick={save}>
            <Check size={18} /> Salvar
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <Field label="Primeiro dia tomando">
          <Input type="date" value={start} onChange={(e) => e.target.value && setStart(e.target.value)} />
        </Field>
        <Field group label="Como vai tomar">
          <div className="flex flex-wrap gap-1.5">
            <Chip active={!loading} onClick={() => setLoading(false)}>
              3–5 g/dia
            </Chip>
            <Chip active={loading} onClick={() => setLoading(true)}>
              Saturação (20 g/dia, 1 semana)
            </Chip>
          </div>
        </Field>
        {est ? (
          <div className="rounded-xl bg-bg p-3 text-sm">
            <p>
              Ganho esperado de água: <b className="tabular-nums">+{fmt1(est.expected)} {unit}</b>{' '}
              <span className="text-muted tabular-nums">
                (faixa {fmt1(est.low)}–{fmt1(est.high)})
              </span>
              , chegando ao total em ~{loading ? '1 semana' : '4 semanas'}.
            </p>
            <p className="mt-1 text-xs text-muted">
              Massa magra ≈ {fmt1(est.ffm)} {unit} ({fmt1(weight!)} {unit} com{' '}
              {bodyFat != null ? `${fmt1(bodyFat)}% de gordura, o último registrado` : `${ASSUMED_BODY_FAT}% de gordura estimado: registre um % na pesagem para ficar mais preciso`}). O valor fica fixo
              a partir daqui.
            </p>
          </div>
        ) : (
          <p className="text-sm text-muted">Registre pelo menos uma pesagem para calcular o ganho esperado.</p>
        )}
      </div>
    </Modal>
  );
}

function PlanModal({
  open,
  onClose,
  plan,
  unit,
  entries,
  blocks,
}: {
  open: boolean;
  onClose: () => void;
  plan?: WeightPlan;
  unit: string;
  entries: Array<{ date: string; weight: number }>;
  blocks: ReturnType<typeof weeklyWeightBlocks>;
}) {
  const [start, setStart] = useState('');
  const [startW, setStartW] = useState<string | undefined>(undefined);
  const [rate, setRate] = useState('');
  const [mode, setMode] = useState<'loss' | 'gain'>('loss');
  const [wasOpen, setWasOpen] = useState(false);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setStart(plan?.start ?? isoDate(Date.now()));
      setStartW(plan ? toField(plan.startWeight, 1) : undefined);
      setRate(plan ? toField(Math.abs(plan.weeklyChange), 2) : '');
      setMode(plan && plan.weeklyChange > 0 ? 'gain' : 'loss');
    }
  }
  // Suggested start weight: that week's average, else the nearest weigh-in on/before the start.
  const block = blocks.find((b) => b.entries.some((e) => e.date === start)) ?? blocks.find((b) => start >= b.start && start <= b.entries[b.entries.length - 1].date);
  const before = [...entries].reverse().find((e) => e.date <= start) ?? entries[0];
  const suggested = block ? Math.round(block.avg * 10) / 10 : before?.weight;
  const sw = parseNum(startW ?? '') ?? suggested;
  const r = parseNum(rate);
  const ok = !!start && sw != null && sw > 0 && r != null && r > 0 && r < 5;

  const save = async () => {
    if (!ok) return;
    await updateSettings({ weightPlan: { start, startWeight: Math.round(sw! * 100) / 100, weeklyChange: mode === 'loss' ? -r! : r! } });
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Perda de peso programada"
      footer={
        <>
          {plan && (
            <Button
              variant="danger"
              onClick={async () => {
                if (!confirm('Desligar o plano? As pesagens não mudam.')) return;
                await updateSettings({ weightPlan: undefined });
                onClose();
              }}
            >
              <Trash2 size={18} /> Desligar
            </Button>
          )}
          <Button variant="primary" className="flex-1" disabled={!ok} onClick={save}>
            <Check size={18} /> Salvar
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <Field group label="Objetivo">
          <div className="flex gap-1.5">
            <Chip active={mode === 'loss'} onClick={() => setMode('loss')}>
              Perder peso
            </Chip>
            <Chip active={mode === 'gain'} onClick={() => setMode('gain')}>
              Ganhar peso
            </Chip>
          </div>
        </Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label={`${mode === 'loss' ? 'Perda' : 'Ganho'} por semana (${unit})`}>
            <DecimalInput value={rate} onText={setRate} placeholder="0,5" />
          </Field>
          <Field label="Data de início">
            <Input type="date" value={start} onChange={(e) => e.target.value && setStart(e.target.value)} />
          </Field>
        </div>
        <Field label={`Peso no início (${unit})`}>
          <DecimalInput value={startW ?? (suggested != null ? toField(suggested, 1) : '')} onText={setStartW} />
        </Field>
        <p className="text-xs text-muted">
          {block ? 'Sugestão: a média da semana da data de início.' : before ? `Sugestão: a pesagem de ${fmtDate(before.date)}.` : 'Digite o peso de partida.'} O plano é uma linha reta a partir desse peso.
          {ok && (
            <>
              {' '}
              Em 4 semanas: <b className="text-zinc-200 tabular-nums">{fmtNum(sw! + (mode === 'loss' ? -r! : r!) * 4, 1)} {unit}</b>; em 12 semanas:{' '}
              <b className="text-zinc-200 tabular-nums">{fmtNum(sw! + (mode === 'loss' ? -r! : r!) * 12, 1)} {unit}</b>.
            </>
          )}
        </p>
      </div>
    </Modal>
  );
}

function Tile({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="rounded-2xl border border-line/60 bg-surface p-3">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">{label}</p>
      <p className="text-2xl font-black tabular-nums">{value}</p>
      <p className="text-xs leading-tight text-muted">{sub}</p>
    </div>
  );
}

// ---------------------------------------------------------------- photos

function PhotosTab() {
  const photos = useLiveQuery(() => db.photos.orderBy('date').reverse().toArray(), []);
  const weights = useLiveQuery(() => db.bodyweights.toArray(), []);
  const unit = useSettings().unit;
  const fileRef = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<File | null>(null);
  const [pose, setPose] = useState<PhotoPose | 'all'>('all');
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [comparing, setComparing] = useState(false);
  const [viewing, setViewing] = useState<ProgressPhoto | null>(null);

  const shown = (photos ?? []).filter((p) => pose === 'all' || p.pose === pose);
  const byDate = new Map<string, ProgressPhoto[]>();
  for (const p of shown) byDate.set(p.date, [...(byDate.get(p.date) ?? []), p]);

  /** Bodyweight on (or nearest within 3 days of) a date. */
  const weightOn = (date: string) => {
    const t = parseIsoDate(date);
    const near = (weights ?? [])
      .map((w) => ({ w, d: Math.abs(parseIsoDate(w.date) - t) }))
      .filter((x) => x.d <= 3 * DAY)
      .sort((a, b) => a.d - b.d)[0];
    return near ? `${fmtNum(near.w.weight, 1)} ${unit}` : undefined;
  };

  const toggle = (id: string) =>
    setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : s.length >= 4 ? s : [...s, id]));
  const compareSet = selected.map((id) => photos?.find((p) => p.id === id)).filter((p): p is ProgressPhoto => !!p).sort((a, b) => a.date.localeCompare(b.date));

  return (
    <>
      <div className="flex gap-2">
        <Button variant="primary" className="flex-1" onClick={() => fileRef.current?.click()}>
          <ImagePlus size={18} /> Adicionar foto
        </Button>
        <Button
          className={cx(selecting && 'ring-2 ring-accent')}
          disabled={(photos?.length ?? 0) < 2}
          onClick={() => {
            setSelecting((v) => !v);
            setSelected([]);
          }}
        >
          <Columns2 size={18} /> {selecting ? 'Cancelar' : 'Comparar'}
        </Button>
      </div>
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.[0]) setPending(e.target.files[0]);
          e.target.value = '';
        }}
      />
      <p className="text-xs text-zinc-500">As fotos ficam só neste celular (reduzidas para economizar espaço). Mesmo lugar, luz e horário deixam a comparação justa.</p>

      {selecting && (
        <div className="sticky top-28 z-10 flex items-center gap-2 rounded-xl border border-accent/50 bg-surface p-2 text-sm">
          <span className="flex-1 px-1">Escolha 2–4 fotos ({selected.length}/4)</span>
          <Button size="sm" variant="primary" disabled={selected.length < 2} onClick={() => setComparing(true)}>
            Comparar
          </Button>
        </div>
      )}

      <div className="flex gap-1.5">
        <Chip active={pose === 'all'} onClick={() => setPose('all')}>
          Todas
        </Chip>
        {POSES.map((p) => (
          <Chip key={p} active={pose === p} onClick={() => setPose(p)}>
            {POSE_LABEL[p]}
          </Chip>
        ))}
      </div>

      {photos && !photos.length && (
        <EmptyState icon={<Camera size={48} />} title="Nenhuma foto ainda" body="Tire fotos de frente, lado e costas a cada poucas semanas para ver mudanças que a balança não mostra." />
      )}

      {[...byDate.entries()].map(([date, ps]) => (
        <section key={date} className="space-y-1.5">
          <h3 className="px-1 text-xs font-semibold text-muted">
            {fmtDate(date)}
            {weightOn(date) && ` · ${weightOn(date)}`}
          </h3>
          <div className="grid grid-cols-3 gap-1.5">
            {ps.map((p) => (
              <Thumb
                key={p.id}
                photo={p}
                selected={selected.indexOf(p.id)}
                onClick={() => (selecting ? toggle(p.id) : setViewing(p))}
              />
            ))}
          </div>
        </section>
      ))}

      <AddPhotoModal file={pending} onClose={() => setPending(null)} />

      <Modal open={!!viewing} onClose={() => setViewing(null)} title={viewing ? `${POSE_LABEL[viewing.pose]} · ${fmtDate(viewing.date)}` : ''}>
        {viewing && (
          <div className="space-y-3">
            <FullPhoto photo={viewing} />
            {viewing.note && <p className="text-sm text-zinc-300">{viewing.note}</p>}
            <Button
              variant="danger"
              className="w-full"
              onClick={async () => {
                if (!confirm('Excluir esta foto?')) return;
                await db.photos.delete(viewing.id);
                setViewing(null);
              }}
            >
              <Trash2 size={18} /> Excluir foto
            </Button>
          </div>
        )}
      </Modal>

      {comparing && (
        <div className="fixed inset-0 z-50 flex flex-col bg-black" role="dialog" aria-modal="true" aria-label="Comparar fotos">
          <div className="pt-safe flex items-center gap-2 px-3 py-2">
            <p className="flex-1 font-bold">Comparar</p>
            <IconButton label="Fechar" onClick={() => setComparing(false)}>
              <X size={22} />
            </IconButton>
          </div>
          <div className={cx('grid min-h-0 flex-1 gap-1 p-1', compareSet.length === 2 ? 'grid-cols-2' : compareSet.length === 3 ? 'grid-cols-3' : 'grid-cols-2 grid-rows-2')}>
            {compareSet.map((p, i) => {
              const days = Math.round((parseIsoDate(p.date) - parseIsoDate(compareSet[0].date)) / DAY);
              return (
                <figure key={p.id} className="relative min-h-0 overflow-hidden rounded-lg bg-zinc-900">
                  <FullPhoto photo={p} fill />
                  <figcaption className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 to-transparent p-2 text-xs">
                    <p className="font-bold">{fmtDate(p.date)}</p>
                    <p className="text-zinc-300">
                      {i === 0 ? 'Início' : `+${days} dias`}
                      {weightOn(p.date) && ` · ${weightOn(p.date)}`}
                    </p>
                  </figcaption>
                </figure>
              );
            })}
          </div>
          <div className="pb-safe" />
        </div>
      )}
    </>
  );
}

function Thumb({ photo, selected, onClick }: { photo: ProgressPhoto; selected: number; onClick: () => void }) {
  const url = useObjectUrl(photo.thumb ?? photo.blob);
  return (
    <button type="button" onClick={onClick} className={cx('relative aspect-[3/4] overflow-hidden rounded-lg bg-surface', selected >= 0 && 'ring-3 ring-accent')}>
      {url && <img src={url} alt={`Foto ${POSE_LABEL[photo.pose]} ${photo.date}`} className="h-full w-full object-cover" loading="lazy" />}
      <span className="absolute left-1 top-1 rounded bg-black/60 px-1.5 text-[10px] font-semibold uppercase">{POSE_LABEL[photo.pose]}</span>
      {selected >= 0 && (
        <span className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-full bg-accent text-xs font-black text-accent-ink">{selected + 1}</span>
      )}
    </button>
  );
}

function FullPhoto({ photo, fill }: { photo: ProgressPhoto; fill?: boolean }) {
  const url = useObjectUrl(photo.blob);
  return url ? (
    <img src={url} alt={`Foto ${POSE_LABEL[photo.pose]} ${photo.date}`} className={fill ? 'h-full w-full object-contain' : 'max-h-[65dvh] w-full rounded-lg object-contain'} />
  ) : null;
}

function AddPhotoModal({ file, onClose }: { file: File | null; onClose: () => void }) {
  const [date, setDate] = useState(isoDate(Date.now()));
  const [pose, setPose] = useState<PhotoPose>('front');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const preview = useObjectUrl(file ?? undefined);

  const save = async () => {
    if (!file) return;
    setBusy(true);
    setError('');
    try {
      const [blob, thumb] = await Promise.all([resizeImage(file, 1600, 0.85), resizeImage(file, 400, 0.75)]);
      await db.photos.add({ id: uid(), date, pose, blob, thumb, note: note.trim() || undefined, createdAt: Date.now() });
      setNote('');
      onClose();
    } catch (e) {
      setError(`Não consegui ler essa imagem (${(e as Error).message}). Tente um JPEG ou PNG.`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={!!file}
      onClose={onClose}
      title="Adicionar foto de progresso"
      footer={
        <Button variant="primary" className="flex-1" disabled={busy} onClick={save}>
          {busy ? <Loader2 size={18} className="animate-spin" /> : <Check size={18} />} Salvar
        </Button>
      }
    >
      <div className="space-y-3">
        {preview && <img src={preview} alt="Prévia" className="mx-auto max-h-64 rounded-lg object-contain" />}
        <div className="grid grid-cols-2 gap-2">
          <Field label="Data">
            <Input type="date" value={date} max={isoDate(Date.now())} onChange={(e) => e.target.value && setDate(e.target.value)} />
          </Field>
          <Field label="Pose">
            <Select value={pose} onChange={(e) => setPose(e.target.value as PhotoPose)}>
              {POSES.map((p) => (
                <option key={p} value={p}>
                  {POSE_LABEL[p]}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <Field label="Observação (opcional)">
          <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ex.: fim do cutting, manhã, em jejum" />
        </Field>
        {error && <p className="text-sm text-danger">{error}</p>}
      </div>
    </Modal>
  );
}
