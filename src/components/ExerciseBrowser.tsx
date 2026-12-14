import { useLiveQuery } from 'dexie-react-hooks';
import { Plus, Search } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { db } from '../db/db';
import { EQUIPMENT, MUSCLE_GROUPS, type Equipment, type Exercise, type MuscleGroup } from '../db/types';
import { EQUIPMENT_PT, MUSCLE_LABEL } from '../lib/labels';
import { ExerciseFormModal } from './ExerciseForm';
import { Button, Chip, Input, Modal, Select } from './ui';

export function useExercises() {
  return useLiveQuery(() => db.exercises.toArray(), []);
}

/** Map of id → exercise for quick lookups (includes archived). */
export function useExerciseMap() {
  const list = useExercises();
  return useMemo(() => new Map((list ?? []).map((e) => [e.id, e])), [list]);
}

export function ExerciseBrowser({
  onSelect,
  selectOnCreate = true,
  renderRight,
  showArchived = false,
  excludeIds,
}: {
  onSelect: (ex: Exercise) => void;
  /** Call onSelect with a newly created exercise (pickers) or not (library page). */
  selectOnCreate?: boolean;
  renderRight?: (ex: Exercise) => ReactNode;
  showArchived?: boolean;
  excludeIds?: string[];
}) {
  const all = useExercises();
  const [q, setQ] = useState('');
  const [muscle, setMuscle] = useState<MuscleGroup | 'all'>('all');
  const [equipment, setEquipment] = useState<Equipment | 'all'>('all');
  const [customOnly, setCustomOnly] = useState(false);
  const [creating, setCreating] = useState(false);

  const filtered = useMemo(() => {
    const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
    return (all ?? [])
      .filter((e) => (showArchived ? true : !e.archived))
      .filter((e) => !excludeIds?.includes(e.id))
      .filter((e) => (customOnly ? e.isCustom : true))
      .filter((e) => muscle === 'all' || e.primaryMuscles.includes(muscle) || e.secondaryMuscles.includes(muscle))
      .filter((e) => equipment === 'all' || e.equipment === equipment)
      .filter((e) => terms.every((t) => e.name.toLowerCase().includes(t)))
      .sort((a, b) => {
        // Primary-muscle matches before secondary when filtering by muscle
        if (muscle !== 'all') {
          const pa = a.primaryMuscles.includes(muscle) ? 0 : 1;
          const pb = b.primaryMuscles.includes(muscle) ? 0 : 1;
          if (pa !== pb) return pa - pb;
        }
        return a.name.localeCompare(b.name);
      });
  }, [all, q, muscle, equipment, customOnly, showArchived, excludeIds]);

  return (
    <div className="space-y-3">
      <div className="relative">
        <Search size={18} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500" />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar exercícios" className="pl-10" />
      </div>
      <div className="-mx-4 flex gap-1.5 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
        <Chip active={muscle === 'all'} onClick={() => setMuscle('all')}>
          Todos
        </Chip>
        {MUSCLE_GROUPS.map((m) => (
          <Chip key={m} active={muscle === m} onClick={() => setMuscle(m)}>
            {MUSCLE_LABEL[m]}
          </Chip>
        ))}
      </div>
      <div className="flex gap-2">
        <Select value={equipment} onChange={(e) => setEquipment(e.target.value as Equipment | 'all')} className="h-9 flex-1 text-sm">
          <option value="all">Todos os equipamentos</option>
          {EQUIPMENT.map((eq) => (
            <option key={eq} value={eq}>
              {EQUIPMENT_PT[eq]}
            </option>
          ))}
        </Select>
        <Chip active={customOnly} onClick={() => setCustomOnly((v) => !v)} className="h-9">
          Meus
        </Chip>
        <Button size="sm" className="h-9" onClick={() => setCreating(true)}>
          <Plus size={16} /> Novo
        </Button>
      </div>

      <ul className="divide-y divide-line/50 overflow-hidden rounded-2xl border border-line/60 bg-surface">
        {filtered.map((e) => (
          <li key={e.id} className="flex items-center">
            <button type="button" onClick={() => onSelect(e)} className="min-w-0 flex-1 px-4 py-3 text-left hover:bg-surface-2">
              <div className="flex items-center gap-2">
                <span className={`truncate font-medium ${e.archived ? 'text-zinc-500 line-through' : ''}`}>{e.name}</span>
                {e.isCustom && <span className="rounded bg-accent/15 px-1.5 text-[10px] font-bold uppercase text-accent">Meu</span>}
              </div>
              <div className="truncate text-xs text-muted">
                {EQUIPMENT_PT[e.equipment]} · {e.primaryMuscles.map((m) => MUSCLE_LABEL[m]).join(', ')}
                {e.secondaryMuscles.length > 0 && (
                  <span className="text-zinc-500"> + {e.secondaryMuscles.map((m) => MUSCLE_LABEL[m]).join(', ')}</span>
                )}
              </div>
            </button>
            {renderRight?.(e)}
          </li>
        ))}
        {all && filtered.length === 0 && <li className="px-4 py-8 text-center text-sm text-muted">Nenhum exercício encontrado.</li>}
      </ul>

      <ExerciseFormModal open={creating} onClose={() => setCreating(false)} onSaved={selectOnCreate ? onSelect : undefined} />
    </div>
  );
}

export function ExercisePickerModal({
  open,
  onClose,
  onPick,
  title = 'Adicionar exercício',
}: {
  open: boolean;
  onClose: () => void;
  onPick: (ex: Exercise) => void;
  title?: string;
}) {
  return (
    <Modal open={open} onClose={onClose} title={title}>
      {open && (
        <ExerciseBrowser
          onSelect={(ex) => {
            onPick(ex);
            onClose();
          }}
        />
      )}
    </Modal>
  );
}
