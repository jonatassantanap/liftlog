import { useLiveQuery } from 'dexie-react-hooks';
import { CalendarRange, CheckCircle2, ChevronRight, Dumbbell, Play, Zap } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { BackupButton } from '../components/BackupButton';
import { useExerciseMap } from '../components/ExerciseBrowser';
import { useSettings } from '../db/hooks';
import { Button, Card, EmptyState, PageHeader, cx } from '../components/ui';
import { db } from '../db/db';
import { summarizeSets } from '../lib/program';
import { completedDayKeys, getActiveWorkout, startEmptyWorkout, startProgramWorkout } from '../lib/workout';

export default function HomePage() {
  const navigate = useNavigate();
  const exMap = useExerciseMap();
  const [busy, setBusy] = useState(false);
  const active = useLiveQuery(async () => (await db.programs.where('status').equals('active').first()) ?? null, []);
  const inProgress = useLiveQuery(async () => (await getActiveWorkout()) ?? null, []);
  const doneKeys = useLiveQuery(
    async () => (active ? await completedDayKeys(active.id, active.currentWeekIndex) : new Set<string>()),
    [active?.id, active?.currentWeekIndex],
  );
  const recent = useLiveQuery(
    async () => (await db.workouts.orderBy('startedAt').reverse().limit(15).toArray()).filter((w) => w.status === 'completed').slice(0, 5),
    [],
  );
  const settings = useSettings();
  const needsBackup = useLiveQuery(async () => {
    const since = settings.lastBackupAt ?? 0;
    const newer = await db.workouts.where('startedAt').above(since).filter((w) => w.status === 'completed').count();
    return newer > 0 && Date.now() - since > 7 * 864e5;
  }, [settings.lastBackupAt]);
  const counts = useLiveQuery(async () => ({ programs: await db.programs.count(), exercises: await db.exercises.count() }), []);

  const week = active?.weeks[active.currentWeekIndex];
  const trainable = week?.days.filter((d) => d.exercises.length > 0) ?? [];
  const nextDayKey = trainable.find((d) => !doneKeys?.has(d.dayKey))?.dayKey;

  const start = async (fn: () => Promise<string>) => {
    if (busy) return;
    if (inProgress) {
      if (!confirm('You already have a workout in progress. Open it instead?')) return;
      return navigate(`/workout/${inProgress.id}`);
    }
    setBusy(true);
    try {
      navigate(`/workout/${await fn()}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHeader title="LiftLog" />
      <main className="mx-auto max-w-2xl space-y-4 px-4 py-4">
        {inProgress && (
          <Link to={`/workout/${inProgress.id}`} className="flex items-center gap-3 rounded-2xl bg-accent p-4 text-accent-ink">
            <Play size={22} fill="currentColor" />
            <div className="min-w-0 flex-1">
              <p className="text-xs font-bold uppercase">Workout in progress</p>
              <p className="truncate text-lg font-black">{inProgress.name}</p>
            </div>
            <ChevronRight />
          </Link>
        )}

        {needsBackup && !inProgress && (
          <div className="space-y-2 rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4">
            <p className="text-sm font-semibold text-amber-200">
              {settings.lastBackupAt
                ? `Last backup ${Math.floor((Date.now() - settings.lastBackupAt) / 864e5)} days ago`
                : 'Your workouts are only on this phone'}
            </p>
            <p className="text-xs text-amber-100/70">Save a copy to iCloud Drive / Google Drive so a lost phone doesn't mean lost data.</p>
            <BackupButton className="w-full" />
          </div>
        )}

        {active === undefined ? null : active && week ? (
          <>
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-muted">Active program</p>
              <Link to={`/programs/${active.id}`} className="text-2xl font-black">
                {active.name}
              </Link>
              <p className="text-sm text-muted">
                Week {active.currentWeekIndex + 1} of {active.weeks.length}
                {week.isDeload && ' · Deload'} · {trainable.filter((d) => doneKeys?.has(d.dayKey)).length}/{trainable.length} done
              </p>
            </div>
            {week.days.map((d) => {
              const isDone = doneKeys?.has(d.dayKey);
              const isNext = d.dayKey === nextDayKey;
              return (
                <Card key={d.id} className={cx('space-y-3', isNext && 'border-accent/60', isDone && 'opacity-60')}>
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      {isNext && <p className="text-[11px] font-bold uppercase text-accent">Up next</p>}
                      <h2 className="flex items-center gap-1.5 text-lg font-bold">
                        {isDone && <CheckCircle2 size={18} className="text-accent" />}
                        {d.name}
                      </h2>
                    </div>
                    <Button
                      variant={isNext ? 'primary' : 'secondary'}
                      size="sm"
                      disabled={busy || !d.exercises.length}
                      onClick={() => start(() => startProgramWorkout(active.id, active.currentWeekIndex, d.dayKey))}
                    >
                      <Play size={16} /> {isDone ? 'Again' : 'Start'}
                    </Button>
                  </div>
                  <ul className="space-y-1 text-sm">
                    {d.exercises.map((e) => (
                      <li key={e.id} className="flex justify-between gap-3">
                        <span className="truncate">
                          {e.supersetGroup && <span className="mr-1 font-bold text-sky-400">{e.supersetGroup}</span>}
                          {exMap.get(e.exerciseId)?.name}
                        </span>
                        <span className="shrink-0 text-muted">{summarizeSets(e.sets)}</span>
                      </li>
                    ))}
                    {!d.exercises.length && <li className="text-muted">No exercises yet.</li>}
                  </ul>
                </Card>
              );
            })}
          </>
        ) : (
          <EmptyState
            icon={<Dumbbell size={48} />}
            title="No active program"
            body={
              counts?.programs
                ? 'Open Programs and set one as active to see your next sessions here.'
                : `Start by building a program. ${counts?.exercises ?? 0} exercises are ready in the library.`
            }
            action={
              <Link to="/programs">
                <Button variant="primary">
                  <CalendarRange size={18} /> Go to programs
                </Button>
              </Link>
            }
          />
        )}

        <Button className="w-full" disabled={busy} onClick={() => start(startEmptyWorkout)}>
          <Zap size={18} /> Quick workout (no program)
        </Button>

        {recent && recent.length > 0 && (
          <section className="space-y-2">
            <h2 className="pt-2 text-xs font-semibold uppercase tracking-wide text-muted">Recent workouts</h2>
            {recent.map((w) => (
              <Link key={w.id} to={`/workout/${w.id}`} className="flex items-center gap-3 rounded-xl bg-surface px-4 py-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{w.name}</p>
                  <p className="text-xs text-muted">
                    {new Date(w.startedAt).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })} ·{' '}
                    {Math.round(((w.endedAt ?? w.startedAt) - w.startedAt) / 60000)} min · {w.exercises.length} exercises
                  </p>
                </div>
                <ChevronRight size={18} className="text-zinc-600" />
              </Link>
            ))}
          </section>
        )}
      </main>
    </>
  );
}
