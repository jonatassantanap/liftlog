import { PencilLine, Search, Star } from 'lucide-react';
import { useMemo, useState } from 'react';
import { macroKcal } from '../lib/energy';
import { fmt } from '../lib/format';
import type { CustomFood } from '../lib/types';
import { useStore } from '../store';
import { Button, Empty, Sheet, cx, inputClass } from './ui';

export function normalizeText(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

/** Ordena: favoritos, mais usados, nome. */
export function sortFoods(foods: CustomFood[]): CustomFood[] {
  return [...foods].sort((a, b) => Number(b.favorite) - Number(a.favorite) || b.usedCount - a.usedCount || a.name.localeCompare(b.name, 'pt-BR'));
}

export function filterFoods(foods: CustomFood[], q: string): CustomFood[] {
  const n = normalizeText(q.trim());
  return n ? foods.filter((f) => normalizeText(`${f.name} ${f.portion}`).includes(n)) : foods;
}

export function FoodMacrosLine({ f }: { f: { protein: number; carbs: number; fat: number; alcohol: number } }) {
  return (
    <span className="tabular text-xs text-slate-500">
      P {fmt(f.protein, 1)} · C {fmt(f.carbs, 1)} · G {fmt(f.fat, 1)}
      {f.alcohol > 0 && <> · A {fmt(f.alcohol, 1)}</>}
    </span>
  );
}

/** Escolher um alimento salvo para lançar, ou partir para o lançamento manual. */
export function FoodPicker({ onPick, onManual, onClose }: { onPick: (f: CustomFood) => void; onManual: () => void; onClose: () => void }) {
  const { data } = useStore();
  const [q, setQ] = useState('');
  const list = useMemo(() => filterFoods(sortFoods(data.foods), q), [data.foods, q]);
  return (
    <Sheet open title="Adicionar alimento" onClose={onClose}>
      <Button variant="primary" className="mb-3 w-full" onClick={onManual}>
        <PencilLine className="size-4" /> Lançamento manual (digitar macros)
      </Button>
      <div className="relative mb-3">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
        <input className={cx(inputClass, 'pl-9')} placeholder="Buscar em Meus alimentos" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Buscar alimento" />
      </div>
      {data.foods.length === 0 ? (
        <Empty>Você ainda não tem alimentos salvos. Crie na aba “Alimentos” ou marque “Salvar também em Meus alimentos” num lançamento manual.</Empty>
      ) : list.length === 0 ? (
        <Empty>Nenhum alimento encontrado para “{q}”.</Empty>
      ) : (
        <ul className="divide-y divide-slate-100">
          {list.map((f) => (
            <li key={f.id}>
              <button type="button" onClick={() => onPick(f)} className="flex w-full items-center gap-3 rounded-xl px-2 py-2.5 text-left hover:bg-slate-50">
                <Star className={cx('size-4 shrink-0', f.favorite ? 'fill-amber-400 text-amber-500' : 'text-slate-300')} aria-label={f.favorite ? 'Favorito' : undefined} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{f.name}</span>
                  <span className="block truncate text-xs text-slate-500">{f.portion}</span>
                  <FoodMacrosLine f={f} />
                </span>
                <span className="tabular text-sm font-semibold whitespace-nowrap">{fmt(macroKcal(f))} kcal</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Sheet>
  );
}
