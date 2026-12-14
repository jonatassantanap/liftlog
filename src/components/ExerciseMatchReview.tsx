import { Check, Plus, Search } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import type { Exercise } from '../db/types';
import { draftExercise, matchExercise, type MatchStatus } from '../lib/exerciseMatch';
import { uid } from '../lib/id';
import { EQUIPMENT_PT, MUSCLE_LABEL } from '../lib/labels';
import type { NewExerciseSpec } from '../lib/programFormat';
import { ExercisePickerModal } from './ExerciseBrowser';
import { Button, Modal, cx } from './ui';

export type Resolution = { kind: 'existing'; id: string; status: MatchStatus } | { kind: 'new' };

export interface MatchRow {
  name: string;
  resolution: Resolution;
  /** Original automatic match, so the user can go back to it. */
  suggestedId?: string;
  suggestedStatus: MatchStatus;
  /** Optional context shown under the name (e.g. "412 sets"). */
  detail?: string;
}

/** Initial rows: automatic match against the library (an optional pre-mapping, e.g. from an AI, wins). */
export function buildMatchRows(
  names: Array<{ name: string; id?: string; detail?: string; mappedTo?: string }>,
  library: Exercise[],
): MatchRow[] {
  return names.map(({ name, id, detail, mappedTo }) => {
    let m = matchExercise(name, library, id);
    if (mappedTo) {
      const viaMap = matchExercise(mappedTo, library);
      if (viaMap.exerciseId && (viaMap.status === 'exact' || viaMap.status === 'alias')) m = { ...viaMap, name, status: 'alias' };
    }
    return {
      name,
      detail,
      suggestedId: m.exerciseId,
      suggestedStatus: m.status,
      resolution: m.exerciseId ? { kind: 'existing', id: m.exerciseId, status: m.status } : { kind: 'new' },
    };
  });
}

/** Resolve rows to exercise ids, creating drafts for "new" rows (not yet saved). */
export function resolveRows(rows: MatchRow[], hintFor?: (name: string) => NewExerciseSpec | undefined) {
  const ids = new Map<string, string>();
  const created: Exercise[] = [];
  const now = Date.now();
  for (const r of rows) {
    if (r.resolution.kind === 'existing') ids.set(r.name.toLowerCase(), r.resolution.id);
    else {
      const ex: Exercise = { ...draftExercise(r.name, hintFor?.(r.name)), id: `custom_${uid()}`, createdAt: now, updatedAt: now };
      created.push(ex);
      ids.set(r.name.toLowerCase(), ex.id);
    }
  }
  return { resolve: (name: string) => ids.get(name.trim().toLowerCase())!, created };
}

const STATUS_UI: Record<string, { label: string; cls: string }> = {
  exact: { label: 'Igual', cls: 'bg-accent/15 text-accent' },
  alias: { label: 'Igual', cls: 'bg-accent/15 text-accent' },
  fuzzy: { label: 'Conferir', cls: 'bg-amber-500/15 text-amber-400' },
  picked: { label: 'Escolhido', cls: 'bg-sky-500/15 text-sky-400' },
  new: { label: 'Novo', cls: 'bg-fuchsia-500/15 text-fuchsia-400' },
};

function rowState(r: MatchRow): keyof typeof STATUS_UI {
  if (r.resolution.kind === 'new') return 'new';
  if (r.resolution.id !== r.suggestedId) return 'picked';
  return r.resolution.status === 'fuzzy' ? 'fuzzy' : r.resolution.status === 'alias' ? 'alias' : 'exact';
}

const needsLook = (r: MatchRow) => ['fuzzy', 'new'].includes(rowState(r));

export function ExerciseMatchList({
  rows,
  setRows,
  library,
  hintFor,
  footer,
}: {
  rows: MatchRow[];
  setRows: (r: MatchRow[]) => void;
  library: Exercise[];
  hintFor?: (name: string) => NewExerciseSpec | undefined;
  footer?: ReactNode;
}) {
  const [editing, setEditing] = useState<MatchRow | null>(null);
  const [picking, setPicking] = useState<MatchRow | null>(null);
  const byId = useMemo(() => new Map(library.map((e) => [e.id, e])), [library]);
  const setResolution = (row: MatchRow, resolution: Resolution) => setRows(rows.map((r) => (r.name === row.name ? { ...r, resolution } : r)));
  const toCheck = rows.filter(needsLook).length;
  const sorted = [...rows].sort((a, b) => Number(needsLook(b)) - Number(needsLook(a)));

  return (
    <section className="space-y-2">
      <div className="flex items-baseline justify-between px-1">
        <h2 className="text-sm font-bold uppercase tracking-wide text-zinc-300">Exercícios</h2>
        <span className={cx('text-xs', toCheck ? 'text-amber-400' : 'text-muted')}>{toCheck ? `${toCheck} para conferir` : 'Tudo associado'}</span>
      </div>
      <ul className="divide-y divide-line/50 overflow-hidden rounded-2xl border border-line/60 bg-surface">
        {sorted.map((r) => {
          const st = rowState(r);
          const target = r.resolution.kind === 'existing' ? byId.get(r.resolution.id)?.name : `Criar “${r.name}”`;
          return (
            <li key={r.name}>
              <button type="button" onClick={() => setEditing(r)} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-surface-2">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm text-muted">
                    {r.name}
                    {r.detail && <span className="text-zinc-600"> · {r.detail}</span>}
                  </p>
                  <p className="truncate font-semibold">→ {target}</p>
                </div>
                <span className={cx('shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold uppercase', STATUS_UI[st].cls)}>{STATUS_UI[st].label}</span>
              </button>
            </li>
          );
        })}
      </ul>
      {footer ?? <p className="px-1 text-xs text-zinc-500">Toque num exercício para mudar a associação.</p>}

      <Modal open={!!editing} onClose={() => setEditing(null)} title={editing?.name ?? ''}>
        {editing && (
          <div className="grid gap-2">
            {editing.suggestedId && (
              <Button
                className="justify-start"
                onClick={() => {
                  setResolution(editing, { kind: 'existing', id: editing.suggestedId!, status: editing.suggestedStatus });
                  setEditing(null);
                }}
              >
                <Check size={18} /> Usar “{byId.get(editing.suggestedId)?.name}”
              </Button>
            )}
            <Button className="justify-start" onClick={() => (setPicking(editing), setEditing(null))}>
              <Search size={18} /> Escolher da minha biblioteca…
            </Button>
            <Button
              className="justify-start"
              onClick={() => {
                setResolution(editing, { kind: 'new' });
                setEditing(null);
              }}
            >
              <Plus size={18} /> Criar exercício novo “{editing.name}”
            </Button>
            {(() => {
              const d = draftExercise(editing.name, hintFor?.(editing.name));
              return (
                <p className="text-xs text-zinc-500">
                  O exercício novo seria: {EQUIPMENT_PT[d.equipment]}, {d.mechanic === 'compound' ? 'composto' : 'isolado'}
                  {d.primaryMuscles.length ? `, ${d.primaryMuscles.map((m) => MUSCLE_LABEL[m]).join(', ')}` : ''}. Dá para editar depois na
                  biblioteca de exercícios.
                </p>
              );
            })()}
          </div>
        )}
      </Modal>

      <ExercisePickerModal
        open={!!picking}
        title={`Associar “${picking?.name ?? ''}” a…`}
        onClose={() => setPicking(null)}
        onPick={(ex) => picking && setResolution(picking, { kind: 'existing', id: ex.id, status: 'exact' })}
      />
    </section>
  );
}
