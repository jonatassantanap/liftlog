import { useState } from 'react';
import { MACRO_LABEL, macroKcal, scaleMacros } from '../lib/energy';
import { fmt, parseNum, toField } from '../lib/format';
import { formatLong } from '../lib/dates';
import { uid } from '../lib/dates';
import { MACRO_KEYS, type CustomFood, type FoodEntry, type Macros, type MacroKey } from '../lib/types';
import { useStore } from '../store';
import { Swatch } from './MacroBar';
import { Button, Field, NumInput, Sheet, inputClass } from './ui';

type Strs = Record<MacroKey, string>;
const toStrs = (m: Macros): Strs => ({
  protein: toField(m.protein, 1),
  carbs: toField(m.carbs, 1),
  fat: toField(m.fat, 1),
  alcohol: toField(m.alcohol, 1),
});
const fromStrs = (s: Strs): Macros => ({
  protein: Math.max(0, parseNum(s.protein) ?? 0),
  carbs: Math.max(0, parseNum(s.carbs) ?? 0),
  fat: Math.max(0, parseNum(s.fat) ?? 0),
  alcohol: Math.max(0, parseNum(s.alcohol) ?? 0),
});

/** Formulário de lançamento no diário: novo (manual ou a partir de alimento salvo) ou edição. */
export function EntryForm({ date, entry, food, onClose, onSaved }: { date: string; entry?: FoodEntry; food?: CustomFood; onClose: () => void; onSaved?: (msg: string) => void }) {
  const { update } = useStore();
  const perServing: Macros | null = entry ? entry.perServing : food ? { protein: food.protein, carbs: food.carbs, fat: food.fat, alcohol: food.alcohol } : null;
  const portion = entry ? entry.portion : (food?.portion ?? '');
  const [name, setName] = useState(entry?.name ?? food?.name ?? '');
  const [qty, setQty] = useState(toField(entry?.quantity ?? 1, 2));
  const [macros, setMacros] = useState<Strs>(() => toStrs(entry ?? perServing ?? { protein: 0, carbs: 0, fat: 0, alcohol: 0 }));
  const [overrideOn, setOverrideOn] = useState(entry?.kcalOverride != null);
  const [kcalStr, setKcalStr] = useState(toField(entry?.kcalOverride ?? null, 0));
  const [saveAsFood, setSaveAsFood] = useState(false);
  const [newPortion, setNewPortion] = useState('1 porção');
  const [error, setError] = useState('');

  const m = fromStrs(macros);
  const computed = macroKcal(m);

  const changeQty = (v: string) => {
    setQty(v);
    const q = parseNum(v);
    if (perServing && q !== null && q >= 0) setMacros(toStrs(scaleMacros(perServing, q)));
  };

  const submit = () => {
    const kcalOverride = overrideOn ? parseNum(kcalStr) : null;
    if (overrideOn && (kcalOverride === null || kcalOverride < 0)) return setError('Informe as calorias ajustadas (ou desligue o ajuste).');
    if (computed <= 0 && !(kcalOverride && kcalOverride > 0)) return setError('Informe pelo menos um macronutriente ou as calorias.');
    const finalName = name.trim() || 'Lançamento rápido';
    const quantity = perServing ? Math.max(0, parseNum(qty) ?? 1) : 1;
    const isNewFood = !entry && !food && saveAsFood;
    const newFoodId = isNewFood ? uid() : null;
    update((d) => {
      let foods = d.foods;
      if (food) foods = foods.map((f) => (f.id === food.id ? { ...f, usedCount: f.usedCount + 1 } : f));
      if (isNewFood && newFoodId) {
        foods = [...foods, { id: newFoodId, name: finalName, portion: newPortion.trim() || '1 porção', ...m, favorite: false, usedCount: 1, createdAt: Date.now() }];
      }
      if (entry) {
        return {
          ...d,
          foods,
          entries: d.entries.map((e) => (e.id === entry.id ? { ...e, name: finalName, quantity, ...m, kcalOverride } : e)),
        };
      }
      const e: FoodEntry = {
        id: uid(),
        date,
        name: finalName,
        ...m,
        quantity,
        perServing: isNewFood ? { ...m } : perServing,
        portion: isNewFood ? newPortion.trim() || '1 porção' : portion,
        foodId: food?.id ?? newFoodId,
        kcalOverride,
        createdAt: Date.now(),
      };
      return { ...d, foods, entries: [...d.entries, e] };
    });
    onSaved?.(entry ? 'Lançamento atualizado' : `“${finalName}” lançado em ${formatLong(date)}`);
    onClose();
  };

  const remove = () => {
    if (!entry) return;
    update((d) => ({ ...d, entries: d.entries.filter((e) => e.id !== entry.id) }));
    onSaved?.('Lançamento removido');
    onClose();
  };

  return (
    <Sheet
      open
      title={entry ? 'Editar lançamento' : 'Lançar no diário'}
      onClose={onClose}
      footer={
        <>
          {entry && (
            <Button variant="danger" onClick={remove}>
              Excluir
            </Button>
          )}
          <Button variant="ghost" className="ml-auto" onClick={onClose}>
            Cancelar
          </Button>
          <Button variant="primary" onClick={submit}>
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
        <p className="text-sm text-slate-500">Dia: {formatLong(entry?.date ?? date)}</p>
        <Field label="Nome">
          <input className={inputClass} value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Frango grelhado" />
        </Field>

        {perServing && (
          <Field as="div" label={`Quantidade de porções${portion ? ` (1 porção = ${portion})` : ''}`}>
            <div className="flex flex-wrap items-center gap-2">
              <NumInput value={qty} onChange={changeQty} className="w-28" aria-label="Quantidade de porções" />
              {[0.5, 1, 1.5, 2].map((q) => (
                <Button key={q} className="px-3" onClick={() => changeQty(toField(q))}>
                  {fmt(q, 1)}×
                </Button>
              ))}
            </div>
          </Field>
        )}

        <div className="grid grid-cols-2 gap-3">
          {MACRO_KEYS.map((k) => (
            <Field
              key={k}
              label={
                <span className="flex items-center gap-1.5">
                  <Swatch k={k} />
                  {MACRO_LABEL[k]}
                </span>
              }
            >
              <NumInput value={macros[k]} onChange={(v) => setMacros((s) => ({ ...s, [k]: v }))} suffix="g" />
            </Field>
          ))}
        </div>

        <div className="rounded-xl bg-slate-50 p-3">
          <div className="flex items-baseline justify-between">
            <span className="text-sm text-slate-600">Calorias (4P + 4C + 9G + 7A)</span>
            <span className={overrideOn ? 'tabular text-slate-400 line-through' : 'tabular text-lg font-semibold'}>{fmt(computed)} kcal</span>
          </div>
          <label className="mt-2 flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="size-4 accent-brand-700"
              checked={overrideOn}
              onChange={(e) => {
                setOverrideOn(e.target.checked);
                if (e.target.checked && !kcalStr) setKcalStr(toField(Math.round(computed), 0));
              }}
            />
            Ajustar calorias manualmente
          </label>
          {overrideOn && (
            <div className="mt-2">
              <NumInput value={kcalStr} onChange={setKcalStr} suffix="kcal" aria-label="Calorias ajustadas" />
              <p className="mt-1 text-xs text-slate-500">O TEF continua sendo calculado pelos gramas dos macros.</p>
            </div>
          )}
        </div>

        {!entry && !food && (
          <div className="rounded-xl border border-slate-200 p-3">
            <label className="flex items-center gap-2 text-sm font-medium">
              <input type="checkbox" className="size-4 accent-brand-700" checked={saveAsFood} onChange={(e) => setSaveAsFood(e.target.checked)} />
              Salvar também em “Meus alimentos”
            </label>
            {saveAsFood && (
              <Field label="Descrição da porção" className="mt-2" hint="Os gramas acima passam a valer para 1 porção.">
                <input className={inputClass} value={newPortion} onChange={(e) => setNewPortion(e.target.value)} placeholder="Ex.: 100 g, 1 lata 350 ml" />
              </Field>
            )}
          </div>
        )}

        {error && (
          <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">
            {error}
          </p>
        )}
        <button type="submit" hidden />
      </form>
    </Sheet>
  );
}
