import { Pencil, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { WeightChart } from '../components/WeightChart';
import { Button, Card, Empty, Field, IconButton, NumInput, Sheet, cx, inputClass } from '../components/ui';
import { addDays, formatShort, today, uid } from '../lib/dates';
import { fmt, fmtSigned, parseNum, toField } from '../lib/format';
import type { WeightLog } from '../lib/types';
import { useStore } from '../store';

type Range = 30 | 90 | 365 | 0;
const RANGES: { id: Range; label: string }[] = [
  { id: 30, label: '30 dias' },
  { id: 90, label: '90 dias' },
  { id: 365, label: '1 ano' },
  { id: 0, label: 'Tudo' },
];

function WeightFields({ initial, onSubmit, submitLabel, onCancel, onDelete }: { initial?: WeightLog; onSubmit: (w: Omit<WeightLog, 'id'>) => string | null; submitLabel: string; onCancel?: () => void; onDelete?: () => void }) {
  const [date, setDate] = useState(initial?.date ?? today());
  const [kg, setKg] = useState(toField(initial?.weightKg ?? null, 2));
  const [bf, setBf] = useState(toField(initial?.bodyFatPct ?? null, 1));
  const [note, setNote] = useState(initial?.note ?? '');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const submit = () => {
    const w = parseNum(kg);
    if (w === null || w <= 0 || w > 400) return setMsg({ ok: false, text: 'Informe um peso válido em kg.' });
    const b = parseNum(bf);
    if (b !== null && (b < 0 || b > 80)) return setMsg({ ok: false, text: '% de gordura deve estar entre 0 e 80.' });
    const res = onSubmit({ date, weightKg: Math.round(w * 100) / 100, bodyFatPct: b, note: note.trim() });
    if (!initial) {
      setKg('');
      setBf('');
      setNote('');
    }
    setMsg(res ? { ok: true, text: res } : null);
  };

  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <Field label="Data">
          <input type="date" className={inputClass} value={date} max={addDays(today(), 1)} onChange={(e) => e.target.value && setDate(e.target.value)} />
        </Field>
        <Field label="Peso">
          <NumInput value={kg} onChange={setKg} suffix="kg" placeholder="0,0" />
        </Field>
        <Field label="% gordura (opcional)">
          <NumInput value={bf} onChange={setBf} suffix="%" />
        </Field>
      </div>
      <Field label="Observação (opcional)">
        <input className={inputClass} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ex.: em jejum, após treino" />
      </Field>
      {msg && (
        <p role="status" className={cx('rounded-xl px-3 py-2 text-sm', msg.ok ? 'bg-brand-50 text-brand-800' : 'bg-red-50 text-red-700')}>
          {msg.text}
        </p>
      )}
      <div className="flex gap-2">
        {onDelete && (
          <Button variant="danger" onClick={onDelete}>
            Excluir
          </Button>
        )}
        {onCancel && (
          <Button variant="ghost" className="ml-auto" onClick={onCancel}>
            Cancelar
          </Button>
        )}
        <Button type="submit" variant="primary" className={onCancel ? '' : 'w-full sm:w-auto'}>
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}

export function Weight() {
  const { data, update } = useStore();
  const [range, setRange] = useState<Range>(90);
  const [editing, setEditing] = useState<WeightLog | null>(null);

  const sorted = useMemo(() => [...data.weights].sort((a, b) => b.date.localeCompare(a.date)), [data.weights]);
  const inRange = useMemo(() => (range === 0 ? sorted : sorted.filter((w) => w.date >= addDays(today(), -range))), [sorted, range]);
  const latest = sorted[0];
  const first = inRange[inRange.length - 1];

  const add = (w: Omit<WeightLog, 'id'>): string => {
    const existing = data.weights.find((x) => x.date === w.date);
    update((d) => ({
      ...d,
      weights: existing ? d.weights.map((x) => (x.id === existing.id ? { ...x, ...w } : x)) : [...d.weights, { id: uid(), ...w }],
    }));
    return existing ? `Registro de ${formatShort(w.date)} atualizado.` : `Peso de ${formatShort(w.date)} registrado.`;
  };

  const saveEdit = (w: Omit<WeightLog, 'id'>): null => {
    if (!editing) return null;
    update((d) => ({
      ...d,
      // Se mudou a data para um dia que já tinha registro, o outro é substituído (1 registro por dia).
      weights: d.weights.filter((x) => x.id === editing.id || x.date !== w.date).map((x) => (x.id === editing.id ? { ...x, ...w } : x)),
    }));
    setEditing(null);
    return null;
  };

  const remove = (w: WeightLog) => {
    if (!confirm(`Excluir o registro de ${formatShort(w.date)} (${fmt(w.weightKg, 1)} kg)?`)) return;
    update((d) => ({ ...d, weights: d.weights.filter((x) => x.id !== w.id) }));
    setEditing(null);
  };

  return (
    <div className="space-y-4">
      <Card title="Registrar peso corporal">
        <WeightFields onSubmit={add} submitLabel="Salvar registro" />
        <p className="mt-3 text-xs text-slate-500">Os registros de peso não alteram o seu TMB manual. Use-os em Ajustes como referência, se quiser.</p>
      </Card>

      <Card title="Evolução">
        {sorted.length === 0 ? (
          <Empty>Registre seu peso para ver o gráfico.</Empty>
        ) : (
          <>
            <div className="mb-3 grid grid-cols-2 gap-2 text-sm">
              <div className="rounded-xl bg-slate-50 p-3">
                <div className="text-xs text-slate-500">Último ({formatShort(latest.date)})</div>
                <div className="tabular text-xl font-bold">{fmt(latest.weightKg, 1)} kg</div>
                {latest.bodyFatPct != null && <div className="tabular text-xs text-slate-600">{fmt(latest.bodyFatPct, 1)}% gordura</div>}
              </div>
              <div className="rounded-xl bg-slate-50 p-3">
                <div className="text-xs text-slate-500">Variação no período</div>
                <div className="tabular text-xl font-bold">{inRange.length > 1 && first ? `${fmtSigned(inRange[0].weightKg - first.weightKg, 1)} kg` : '—'}</div>
                <div className="text-xs text-slate-600">{inRange.length} registro(s)</div>
              </div>
            </div>
            <div className="mb-2 flex flex-wrap gap-1" role="group" aria-label="Período do gráfico">
              {RANGES.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  aria-pressed={range === r.id}
                  onClick={() => setRange(r.id)}
                  className={cx('rounded-full px-3 py-1.5 text-sm', range === r.id ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200')}
                >
                  {r.label}
                </button>
              ))}
            </div>
            {inRange.length === 0 ? <Empty>Sem registros neste período.</Empty> : <WeightChart logs={inRange} />}
          </>
        )}
      </Card>

      {sorted.length > 0 && (
        <Card title="Histórico">
          <ul className="divide-y divide-slate-100">
            {sorted.map((w, i) => {
              const prev = sorted[i + 1];
              return (
                <li key={w.id} className="flex items-center gap-2 py-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline gap-2">
                      <span className="tabular font-semibold">{fmt(w.weightKg, 2)} kg</span>
                      {prev && <span className="tabular text-xs text-slate-500">{fmtSigned(w.weightKg - prev.weightKg, 1)}</span>}
                      {w.bodyFatPct != null && <span className="tabular text-xs text-slate-600">· {fmt(w.bodyFatPct, 1)}% gord.</span>}
                    </div>
                    <div className="truncate text-xs text-slate-500">
                      {formatShort(w.date)}
                      {w.note && ` · ${w.note}`}
                    </div>
                  </div>
                  <IconButton label="Editar" onClick={() => setEditing(w)}>
                    <Pencil className="size-4" />
                  </IconButton>
                  <IconButton label="Excluir" onClick={() => remove(w)} className="text-red-600 hover:bg-red-50">
                    <Trash2 className="size-4" />
                  </IconButton>
                </li>
              );
            })}
          </ul>
        </Card>
      )}

      {editing && (
        <Sheet open title="Editar registro de peso" onClose={() => setEditing(null)}>
          <WeightFields initial={editing} onSubmit={saveEdit} submitLabel="Salvar" onCancel={() => setEditing(null)} onDelete={() => remove(editing)} />
        </Sheet>
      )}
    </div>
  );
}
