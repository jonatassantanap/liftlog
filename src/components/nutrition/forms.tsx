import { toast } from '../Toast';
import { Search, Star, PencilLine } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../db/db';
import type { BurnEntry, Food, FoodEntry, Macros } from '../../db/types';
import { uid } from '../../lib/id';
import { MACRO_KEYS, MACRO_LABEL, macroKcal, scaleMacros, sortFoodsByLastLogged, type MacroKey } from '../../lib/nutrition';
import { fmtNum, parseNum, toField } from '../../lib/num';
import { fmtDay } from './dates';
import { Swatch } from './MacroBreakdown';
import { Button, DecimalInput, Field, Input, Modal, cx } from '../ui';

type Strs = Record<MacroKey, string>;
const toStrs = (m: Macros): Strs => ({ protein: toField(m.protein, 1), carbs: toField(m.carbs, 1), fat: toField(m.fat, 1), alcohol: toField(m.alcohol, 1) });
const fromStrs = (s: Strs): Macros => ({
  protein: Math.max(0, parseNum(s.protein) ?? 0),
  carbs: Math.max(0, parseNum(s.carbs) ?? 0),
  fat: Math.max(0, parseNum(s.fat) ?? 0),
  alcohol: Math.max(0, parseNum(s.alcohol) ?? 0),
});

function MacroFields({ value, onChange }: { value: Strs; onChange: (v: Strs) => void }) {
  return (
    <div className="grid grid-cols-2 gap-3">
      {MACRO_KEYS.map((k) => (
        <label key={k} className="block space-y-1.5">
          <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted">
            <Swatch k={k} /> {MACRO_LABEL[k]}
          </span>
          <DecimalInput value={value[k]} onText={(v) => onChange({ ...value, [k]: v })} suffix="g" />
        </label>
      ))}
    </div>
  );
}

function ErrorText({ text }: { text: string }) {
  return text ? (
    <p role="alert" className="rounded-xl bg-red-500/15 px-3 py-2 text-sm text-danger">
      {text}
    </p>
  ) : null;
}

export const normalizeText = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** "Meus alimentos", last logged first (undefined while loading). One query, so the list never shows up in another order first. */
export function useFoods(): Food[] | undefined {
  return useLiveQuery(async () => {
    const [foods, entries] = await Promise.all([db.foods.toArray(), db.foodEntries.toArray()]);
    return sortFoodsByLastLogged(foods, entries);
  }, []);
}

export function filterFoods(foods: Food[], q: string): Food[] {
  const n = normalizeText(q.trim());
  return n ? foods.filter((f) => normalizeText(`${f.name} ${f.portion}`).includes(n)) : foods;
}

export function MacroLine({ m, className }: { m: Macros; className?: string }) {
  return (
    <span className={cx('tabular-nums text-xs text-muted', className)}>
      P {fmtNum(m.protein, 1)} · C {fmtNum(m.carbs, 1)} · G {fmtNum(m.fat, 1)}
      {m.alcohol > 0 && <> · A {fmtNum(m.alcohol, 1)}</>}
    </span>
  );
}

// ---------------------------------------------------------------- diary entry

/** New entry (typed by hand or from a saved food) or edit of an existing one. */
export function EntryModal({ date, entry, food, onClose, onSaved }: { date: string; entry?: FoodEntry; food?: Food; onClose: () => void; onSaved?: (msg: string) => void }) {
  const perServing: Macros | null = entry ? entry.perServing : food ? { protein: food.protein, carbs: food.carbs, fat: food.fat, alcohol: food.alcohol } : null;
  const portion = entry ? entry.portion : (food?.portion ?? '');
  const [name, setName] = useState(entry?.name ?? food?.name ?? '');
  const [qty, setQty] = useState(toField(entry?.quantity ?? 1));
  const [macros, setMacros] = useState<Strs>(() => toStrs(entry ?? perServing ?? { protein: 0, carbs: 0, fat: 0, alcohol: 0 }));
  const [overrideOn, setOverrideOn] = useState(entry?.kcalOverride != null);
  const [kcalStr, setKcalStr] = useState(toField(entry?.kcalOverride, 0));
  const [saveAsFood, setSaveAsFood] = useState(false);
  const [newPortion, setNewPortion] = useState('1 porção');
  const [error, setError] = useState('');

  const m = fromStrs(macros);
  const computed = macroKcal(m);

  const changeQty = (v: string) => {
    setQty(v);
    const q = parseNum(v);
    if (perServing && q != null && q >= 0) setMacros(toStrs(scaleMacros(perServing, q)));
  };

  const submit = async () => {
    const kcalOverride = overrideOn ? parseNum(kcalStr) : undefined;
    if (overrideOn && (kcalOverride == null || kcalOverride < 0)) return setError('Informe as calorias ajustadas (ou desligue o ajuste).');
    if (computed <= 0 && !(kcalOverride && kcalOverride > 0)) return setError('Informe pelo menos um macronutriente ou as calorias.');
    const finalName = name.trim() || 'Lançamento rápido';
    const quantity = perServing ? Math.max(0, parseNum(qty) ?? 1) : 1;
    await db.transaction('rw', db.foods, db.foodEntries, async () => {
      if (entry) {
        await db.foodEntries.update(entry.id, { name: finalName, quantity, ...m, kcalOverride });
        return;
      }
      let foodId = food?.id;
      let snapshot = perServing;
      let portionText = portion;
      if (food) await db.foods.update(food.id, { usedCount: food.usedCount + 1 });
      else if (saveAsFood) {
        foodId = uid();
        snapshot = { ...m };
        portionText = newPortion.trim() || '1 porção';
        await db.foods.add({ id: foodId, name: finalName, portion: portionText, ...m, favorite: 0, usedCount: 1, createdAt: Date.now() });
      }
      await db.foodEntries.add({ id: uid(), date, name: finalName, ...m, quantity, perServing: snapshot, portion: portionText, foodId, kcalOverride, createdAt: Date.now() });
    });
    onSaved?.(entry ? 'Lançamento atualizado' : `“${finalName}” lançado em ${fmtDay(date)}`);
    onClose();
  };

  const remove = async () => {
    if (!entry) return;
    await db.foodEntries.delete(entry.id);
    toast(`“${entry.name}” excluído`, 'ok', { label: 'Desfazer', run: () => db.foodEntries.put(entry).then(() => undefined) });
    onClose();
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={entry ? 'Editar lançamento' : 'Lançar no diário'}
      footer={
        <>
          {entry && (
            <Button variant="danger" onClick={remove}>
              Excluir
            </Button>
          )}
          <Button variant="primary" className="flex-1" onClick={submit}>
            Salvar
          </Button>
        </>
      }
    >
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <p className="text-sm text-muted">Dia: {fmtDay(entry?.date ?? date)}</p>
        <Field label="Nome">
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Frango grelhado" />
        </Field>
        {perServing && (
          <Field group label={`Porções${portion ? ` (1 porção = ${portion})` : ''}`}>
            <div className="flex flex-wrap items-center gap-2">
              <DecimalInput value={qty} onText={changeQty} className="w-24" aria-label="Quantidade de porções" />
              {[0.5, 1, 1.5, 2].map((q) => (
                <Button key={q} size="sm" onClick={() => changeQty(toField(q))}>
                  {fmtNum(q, 1)}×
                </Button>
              ))}
            </div>
          </Field>
        )}
        <MacroFields value={macros} onChange={setMacros} />
        <div className="space-y-2 rounded-xl bg-bg p-3">
          <div className="flex items-baseline justify-between">
            <span className="text-sm text-muted">Calorias (4P + 4C + 9G + 7A)</span>
            <span className={overrideOn ? 'tabular-nums text-zinc-500 line-through' : 'text-lg font-bold tabular-nums'}>{fmtNum(computed)} kcal</span>
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="h-5 w-5 accent-lime-400"
              checked={overrideOn}
              onChange={(e) => {
                setOverrideOn(e.target.checked);
                if (e.target.checked && !kcalStr) setKcalStr(toField(Math.round(computed), 0));
              }}
            />
            Ajustar calorias manualmente
          </label>
          {overrideOn && (
            <>
              <DecimalInput value={kcalStr} onText={setKcalStr} suffix="kcal" aria-label="Calorias ajustadas" />
              <p className="text-xs text-zinc-500">O TEF continua sendo calculado pelos gramas dos macros.</p>
            </>
          )}
        </div>
        {!entry && !food && (
          <div className="space-y-2 rounded-xl border border-line/60 p-3">
            <label className="flex items-center gap-2 text-sm font-semibold">
              <input type="checkbox" className="h-5 w-5 accent-lime-400" checked={saveAsFood} onChange={(e) => setSaveAsFood(e.target.checked)} />
              Salvar também em “Meus alimentos”
            </label>
            {saveAsFood && (
              <Field label="Descrição da porção" hint="Os gramas acima passam a valer para 1 porção.">
                <Input value={newPortion} onChange={(e) => setNewPortion(e.target.value)} placeholder="Ex.: 100 g, 1 lata 350 ml" />
              </Field>
            )}
          </div>
        )}
        <ErrorText text={error} />
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}

// ---------------------------------------------------------------- food picker

export function FoodPicker({ onPick, onManual, onClose }: { onPick: (f: Food) => void; onManual: () => void; onClose: () => void }) {
  const foods = useFoods();
  const [q, setQ] = useState('');
  const list = useMemo(() => filterFoods(foods ?? [], q), [foods, q]);
  return (
    <Modal open onClose={onClose} title="Adicionar alimento">
      <div className="space-y-3">
        <Button variant="primary" className="w-full" onClick={onManual}>
          <PencilLine size={18} /> Lançamento manual (digitar macros)
        </Button>
        <div className="relative">
          <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500" />
          <Input className="pl-9" placeholder="Buscar em Meus alimentos" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Buscar alimento" />
        </div>
        {foods && !foods.length ? (
          <p className="rounded-xl bg-bg px-3 py-4 text-center text-sm text-muted">
            Você ainda não tem alimentos salvos. Crie em Nutrição → Alimentos, ou marque “Salvar também em Meus alimentos” num lançamento manual.
          </p>
        ) : !list.length ? (
          <p className="rounded-xl bg-bg px-3 py-4 text-center text-sm text-muted">Nenhum alimento encontrado.</p>
        ) : (
          <ul className="divide-y divide-line/50">
            {list.map((f) => (
              <li key={f.id}>
                <button type="button" onClick={() => onPick(f)} className="flex w-full items-center gap-3 rounded-xl px-1 py-2.5 text-left hover:bg-surface-2">
                  <Star size={16} className={f.favorite ? 'shrink-0 fill-amber-400 text-amber-400' : 'shrink-0 text-zinc-600'} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{f.name}</span>
                    <span className="block truncate text-xs text-zinc-500">{f.portion}</span>
                    <MacroLine m={f} />
                  </span>
                  <span className="whitespace-nowrap font-bold tabular-nums">{fmtNum(macroKcal(f))} kcal</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------- saved food

export function FoodModal({ food, onClose }: { food?: Food; onClose: () => void }) {
  const [name, setName] = useState(food?.name ?? '');
  const [portion, setPortion] = useState(food?.portion ?? '100 g');
  const [fav, setFav] = useState(!!food?.favorite);
  const [m, setM] = useState<Strs>(toStrs(food ?? { protein: 0, carbs: 0, fat: 0, alcohol: 0 }));
  const [error, setError] = useState('');
  const macros = fromStrs(m);

  const submit = async () => {
    if (!name.trim()) return setError('Dê um nome ao alimento.');
    const item: Food = {
      id: food?.id ?? uid(),
      name: name.trim(),
      portion: portion.trim() || '1 porção',
      ...macros,
      favorite: fav ? 1 : 0,
      usedCount: food?.usedCount ?? 0,
      createdAt: food?.createdAt ?? Date.now(),
    };
    await db.foods.put(item);
    onClose();
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={food ? 'Editar alimento' : 'Novo alimento'}
      footer={
        <Button variant="primary" className="flex-1" onClick={submit}>
          Salvar
        </Button>
      }
    >
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <Field label="Nome">
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Iogurte natural, Cerveja lata" />
        </Field>
        <Field label="Porção" hint="Os valores abaixo são para esta porção.">
          <Input value={portion} onChange={(e) => setPortion(e.target.value)} placeholder="Ex.: 100 g, 1 unidade, 350 ml" />
        </Field>
        <MacroFields value={m} onChange={setM} />
        <div className="flex items-baseline justify-between rounded-xl bg-bg p-3">
          <span className="text-sm text-muted">Calorias por porção</span>
          <span className="text-lg font-bold tabular-nums">{fmtNum(macroKcal(macros))} kcal</span>
        </div>
        <button type="button" onClick={() => setFav(!fav)} aria-pressed={fav} className="flex items-center gap-2 text-sm font-semibold">
          <Star size={20} className={fav ? 'fill-amber-400 text-amber-400' : 'text-zinc-500'} />
          {fav ? 'Favorito' : 'Marcar como favorito'}
        </button>
        <ErrorText text={error} />
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}

// ---------------------------------------------------------------- exercise calories

export const BURN_SUGGESTIONS = ['Musculação', 'Caminhada', 'Corrida', 'Bicicleta', 'Natação', 'Futebol', 'HIIT', 'Yoga'];

export function BurnModal({ date, burn, preset, onClose }: { date: string; burn?: BurnEntry; preset?: Partial<BurnEntry>; onClose: () => void }) {
  const [name, setName] = useState(burn?.name ?? preset?.name ?? '');
  const [kcal, setKcal] = useState(toField(burn?.kcal, 0));
  const [dur, setDur] = useState(toField(burn?.durationMin ?? preset?.durationMin, 0));
  const [error, setError] = useState('');

  const submit = async () => {
    const k = parseNum(kcal);
    if (k == null || k < 0) return setError('Informe as calorias gastas.');
    const d = parseNum(dur);
    await db.burns.put({
      id: burn?.id ?? uid(),
      date: burn?.date ?? date,
      name: name.trim() || 'Exercício',
      kcal: Math.round(k),
      durationMin: d != null && d > 0 ? d : undefined,
      workoutId: burn?.workoutId ?? preset?.workoutId,
      createdAt: burn?.createdAt ?? Date.now(),
    });
    onClose();
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={burn ? 'Editar exercício' : 'Adicionar exercício'}
      footer={
        <>
          {burn && (
            <Button
              variant="danger"
              onClick={async () => {
                await db.burns.delete(burn.id);
                toast(`“${burn.name}” excluído`, 'ok', { label: 'Desfazer', run: () => db.burns.put(burn).then(() => undefined) });
                onClose();
              }}
            >
              Excluir
            </Button>
          )}
          <Button variant="primary" className="flex-1" onClick={submit}>
            Salvar
          </Button>
        </>
      }
    >
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <p className="text-sm text-muted">Dia: {fmtDay(burn?.date ?? date)}</p>
        <Field label="Nome / tipo">
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Corrida" list="burn-suggestions" />
          <datalist id="burn-suggestions">
            {BURN_SUGGESTIONS.map((s) => (
              <option key={s} value={s} />
            ))}
          </datalist>
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Calorias gastas">
            <DecimalInput value={kcal} onText={setKcal} suffix="kcal" autoFocus={!burn} />
          </Field>
          <Field label="Duração (opcional)">
            <DecimalInput value={dur} onText={setDur} suffix="min" />
          </Field>
        </div>
        <ErrorText text={error} />
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}
