import { Minus, Plus } from 'lucide-react';
import { useState } from 'react';
import { useSettings } from '../db/hooks';
import { calculatePlates, smallestJump } from '../lib/plates';
import { buildWarmups } from '../lib/warmup';
import { Button, Field, Modal, NumberInput, Select, cx } from './ui';

const PLATE_COLORS: Array<[number, string]> = [
  [25, 'bg-red-500'],
  [20, 'bg-blue-500'],
  [15, 'bg-yellow-400'],
  [10, 'bg-green-500'],
  [5, 'bg-zinc-100'],
  [2.5, 'bg-red-400'],
  [0, 'bg-zinc-400'],
];

function plateStyle(w: number, unit: string) {
  // Normalise lb plates onto the kg colour/size scale.
  const kg = unit === 'lb' ? w * 0.4536 : w;
  const color = PLATE_COLORS.find(([min]) => kg >= min - 0.01)?.[1] ?? 'bg-zinc-400';
  const h = Math.max(28, Math.min(96, 28 + kg * 2.8));
  const width = kg >= 10 ? 14 : 10;
  return { color, h, width };
}

export function PlateBar({ perSide, unit }: { perSide: number[]; unit: string }) {
  return (
    <div className="flex h-24 items-center" aria-label={`Por lado: ${perSide.join(', ') || 'barra vazia'}`}>
      <div className="h-3 w-6 rounded-l bg-zinc-500" />
      <div className="h-5 w-2 bg-zinc-400" />
      {perSide.map((p, i) => {
        const s = plateStyle(p, unit);
        return <div key={i} className={cx('mx-px rounded-sm', s.color)} style={{ height: s.h, width: s.width }} title={`${p}`} />;
      })}
      <div className="h-3 flex-1 rounded-r bg-zinc-500" />
    </div>
  );
}

export function PlateCalculatorModal({ open, onClose, initialWeight }: { open: boolean; onClose: () => void; initialWeight?: number }) {
  return (
    <Modal open={open} onClose={onClose} title="Calculadora de anilhas">
      {open && <Body initialWeight={initialWeight} />}
    </Modal>
  );
}

function Body({ initialWeight }: { initialWeight?: number }) {
  const s = useSettings();
  const [target, setTarget] = useState<number | undefined>(initialWeight || (s.unit === 'kg' ? 60 : 135));
  const [barId, setBarId] = useState(s.defaultBarbellId);
  const bar = s.barbells.find((b) => b.id === barId) ?? s.barbells[0];
  const step = smallestJump(s.plates) || (s.unit === 'kg' ? 2.5 : 5);
  const res = calculatePlates(target ?? 0, bar?.weight ?? 0, s.plates);
  const template = s.warmupTemplates.find((t) => t.basis !== 'trainingMax') ?? s.warmupTemplates[0];
  const ramp = target ? buildWarmups({ ...template, basis: 'working' }, { workingWeight: target, barWeight: bar?.weight ?? 0, step }) : [];

  const counts = res.perSide.reduce<Record<string, number>>((m, p) => ((m[p] = (m[p] ?? 0) + 1), m), {});

  return (
    <div className="space-y-4">
      <div className="flex items-end gap-2">
        <Button className="h-14 w-14" onClick={() => setTarget((t) => Math.max(0, (t ?? 0) - step))} aria-label="Diminuir">
          <Minus />
        </Button>
        <Field label={`Carga alvo (${s.unit})`}>
          <NumberInput value={target} onValue={setTarget} step={step} className="h-14 text-2xl font-black" />
        </Field>
        <Button className="h-14 w-14" onClick={() => setTarget((t) => (t ?? 0) + step)} aria-label="Aumentar">
          <Plus />
        </Button>
      </div>
      <Field label="Barra">
        <Select value={barId} onChange={(e) => setBarId(e.target.value)}>
          {s.barbells.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name} ({b.weight} {s.unit})
            </option>
          ))}
        </Select>
      </Field>

      <div className="rounded-2xl bg-bg p-4">
        <PlateBar perSide={res.perSide} unit={s.unit} />
        <p className="mt-2 text-center text-lg font-bold">
          {res.perSide.length
            ? Object.entries(counts)
                .sort((a, b) => Number(b[0]) - Number(a[0]))
                .map(([w, n]) => `${n > 1 ? `${n}×` : ''}${w}`)
                .join(' + ')
            : 'Barra vazia'}{' '}
          <span className="text-sm font-medium text-muted">por lado</span>
        </p>
        {res.belowBar && <p className="text-center text-sm text-amber-400">A carga alvo é menor que a barra.</p>}
        {res.remainder > 0 && !res.belowBar && (
          <p className="text-center text-sm text-amber-400">
            Mais perto possível com suas anilhas: {res.achieved} {s.unit} (faltam {res.remainder})
          </p>
        )}
      </div>

      {ramp.length > 0 && (
        <div>
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">Aquecimento ({template.name})</p>
          <ul className="divide-y divide-line/50 rounded-xl border border-line/60">
            {ramp.map((w, i) => {
              const r = calculatePlates(w.weight, bar?.weight ?? 0, s.plates);
              return (
                <li key={i} className="flex items-center justify-between px-3 py-2 text-sm">
                  <span className="font-semibold tabular-nums">
                    {r.achieved} × {w.reps}
                  </span>
                  <span className="text-muted">{r.perSide.length ? r.perSide.join(' + ') : 'barra'} /lado</span>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
