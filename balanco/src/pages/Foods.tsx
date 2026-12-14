import { Pencil, Plus, Search, Star, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { EntryForm } from '../components/EntryForm';
import { FoodForm } from '../components/FoodForm';
import { FoodMacrosLine, filterFoods, sortFoods } from '../components/FoodPicker';
import { Button, Card, Empty, IconButton, cx, inputClass } from '../components/ui';
import { formatLong } from '../lib/dates';
import { macroKcal } from '../lib/energy';
import { fmt } from '../lib/format';
import type { CustomFood } from '../lib/types';
import { useStore } from '../store';

export function Foods({ date, notify }: { date: string; notify: (msg: string) => void }) {
  const { data, update } = useStore();
  const [q, setQ] = useState('');
  const [onlyFav, setOnlyFav] = useState(false);
  const [editing, setEditing] = useState<null | { food?: CustomFood }>(null);
  const [launching, setLaunching] = useState<CustomFood | null>(null);

  const list = useMemo(() => {
    const base = onlyFav ? data.foods.filter((f) => f.favorite) : data.foods;
    return filterFoods(sortFoods(base), q);
  }, [data.foods, q, onlyFav]);

  const toggleFav = (f: CustomFood) => update((d) => ({ ...d, foods: d.foods.map((x) => (x.id === f.id ? { ...x, favorite: !x.favorite } : x)) }));
  const remove = (f: CustomFood) => {
    if (!confirm(`Excluir “${f.name}” de Meus alimentos?\n(Os lançamentos já feitos no diário continuam.)`)) return;
    update((d) => ({ ...d, foods: d.foods.filter((x) => x.id !== f.id) }));
    notify(`“${f.name}” excluído`);
  };

  return (
    <div className="space-y-4">
      <Card
        title="Meus alimentos"
        action={
          <Button variant="primary" onClick={() => setEditing({})}>
            <Plus className="size-4" /> Novo
          </Button>
        }
      >
        <div className="mb-3 flex gap-2">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
            <input className={cx(inputClass, 'pl-9')} placeholder="Buscar por nome ou porção" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Buscar alimento" />
          </div>
          <Button onClick={() => setOnlyFav(!onlyFav)} aria-pressed={onlyFav} className={onlyFav ? 'border-amber-300 bg-amber-50' : ''}>
            <Star className={cx('size-4', onlyFav ? 'fill-amber-400 text-amber-500' : 'text-slate-400')} />
            <span className="hidden sm:inline">Favoritos</span>
          </Button>
        </div>
        <p className="mb-2 text-xs text-slate-500">
          “Lançar” adiciona ao dia selecionado: <strong>{formatLong(date)}</strong>.
        </p>
        {data.foods.length === 0 ? (
          <Empty>Crie alimentos e bebidas que você consome com frequência para lançar em dois toques.</Empty>
        ) : list.length === 0 ? (
          <Empty>Nenhum alimento encontrado.</Empty>
        ) : (
          <ul className="divide-y divide-slate-100">
            {list.map((f) => (
              <li key={f.id} className="flex items-center gap-1 py-2">
                <IconButton label={f.favorite ? 'Remover dos favoritos' : 'Favoritar'} onClick={() => toggleFav(f)}>
                  <Star className={cx('size-5', f.favorite ? 'fill-amber-400 text-amber-500' : 'text-slate-300')} />
                </IconButton>
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium">{f.name}</div>
                  <div className="truncate text-xs text-slate-500">
                    {f.portion} · <span className="tabular font-medium text-slate-700">{fmt(macroKcal(f))} kcal</span>
                  </div>
                  <FoodMacrosLine f={f} />
                </div>
                <Button variant="primary" className="px-3" onClick={() => setLaunching(f)}>
                  Lançar
                </Button>
                <IconButton label="Editar" onClick={() => setEditing({ food: f })}>
                  <Pencil className="size-4" />
                </IconButton>
                <IconButton label="Excluir" onClick={() => remove(f)} className="text-red-600 hover:bg-red-50">
                  <Trash2 className="size-4" />
                </IconButton>
              </li>
            ))}
          </ul>
        )}
      </Card>
      {editing && <FoodForm food={editing.food} onClose={() => setEditing(null)} />}
      {launching && <EntryForm date={date} food={launching} onClose={() => setLaunching(null)} onSaved={notify} />}
    </div>
  );
}
