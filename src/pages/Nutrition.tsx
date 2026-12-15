import { useLiveQuery } from 'dexie-react-hooks';
import { ChevronLeft, ChevronRight, Dumbbell, Lock, Minus, PiggyBank, Pencil, Plus, RotateCcw, Search, Settings2, Star, Target, Trash2, Utensils } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { SettingsButton } from '../components/BottomNav';
import { WeeksTab } from '../components/nutrition/Weeks';
import { MacroBreakdown, Swatch } from '../components/nutrition/MacroBreakdown';
import { BurnModal, EntryModal, FoodModal, FoodPicker, MacroLine, filterFoods, sortFoods } from '../components/nutrition/forms';
import { addDays, dayRange, fmtDay, relativeDay } from '../components/nutrition/dates';
import { toast } from '../components/Toast';
import { Button, Card, Chip, DecimalInput, Field, IconButton, Input, Modal, PageHeader, Section, Segmented, Toggle, cx } from '../components/ui';
import { db } from '../db/db';
import { useSettings } from '../db/hooks';
import { refreezeDay, updateNutrition, useDay, useEnergyDays, useNutrition, useRecentAverage } from '../db/nutritionStore';
import { sundayOf } from '../lib/weeks';
import type { BurnEntry, Food, FoodEntry, NutritionSettings } from '../db/types';
import { uid } from '../lib/id';
import {
  ACTIVITY_LEVELS,
  DEFAULT_TEF,
  KCAL_PER_G,
  KCAL_PER_KG,
  LB_PER_KG,
  MACRO_KEYS,
  MACRO_LABEL,
  MACRO_SHORT,
  activityKcal,
  activityLabel,
  balanceWord,
  bankTotal,
  fmtBalance,
  entryKcal,
  goalBalance,
  goalIntake,
  macroKcal,
  weeklyKg,
  type DaySummary,
  mifflinStJeor,
  type MacroKey,
} from '../lib/nutrition';
import { fmtNum, fmtSigned, parseNum, toField } from '../lib/num';
import { isoDate } from '../lib/stats';

type Tab = 'hoje' | 'semanas' | 'alimentos' | 'gasto';
const TITLES: Record<Tab, string> = { hoje: 'Nutrição', semanas: 'Semanas', alimentos: 'Meus alimentos', gasto: 'Gasto energético' };

export default function NutritionPage() {
  const { aba } = useParams();
  const navigate = useNavigate();
  const tab: Tab = aba === 'semanas' || aba === 'alimentos' || aba === 'gasto' ? aba : 'hoje';
  const [params, setParams] = useSearchParams();
  const date = params.get('data') ?? isoDate(Date.now());
  const setDate = (d: string) => {
    const next = new URLSearchParams(params);
    if (d === isoDate(Date.now())) next.delete('data');
    else next.set('data', d);
    setParams(next, { replace: true });
  };
  const goGasto = () => navigate('/nutrition/gasto');

  return (
    <>
      <PageHeader
        title={TITLES[tab]}
        left={
          tab === 'gasto' ? (
            <IconButton label="Voltar" className="-ml-2" onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/nutrition'))}>
              <ChevronLeft size={22} />
            </IconButton>
          ) : undefined
        }
        right={tab === 'gasto' ? undefined : <SettingsButton />}
      />
      <main className="mx-auto max-w-2xl space-y-4 px-4 py-4">
        {tab === 'hoje' && <DayTab date={date} setDate={setDate} goGasto={goGasto} />}
        {tab === 'semanas' && <WeeksTab />}
        {tab === 'alimentos' && <FoodsTab date={date} />}
        {tab === 'gasto' && <EnergyTab />}
      </main>
    </>
  );
}

// ---------------------------------------------------------------- day

function DateNav({ date, setDate }: { date: string; setDate: (d: string) => void }) {
  const rel = relativeDay(date);
  const today = isoDate(Date.now());
  return (
    <div className="flex items-center gap-2">
      <IconButton label="Dia anterior" className="h-11 w-11 border border-line/60 bg-surface" onClick={() => setDate(addDays(date, -1))}>
        <ChevronLeft size={20} />
      </IconButton>
      <label className="relative flex h-11 min-w-0 flex-1 cursor-pointer items-center justify-center rounded-xl border border-line/60 bg-surface px-3 font-semibold">
        <span className="truncate">
          {rel ? `${rel} · ` : ''}
          {fmtDay(date)}
        </span>
        <input type="date" aria-label="Escolher data" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} className="absolute inset-0 cursor-pointer opacity-0" />
      </label>
      <IconButton label="Próximo dia" className="h-11 w-11 border border-line/60 bg-surface" onClick={() => setDate(addDays(date, 1))}>
        <ChevronRight size={20} />
      </IconButton>
      {date !== today && (
        <Button size="sm" className="h-11" onClick={() => setDate(today)}>
          Hoje
        </Button>
      )}
    </div>
  );
}

function Line({ label, sub, value, strong, sign = '+' }: { label: string; sub?: string; value: number; strong?: boolean; sign?: string }) {
  return (
    <div className={cx('flex items-baseline justify-between gap-3 py-1.5', strong && 'mt-1 border-t border-line/60 pt-2 font-bold')}>
      <div className="min-w-0">
        <div className="text-sm">{label}</div>
        {sub && <div className="text-xs text-zinc-500">{sub}</div>}
      </div>
      <div className="shrink-0 whitespace-nowrap text-right tabular-nums">
        {sign && <span className="text-zinc-500">{sign} </span>}
        {fmtNum(value)} <span className="text-xs text-muted">kcal</span>
      </div>
    </div>
  );
}

function DayTab({ date, setDate, goGasto }: { date: string; setDate: (d: string) => void; goGasto: () => void }) {
  const { n, current, closure, entries, burns, summary: s } = useDay(date);
  const [from, to] = dayRange(date);
  const workouts = useLiveQuery(() => db.workouts.where('startedAt').between(from, to, true, false).filter((w) => w.status === 'completed').toArray(), [from, to]);
  const [entryMode, setEntryMode] = useState<null | { kind: 'pick' } | { kind: 'new'; food?: Food } | { kind: 'edit'; entry: FoodEntry }>(null);
  const [burnMode, setBurnMode] = useState<null | { burn?: BurnEntry; preset?: Partial<BurnEntry> }>(null);
  const [quick, setQuick] = useState('');
  const deficit = s.balance < 0;
  const unloggedWorkouts = (workouts ?? []).filter((w) => !(burns ?? []).some((b) => b.workoutId === w.id));

  const addQuick = async () => {
    const k = parseNum(quick);
    if (k == null || k <= 0) return;
    await db.burns.add({ id: uid(), date, name: 'Exercício', kcal: Math.round(k), createdAt: Date.now() });
    setQuick('');
  };

  return (
    <>
      <DateNav date={date} setDate={setDate} />

      {closure && (
        <div className="flex items-start gap-3 rounded-2xl border border-line/60 bg-surface p-3 text-xs text-muted">
          <Lock size={16} className="mt-0.5 shrink-0 text-zinc-400" />
          <p className="flex-1">
            <b className="text-zinc-200">Dia fechado</b> com TMB de {fmtNum(closure.settings.bmr)} kcal
            {closure.settings.goal.enabled ? ` e meta de ${closure.settings.goal.mode === 'deficit' ? 'déficit' : 'superávit'} de ${fmtNum(closure.settings.goal.kcal)} kcal` : ''}. Mudar o TMB não
            altera este dia; corrigir refeições, sim.
            {(closure.settings.bmr !== current.bmr || JSON.stringify(closure.settings.goal) !== JSON.stringify(current.goal)) && (
              <button
                type="button"
                className="ml-1 font-semibold text-accent underline"
                onClick={async () => {
                  if (confirm(`Recalcular este dia com os ajustes atuais (TMB ${fmtNum(current.bmr)} kcal)? Isso muda o cofrinho.`)) await refreezeDay(date);
                }}
              >
                Recalcular com os ajustes atuais
              </button>
            )}
          </p>
        </div>
      )}

      {!current.bmrConfigured && (
        <div className="flex items-center gap-3 rounded-2xl border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-amber-100">
          <p className="flex-1">
            Seu <b>TMB</b> ainda está no valor inicial ({fmtNum(current.bmr)} kcal). Ajuste-o para o balanço ficar certo.
          </p>
          <Button size="sm" onClick={goGasto}>
            Ajustar
          </Button>
        </div>
      )}

      <div className="grid grid-cols-3 gap-2 text-center">
        <Stat label="Consumido" value={fmtNum(s.intake.kcal)} sub="kcal" />
        <Stat label="Gasto total" value={fmtNum(s.expenditure)} sub="kcal" />
        <Stat label="Balanço" value={fmtBalance(s.balance)} sub={balanceWord(s.balance)} accent={deficit} />
      </div>

      <GoalCard n={n} s={s} date={date} closed={!!closure} />

      <Card className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold uppercase tracking-wide text-zinc-300">Calorias consumidas</h2>
          <span className="text-xl font-black tabular-nums">
            {fmtNum(s.intake.kcal)} <span className="text-sm font-normal text-muted">kcal</span>
          </span>
        </div>
        <MacroBreakdown intake={s.intake} />
      </Card>

      <Card>
        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-sm font-bold uppercase tracking-wide text-zinc-300">Gasto energético estimado</h2>
          <Button size="sm" variant="ghost" onClick={goGasto}>
            <Settings2 size={16} /> Ajustar
          </Button>
        </div>
        <Line label="TMB (Ajuste Manual)" value={s.bmr} sign="" />
        <Line label="+ Atividade / Estilo de Vida" sub={activityLabel(n.activity)} value={s.activity} />
        <Line
          label="+ TEF Dinâmico"
          sub={
            n.tef.enabled
              ? MACRO_KEYS.filter((k) => s.tef.byMacro[k] > 0)
                  .map((k) => `${MACRO_SHORT[k]} ${fmtNum(s.tef.byMacro[k])}`)
                  .join(' · ') || 'nada consumido no dia'
              : 'desativado'
          }
          value={s.tef.total}
        />
        <Line label="+ Exercícios" sub={`${burns?.length ?? 0} registro(s)`} value={s.exercise} />
        <Line label="= Gasto total estimado" value={s.expenditure} strong sign="" />
        <div className={cx('mt-3 rounded-xl p-3', deficit ? 'bg-accent/10' : 'bg-orange-500/10')}>
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-sm font-semibold">Balanço do dia</span>
            <span className="text-lg font-black tabular-nums">{fmtBalance(s.balance)} kcal</span>
          </div>
          <p className="text-xs text-muted">
            Consumido {fmtNum(s.intake.kcal)} − Gasto {fmtNum(s.expenditure)} ={' '}
            <b className="text-zinc-200">
              {Math.round(s.balance) === 0 ? 'equilíbrio' : `${balanceWord(s.balance)} de ${fmtNum(Math.abs(Math.round(s.balance)))} kcal`}
            </b>
          </p>
        </div>
      </Card>

      <Card className="space-y-2">
        <div className="flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-zinc-300">
            <Utensils size={16} /> Diário alimentar
          </h2>
          <Button size="sm" variant="primary" onClick={() => setEntryMode({ kind: 'pick' })}>
            <Plus size={16} /> Alimento
          </Button>
        </div>
        {entries && !entries.length ? (
          <p className="rounded-xl bg-bg px-3 py-4 text-center text-sm text-muted">Nada lançado neste dia.</p>
        ) : (
          <ul className="divide-y divide-line/50">
            {(entries ?? []).map((e) => (
              <li key={e.id} className="flex items-center gap-1">
                <button type="button" onClick={() => setEntryMode({ kind: 'edit', entry: e })} className="flex min-w-0 flex-1 items-center gap-3 py-2.5 text-left">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{e.name}</span>
                    <span className="block truncate text-xs text-muted">
                      {e.perServing && e.portion ? `${fmtNum(e.quantity, 2)} × ${e.portion} · ` : ''}
                      <MacroLine m={e} />
                    </span>
                  </span>
                  <span className="whitespace-nowrap text-right font-bold tabular-nums">
                    {fmtNum(entryKcal(e))} <span className="text-xs font-normal text-muted">kcal</span>
                    {e.kcalOverride != null && <span className="block text-[10px] font-normal text-zinc-500">ajustado</span>}
                  </span>
                </button>
                <IconButton label={`Excluir ${e.name}`} onClick={() => deleteFoodEntry(e)}>
                  <Trash2 size={18} />
                </IconButton>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-zinc-300">
            <Dumbbell size={16} /> Exercícios
          </h2>
          <Button size="sm" onClick={() => setBurnMode({})}>
            <Plus size={16} /> Detalhado
          </Button>
        </div>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            addQuick();
          }}
        >
          <DecimalInput value={quick} onText={setQuick} suffix="kcal" placeholder="Lançar kcal rápidas" className="flex-1" aria-label="Calorias de exercício (rápido)" />
          <Button type="submit" variant="primary" disabled={!((parseNum(quick) ?? 0) > 0)}>
            Adicionar
          </Button>
        </form>
        {unloggedWorkouts.map((w) => {
          const min = w.endedAt ? Math.max(1, Math.round((w.endedAt - w.startedAt) / 60000)) : undefined;
          return (
            <div key={w.id} className="flex items-center gap-3 rounded-xl border border-dashed border-line p-3 text-sm">
              <Dumbbell size={18} className="shrink-0 text-accent" />
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">{w.name}</p>
                <p className="text-xs text-muted">Treino registrado{min ? ` · ${min} min` : ''}. Quantas kcal você gastou?</p>
              </div>
              <Button size="sm" onClick={() => setBurnMode({ preset: { name: w.name, durationMin: min, workoutId: w.id } })}>
                Lançar
              </Button>
            </div>
          );
        })}
        {burns && !burns.length && !unloggedWorkouts.length ? (
          <p className="rounded-xl bg-bg px-3 py-4 text-center text-sm text-muted">Nenhum exercício neste dia.</p>
        ) : (
          <ul className="divide-y divide-line/50">
            {(burns ?? []).map((b) => (
              <li key={b.id} className="flex items-center gap-1">
                <button type="button" onClick={() => setBurnMode({ burn: b })} className="flex min-w-0 flex-1 items-center gap-3 py-2.5 text-left">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{b.name}</span>
                    {b.durationMin != null && <span className="block text-xs text-muted">{fmtNum(b.durationMin)} min</span>}
                  </span>
                  <span className="whitespace-nowrap font-bold tabular-nums">
                    {fmtNum(b.kcal)} <span className="text-xs font-normal text-muted">kcal</span>
                  </span>
                </button>
                <IconButton label={`Excluir ${b.name}`} onClick={() => deleteBurn(b)}>
                  <Trash2 size={18} />
                </IconButton>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {entryMode?.kind === 'pick' && <FoodPicker onClose={() => setEntryMode(null)} onManual={() => setEntryMode({ kind: 'new' })} onPick={(food) => setEntryMode({ kind: 'new', food })} />}
      {entryMode?.kind === 'new' && <EntryModal date={date} food={entryMode.food} onClose={() => setEntryMode(null)} />}
      {entryMode?.kind === 'edit' && <EntryModal date={date} entry={entryMode.entry} onClose={() => setEntryMode(null)} />}
      {burnMode && <BurnModal date={date} burn={burnMode.burn} preset={burnMode.preset} onClose={() => setBurnMode(null)} />}
    </>
  );
}

function Stat({ label, value, sub, accent }: { label: string; value: string; sub: string; accent?: boolean }) {
  return (
    <div className={cx('rounded-2xl border p-3', accent ? 'border-accent/40 bg-accent/10' : 'border-line/60 bg-surface')}>
      <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">{label}</p>
      <p className="text-xl font-black tabular-nums sm:text-2xl">{value}</p>
      <p className={cx('truncate text-xs', accent ? 'font-semibold text-accent' : 'text-muted')}>{sub}</p>
    </div>
  );
}

// ---------------------------------------------------------------- saved foods

function FoodsTab({ date }: { date: string }) {
  const foods = useLiveQuery(() => db.foods.toArray(), []);
  const [q, setQ] = useState('');
  const [onlyFav, setOnlyFav] = useState(false);
  const [editing, setEditing] = useState<null | { food?: Food }>(null);
  const [launching, setLaunching] = useState<Food | null>(null);
  const list = useMemo(() => filterFoods(sortFoods((foods ?? []).filter((f) => !onlyFav || f.favorite)), q), [foods, q, onlyFav]);

  return (
    <>
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500" />
          <Input className="pl-9" placeholder="Buscar por nome ou porção" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Buscar alimento" />
        </div>
        <Button variant="primary" onClick={() => setEditing({})}>
          <Plus size={18} /> Novo
        </Button>
      </div>
      <div className="flex items-center gap-2">
        <Chip active={!onlyFav} onClick={() => setOnlyFav(false)}>
          Todos
        </Chip>
        <Chip active={onlyFav} onClick={() => setOnlyFav(true)}>
          ★ Favoritos
        </Chip>
        <span className="ml-auto truncate text-xs text-zinc-500">“Lançar” vai para {fmtDay(date)}</span>
      </div>
      {foods && !foods.length ? (
        <p className="rounded-2xl border border-line/60 bg-surface px-4 py-8 text-center text-sm text-muted">
          Crie os alimentos e bebidas que você consome com frequência para lançar em dois toques.
        </p>
      ) : !list.length ? (
        <p className="py-8 text-center text-sm text-muted">Nenhum alimento encontrado.</p>
      ) : (
        <ul className="divide-y divide-line/50 overflow-hidden rounded-2xl border border-line/60 bg-surface">
          {list.map((f) => (
            <li key={f.id} className="flex items-center gap-1 py-2 pl-1 pr-2">
              <IconButton label={f.favorite ? 'Remover dos favoritos' : 'Favoritar'} onClick={() => db.foods.update(f.id, { favorite: f.favorite ? 0 : 1 })}>
                <Star size={18} className={f.favorite ? 'fill-amber-400 text-amber-400' : 'text-zinc-600'} />
              </IconButton>
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">{f.name}</p>
                <p className="truncate text-xs text-muted">
                  {f.portion} · <b className="tabular-nums text-zinc-200">{fmtNum(macroKcal(f))} kcal</b>
                </p>
                <MacroLine m={f} />
              </div>
              <Button size="sm" variant="primary" onClick={() => setLaunching(f)}>
                Lançar
              </Button>
              <IconButton label="Editar" onClick={() => setEditing({ food: f })}>
                <Pencil size={16} />
              </IconButton>
              <IconButton
                label="Excluir"
                className="text-danger"
                onClick={async () => {
                  if (!confirm(`Excluir “${f.name}” de Meus alimentos?\n(Os lançamentos já feitos no diário continuam.)`)) return;
                  await db.foods.delete(f.id);
                  toast(`“${f.name}” excluído`);
                }}
              >
                <Trash2 size={16} />
              </IconButton>
            </li>
          ))}
        </ul>
      )}
      {editing && <FoodModal food={editing.food} onClose={() => setEditing(null)} />}
      {launching && <EntryModal date={date} food={launching} onClose={() => setLaunching(null)} onSaved={(m) => toast(m)} />}
    </>
  );
}

// ---------------------------------------------------------------- energy settings

/** Text state for a stored number: commits each valid keystroke, re-syncs when the stored value changes elsewhere. */
function useNumText(value: number, commit: (n: number) => void, digits: number, valid: (n: number) => boolean) {
  const [text, setText] = useState(toField(value, digits));
  const last = useRef(value);
  useEffect(() => {
    if (value !== last.current) {
      last.current = value;
      setText(toField(value, digits));
    }
  }, [value, digits]);
  const onText = (t: string) => {
    setText(t);
    const n = parseNum(t);
    if (n != null && valid(n)) {
      last.current = n;
      commit(n);
    }
  };
  return [text, onText] as const;
}

const patch = (p: Partial<NutritionSettings>) => updateNutrition((n) => ({ ...n, ...p }));

function EnergyTab() {
  return (
    <>
      <BmrSection />
      <ActivitySection />
      <TefSection />
    </>
  );
}

function BmrSection() {
  const n = useNutrition();
  const { unit } = useSettings();
  const setBmr = (v: number) => patch({ bmr: Math.max(0, Math.min(10000, Math.round(v))), bmrConfigured: true });
  const [text, onText] = useNumText(n.bmr, setBmr, 0, (v) => v >= 0 && v <= 10000);
  const setProfile = (p: Partial<NutritionSettings['profile']>) => updateNutrition((x) => ({ ...x, profile: { ...x.profile, ...p } }));
  const [age, onAge] = useNumText(n.profile.age, (v) => setProfile({ age: v }), 0, (v) => v > 0 && v < 120);
  const [height, onHeight] = useNumText(n.profile.heightCm, (v) => setProfile({ heightCm: v }), 1, (v) => v > 0 && v < 260);
  const [weight, onWeight] = useNumText(n.profile.weightKg, (v) => setProfile({ weightKg: v }), 1, (v) => v > 0 && v < 400);
  const latest = useLiveQuery(async () => (await db.bodyweights.orderBy('date').last()) ?? null, []);
  const latestKg = latest ? Math.round((unit === 'lb' ? latest.weight / LB_PER_KG : latest.weight) * 10) / 10 : null;
  const suggestion = mifflinStJeor(n.profile);
  const [open, setOpen] = useState(false);

  return (
    <Section title="TMB – Taxa Metabólica Basal (ajuste manual)">
      <p className="text-sm text-muted">
        É a base de todo o cálculo de gasto. O app <b className="text-zinc-200">nunca muda esse valor sozinho</b>.
      </p>
      <div className="flex flex-col items-center gap-3 rounded-2xl bg-bg p-4">
        <label htmlFor="bmr" className="text-xs font-semibold uppercase tracking-wide text-muted">
          kcal por dia
        </label>
        <input
          id="bmr"
          type="text"
          inputMode="numeric"
          value={text}
          onChange={(e) => onText(e.target.value.replace(/[^\d]/g, ''))}
          onFocus={(e) => e.target.select()}
          onBlur={() => onText(String(n.bmr))}
          className="h-16 w-48 rounded-2xl border border-line bg-surface text-center text-4xl font-black tabular-nums outline-none focus:border-accent"
        />
        <div className="grid w-full max-w-sm grid-cols-6 gap-1.5">
          {[-10, -5, -1, 1, 5, 10].map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => updateNutrition((x) => ({ ...x, bmr: Math.max(0, x.bmr + d), bmrConfigured: true }))}
              aria-label={`${d > 0 ? 'Aumentar' : 'Diminuir'} ${Math.abs(d)} kcal`}
              className={cx(
                'flex h-11 items-center justify-center gap-0.5 rounded-xl text-sm font-bold tabular-nums active:scale-95',
                d < 0 ? 'bg-surface-2 text-zinc-200' : 'bg-accent/15 text-accent',
              )}
            >
              {d < 0 ? <Minus size={12} /> : <Plus size={12} />}
              {Math.abs(d)}
            </button>
          ))}
        </div>
      </div>

      <Button variant="ghost" className="w-full justify-between" onClick={() => setOpen(!open)} aria-expanded={open}>
        Calcular sugestão por fórmula (Mifflin-St Jeor)
        <span className="text-zinc-500">{open ? '▲' : '▼'}</span>
      </Button>
      {open && (
        <div className="space-y-3 rounded-2xl border border-line/60 p-3">
          <Field group label="Sexo">
            <Segmented value={n.profile.sex} options={['M', 'F']} labels={['Masculino', 'Feminino']} onChange={(v) => setProfile({ sex: v as 'M' | 'F' })} />
          </Field>
          <div className="grid grid-cols-3 gap-2">
            <Field label="Idade">
              <DecimalInput value={age} onText={onAge} suffix="anos" />
            </Field>
            <Field label="Altura">
              <DecimalInput value={height} onText={onHeight} suffix="cm" />
            </Field>
            <Field label="Peso">
              <DecimalInput value={weight} onText={onWeight} suffix="kg" />
            </Field>
          </div>
          {latestKg != null && latestKg !== n.profile.weightKg && (
            <Button className="w-full" onClick={() => setProfile({ weightKg: latestKg })}>
              Usar último peso da aba Corpo ({fmtNum(latestKg, 1)} kg)
            </Button>
          )}
          <div className="rounded-xl bg-bg p-3 text-sm">
            {suggestion ? (
              <>
                <div className="flex items-baseline justify-between">
                  <span>Sugestão da fórmula</span>
                  <span className="text-lg font-black tabular-nums">{fmtNum(suggestion)} kcal</span>
                </div>
                <p className="text-xs text-muted">Diferença para o seu TMB atual: {fmtSigned(suggestion - n.bmr)} kcal</p>
              </>
            ) : (
              <span className="text-muted">Preencha idade, altura e peso.</span>
            )}
          </div>
          <Button
            variant="primary"
            className="w-full"
            disabled={!suggestion || suggestion === n.bmr}
            onClick={() => {
              if (suggestion && confirm(`Substituir o TMB atual (${fmtNum(n.bmr)} kcal) pela sugestão (${fmtNum(suggestion)} kcal)?`)) setBmr(suggestion);
            }}
          >
            Aplicar sugestão como TMB
          </Button>
          <p className="text-xs text-zinc-500">É só uma referência. Depois de aplicar, continue calibrando com os botões acima.</p>
        </div>
      )}
    </Section>
  );
}

function ActivitySection() {
  const n = useNutrition();
  const a = n.activity;
  const set = (p: Partial<NutritionSettings['activity']>) => updateNutrition((x) => ({ ...x, activity: { ...x.activity, ...p } }));
  const [factor, onFactor] = useNumText(a.customFactor, (v) => set({ customFactor: v }), 3, (v) => v >= 1 && v <= 3);
  const [kcal, onKcal] = useNumText(a.customKcal, (v) => set({ customKcal: Math.round(v) }), 0, (v) => v >= 0 && v <= 10000);

  return (
    <Section title="Atividade / estilo de vida">
      <Toggle label="Somar o gasto do dia a dia (fora os exercícios lançados)" checked={a.enabled} onChange={(v) => set({ enabled: v })} />
      <div className={cx('space-y-2', !a.enabled && 'pointer-events-none opacity-40')}>
        {ACTIVITY_LEVELS.map((l) => (
          <label key={l.id} className={cx('flex cursor-pointer items-center gap-3 rounded-xl border p-3', a.level === l.id ? 'border-accent bg-accent/10' : 'border-line/60')}>
            <input type="radio" name="activity" className="h-4 w-4 accent-lime-400" checked={a.level === l.id} onChange={() => set({ level: l.id })} />
            <span className="flex-1">
              <span className="block text-sm font-semibold">
                {l.label} <span className="font-normal tabular-nums text-muted">×{fmtNum(l.factor, 3)}</span>
              </span>
              <span className="block text-xs text-zinc-500">{l.hint}</span>
            </span>
          </label>
        ))}
        <div className={cx('space-y-3 rounded-xl border p-3', a.level === 'custom' ? 'border-accent bg-accent/10' : 'border-line/60')}>
          <label className="flex cursor-pointer items-center gap-3">
            <input type="radio" name="activity" className="h-4 w-4 accent-lime-400" checked={a.level === 'custom'} onChange={() => set({ level: 'custom' })} />
            <span className="text-sm font-semibold">Personalizado</span>
          </label>
          {a.level === 'custom' && (
            <>
              <Segmented value={a.customMode} options={['factor', 'kcal']} labels={['Fator (× TMB)', 'Valor fixo (kcal)']} onChange={(v) => set({ customMode: v as 'factor' | 'kcal' })} />
              {a.customMode === 'factor' ? (
                <Field label="Fator de atividade" hint="Entre 1 e 3. O extra é TMB × (fator − 1).">
                  <DecimalInput value={factor} onText={onFactor} suffix="×" />
                </Field>
              ) : (
                <Field label="Gasto extra por dia">
                  <DecimalInput value={kcal} onText={onKcal} suffix="kcal" />
                </Field>
              )}
            </>
          )}
        </div>
      </div>
      <div className="flex items-baseline justify-between rounded-xl bg-bg p-3 text-sm">
        <span>Somado ao gasto diário</span>
        <span className="font-bold tabular-nums">+{fmtNum(activityKcal(n.bmr, a))} kcal</span>
      </div>
      <p className="text-xs text-zinc-500">Como o TEF e os exercícios são contados à parte, escolha o nível que representa só o seu dia a dia.</p>
    </Section>
  );
}

function TefField({ k, value }: { k: MacroKey; value: number }) {
  const [text, onText] = useNumText(value, (v) => updateNutrition((x) => ({ ...x, tef: { ...x.tef, [k]: v } })), 1, (v) => v >= 0 && v <= 100);
  return (
    <label className="block space-y-1.5">
      <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted">
        <Swatch k={k} /> {MACRO_LABEL[k]}
      </span>
      <DecimalInput value={text} onText={onText} suffix="%" />
      <span className="block text-xs text-zinc-500">{KCAL_PER_G[k]} kcal/g</span>
    </label>
  );
}

function TefSection() {
  const n = useNutrition();
  const t = n.tef;
  const isDefault = MACRO_KEYS.every((k) => t[k] === DEFAULT_TEF[k]);
  return (
    <Section title="TEF dinâmico (efeito térmico da comida)">
      <Toggle label="Calcular o TEF pelos macros consumidos no dia" checked={t.enabled} onChange={(v) => updateNutrition((x) => ({ ...x, tef: { ...x.tef, enabled: v } }))} />
      <div className={cx('grid grid-cols-2 gap-3', !t.enabled && 'pointer-events-none opacity-40')}>
        {MACRO_KEYS.map((k) => (
          <TefField key={k} k={k} value={t[k]} />
        ))}
      </div>
      <p className="text-xs text-zinc-500">
        TEF = gramas × kcal/g × %. Ex.: 150 g de proteína × 4 × {fmtNum(t.protein, 1)}% = {fmtNum(150 * 4 * (t.protein / 100))} kcal. Atualiza na hora quando
        você lança, edita ou remove alimentos.
      </p>
      {!isDefault && (
        <Button variant="ghost" onClick={() => updateNutrition((x) => ({ ...x, tef: { ...x.tef, ...DEFAULT_TEF } }))}>
          <RotateCcw size={16} /> Restaurar padrões (25 / 8 / 2 / 15%)
        </Button>
      )}
      <p className="text-xs text-zinc-500">
        Os registros de peso ficam na aba <Link to="/body" className="text-accent underline">Corpo</Link> e não alteram o TMB.
      </p>
    </Section>
  );
}

// ---------------------------------------------------------------- daily goal

/** "≈ 0,45 kg/semana de perda" for an average daily balance. */
/** Deletes at once (no dialog) and offers "Desfazer" for a few seconds. */
async function deleteFoodEntry(e: FoodEntry) {
  await db.foodEntries.delete(e.id);
  toast(`“${e.name}” excluído`, 'ok', { label: 'Desfazer', run: () => db.foodEntries.put(e).then(() => undefined) });
}

async function deleteBurn(b: BurnEntry) {
  await db.burns.delete(b.id);
  toast(`“${b.name}” excluído`, 'ok', { label: 'Desfazer', run: () => db.burns.put(b).then(() => undefined) });
}

function fmtPace(dailyBalance: number): string {
  const kg = weeklyKg(dailyBalance);
  if (Math.abs(kg) < 0.005) return 'peso estável';
  return `≈ ${fmtNum(Math.abs(kg), 2)} kg/semana de ${kg < 0 ? 'perda' : 'ganho'}`;
}

function GoalCard({ n, s, date, closed }: { n: NutritionSettings; s: DaySummary; date: string; closed: boolean }) {
  const [editing, setEditing] = useState(false);
  const recent = useRecentAverage(date);
  const weekFrom = n.bankSince && n.bankSince > sundayOf(date) && n.bankSince <= date ? n.bankSince : sundayOf(date);
  const weekSoFar = useEnergyDays(weekFrom, addDays(date, -1));
  const weekBank = weekSoFar ? bankTotal(weekSoFar) : null;
  const dayResult = goalBalance(n.goal) - s.balance; // + = below the target (saved)
  const g = n.goal;
  const target = goalIntake(n, s);
  const left = target - s.intake.kcal;
  const pct = target > 0 ? Math.min(100, (s.intake.kcal / target) * 100) : 100;
  const word = g.mode === 'deficit' ? 'Déficit' : 'Superávit';

  return (
    <>
      {!g.enabled ? (
        <Card className="space-y-2">
          <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-zinc-300">
            <Target size={16} /> Meta diária
          </h2>
          <p className="text-sm text-muted">
            Defina quantas kcal por dia você quer ficar abaixo (ou acima) do seu gasto. É essa meta que define a velocidade de perda (ou ganho) de peso.
          </p>
          <Button variant="primary" className="w-full" onClick={() => setEditing(true)}>
            <Target size={18} /> Definir meta de déficit
          </Button>
        </Card>
      ) : (
        <Card className="space-y-3">
          <div className="flex items-start gap-2">
            <div className="min-w-0 flex-1">
              <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-zinc-300">
                <Target size={16} /> Meta: {word.toLowerCase()} de {fmtNum(g.kcal)} kcal/dia
              </h2>
              <p className="text-xs text-muted">
                {fmtPace(goalBalance(g))} · ≈ {fmtNum(Math.abs((goalBalance(g) * 30) / KCAL_PER_KG), 1)} kg/mês
              </p>
            </div>
            {!closed && (
              <IconButton label="Editar meta" onClick={() => setEditing(true)}>
                <Pencil size={18} />
              </IconButton>
            )}
          </div>

          {closed ? (
            <p className={cx('rounded-xl p-3 text-sm', dayResult >= 0 ? 'bg-accent/10' : 'bg-orange-500/10')}>
              {s.intake.kcal > 0 ? (
                <>
                  Resultado do dia: <b className="tabular-nums">{fmtNum(Math.abs(dayResult))} kcal {dayResult >= 0 ? 'abaixo' : 'acima'}</b> da meta →{' '}
                  <b className={cx('tabular-nums', dayResult >= 0 ? 'text-accent' : 'text-orange-400')}>
                    {dayResult >= 0 ? '+' : '−'}
                    {fmtNum(Math.abs(dayResult))}
                  </b>{' '}
                  no cofrinho.
                </>
              ) : (
                'Nenhuma refeição lançada neste dia: ele não entra no cofrinho.'
              )}
            </p>
          ) : (
          <div>
            <div className="mb-1 flex items-baseline justify-between gap-2">
              <span className="text-sm">
                Para bater a meta, coma até <b className="tabular-nums">≈ {fmtNum(target)} kcal</b>
              </span>
            </div>
            <div className="h-2.5 overflow-hidden rounded-full bg-surface-2" role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100} aria-label="Consumido em relação à meta">
              <div className={cx('h-full rounded-full', left >= 0 ? 'bg-accent' : 'bg-orange-500')} style={{ width: `${pct}%` }} />
            </div>
            <p className={cx('mt-1 text-sm font-semibold tabular-nums', left >= 0 ? 'text-accent' : 'text-orange-400')}>
              {Math.round(left) >= 0 ? `Ainda cabem ${fmtNum(left)} kcal hoje` : `Passou ${fmtNum(-left)} kcal da meta`}
            </p>
            {weekBank && weekBank.days > 0 && Math.round(weekBank.kcal) !== 0 && (
              <Link to="/nutrition/semanas" className="mt-2 flex items-center gap-2 rounded-xl bg-bg p-2.5 text-xs text-muted">
                <PiggyBank size={16} className={weekBank.kcal >= 0 ? 'text-accent' : 'text-orange-400'} />
                <span className="flex-1">
                  Cofrinho da semana:{' '}
                  <b className={cx('tabular-nums', weekBank.kcal >= 0 ? 'text-accent' : 'text-orange-400')}>
                    {weekBank.kcal >= 0 ? '+' : '−'}
                    {fmtNum(Math.abs(weekBank.kcal))} kcal
                  </b>
                  {weekBank.kcal > 0 ? ` (com ele, hoje caberiam ${fmtNum(left + weekBank.kcal)})` : ' (acima da meta nos dias anteriores)'}
                </span>
              </Link>
            )}
          </div>
          )}

          <div className="rounded-xl bg-bg p-3 text-xs text-muted">
            {recent === undefined ? (
              '…'
            ) : recent ? (
              <>
                <b className="text-zinc-200">Seu ritmo real</b> (média dos 7 dias anteriores, {recent.days} {recent.days === 1 ? 'dia' : 'dias'} com refeições lançadas):{' '}
                {balanceWord(recent.balance)} de {fmtNum(Math.abs(Math.round(recent.balance)))} kcal/dia → <b className="text-zinc-200">{fmtPace(recent.balance)}</b>.
              </>
            ) : (
              'Lance as refeições por alguns dias para ver aqui o seu ritmo real (média dos últimos 7 dias).'
            )}
          </div>
        </Card>
      )}
      <GoalModal open={editing} onClose={() => setEditing(false)} n={n} maintenance={goalIntake({ ...n, goal: { ...g, kcal: 0 } }, s)} />
    </>
  );
}

function GoalModal({ open, onClose, n, maintenance }: { open: boolean; onClose: () => void; n: NutritionSettings; maintenance: number }) {
  const [mode, setMode] = useState(n.goal.mode);
  const [text, setText] = useState(String(n.goal.kcal));
  useEffect(() => {
    if (open) {
      setMode(n.goal.mode);
      setText(String(n.goal.kcal));
    }
  }, [open, n.goal.mode, n.goal.kcal]);
  const kcal = Math.round(parseNum(text) ?? 0);
  const valid = kcal > 0 && kcal <= 3000;
  const bal = goalBalance({ enabled: true, mode, kcal });
  const share = maintenance > 0 ? kcal / maintenance : 0;

  const save = async (enabled: boolean) => {
    await updateNutrition((x) => ({ ...x, goal: enabled ? { enabled, mode, kcal } : { ...x.goal, enabled: false } }));
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Meta diária"
      footer={
        <>
          {n.goal.enabled && (
            <Button className="flex-1" onClick={() => save(false)}>
              Desativar meta
            </Button>
          )}
          <Button variant="primary" className="flex-1" disabled={!valid} onClick={() => save(true)}>
            Salvar
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field group label="Objetivo">
          <Segmented value={mode} options={['deficit', 'surplus']} labels={['Déficit (perder)', 'Superávit (ganhar)']} onChange={(v) => setMode(v as 'deficit' | 'surplus')} />
        </Field>
        <Field group label={`${mode === 'deficit' ? 'Déficit' : 'Superávit'} por dia`}>
          <DecimalInput value={text} onText={setText} suffix="kcal/dia" aria-label="kcal por dia" />
          <div className="mt-2 flex flex-wrap gap-2">
            {(mode === 'deficit' ? [250, 500, 750, 1000] : [150, 250, 350, 500]).map((v) => (
              <Chip key={v} active={kcal === v} onClick={() => setText(String(v))}>
                {fmtNum(v)}
              </Chip>
            ))}
          </div>
        </Field>
        {valid && (
          <div className="rounded-xl bg-accent/10 p-3 text-sm">
            <p className="font-semibold text-accent">
              {fmtPace(bal)} · ≈ {fmtNum(Math.abs((bal * 30) / KCAL_PER_KG), 1)} kg/mês
            </p>
            {share > 0 && <p className="mt-1 text-xs text-muted">Isso é cerca de {fmtNum(share * 100)}% do seu gasto de manutenção (≈ {fmtNum(maintenance)} kcal/dia, contando o TEF).</p>}
          </div>
        )}
        {valid && mode === 'deficit' && share > 0.25 && (
          <p className="rounded-xl bg-amber-500/10 p-3 text-xs text-amber-200">
            Déficits acima de uns 25% do gasto costumam ser difíceis de manter e aumentam a perda de massa muscular. Se for o plano, mantenha a proteína alta.
          </p>
        )}
        <p className="text-xs text-zinc-500">
          Vale para hoje e os próximos dias; dias já fechados mantêm a meta deles. Conta usada: cerca de 7.700 kcal acumuladas ≈ 1 kg. É uma estimativa: no dia a dia o peso também oscila com água, sal e intestino, então compare com a
          média móvel da aba Corpo depois de algumas semanas.
        </p>
      </div>
    </Modal>
  );
}
