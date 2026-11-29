import { useLiveQuery } from 'dexie-react-hooks';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Check,
  CheckCircle2,
  Lightbulb,
  Minus,
  MoreHorizontal,
  Plus,
  Repeat,
  Timer,
  Trash2,
  Trophy,
  LineChart,
  Loader2,
  Weight,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ExercisePickerModal, useExerciseMap } from '../components/ExerciseBrowser';
import { BackupButton } from '../components/BackupButton';
import { backupToDrive, validToken } from '../lib/googleDrive';
import { PlateCalculatorModal } from '../components/PlateCalculator';
import { Button, Card, Field, IconButton, Modal, NumberInput, cx } from '../components/ui';
import { db } from '../db/db';
import { useSettings } from '../db/hooks';
import type { Exercise, SetLog, Settings, Workout, WorkoutExercise } from '../db/types';
import { rirLabel } from '../lib/e1rm';
import { PLATE_LOADED } from '../lib/labels';
import { ensureNotificationPermission, fmtClock, unlockAudio, useRestTimer } from '../lib/restTimer';
import {
  addExerciseToWorkout,
  addSet,
  completeSet,
  deleteSet,
  discardWorkout,
  finishWorkout,
  moveExerciseInWorkout,
  previousSession,
  refreshWarmups,
  removeExerciseFromWorkout,
  swapWorkoutExercise,
  uncompleteSet,
  withStats,
} from '../lib/workout';
import { PR_LABEL } from '../lib/stats';

const RPE_OPTIONS = [6, 6.5, 7, 7.5, 8, 8.5, 9, 9.5, 10];

const SS_BORDER: Record<string, string> = {
  A: 'border-l-sky-400',
  B: 'border-l-fuchsia-400',
  C: 'border-l-amber-400',
  D: 'border-l-emerald-400',
  E: 'border-l-rose-400',
  F: 'border-l-violet-400',
};

function useNow(ms = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}

/** Keep the screen awake while logging (best effort). */
function useWakeLock(active: boolean) {
  useEffect(() => {
    if (!active || !('wakeLock' in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    const acquire = () => navigator.wakeLock.request('screen').then((l) => (lock = l)).catch(() => {});
    acquire();
    const onVis = () => document.visibilityState === 'visible' && acquire();
    document.addEventListener('visibilitychange', onVis);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      lock?.release().catch(() => {});
    };
  }, [active]);
}

const fmtDuration = (ms: number) => {
  const m = Math.floor(ms / 60000);
  return m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m} min`;
};

// ---------------------------------------------------------------- page

export default function WorkoutPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const settings = useSettings();
  const exMap = useExerciseMap();
  const timer = useRestTimer();
  const workout = useLiveQuery(async () => (await db.workouts.get(id)) ?? null, [id]);
  const logs = useLiveQuery(() => db.setLogs.where('workoutId').equals(id).sortBy('order'), [id]);
  const [adding, setAdding] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const [advancedMsg, setAdvancedMsg] = useState('');
  const [justFinished, setJustFinished] = useState(false);
  const [autoDrive, setAutoDrive] = useState<'' | 'busy' | 'done' | 'failed'>('');
  const active = workout?.status === 'active';
  useWakeLock(active);
  const now = useNow();

  const byExercise = useMemo(() => {
    const m = new Map<string, SetLog[]>();
    for (const l of logs ?? []) m.set(l.workoutExerciseId, [...(m.get(l.workoutExerciseId) ?? []), l]);
    return m;
  }, [logs]);

  if (workout === undefined || logs === undefined) return null;
  if (workout === null)
    return (
      <div className="p-8 text-center">
        <p className="mb-4">Workout not found.</p>
        <Link to="/" className="text-accent">
          Home
        </Link>
      </div>
    );

  const done = logs.filter((l) => l.completed);
  const volume = done.filter((l) => l.type !== 'warmup').reduce((v, l) => v + l.weight * l.reps, 0);

  /** Decide whether/how long to rest after completing `log`. */
  const restAfter = (we: WorkoutExercise, log: SetLog) => {
    const exLogs = byExercise.get(we.id) ?? [];
    const next = exLogs.find((l) => l.order > log.order && !l.completed);
    if (next?.type === 'drop' && next.parentSetId === log.id) return; // drop sets: no rest
    const ex = exMap.get(we.exerciseId);
    const base = we.restSec ?? ex?.defaultRestSec ?? settings.defaultRestSec;
    // Supersets: only rest after the last exercise of the group.
    if (we.supersetGroup) {
      const group = workout.exercises.filter((e) => e.supersetGroup === we.supersetGroup);
      const idx = group.findIndex((e) => e.id === we.id);
      const nextInGroup = group.slice(idx + 1).find((e) => (byExercise.get(e.id) ?? []).some((l) => !l.completed));
      if (nextInGroup) return; // go straight to the next exercise
      const first = group[0];
      timer.start(base, exMap.get(first.exerciseId)?.name);
      return;
    }
    const sec = log.type === 'warmup' ? Math.min(60, base) : base;
    timer.start(sec, next ? `${ex?.name ?? 'Next set'}` : 'Next exercise');
  };

  const onComplete = async (we: WorkoutExercise, log: SetLog) => {
    unlockAudio();
    void ensureNotificationPermission();
    navigator.vibrate?.(30);
    const done = await completeSet(log, settings);
    if (done.prFlags?.length) navigator.vibrate?.([60, 60, 60, 60, 160]);
    if (active) restAfter(we, log);
  };

  // Group consecutive superset members for visual bracketing.
  const blocks: WorkoutExercise[][] = [];
  for (const we of workout.exercises) {
    const last = blocks[blocks.length - 1];
    if (we.supersetGroup && last?.[0]?.supersetGroup === we.supersetGroup) last.push(we);
    else blocks.push([we]);
  }

  return (
    <>
      <header className="pt-safe sticky top-0 z-20 border-b border-line/60 bg-bg/95 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-2xl items-center gap-2 px-4">
          <Link to="/" className="-ml-2 inline-flex h-9 w-9 items-center justify-center rounded-lg hover:bg-surface-2" aria-label="Back">
            <ArrowLeft size={20} />
          </Link>
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-base font-bold leading-tight">{workout.name}</h1>
            <p className="text-xs text-muted tabular-nums">
              {active ? fmtDuration(now - workout.startedAt) : `Completed · ${fmtDuration((workout.endedAt ?? now) - workout.startedAt)}`} ·{' '}
              {done.filter((l) => l.type !== 'warmup').length} sets · {Math.round(volume).toLocaleString()} {settings.unit}
            </p>
          </div>
          {active ? (
            <Button variant="primary" size="sm" onClick={() => setFinishing(true)}>
              Finish
            </Button>
          ) : (
            <Button size="sm" onClick={() => navigate('/')}>
              Done
            </Button>
          )}
        </div>
        {active && <RestTimerBar />}
      </header>

      <main className="mx-auto max-w-2xl space-y-3 px-3 py-3">
        {advancedMsg && (
          <div className="rounded-xl border border-accent/40 bg-accent/10 p-3 text-sm text-accent">{advancedMsg}</div>
        )}
        {justFinished && autoDrive && autoDrive !== 'failed' && (
          <div className="flex items-center gap-2 rounded-xl border border-line bg-surface p-3 text-sm">
            {autoDrive === 'busy' ? <Loader2 size={16} className="animate-spin text-accent" /> : <CheckCircle2 size={16} className="text-accent" />}
            {autoDrive === 'busy' ? 'Backing up to Google Drive…' : 'Workout saved and backed up to Google Drive.'}
          </div>
        )}
        {justFinished && settings.backupAfterWorkout && (!autoDrive || autoDrive === 'failed') && (
          <div className="space-y-2 rounded-xl border border-line bg-surface p-3">
            <p className="text-sm font-semibold">Workout saved on this phone.</p>
            <p className="text-xs text-muted">
              {settings.googleClientId
                ? 'Keep a copy in your Google Drive in case the phone is lost.'
                : <>Keep a copy off the phone in case it's lost: tap below and choose <b>Save to Files → iCloud Drive</b> (or Google Drive, or email it to yourself).</>}
            </p>
            <BackupButton className="w-full" />
          </div>
        )}
        {!active && !advancedMsg && !justFinished && (
          <div className="rounded-xl border border-line/60 bg-surface p-3 text-sm text-muted">
            This workout is finished. You can still correct weights and reps.
          </div>
        )}

        {blocks.map((block) => (
          <div key={block[0].id} className={cx(block.length > 1 && 'space-y-1')}>
            {block.length > 1 && (
              <p className="px-1 text-xs font-bold uppercase tracking-wide text-sky-400">Superset {block[0].supersetGroup}</p>
            )}
            {block.map((we) => (
              <ExerciseCard
                key={we.id}
                workout={workout}
                we={we}
                ex={exMap.get(we.exerciseId)}
                swappedFrom={we.swappedFromExerciseId ? exMap.get(we.swappedFromExerciseId)?.name : undefined}
                logs={byExercise.get(we.id) ?? []}
                settings={settings}
                onComplete={(log) => onComplete(we, log)}
              />
            ))}
          </div>
        ))}

        {workout.exercises.length === 0 && (
          <p className="py-10 text-center text-muted">No exercises yet. Add one to get started.</p>
        )}

        <Button className="w-full" onClick={() => setAdding(true)}>
          <Plus size={18} /> Add exercise
        </Button>
        {active && (
          <Button
            variant="ghost"
            className="w-full text-danger"
            onClick={async () => {
              if (!confirm('Discard this workout? Nothing from it will be saved.')) return;
              timer.stop();
              await discardWorkout(workout.id);
              navigate('/');
            }}
          >
            <Trash2 size={18} /> Discard workout
          </Button>
        )}
      </main>

      <ExercisePickerModal open={adding} onClose={() => setAdding(false)} onPick={(ex) => addExerciseToWorkout(workout.id, ex.id)} />

      <Modal
        open={finishing}
        onClose={() => setFinishing(false)}
        title="Finish workout?"
        footer={
          <>
            <Button className="flex-1" onClick={() => setFinishing(false)}>
              Keep going
            </Button>
            <Button
              variant="primary"
              className="flex-1"
              onClick={async () => {
                timer.stop();
                const { advancedToWeek } = await finishWorkout(workout.id);
                setFinishing(false);
                setJustFinished(true);
                // Signed in to Google Drive → back up right away, no tap needed.
                if (settings.googleClientId && settings.driveAutoBackup && validToken()) {
                  setAutoDrive('busy');
                  backupToDrive()
                    .then(() => setAutoDrive('done'))
                    .catch(() => setAutoDrive('failed'));
                }
                if (advancedToWeek != null) setAdvancedMsg(`Week complete! Your program moves on to week ${advancedToWeek + 1}.`);
                window.scrollTo({ top: 0 });
              }}
            >
              <Check size={18} /> Finish
            </Button>
          </>
        }
      >
        <div className="space-y-2 text-sm">
          <p>
            {fmtDuration(now - workout.startedAt)} · {done.filter((l) => l.type !== 'warmup').length} working sets ·{' '}
            {Math.round(volume).toLocaleString()} {settings.unit} lifted
          </p>
          {logs.length - done.length > 0 && (
            <p className="text-amber-400">
              {logs.length - done.length} unchecked set{logs.length - done.length === 1 ? '' : 's'} will be removed.
            </p>
          )}
        </div>
      </Modal>
    </>
  );
}

// ---------------------------------------------------------------- rest timer bar

export function RestTimerBar({ floating }: { floating?: boolean }) {
  const t = useRestTimer();
  if (!t.state) return null;
  const pct = Math.min(100, (t.remaining / t.state.total) * 100);
  const over = t.remaining === 0;
  return (
    <div className={cx('mx-auto max-w-2xl px-3 pb-2', floating && 'fixed inset-x-0 bottom-16 z-30 pb-safe')}>
      <div className={cx('relative overflow-hidden rounded-xl border', over ? 'border-accent bg-accent/20' : 'border-line bg-surface')}>
        <div className="absolute inset-y-0 left-0 bg-accent/15 transition-[width] duration-300" style={{ width: `${pct}%` }} />
        <div className="relative flex items-center gap-2 px-3 py-1.5">
          <Timer size={18} className="text-accent" />
          <span className="text-2xl font-black tabular-nums">{over ? 'GO!' : fmtClock(t.remaining)}</span>
          <span className="min-w-0 flex-1 truncate text-xs text-muted">{t.state.label}</span>
          <IconButton label="Subtract 15 seconds" onClick={() => t.adjust(-15)}>
            <Minus size={18} />
          </IconButton>
          <IconButton label="Add 15 seconds" onClick={() => t.adjust(15)}>
            <Plus size={18} />
          </IconButton>
          <IconButton label="Skip rest" onClick={t.stop}>
            <X size={18} />
          </IconButton>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- exercise card

function ExerciseCard({
  workout,
  we,
  ex,
  swappedFrom,
  logs,
  settings,
  onComplete,
}: {
  workout: Workout;
  we: WorkoutExercise;
  ex?: Exercise;
  swappedFrom?: string;
  logs: SetLog[];
  settings: Settings;
  onComplete: (log: SetLog) => void;
}) {
  const [menu, setMenu] = useState(false);
  const [plates, setPlates] = useState(false);
  const [swapPick, setSwapPick] = useState(false);
  const [swapTo, setSwapTo] = useState<Exercise | null>(null);
  const [restEdit, setRestEdit] = useState(false);
  const previous = useLiveQuery(() => previousSession(we.exerciseId, workout.id), [we.exerciseId, workout.id]) ?? [];
  const plateLoaded = !!ex && PLATE_LOADED.includes(ex.equipment);

  const prevWarm = previous.filter((l) => l.type === 'warmup');
  const prevWork = previous.filter((l) => l.type !== 'warmup' && l.type !== 'drop');
  // Pair each row with its set label and the matching set from last session.
  const rows = useMemo(() => {
    let wNo = 0;
    let workNo = 0;
    return logs.map((log) => {
      const prev = log.type === 'warmup' ? prevWarm[wNo++] : log.type === 'drop' ? undefined : prevWork[workNo++];
      const label = log.type === 'warmup' ? 'W' : log.type === 'drop' ? 'D' : `${workNo}${log.type === 'amrap' ? '+' : ''}`;
      return { log, prev, label };
    });
  }, [logs, prevWarm, prevWork]);

  const pending = logs.filter((l) => !l.completed);
  const hasSuggestion = pending.some((l) => l.suggestedWeight && !l.weight);
  const firstWork = logs.find((l) => l.type !== 'warmup');
  const plateWeight = (logs.find((l) => !l.completed && l.type !== 'warmup') ?? firstWork)?.weight || firstWork?.suggestedWeight;

  const applySuggestion = () =>
    db.setLogs.bulkPut(
      pending.map((l) => ({ ...l, weight: l.weight || l.suggestedWeight || 0, reps: l.reps || l.suggestedReps || 0 })),
    );

  const doSwap = async (remaining: boolean) => {
    if (!swapTo) return;
    await swapWorkoutExercise(workout.id, we.id, swapTo.id, remaining);
    setSwapTo(null);
  };

  return (
    <Card className={cx('p-0', we.supersetGroup && `border-l-4 ${SS_BORDER[we.supersetGroup] ?? ''}`)}>
      <div className="flex items-center gap-1 px-3 pt-3">
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-lg font-bold leading-tight">
            {we.supersetGroup && <span className="mr-1.5 text-sky-400">{we.supersetGroup}</span>}
            {ex?.name ?? 'Unknown exercise'}
          </h2>
          {swappedFrom && <p className="text-xs text-muted">Swapped from {swappedFrom}</p>}
        </div>
        {plateLoaded && (
          <IconButton label="Plate calculator" onClick={() => setPlates(true)}>
            <Weight size={20} />
          </IconButton>
        )}
        <IconButton label="Exercise options" onClick={() => setMenu(true)}>
          <MoreHorizontal size={20} />
        </IconButton>
      </div>

      {we.notes && <p className="px-3 pt-1 text-xs text-zinc-400">{we.notes}</p>}

      {we.suggestion && (
        <div className="mx-3 mt-2 flex items-center gap-2 rounded-lg bg-accent/10 px-2.5 py-1.5 text-xs text-accent">
          <Lightbulb size={14} className="shrink-0" />
          <span className="flex-1">{we.suggestion}</span>
          {hasSuggestion && (
            <button type="button" onClick={applySuggestion} className="shrink-0 rounded-md bg-accent px-2 py-1 font-bold text-accent-ink">
              Use
            </button>
          )}
        </div>
      )}

      <div className="mt-2 grid grid-cols-[1.5rem_minmax(0,1fr)_3.75rem_2.75rem_3rem_2.5rem] items-center gap-1 px-3 text-center text-[10px] font-semibold uppercase tracking-wide text-muted">
        <span>Set</span>
        <span className="text-left">Previous</span>
        <span>{settings.unit}</span>
        <span>Reps</span>
        <span>{settings.intensityDisplay === 'rir' ? 'RIR' : 'RPE'}</span>
        <span />
      </div>

      <div className="space-y-1 px-2 pb-2 pt-1">
        {rows.map(({ log, prev, label }) => {
          return (
            <SetRow
              key={log.id}
              log={log}
              label={label}
              prev={prev}
              settings={settings}
              onComplete={() => onComplete(log)}
              onWeightCommitted={() => log === firstWork && refreshWarmups(workout.id, we.id)}
              onAddDrop={() => addSet(workout.id, we.id, 'drop', log.id)}
            />
          );
        })}
      </div>

      <div className="flex gap-2 border-t border-line/50 p-2">
        <Button size="sm" variant="ghost" className="flex-1" onClick={() => addSet(workout.id, we.id, 'working')}>
          <Plus size={16} /> Set
        </Button>
        <Button size="sm" variant="ghost" className="flex-1" onClick={() => addSet(workout.id, we.id, 'warmup')}>
          <Plus size={16} /> Warm-up
        </Button>
        <Button size="sm" variant="ghost" className="flex-1" onClick={() => setRestEdit(true)}>
          <Timer size={16} /> {we.restSec ?? ex?.defaultRestSec ?? settings.defaultRestSec}s
        </Button>
      </div>

      {/* Options */}
      <Modal open={menu} onClose={() => setMenu(false)} title={ex?.name ?? 'Exercise'}>
        <div className="grid gap-2">
          <Button className="justify-start" onClick={() => (setMenu(false), setSwapPick(true))}>
            <Repeat size={18} /> Swap exercise
          </Button>
          {ex && (
            <Link to={`/progress/exercise/${ex.id}`}>
              <Button className="w-full justify-start">
                <LineChart size={18} /> History & charts
              </Button>
            </Link>
          )}
          {plateLoaded && (
            <Button className="justify-start" onClick={() => (setMenu(false), setPlates(true))}>
              <Weight size={18} /> Plate calculator
            </Button>
          )}
          <Button className="justify-start" onClick={() => (moveExerciseInWorkout(workout.id, we.id, -1), setMenu(false))}>
            <ArrowUp size={18} /> Move up
          </Button>
          <Button className="justify-start" onClick={() => (moveExerciseInWorkout(workout.id, we.id, 1), setMenu(false))}>
            <ArrowDown size={18} /> Move down
          </Button>
          <Button
            variant="danger"
            className="justify-start"
            onClick={() => {
              if (confirm(`Remove ${ex?.name ?? 'this exercise'} from this workout?`)) removeExerciseFromWorkout(workout.id, we.id);
              setMenu(false);
            }}
          >
            <Trash2 size={18} /> Remove from workout
          </Button>
        </div>
      </Modal>

      <RestEditModal
        open={restEdit}
        onClose={() => setRestEdit(false)}
        value={we.restSec ?? ex?.defaultRestSec ?? settings.defaultRestSec}
        onSave={async (sec, remember) => {
          await db.workouts.update(workout.id, { exercises: workout.exercises.map((e) => (e.id === we.id ? { ...e, restSec: sec } : e)) });
          if (remember && ex) await db.exercises.update(ex.id, { defaultRestSec: sec, updatedAt: Date.now() });
          setRestEdit(false);
        }}
      />

      <PlateCalculatorModal open={plates} onClose={() => setPlates(false)} initialWeight={plateWeight} />

      <ExercisePickerModal open={swapPick} onClose={() => setSwapPick(false)} title="Swap for…" onPick={(e) => setSwapTo(e)} />

      <Modal open={!!swapTo} onClose={() => setSwapTo(null)} title={`Swap to ${swapTo?.name ?? ''}`}>
        <div className="grid gap-2">
          <p className="text-sm text-muted">Sets, reps and RPE targets stay the same.</p>
          <Button className="justify-start" onClick={() => doSwap(false)}>
            Just this workout
          </Button>
          {workout.programId && we.slotKey && (
            <Button variant="primary" className="justify-start" onClick={() => doSwap(true)}>
              This workout + all remaining weeks
            </Button>
          )}
        </div>
      </Modal>
    </Card>
  );
}

function RestEditModal({
  open,
  onClose,
  value,
  onSave,
}: {
  open: boolean;
  onClose: () => void;
  value: number;
  onSave: (sec: number, remember: boolean) => void;
}) {
  const [sec, setSec] = useState<number | undefined>(value);
  const [remember, setRemember] = useState(true);
  useEffect(() => setSec(value), [value, open]);
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Rest time"
      footer={
        <Button variant="primary" className="flex-1" onClick={() => onSave(sec ?? 0, remember)}>
          Save
        </Button>
      }
    >
      <div className="space-y-4">
        <div className="flex flex-wrap gap-2">
          {[60, 90, 120, 150, 180, 240, 300].map((s) => (
            <Button key={s} size="sm" variant={sec === s ? 'primary' : 'secondary'} onClick={() => setSec(s)}>
              {fmtClock(s)}
            </Button>
          ))}
        </div>
        <Field label="Seconds">
          <NumberInput value={sec} onValue={setSec} step={15} min={0} className="h-11" />
        </Field>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} className="h-5 w-5 accent-lime-400" />
          Use this rest for this exercise from now on
        </label>
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------- set row

function SetRow({
  log,
  label,
  prev,
  settings,
  onComplete,
  onWeightCommitted,
  onAddDrop,
}: {
  log: SetLog;
  label: string;
  prev?: SetLog;
  settings: Settings;
  onComplete: () => void;
  onWeightCommitted: () => void;
  onAddDrop: () => void;
}) {
  // Local drafts so typing isn't fighting the async DB round-trip.
  const [w, setW] = useState(log.weight ? String(log.weight) : '');
  const [r, setR] = useState(log.reps ? String(log.reps) : '');
  const [focus, setFocus] = useState<'w' | 'r' | null>(null);
  const [menu, setMenu] = useState(false);
  useEffect(() => {
    if (focus !== 'w') setW(log.weight ? String(log.weight) : '');
  }, [log.weight, focus]);
  useEffect(() => {
    if (focus !== 'r') setR(log.reps ? String(log.reps) : '');
  }, [log.reps, focus]);

  const save = async (patch: Partial<SetLog>) => {
    const next = { ...log, ...patch };
    // Editing a finished set re-checks its e1RM and PR flags.
    return db.setLogs.put(next.completed ? await withStats(next, settings) : next);
  };

  const rir = settings.intensityDisplay === 'rir';
  const target =
    log.type === 'amrap'
      ? `${log.targetRepMin && log.targetRepMin > 1 ? `${log.targetRepMin}+` : 'AMRAP'}${log.targetRpe != null ? ` @${log.targetRpe}` : ''}`
      : log.targetRepMin != null
      ? `${log.targetRepMin === log.targetRepMax ? log.targetRepMin : `${log.targetRepMin}–${log.targetRepMax}`}${log.targetRpe != null ? ` @${rir ? `${10 - log.targetRpe} RIR` : log.targetRpe}` : ''}`
      : log.type === 'warmup' && log.warmupPercent != null
        ? `${log.warmupPercent}%`
        : '';

  return (
    <div
      className={cx(
        'grid grid-cols-[1.5rem_minmax(0,1fr)_3.75rem_2.75rem_3rem_2.5rem] items-center gap-1 rounded-lg px-1 py-1',
        log.completed && 'bg-accent/10',
        log.type === 'drop' && 'ml-3',
      )}
    >
      <button
        type="button"
        onClick={() => setMenu(true)}
        className={cx(
          'h-9 rounded-md text-sm font-black',
          log.type === 'warmup' && 'text-amber-400',
          log.type === 'drop' && 'text-fuchsia-400',
          log.type === 'amrap' && 'text-sky-400',
        )}
        aria-label={`Set ${label} options`}
      >
        {label}
      </button>

      <button
        type="button"
        className="min-w-0 text-left leading-tight"
        disabled={!prev || log.completed}
        onClick={() => prev && save({ weight: prev.weight, reps: prev.reps, rpe: prev.rpe })}
        title={prev ? 'Tap to copy' : undefined}
      >
        <span className="block truncate text-[12px] text-zinc-300 tabular-nums">
          {prev ? `${prev.weight}×${prev.reps}${prev.rpe != null ? ` @${rir ? 10 - prev.rpe : prev.rpe}` : ''}` : '—'}
        </span>
        {log.prFlags?.length ? (
          <span className="mt-0.5 inline-flex items-center gap-1 rounded-full bg-amber-400 px-1.5 text-[10px] font-black uppercase text-amber-950" title={log.prFlags.map((f) => PR_LABEL[f]).join(', ')}>
            <Trophy size={10} strokeWidth={3} /> {log.prFlags.includes('e1rm') ? 'e1RM PR' : log.prFlags.includes('weight') ? 'Heaviest' : 'Rep PR'}
          </span>
        ) : (
          target && <span className="block truncate text-[10px] text-zinc-500">{target}</span>
        )}
      </button>

      <input
        type="number"
        inputMode="decimal"
        value={w}
        placeholder={log.suggestedWeight != null ? String(log.suggestedWeight) : ''}
        onFocus={(e) => (setFocus('w'), e.target.select())}
        onChange={(e) => {
          setW(e.target.value);
          void save({ weight: Number(e.target.value) || 0 });
        }}
        onBlur={() => (setFocus(null), onWeightCommitted())}
        className={cx(
          'h-11 w-full rounded-lg border bg-bg text-center text-base font-bold outline-none placeholder:font-normal placeholder:text-zinc-500 focus:border-accent',
          log.completed ? 'border-transparent' : 'border-line',
        )}
        aria-label="Weight"
      />
      <input
        type="number"
        inputMode="numeric"
        value={r}
        placeholder={log.suggestedReps != null ? String(log.suggestedReps) : ''}
        onFocus={(e) => (setFocus('r'), e.target.select())}
        onChange={(e) => {
          setR(e.target.value);
          void save({ reps: Math.round(Number(e.target.value)) || 0 });
        }}
        onBlur={() => setFocus(null)}
        className={cx(
          'h-11 w-full rounded-lg border bg-bg text-center text-base font-bold outline-none placeholder:font-normal placeholder:text-zinc-500 focus:border-accent',
          log.completed ? 'border-transparent' : 'border-line',
        )}
        aria-label="Reps"
      />
      <select
        value={log.rpe ?? ''}
        onChange={(e) => save({ rpe: e.target.value === '' ? undefined : Number(e.target.value) })}
        title={log.rpe != null ? rirLabel(log.rpe) : 'Effort: RPE 10 = nothing left, 8 = 2 reps left'}
        className={cx(
          'h-11 w-full appearance-none rounded-lg border bg-bg text-center text-sm font-semibold outline-none focus:border-accent',
          log.completed ? 'border-transparent' : 'border-line',
          log.rpe == null && 'text-zinc-500',
        )}
        aria-label={rir ? 'Reps in reserve' : 'RPE'}
      >
        <option value="">{log.targetRpe != null ? (rir ? 10 - log.targetRpe : log.targetRpe) : '—'}</option>
        {RPE_OPTIONS.map((v) => (
          <option key={v} value={v}>
            {rir ? `${10 - v} RIR` : `${v} · ${10 - v} RIR`}
          </option>
        ))}
      </select>

      <button
        type="button"
        onClick={() => (log.completed ? uncompleteSet(log) : onComplete())}
        className={cx(
          'flex h-11 w-full items-center justify-center rounded-lg transition active:scale-90',
          log.completed ? 'bg-accent text-accent-ink' : 'bg-surface-2 text-zinc-400',
        )}
        aria-label={log.completed ? 'Mark set not done' : 'Complete set'}
      >
        <Check size={22} strokeWidth={3} />
      </button>

      <Modal open={menu} onClose={() => setMenu(false)} title={`Set ${label}`}>
        <div className="grid gap-2">
          {log.rpe != null && (
            <p className="rounded-lg bg-bg p-2 text-sm text-muted">
              RPE {log.rpe} = {rirLabel(log.rpe)}
            </p>
          )}
          {log.type !== 'drop' && log.type !== 'warmup' && (
            <Button className="justify-start" onClick={() => (onAddDrop(), setMenu(false))}>
              <Plus size={18} /> Add drop set after this
            </Button>
          )}
          {(['working', 'warmup', 'amrap'] as const)
            .filter((t) => t !== log.type && log.type !== 'drop')
            .map((t) => (
              <Button key={t} className="justify-start" onClick={() => (save({ type: t }), setMenu(false))}>
                Mark as {t === 'amrap' ? 'AMRAP (as many reps as possible)' : t === 'warmup' ? 'warm-up' : 'working set'}
              </Button>
            ))}
          <Button variant="danger" className="justify-start" onClick={() => (deleteSet(log), setMenu(false))}>
            <Trash2 size={18} /> Delete set
          </Button>
        </div>
      </Modal>
    </div>
  );
}
