import { Star } from 'lucide-react';
import { useState } from 'react';
import { MACRO_LABEL, macroKcal } from '../lib/energy';
import { uid } from '../lib/dates';
import { fmt, parseNum, toField } from '../lib/format';
import { MACRO_KEYS, type CustomFood, type MacroKey } from '../lib/types';
import { useStore } from '../store';
import { Swatch } from './MacroBar';
import { Button, Field, NumInput, Sheet, cx, inputClass } from './ui';

export function FoodForm({ food, onClose }: { food?: CustomFood; onClose: () => void }) {
  const { update } = useStore();
  const [name, setName] = useState(food?.name ?? '');
  const [portion, setPortion] = useState(food?.portion ?? '100 g');
  const [fav, setFav] = useState(food?.favorite ?? false);
  const [m, setM] = useState<Record<MacroKey, string>>({
    protein: toField(food?.protein ?? null, 1),
    carbs: toField(food?.carbs ?? null, 1),
    fat: toField(food?.fat ?? null, 1),
    alcohol: toField(food?.alcohol ?? null, 1),
  });
  const [error, setError] = useState('');
  const g = (k: MacroKey) => Math.max(0, parseNum(m[k]) ?? 0);
  const macros = { protein: g('protein'), carbs: g('carbs'), fat: g('fat'), alcohol: g('alcohol') };

  const submit = () => {
    if (!name.trim()) return setError('Dê um nome ao alimento.');
    const item: CustomFood = {
      id: food?.id ?? uid(),
      name: name.trim(),
      portion: portion.trim() || '1 porção',
      ...macros,
      favorite: fav,
      usedCount: food?.usedCount ?? 0,
      createdAt: food?.createdAt ?? Date.now(),
    };
    update((d) => ({ ...d, foods: food ? d.foods.map((f) => (f.id === item.id ? item : f)) : [...d.foods, item] }));
    onClose();
  };

  return (
    <Sheet
      open
      title={food ? 'Editar alimento' : 'Novo alimento'}
      onClose={onClose}
      footer={
        <>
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
        <Field label="Nome">
          <input className={inputClass} value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Iogurte natural, Cerveja lata" autoFocus={!food} />
        </Field>
        <Field label="Porção" hint="Os valores abaixo são para esta porção.">
          <input className={inputClass} value={portion} onChange={(e) => setPortion(e.target.value)} placeholder="Ex.: 100 g, 1 unidade, 350 ml" />
        </Field>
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
              <NumInput value={m[k]} onChange={(v) => setM((s) => ({ ...s, [k]: v }))} suffix="g" />
            </Field>
          ))}
        </div>
        <div className="flex items-center justify-between rounded-xl bg-slate-50 p-3">
          <span className="text-sm text-slate-600">Calorias por porção</span>
          <span className="tabular text-lg font-semibold">{fmt(macroKcal(macros))} kcal</span>
        </div>
        <button type="button" onClick={() => setFav(!fav)} className="flex items-center gap-2 text-sm font-medium" aria-pressed={fav}>
          <Star className={cx('size-5', fav ? 'fill-amber-400 text-amber-500' : 'text-slate-400')} />
          {fav ? 'Favorito' : 'Marcar como favorito'}
        </button>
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
