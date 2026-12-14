import { ChevronLeft, ChevronRight, Dumbbell, Plus, Settings2, Utensils } from 'lucide-react';
import { useMemo, useState } from 'react';
import { EntryForm } from '../components/EntryForm';
import { ExerciseForm } from '../components/ExerciseForm';
import { FoodPicker } from '../components/FoodPicker';
import { MacroBreakdown } from '../components/MacroBar';
import { Button, Card, Empty, IconButton, NumInput, cx } from '../components/ui';
import { addDays, formatLong, relativeLabel, today, uid } from '../lib/dates';
import { activityLabel, daySummary, entryKcal, MACRO_SHORT } from '../lib/energy';
import { fmt, parseNum } from '../lib/format';
import { MACRO_KEYS, type CustomFood, type Exercise, type FoodEntry } from '../lib/types';
import { useStore } from '../store';

type EntryMode = null | { kind: 'pick' } | { kind: 'new'; food?: CustomFood } | { kind: 'edit'; entry: FoodEntry };

export function DateNav({ date, setDate }: { date: string; setDate: (d: string) => void }) {
  const rel = relativeLabel(date);
  return (
    <div className="flex items-center gap-2">
      <IconButton label="Dia anterior" onClick={() => setDate(addDays(date, -1))} className="border border-slate-200 bg-white">
        <ChevronLeft className="size-5" />
      </IconButton>
      <label className="relative flex h-10 flex-1 cursor-pointer items-center justify-center rounded-xl border border-slate-200 bg-white px-3 text-center font-medium">
        <span className="truncate">
          {rel ? `${rel} · ` : ''}
          {formatLong(date)}
        </span>
        <input
          type="date"
          aria-label="Escolher data"
          value={date}
          onChange={(e) => e.target.value && setDate(e.target.value)}
          className="absolute inset-0 cursor-pointer opacity-0"
        />
      </label>
      <IconButton label="Próximo dia" onClick={() => setDate(addDays(date, 1))} className="border border-slate-200 bg-white">
        <ChevronRight className="size-5" />
      </IconButton>
      {date !== today() && (
        <Button onClick={() => setDate(today())} className="px-3">
          Hoje
        </Button>
      )}
    </div>
  );
}

function Line({ label, sub, value, strong, sign = '+' }: { label: string; sub?: string; value: number; strong?: boolean; sign?: string }) {
  return (
    <div className={cx('flex items-baseline justify-between gap-3 py-1.5', strong && 'border-t border-slate-200 pt-2 font-semibold')}>
      <div className="min-w-0">
        <div className="text-sm">{label}</div>
        {sub && <div className="text-xs text-slate-500">{sub}</div>}
      </div>
      <div className="tabular shrink-0 text-right whitespace-nowrap">
        {sign && <span className="text-slate-400">{sign} </span>}
        {fmt(value)} <span className="text-xs text-slate-500">kcal</span>
      </div>
    </div>
  );
}

export function Today({ date, setDate, goSettings }: { date: string; setDate: (d: string) => void; goSettings: () => void }) {
  const { data, update } = useStore();
  const s = useMemo(() => daySummary(data, date), [data, date]);
  const exercises = useMemo(() => data.exercises.filter((x) => x.date === date), [data.exercises, date]);
  const [entryMode, setEntryMode] = useState<EntryMode>(null);
  const [exMode, setExMode] = useState<null | { exercise?: Exercise }>(null);
  const [quickKcal, setQuickKcal] = useState('');

  const tefSettings = data.settings.tef;
  const deficit = s.balance < 0;
  const entries = [...s.entries].sort((a, b) => a.createdAt - b.createdAt);

  const addQuickExercise = () => {
    const k = parseNum(quickKcal);
    if (k === null || k <= 0) return;
    update((d) => ({ ...d, exercises: [...d.exercises, { id: uid(), date, name: 'Exercício', kcal: Math.round(k), durationMin: null, createdAt: Date.now() }] }));
    setQuickKcal('');
  };

  return (
    <div className="space-y-4">
      <DateNav date={date} setDate={setDate} />

      {!data.settings.bmrConfigured && (
        <div className="flex items-center gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          <p className="flex-1">
            Seu <strong>TMB</strong> ainda está no valor inicial ({fmt(data.settings.bmr)} kcal). Ajuste-o para cálculos corretos.
          </p>
          <Button onClick={goSettings}>Ajustar</Button>
        </div>
      )}

      {/* Números principais */}
      <div className="grid grid-cols-3 gap-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-3">
          <div className="text-xs text-slate-500">Consumido</div>
          <div className="tabular text-xl font-bold sm:text-2xl">{fmt(s.intake.kcal)}</div>
          <div className="text-xs text-slate-500">kcal</div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-3">
          <div className="text-xs text-slate-500">Gasto total</div>
          <div className="tabular text-xl font-bold sm:text-2xl">{fmt(s.expenditure)}</div>
          <div className="text-xs text-slate-500">kcal</div>
        </div>
        <div className={cx('rounded-2xl border p-3', deficit ? 'border-brand-100 bg-brand-50' : 'border-orange-200 bg-orange-50')}>
          <div className="text-xs text-slate-600">Balanço</div>
          <div className="tabular text-xl font-bold sm:text-2xl">
            {s.balance > 0 ? '+' : s.balance < 0 ? '−' : ''}
            {fmt(Math.abs(s.balance))}
          </div>
          <div className={cx('text-xs font-medium', deficit ? 'text-brand-800' : 'text-orange-800')}>{Math.round(s.balance) === 0 ? 'equilíbrio' : deficit ? 'déficit' : 'superávit'}</div>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <div className="space-y-4">
          <Card title="Calorias consumidas">
            <div className="mb-3 flex items-baseline gap-1">
              <span className="tabular text-3xl font-bold">{fmt(s.intake.kcal)}</span>
              <span className="text-slate-500">kcal</span>
            </div>
            <MacroBreakdown intake={s.intake} />
          </Card>

          <Card
            title="Gasto energético estimado"
            action={
              <Button variant="ghost" className="px-2 text-xs" onClick={goSettings}>
                <Settings2 className="size-4" /> Ajustar
              </Button>
            }
          >
            <Line label="TMB (Ajuste Manual)" value={s.bmr} sign="" />
            <Line label="+ Atividade / Estilo de Vida" sub={activityLabel(data.settings.activity)} value={s.activity} />
            <Line
              label="+ TEF Dinâmico"
              sub={
                tefSettings.enabled
                  ? MACRO_KEYS.filter((k) => s.tef.byMacro[k] > 0)
                      .map((k) => `${MACRO_SHORT[k]} ${fmt(s.tef.byMacro[k])}`)
                      .join(' · ') || 'sem consumo no dia'
                  : 'desativado'
              }
              value={s.tef.total}
            />
            <Line label="+ Exercícios" sub={`${exercises.length} registro(s)`} value={s.exercise} />
            <Line label="= Gasto total estimado" value={s.expenditure} strong sign="" />
            <div className={cx('mt-3 rounded-xl p-3', deficit ? 'bg-brand-50' : 'bg-orange-50')}>
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-sm font-medium">Balanço do dia</span>
                <span className="tabular text-lg font-bold">
                  {s.balance > 0 ? '+' : s.balance < 0 ? '−' : ''}
                  {fmt(Math.abs(s.balance))} kcal
                </span>
              </div>
              <p className="text-xs text-slate-600">
                Consumido {fmt(s.intake.kcal)} − Gasto {fmt(s.expenditure)} ={' '}
                <strong>{Math.round(s.balance) === 0 ? 'equilíbrio' : deficit ? `déficit de ${fmt(-s.balance)} kcal` : `superávit de ${fmt(s.balance)} kcal`}</strong>
              </p>
            </div>
          </Card>
        </div>

        <div className="space-y-4">
          <Card
            title={
              <span className="flex items-center gap-2">
                <Utensils className="size-4 text-slate-500" /> Diário alimentar
              </span>
            }
            action={
              <Button variant="primary" onClick={() => setEntryMode({ kind: 'pick' })}>
                <Plus className="size-4" /> Alimento
              </Button>
            }
          >
            {entries.length === 0 ? (
              <Empty>Nada lançado neste dia.</Empty>
            ) : (
              <ul className="divide-y divide-slate-100">
                {entries.map((e) => (
                  <li key={e.id}>
                    <button type="button" onClick={() => setEntryMode({ kind: 'edit', entry: e })} className="flex w-full items-center gap-3 rounded-xl px-1 py-2.5 text-left hover:bg-slate-50">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium">{e.name}</span>
                        <span className="tabular block text-xs text-slate-500">
                          {e.perServing && e.portion ? `${fmt(e.quantity, 2)} × ${e.portion} · ` : ''}
                          P {fmt(e.protein, 1)} · C {fmt(e.carbs, 1)} · G {fmt(e.fat, 1)}
                          {e.alcohol > 0 && ` · A ${fmt(e.alcohol, 1)}`}
                        </span>
                      </span>
                      <span className="tabular text-right font-semibold whitespace-nowrap">
                        {fmt(entryKcal(e))} <span className="text-xs font-normal text-slate-500">kcal</span>
                        {e.kcalOverride != null && <span className="block text-[10px] font-normal text-slate-500">ajustado</span>}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card
            title={
              <span className="flex items-center gap-2">
                <Dumbbell className="size-4 text-slate-500" /> Exercícios
              </span>
            }
            action={
              <Button onClick={() => setExMode({})}>
                <Plus className="size-4" /> Detalhado
              </Button>
            }
          >
            <form
              className="mb-3 flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                addQuickExercise();
              }}
            >
              <NumInput value={quickKcal} onChange={setQuickKcal} suffix="kcal" placeholder="Lançar kcal rápidas" className="flex-1" aria-label="Calorias de exercício (rápido)" />
              <Button type="submit" variant="primary" disabled={!(parseNum(quickKcal) && (parseNum(quickKcal) ?? 0) > 0)}>
                Adicionar
              </Button>
            </form>
            {exercises.length === 0 ? (
              <Empty>Nenhum exercício neste dia.</Empty>
            ) : (
              <ul className="divide-y divide-slate-100">
                {exercises.map((x) => (
                  <li key={x.id}>
                    <button type="button" onClick={() => setExMode({ exercise: x })} className="flex w-full items-center gap-3 rounded-xl px-1 py-2.5 text-left hover:bg-slate-50">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium">{x.name}</span>
                        {x.durationMin != null && <span className="block text-xs text-slate-500">{fmt(x.durationMin)} min</span>}
                      </span>
                      <span className="tabular font-semibold whitespace-nowrap">
                        {fmt(x.kcal)} <span className="text-xs font-normal text-slate-500">kcal</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>

      {entryMode?.kind === 'pick' && (
        <FoodPicker onClose={() => setEntryMode(null)} onManual={() => setEntryMode({ kind: 'new' })} onPick={(food) => setEntryMode({ kind: 'new', food })} />
      )}
      {entryMode?.kind === 'new' && <EntryForm date={date} food={entryMode.food} onClose={() => setEntryMode(null)} />}
      {entryMode?.kind === 'edit' && <EntryForm date={date} entry={entryMode.entry} onClose={() => setEntryMode(null)} />}
      {exMode && <ExerciseForm date={date} exercise={exMode.exercise} onClose={() => setExMode(null)} />}
    </div>
  );
}
