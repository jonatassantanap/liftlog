import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowLeft, Pencil, Trophy } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Bars, TimeLine } from '../components/charts';
import { ExerciseFormModal } from '../components/ExerciseForm';
import { Card, Chip, EmptyState, IconButton, PageHeader, cx } from '../components/ui';
import { db } from '../db/db';
import { useSettings } from '../db/hooks';
import { e1rm as calcE1rm } from '../lib/e1rm';
import { exerciseSessions, personalRecords, repMaxTable, PR_LABEL } from '../lib/stats';

const RANGES = [
  { key: '3m', label: '3M', days: 91 },
  { key: '6m', label: '6M', days: 182 },
  { key: '1y', label: '1Y', days: 365 },
  { key: 'all', label: 'All', days: Infinity },
] as const;

const METRICS = [
  { key: 'e1rm', label: 'e1RM' },
  { key: 'top', label: 'Top set' },
  { key: 'volume', label: 'Volume' },
] as const;

const fmtDate = (t: number) => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

export default function ExerciseStatsPage() {
  const { id = '' } = useParams();
  const settings = useSettings();
  const unit = settings.unit;
  const [range, setRange] = useState<(typeof RANGES)[number]['key']>('6m');
  const [metric, setMetric] = useState<(typeof METRICS)[number]['key']>('e1rm');
  const [editing, setEditing] = useState(false);

  const data = useLiveQuery(async () => {
    const ex = await db.exercises.get(id);
    const logs = await db.setLogs.where('exerciseId').equals(id).toArray();
    const ws = await db.workouts.bulkGet([...new Set(logs.map((l) => l.workoutId))]);
    const workouts = new Map(ws.filter((w) => !!w && w.status === 'completed').map((w) => [w!.id, w!]));
    const done = logs.filter((l) => l.completed && workouts.has(l.workoutId));
    return { ex: ex ?? null, logs: done, workouts };
  }, [id]);

  const view = useMemo(() => {
    if (!data) return null;
    // Recompute e1RM with the current formula so charts follow the setting.
    const logs = data.logs.map((l) => (l.type === 'warmup' ? l : { ...l, e1rm: Math.round(calcE1rm(l.weight, l.reps, settings.e1rmFormula) * 10) / 10 }));
    const sessions = exerciseSessions(logs, data.workouts);
    const baseline = settings.prBaselineDate ? new Date(`${settings.prBaselineDate}T00:00:00`).getTime() : 0;
    const prLogs = logs.filter((l) => (l.completedAt ?? 0) >= baseline);
    const days = RANGES.find((r) => r.key === range)!.days;
    const since = Number.isFinite(days) ? Date.now() - days * 864e5 : 0;
    const shown = sessions.filter((s) => s.date >= since);
    return {
      sessions,
      shown,
      records: personalRecords(prLogs, exerciseSessions(prLogs, data.workouts)),
      repMax: repMaxTable(prLogs, 10),
    };
  }, [data, range, settings.e1rmFormula, settings.prBaselineDate]);

  if (data === undefined || !view) return null;
  const name = data.ex?.name ?? 'Exercise';
  const r = view.records;
  const bySessionDate = new Map(view.shown.map((s) => [s.date, s]));

  return (
    <>
      <PageHeader
        left={
          <Link to="/progress" className="-ml-2 inline-flex h-9 w-9 items-center justify-center rounded-lg hover:bg-surface-2" aria-label="Back">
            <ArrowLeft size={20} />
          </Link>
        }
        title={name}
        right={
          data.ex && (
            <IconButton label="Edit exercise" onClick={() => setEditing(true)}>
              <Pencil size={18} />
            </IconButton>
          )
        }
      />
      <main className="mx-auto max-w-2xl space-y-4 px-4 py-4">
        {view.sessions.length === 0 ? (
          <EmptyState icon={<Trophy size={48} />} title="No sets logged yet" body="Charts and records appear after your first workout with this exercise." />
        ) : (
          <>
            {/* Records */}
            <div className="grid grid-cols-3 gap-2">
              <Record label="Best e1RM" value={r.e1rm ? `${Math.round(r.e1rm.e1rm ?? 0)}` : '—'} sub={r.e1rm ? `${r.e1rm.weight}×${r.e1rm.reps}` : ''} unit={unit} />
              <Record label="Heaviest" value={r.weight ? `${r.weight.weight}` : '—'} sub={r.weight ? `× ${r.weight.reps}` : ''} unit={unit} />
              <Record label="Most reps" value={r.reps ? `${r.reps.reps}` : '—'} sub={r.reps ? `@ ${r.reps.weight} ${unit}` : ''} />
            </div>
            {settings.prBaselineDate && (
              <p className="text-center text-xs text-muted">Records since {fmtDate(new Date(`${settings.prBaselineDate}T00:00:00`).getTime())} (PR baseline in Settings)</p>
            )}

            {/* Chart */}
            <Card className="space-y-3">
              <div className="flex rounded-lg bg-bg p-0.5">
                {METRICS.map((m) => (
                  <button
                    key={m.key}
                    type="button"
                    onClick={() => setMetric(m.key)}
                    className={cx('flex-1 rounded-md py-1.5 text-sm font-semibold', metric === m.key ? 'bg-zinc-100 text-zinc-900' : 'text-zinc-400')}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
              <div className="flex gap-1.5">
                {RANGES.map((x) => (
                  <Chip key={x.key} active={range === x.key} onClick={() => setRange(x.key)}>
                    {x.label}
                  </Chip>
                ))}
              </div>
              <h2 className="text-sm font-bold">
                {metric === 'e1rm' ? `Best estimated 1RM per session (${unit})` : metric === 'top' ? `Heaviest set per session (${unit})` : `Volume per session (${unit} × reps)`}
              </h2>
              {view.shown.length === 0 ? (
                <p className="py-10 text-center text-sm text-muted">No sessions in this range.</p>
              ) : metric === 'volume' ? (
                <Bars
                  name="Volume"
                  format={(v) => `${v.toLocaleString()} ${unit}`}
                  data={view.shown.map((s) => ({
                    label: new Date(s.date).toLocaleDateString(undefined, { day: 'numeric', month: 'numeric' }),
                    title: fmtDate(s.date),
                    v: Math.round(s.volume),
                  }))}
                />
              ) : (
                <TimeLine
                  name={metric === 'e1rm' ? 'e1RM' : 'Top set'}
                  unit={unit}
                  data={view.shown.map((s) => ({ t: s.date, v: metric === 'e1rm' ? Math.round(s.bestE1rm * 10) / 10 : s.topWeight }))}
                  detail={(t) => {
                    const s = bySessionDate.get(t);
                    return s ? `${s.topSet.weight}×${s.topSet.reps}${s.topSet.rpe ? ` @${s.topSet.rpe}` : ''}` : undefined;
                  }}
                />
              )}
            </Card>

            {/* Rep maxes */}
            <Card>
              <h2 className="mb-2 text-sm font-bold">Rep maxes</h2>
              <div className="grid grid-cols-5 gap-1.5 text-center">
                {view.repMax.map((rm) => (
                  <div key={rm.reps} className="rounded-lg bg-bg py-2">
                    <p className="text-[10px] font-semibold uppercase text-muted">{rm.reps}RM</p>
                    <p className="text-sm font-bold tabular-nums">{rm.weight || '—'}</p>
                  </div>
                ))}
              </div>
              <p className="mt-2 text-xs text-muted">Heaviest weight you've lifted for at least that many reps.</p>
            </Card>

            {/* History (also the chart's table view) */}
            <section className="space-y-2">
              <h2 className="px-1 text-sm font-bold uppercase tracking-wide text-zinc-300">History</h2>
              {[...view.sessions].reverse().map((s) => (
                <Card key={s.workoutId} className="p-3">
                  <div className="mb-1.5 flex items-baseline justify-between">
                    <Link to={`/workout/${s.workoutId}`} className="font-semibold">
                      {fmtDate(s.date)}
                    </Link>
                    <span className="text-xs text-muted">
                      e1RM {Math.round(s.bestE1rm)} · {Math.round(s.volume).toLocaleString()} {unit}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {s.sets.map((l) => (
                      <span
                        key={l.id}
                        className={cx(
                          'rounded-md px-2 py-0.5 text-xs tabular-nums',
                          l.type === 'warmup' ? 'bg-bg text-zinc-500' : l.prFlags?.length ? 'bg-amber-400 font-bold text-amber-950' : 'bg-surface-2',
                        )}
                        title={l.prFlags?.map((f) => PR_LABEL[f]).join(', ')}
                      >
                        {l.type === 'warmup' ? 'W ' : l.type === 'drop' ? 'D ' : ''}
                        {l.weight}×{l.reps}
                        {l.rpe != null ? ` @${l.rpe}` : ''}
                        {l.prFlags?.length ? ' 🏆' : ''}
                      </span>
                    ))}
                  </div>
                </Card>
              ))}
            </section>
          </>
        )}
      </main>
      <ExerciseFormModal open={editing} exercise={data.ex} onClose={() => setEditing(false)} />
    </>
  );
}

function Record({ label, value, sub, unit }: { label: string; value: string; sub: string; unit?: string }) {
  return (
    <div className="rounded-2xl border border-line/60 bg-surface p-3 text-center">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">{label}</p>
      <p className="text-2xl font-black tabular-nums">
        {value}
        {unit && value !== '—' && <span className="text-xs font-normal text-muted"> {unit}</span>}
      </p>
      <p className="text-xs text-muted tabular-nums">{sub}</p>
    </div>
  );
}
