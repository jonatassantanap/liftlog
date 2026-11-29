import { useLiveQuery } from 'dexie-react-hooks';
import { ChevronLeft, ChevronRight, Dumbbell, Flame, Gift, Library, TrendingDown, TrendingUp } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bars } from '../components/charts';
import { useExerciseMap } from '../components/ExerciseBrowser';
import { Card, EmptyState, IconButton, PageHeader, cx } from '../components/ui';
import { db } from '../db/db';
import { useSettings } from '../db/hooks';
import type { SetLog, Workout } from '../db/types';
import { addWeeks, fmtHours, fmtTonnage, summarize, weekStart, weekStreak } from '../lib/stats';

export function useTrainingData() {
  return useLiveQuery(async () => {
    const workouts = (await db.workouts.toArray()).filter((w) => w.status === 'completed');
    const ids = new Set(workouts.map((w) => w.id));
    const logs = (await db.setLogs.toArray()).filter((l) => l.completed && ids.has(l.workoutId));
    return { workouts, logs };
  }, []);
}

const fmtWeek = (t: number) => {
  const end = addWeeks(t, 1) - 1;
  const o: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' };
  return `${new Date(t).toLocaleDateString(undefined, o)} – ${new Date(end).toLocaleDateString(undefined, o)}`;
};

export default function ProgressPage() {
  const data = useTrainingData();
  const settings = useSettings();
  const exMap = useExerciseMap();
  const [weekOffset, setWeekOffset] = useState(0);

  const view = useMemo(() => {
    if (!data) return null;
    const { workouts, logs } = data;
    const thisWeek = addWeeks(weekStart(Date.now()), weekOffset);
    const cur = summarize(workouts, logs, thisWeek, addWeeks(thisWeek, 1));
    const prev = summarize(workouts, logs, addWeeks(thisWeek, -1), thisWeek);
    const weeks = Array.from({ length: 12 }, (_, i) => {
      const start = addWeeks(weekStart(Date.now()), i - 11);
      const s = summarize(workouts, logs, start, addWeeks(start, 1));
      return {
        label: new Date(start).toLocaleDateString(undefined, { day: 'numeric', month: 'numeric' }),
        title: `Week of ${new Date(start).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })} · ${s.workouts} workouts`,
        v: Math.round(s.tonnage),
      };
    });
    // Exercises by most recently trained
    const byEx = new Map<string, SetLog[]>();
    for (const l of logs) if (l.type !== 'warmup') byEx.set(l.exerciseId, [...(byEx.get(l.exerciseId) ?? []), l]);
    const wMap = new Map<string, Workout>(workouts.map((w) => [w.id, w]));
    const exercises = [...byEx.entries()]
      .map(([id, ls]) => {
        const last = Math.max(...ls.map((l) => wMap.get(l.workoutId)?.startedAt ?? 0));
        const best = Math.max(...ls.map((l) => l.e1rm ?? 0));
        const monthAgo = Date.now() - 28 * 864e5;
        const bestBefore = Math.max(0, ...ls.filter((l) => (l.completedAt ?? 0) < monthAgo).map((l) => l.e1rm ?? 0));
        const sessions = new Set(ls.map((l) => l.workoutId)).size;
        return { id, last, best, trend: bestBefore ? best - bestBefore : 0, sessions };
      })
      .sort((a, b) => b.last - a.last);
    const years = [...new Set(workouts.map((w) => new Date(w.startedAt).getFullYear()))].sort((a, b) => b - a);
    return { thisWeek, cur, prev, weeks, exercises, streak: weekStreak(workouts), years };
  }, [data, weekOffset]);

  const unit = settings.unit;

  return (
    <>
      <PageHeader
        title="Progress"
        right={
          <Link to="/exercises" className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm text-zinc-300 hover:bg-surface-2">
            <Library size={18} /> Library
          </Link>
        }
      />
      <main className="mx-auto max-w-2xl space-y-4 px-4 py-4">
        {view && data && data.workouts.length === 0 && (
          <EmptyState
            icon={<Dumbbell size={48} />}
            title="No workouts yet"
            body="Finish your first workout and your recap, PRs and charts appear here."
            action={
              <Link to="/history/import" className="text-sm text-accent underline">
                Import history from another app
              </Link>
            }
          />
        )}

        {view && data && data.workouts.length > 0 && (
          <>
            {/* Weekly recap */}
            <Card className="space-y-3">
              <div className="flex items-center gap-1">
                <IconButton label="Previous week" onClick={() => setWeekOffset((o) => o - 1)}>
                  <ChevronLeft size={20} />
                </IconButton>
                <div className="flex-1 text-center">
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted">{weekOffset === 0 ? 'This week' : weekOffset === -1 ? 'Last week' : 'Week'}</p>
                  <p className="text-sm font-semibold">{fmtWeek(view.thisWeek)}</p>
                </div>
                <IconButton label="Next week" disabled={weekOffset >= 0} onClick={() => setWeekOffset((o) => Math.min(0, o + 1))}>
                  <ChevronRight size={20} />
                </IconButton>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <Stat label="Workouts" value={String(view.cur.workouts)} delta={view.cur.workouts - view.prev.workouts} />
                <Stat label="Time" value={fmtHours(view.cur.durationMs)} delta={Math.round((view.cur.durationMs - view.prev.durationMs) / 60000)} deltaUnit="min" />
                <Stat label="Tonnage" value={fmtTonnage(view.cur.tonnage, unit)} delta={Math.round(view.cur.tonnage - view.prev.tonnage)} deltaUnit={unit} />
                <Stat label="PR sets" value={String(view.cur.prs)} delta={view.cur.prs - view.prev.prs} />
              </div>
              <p className="flex items-center justify-center gap-1.5 text-sm">
                <Flame size={16} className={view.streak ? 'text-amber-400' : 'text-zinc-600'} />
                {view.streak ? (
                  <span>
                    <b>{view.streak}-week</b> training streak
                  </span>
                ) : (
                  <span className="text-muted">Train this week to start a streak</span>
                )}
              </p>
            </Card>

            <Card>
              <h2 className="mb-2 text-sm font-bold">Weekly tonnage ({unit}) · last 12 weeks</h2>
              <Bars data={view.weeks} name="Tonnage" format={(v) => fmtTonnage(v, unit)} />
            </Card>

            {view.years.map((y) => (
              <Link
                key={y}
                to={`/progress/wrapped/${y}`}
                className="flex items-center gap-3 rounded-2xl bg-gradient-to-r from-lime-500/20 to-sky-500/20 p-4 ring-1 ring-line"
              >
                <Gift size={24} className="text-accent" />
                <div className="flex-1">
                  <p className="font-black">Your {y} Wrapped</p>
                  <p className="text-xs text-muted">{y === new Date().getFullYear() ? 'So far this year' : 'Your year in lifting'}</p>
                </div>
                <ChevronRight size={18} />
              </Link>
            ))}

            <section className="space-y-2">
              <h2 className="px-1 text-sm font-bold uppercase tracking-wide text-zinc-300">Exercises</h2>
              <ul className="divide-y divide-line/50 overflow-hidden rounded-2xl border border-line/60 bg-surface">
                {view.exercises.map((e) => (
                  <li key={e.id}>
                    <Link to={`/progress/exercise/${e.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-surface-2">
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-semibold">{exMap.get(e.id)?.name ?? 'Unknown exercise'}</p>
                        <p className="text-xs text-muted">
                          {e.sessions} session{e.sessions === 1 ? '' : 's'} · last {new Date(e.last).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}
                        </p>
                      </div>
                      {e.best > 0 && (
                        <div className="text-right">
                          <p className="font-bold tabular-nums">
                            {Math.round(e.best)} <span className="text-xs font-normal text-muted">{unit}</span>
                          </p>
                          <p className="text-[11px] text-muted">best e1RM</p>
                        </div>
                      )}
                      {e.trend !== 0 &&
                        (e.trend > 0 ? (
                          <TrendingUp size={16} className="text-accent" aria-label="Up vs 4 weeks ago" />
                        ) : (
                          <TrendingDown size={16} className="text-zinc-500" aria-label="Down vs 4 weeks ago" />
                        ))}
                      <ChevronRight size={16} className="text-zinc-600" />
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
            <Link to="/history/import" className="block py-2 text-center text-sm text-muted underline">
              Import history from another app
            </Link>
          </>
        )}
      </main>
    </>
  );
}

function Stat({ label, value, delta, deltaUnit }: { label: string; value: string; delta: number; deltaUnit?: string }) {
  return (
    <div className="rounded-xl bg-bg p-3">
      <p className="text-xs text-muted">{label}</p>
      <p className="text-2xl font-black tabular-nums">{value}</p>
      {delta !== 0 && (
        <p className={cx('text-[11px] tabular-nums', delta > 0 ? 'text-accent' : 'text-zinc-500')}>
          {delta > 0 ? '▲' : '▼'} {Math.abs(delta).toLocaleString()}
          {deltaUnit ? ` ${deltaUnit}` : ''} vs prior week
        </p>
      )}
    </div>
  );
}
