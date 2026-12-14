import { useLiveQuery } from 'dexie-react-hooks';
import { Camera, Check, Columns2, ImagePlus, Loader2, Scale, Trash2, X } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { WeightTrend } from '../components/charts';
import { SettingsButton } from '../components/BottomNav';
import { Button, Card, Chip, DecimalInput, EmptyState, Field, IconButton, Input, Modal, NumberInput, PageHeader, Select, cx } from '../components/ui';
import { fmtNum, fmtSigned, parseNum, toField } from '../lib/num';
import { db } from '../db/db';
import { useSettings } from '../db/hooks';
import type { PhotoPose, ProgressPhoto } from '../db/types';
import { uid } from '../lib/id';
import { resizeImage, useObjectUrl } from '../lib/images';
import { DAY, isoDate, parseIsoDate } from '../lib/stats';
import { weekLabel, weeklyWeightBlocks } from '../lib/weeks';

const POSES: PhotoPose[] = ['front', 'side', 'back', 'other'];
const POSE_LABEL: Record<PhotoPose, string> = { front: 'Frente', side: 'Lado', back: 'Costas', other: 'Outra' };
const fmtDate = (d: string) => new Date(parseIsoDate(d)).toLocaleDateString('pt-BR', { day: 'numeric', month: 'short', year: 'numeric' });

export default function BodyPage() {
  const [tab, setTab] = useState<'weight' | 'photos'>('weight');
  return (
    <>
      <PageHeader title="Corpo" right={<SettingsButton />} />
      <div className="sticky top-14 z-10 border-b border-line/60 bg-bg/95 backdrop-blur">
        <div className="mx-auto flex max-w-2xl gap-1 px-4 py-2">
          {(['weight', 'photos'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTab(t)}
              className={cx('flex flex-1 items-center justify-center gap-2 rounded-lg py-2 text-sm font-semibold', tab === t ? 'bg-zinc-100 text-zinc-900' : 'text-zinc-400')}
            >
              {t === 'weight' ? <Scale size={16} /> : <Camera size={16} />}
              {t === 'weight' ? 'Peso' : 'Fotos'}
            </button>
          ))}
        </div>
      </div>
      <main className="mx-auto max-w-2xl space-y-4 px-4 py-4">{tab === 'weight' ? <WeightTab /> : <PhotosTab />}</main>
    </>
  );
}

// ---------------------------------------------------------------- bodyweight

const RANGES = [
  { key: '1m', label: '1M', days: 31 },
  { key: '3m', label: '3M', days: 92 },
  { key: '1y', label: '1A', days: 366 },
  { key: 'all', label: 'Tudo', days: Infinity },
] as const;

function WeightTab() {
  const unit = useSettings().unit;
  const entries = useLiveQuery(() => db.bodyweights.orderBy('date').toArray(), []);
  const [date, setDate] = useState(isoDate(Date.now()));
  const existing = entries?.find((e) => e.date === date);
  const [value, setValue] = useState<number | undefined>(undefined);
  const [fat, setFat] = useState<string | undefined>(undefined);
  const [note, setNote] = useState<string | undefined>(undefined);
  const [range, setRange] = useState<(typeof RANGES)[number]['key']>('3m');

  const today = isoDate(Date.now());
  // Sunday–Saturday blocks: a finished week's average never drifts like a rolling 7-day one.
  const blocks = useMemo(() => weeklyWeightBlocks(entries ?? [], today), [entries, today]);
  const series = useMemo(
    () => blocks.flatMap((b) => b.entries.map((e) => ({ date: e.date, t: parseIsoDate(e.date), weight: e.weight, avg: b.avg, bodyFat: e.bodyFat, note: e.note }))),
    [blocks],
  );
  const days = RANGES.find((r) => r.key === range)!.days;
  const shown = series.filter((p) => !Number.isFinite(days) || p.t >= Date.now() - days * DAY);
  const latest = series[series.length - 1];
  const current = blocks.find((b) => !b.closed);
  const lastClosed = [...blocks].reverse().find((b) => b.closed);

  const save = async () => {
    const w = value ?? existing?.weight;
    if (!w || w <= 0) return;
    const fatText = fat ?? toField(existing?.bodyFat, 1);
    const bf = parseNum(fatText);
    const noteText = (note ?? existing?.note ?? '').trim();
    await db.bodyweights.put({
      id: existing?.id ?? uid(),
      date,
      weight: Math.round(w * 100) / 100,
      bodyFat: bf != null && bf > 0 && bf < 80 ? bf : undefined,
      note: noteText || undefined,
    });
    setValue(undefined);
    setFat(undefined);
    setNote(undefined);
  };

  return (
    <>
      <Card className="space-y-3">
        <div className="grid grid-cols-[1fr_1fr] gap-2">
          <Field label={`Peso (${unit})`}>
            <NumberInput
              value={value ?? existing?.weight}
              onValue={setValue}
              step={0.1}
              min={0}
              placeholder={latest ? String(latest.weight).replace('.', ',') : ''}
              className="h-12 text-xl font-bold"
              onKeyDown={(e) => e.key === 'Enter' && save()}
            />
          </Field>
          <Field label="Data">
            <Input
              type="date"
              value={date}
              max={isoDate(Date.now())}
              onChange={(e) => {
                if (!e.target.value) return;
                setDate(e.target.value);
                setFat(undefined);
                setNote(undefined);
              }}
              className="h-12"
            />
          </Field>
          <Field label="% gordura (opcional)">
            <DecimalInput value={fat ?? toField(existing?.bodyFat, 1)} onText={setFat} suffix="%" />
          </Field>
          <Field label="Observação (opcional)">
            <Input value={note ?? existing?.note ?? ''} onChange={(e) => setNote(e.target.value)} placeholder="Ex.: em jejum" />
          </Field>
        </div>
        <Button variant="primary" className="w-full" onClick={save} disabled={!(value ?? existing?.weight)}>
          <Check size={18} /> {existing ? 'Atualizar' : 'Registrar peso'}
        </Button>
      </Card>

      {!entries?.length ? (
        <EmptyState icon={<Scale size={48} />} title="Nenhuma pesagem ainda" body="Registre o peso algumas vezes por semana (no mesmo horário). A média de cada semana (domingo a sábado) suaviza as oscilações de água do dia a dia. O peso não altera o seu TMB da Nutrição." />
      ) : (
        <>
          <div className="grid grid-cols-3 gap-2 text-center">
            <Tile label="Último" value={latest ? fmtNum(latest.weight, 2) : '—'} sub={latest ? new Date(parseIsoDate(latest.date)).toLocaleDateString('pt-BR', { day: 'numeric', month: 'short' }) : ''} />
            <Tile
              label="Esta semana"
              value={current ? fmtNum(current.avg, 2) : '—'}
              sub={current ? `parcial (${current.count})` : 'sem pesagens'}
            />
            <Tile
              label="Semana passada"
              value={lastClosed ? fmtNum(lastClosed.avg, 2) : '—'}
              sub={lastClosed?.change != null ? `${fmtSigned(lastClosed.change, 2)} vs a anterior` : lastClosed ? weekLabel(lastClosed.start) : 'nenhuma fechada'}
            />
          </div>

          <Card className="space-y-2">
            <div className="flex gap-1.5">
              {RANGES.map((r) => (
                <Chip key={r.key} active={range === r.key} onClick={() => setRange(r.key)}>
                  {r.label}
                </Chip>
              ))}
            </div>
            {shown.length ? <WeightTrend data={shown} unit={unit} /> : <p className="py-10 text-center text-sm text-muted">Nenhuma pesagem neste período.</p>}
          </Card>

          <section className="space-y-2">
            <h2 className="px-1 text-sm font-bold uppercase tracking-wide text-zinc-300">Semanas (domingo a sábado)</h2>
            {[...blocks].reverse().slice(0, 26).map((b) => (
              <div key={b.start} className="overflow-hidden rounded-2xl border border-line/60 bg-surface">
                <div className="flex items-baseline gap-2 border-b border-line/50 bg-surface-2/50 px-4 py-2">
                  <span className="min-w-0 flex-1 text-sm font-bold">
                    {weekLabel(b.start)}
                    {!b.closed && <span className="ml-2 text-xs font-semibold text-accent">em andamento</span>}
                  </span>
                  <span className="text-sm font-black tabular-nums">
                    {fmtNum(b.avg, 2)} {unit}
                  </span>
                  <span className="w-16 text-right text-xs text-muted tabular-nums">{b.change != null ? fmtSigned(b.change, 2) : ''}</span>
                </div>
                <ul className="divide-y divide-line/40">
                  {[...b.entries].reverse().map((e) => (
                    <li key={e.id} className="flex items-center gap-3 px-4 py-1.5">
                      <button type="button" className="min-w-0 flex-1 text-left text-sm" onClick={() => setDate(e.date)}>
                        {fmtDate(e.date)}
                        {(e.bodyFat != null || e.note) && (
                          <span className="block truncate text-xs text-muted">
                            {e.bodyFat != null && `${fmtNum(e.bodyFat, 1)}% gordura`}
                            {e.bodyFat != null && e.note && ' · '}
                            {e.note}
                          </span>
                        )}
                      </button>
                      <span className="font-semibold tabular-nums">
                        {fmtNum(e.weight, 2)} {unit}
                      </span>
                      <IconButton
                        label="Excluir pesagem"
                        onClick={async () => {
                          if (confirm(`Excluir ${fmtNum(e.weight, 2)} ${unit} de ${fmtDate(e.date)}?`)) await db.bodyweights.delete(e.id);
                        }}
                      >
                        <Trash2 size={16} />
                      </IconButton>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </section>
        </>
      )}
    </>
  );
}

function Tile({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="rounded-2xl border border-line/60 bg-surface p-3">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">{label}</p>
      <p className="text-2xl font-black tabular-nums">{value}</p>
      <p className="text-xs leading-tight text-muted">{sub}</p>
    </div>
  );
}

// ---------------------------------------------------------------- photos

function PhotosTab() {
  const photos = useLiveQuery(() => db.photos.orderBy('date').reverse().toArray(), []);
  const weights = useLiveQuery(() => db.bodyweights.toArray(), []);
  const unit = useSettings().unit;
  const fileRef = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<File | null>(null);
  const [pose, setPose] = useState<PhotoPose | 'all'>('all');
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [comparing, setComparing] = useState(false);
  const [viewing, setViewing] = useState<ProgressPhoto | null>(null);

  const shown = (photos ?? []).filter((p) => pose === 'all' || p.pose === pose);
  const byDate = new Map<string, ProgressPhoto[]>();
  for (const p of shown) byDate.set(p.date, [...(byDate.get(p.date) ?? []), p]);

  /** Bodyweight on (or nearest within 3 days of) a date. */
  const weightOn = (date: string) => {
    const t = parseIsoDate(date);
    const near = (weights ?? [])
      .map((w) => ({ w, d: Math.abs(parseIsoDate(w.date) - t) }))
      .filter((x) => x.d <= 3 * DAY)
      .sort((a, b) => a.d - b.d)[0];
    return near ? `${fmtNum(near.w.weight, 1)} ${unit}` : undefined;
  };

  const toggle = (id: string) =>
    setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : s.length >= 4 ? s : [...s, id]));
  const compareSet = selected.map((id) => photos?.find((p) => p.id === id)).filter((p): p is ProgressPhoto => !!p).sort((a, b) => a.date.localeCompare(b.date));

  return (
    <>
      <div className="flex gap-2">
        <Button variant="primary" className="flex-1" onClick={() => fileRef.current?.click()}>
          <ImagePlus size={18} /> Adicionar foto
        </Button>
        <Button
          className={cx(selecting && 'ring-2 ring-accent')}
          disabled={(photos?.length ?? 0) < 2}
          onClick={() => {
            setSelecting((v) => !v);
            setSelected([]);
          }}
        >
          <Columns2 size={18} /> {selecting ? 'Cancelar' : 'Comparar'}
        </Button>
      </div>
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.[0]) setPending(e.target.files[0]);
          e.target.value = '';
        }}
      />
      <p className="text-xs text-zinc-500">As fotos ficam só neste celular (reduzidas para economizar espaço). Mesmo lugar, luz e horário deixam a comparação justa.</p>

      {selecting && (
        <div className="sticky top-28 z-10 flex items-center gap-2 rounded-xl border border-accent/50 bg-surface p-2 text-sm">
          <span className="flex-1 px-1">Escolha 2–4 fotos ({selected.length}/4)</span>
          <Button size="sm" variant="primary" disabled={selected.length < 2} onClick={() => setComparing(true)}>
            Comparar
          </Button>
        </div>
      )}

      <div className="flex gap-1.5">
        <Chip active={pose === 'all'} onClick={() => setPose('all')}>
          Todas
        </Chip>
        {POSES.map((p) => (
          <Chip key={p} active={pose === p} onClick={() => setPose(p)}>
            {POSE_LABEL[p]}
          </Chip>
        ))}
      </div>

      {photos && !photos.length && (
        <EmptyState icon={<Camera size={48} />} title="Nenhuma foto ainda" body="Tire fotos de frente, lado e costas a cada poucas semanas para ver mudanças que a balança não mostra." />
      )}

      {[...byDate.entries()].map(([date, ps]) => (
        <section key={date} className="space-y-1.5">
          <h3 className="px-1 text-xs font-semibold text-muted">
            {fmtDate(date)}
            {weightOn(date) && ` · ${weightOn(date)}`}
          </h3>
          <div className="grid grid-cols-3 gap-1.5">
            {ps.map((p) => (
              <Thumb
                key={p.id}
                photo={p}
                selected={selected.indexOf(p.id)}
                onClick={() => (selecting ? toggle(p.id) : setViewing(p))}
              />
            ))}
          </div>
        </section>
      ))}

      <AddPhotoModal file={pending} onClose={() => setPending(null)} />

      <Modal open={!!viewing} onClose={() => setViewing(null)} title={viewing ? `${POSE_LABEL[viewing.pose]} · ${fmtDate(viewing.date)}` : ''}>
        {viewing && (
          <div className="space-y-3">
            <FullPhoto photo={viewing} />
            {viewing.note && <p className="text-sm text-zinc-300">{viewing.note}</p>}
            <Button
              variant="danger"
              className="w-full"
              onClick={async () => {
                if (!confirm('Excluir esta foto?')) return;
                await db.photos.delete(viewing.id);
                setViewing(null);
              }}
            >
              <Trash2 size={18} /> Excluir foto
            </Button>
          </div>
        )}
      </Modal>

      {comparing && (
        <div className="fixed inset-0 z-50 flex flex-col bg-black" role="dialog" aria-modal="true" aria-label="Comparar fotos">
          <div className="pt-safe flex items-center gap-2 px-3 py-2">
            <p className="flex-1 font-bold">Comparar</p>
            <IconButton label="Fechar" onClick={() => setComparing(false)}>
              <X size={22} />
            </IconButton>
          </div>
          <div className={cx('grid min-h-0 flex-1 gap-1 p-1', compareSet.length === 2 ? 'grid-cols-2' : compareSet.length === 3 ? 'grid-cols-3' : 'grid-cols-2 grid-rows-2')}>
            {compareSet.map((p, i) => {
              const days = Math.round((parseIsoDate(p.date) - parseIsoDate(compareSet[0].date)) / DAY);
              return (
                <figure key={p.id} className="relative min-h-0 overflow-hidden rounded-lg bg-zinc-900">
                  <FullPhoto photo={p} fill />
                  <figcaption className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 to-transparent p-2 text-xs">
                    <p className="font-bold">{fmtDate(p.date)}</p>
                    <p className="text-zinc-300">
                      {i === 0 ? 'Início' : `+${days} dias`}
                      {weightOn(p.date) && ` · ${weightOn(p.date)}`}
                    </p>
                  </figcaption>
                </figure>
              );
            })}
          </div>
          <div className="pb-safe" />
        </div>
      )}
    </>
  );
}

function Thumb({ photo, selected, onClick }: { photo: ProgressPhoto; selected: number; onClick: () => void }) {
  const url = useObjectUrl(photo.thumb ?? photo.blob);
  return (
    <button type="button" onClick={onClick} className={cx('relative aspect-[3/4] overflow-hidden rounded-lg bg-surface', selected >= 0 && 'ring-3 ring-accent')}>
      {url && <img src={url} alt={`Foto ${POSE_LABEL[photo.pose]} ${photo.date}`} className="h-full w-full object-cover" loading="lazy" />}
      <span className="absolute left-1 top-1 rounded bg-black/60 px-1.5 text-[10px] font-semibold uppercase">{POSE_LABEL[photo.pose]}</span>
      {selected >= 0 && (
        <span className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-full bg-accent text-xs font-black text-accent-ink">{selected + 1}</span>
      )}
    </button>
  );
}

function FullPhoto({ photo, fill }: { photo: ProgressPhoto; fill?: boolean }) {
  const url = useObjectUrl(photo.blob);
  return url ? (
    <img src={url} alt={`Foto ${POSE_LABEL[photo.pose]} ${photo.date}`} className={fill ? 'h-full w-full object-contain' : 'max-h-[65dvh] w-full rounded-lg object-contain'} />
  ) : null;
}

function AddPhotoModal({ file, onClose }: { file: File | null; onClose: () => void }) {
  const [date, setDate] = useState(isoDate(Date.now()));
  const [pose, setPose] = useState<PhotoPose>('front');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const preview = useObjectUrl(file ?? undefined);

  const save = async () => {
    if (!file) return;
    setBusy(true);
    setError('');
    try {
      const [blob, thumb] = await Promise.all([resizeImage(file, 1600, 0.85), resizeImage(file, 400, 0.75)]);
      await db.photos.add({ id: uid(), date, pose, blob, thumb, note: note.trim() || undefined, createdAt: Date.now() });
      setNote('');
      onClose();
    } catch (e) {
      setError(`Não consegui ler essa imagem (${(e as Error).message}). Tente um JPEG ou PNG.`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={!!file}
      onClose={onClose}
      title="Adicionar foto de progresso"
      footer={
        <Button variant="primary" className="flex-1" disabled={busy} onClick={save}>
          {busy ? <Loader2 size={18} className="animate-spin" /> : <Check size={18} />} Salvar
        </Button>
      }
    >
      <div className="space-y-3">
        {preview && <img src={preview} alt="Prévia" className="mx-auto max-h-64 rounded-lg object-contain" />}
        <div className="grid grid-cols-2 gap-2">
          <Field label="Data">
            <Input type="date" value={date} max={isoDate(Date.now())} onChange={(e) => e.target.value && setDate(e.target.value)} />
          </Field>
          <Field label="Pose">
            <Select value={pose} onChange={(e) => setPose(e.target.value as PhotoPose)}>
              {POSES.map((p) => (
                <option key={p} value={p}>
                  {POSE_LABEL[p]}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <Field label="Observação (opcional)">
          <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ex.: fim do cutting, manhã, em jejum" />
        </Field>
        {error && <p className="text-sm text-danger">{error}</p>}
      </div>
    </Modal>
  );
}
