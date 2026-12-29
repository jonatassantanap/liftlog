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
import { toast } from '../components/Toast';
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
  setDefaultRest,
  setWorkoutRest,
} from '../lib/workout';
import { repsShort } from '../lib/progression';
import { PR_LABEL } from '../lib/stats';
import { parseNum } from '../lib/num';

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

/** 62.5 → "62,5" (Brazilian decimal comma) for the weight field. */
const showNum = (n: number) => String(n).replace('.', ',');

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
        <p className="mb-4">Treino não encontrado.</p>
        <Link to="/" className="text-accent">
          Início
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
    timer.start(sec, next ? `${ex?.name ?? 'Próxima série'}` : 'Próximo exercício');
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
          <Link to="/" className="-ml-2 inline-flex h-9 w-9 items-center justify-center rounded-lg hover:bg-surface-2" aria-label="Voltar">
            <ArrowLeft size={20} />
          </Link>
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-base font-bold leading-tight">{workout.name}</h1>
            <p className="text-xs text-muted tabular-nums">
              {active ? fmtDuration(now - workout.startedAt) : `Concluído · ${fmtDuration((workout.endedAt ?? now) - workout.startedAt)}`} ·{' '}
              {done.filter((l) => l.type !== 'warmup').length} séries · {Math.round(volume).toLocaleString('pt-BR')} {settings.unit}
            </p>
          </div>
          {active ? (
            <Button variant="primary" size="sm" onClick={() => setFinishing(true)}>
              Finalizar
            </Button>
          ) : (
            <Button size="sm" onClick={() => navigate('/')}>
              Pronto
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
            {autoDrive === 'busy' ? 'Fazendo backup no Google Drive…' : 'Treino salvo e com backup no Google Drive.'}
          </div>
        )}
        {justFinished && settings.backupAfterWorkout && (!autoDrive || autoDrive === 'failed') && (
          <div className="space-y-2 rounded-xl border border-line bg-surface p-3">
            <p className="text-sm font-semibold">Treino salvo neste celular.</p>
            <p className="text-xs text-muted">
              {settings.googleClientId
                ? 'Guarde uma cópia no seu Google Drive, caso perca o celular.'
                : <>Guarde uma cópia fora do celular, caso ele se perca: toque abaixo e escolha <b>Salvar em Arquivos → iCloud Drive</b> (ou Google Drive, ou mande por e-mail para você).</>}
            </p>
            <BackupButton className="w-full" />
          </div>
        )}
        {!active && !advancedMsg && !justFinished && (
          <div className="rounded-xl border border-line/60 bg-surface p-3 text-sm text-muted">
            Este treino está finalizado. Você ainda pode corrigir cargas e reps.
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
          <p className="py-10 text-center text-muted">Nenhum exercício ainda. Adicione um para começar.</p>
        )}

        <Button className="w-full" onClick={() => setAdding(true)}>
          <Plus size={18} /> Adicionar exercício
        </Button>
        {active && (
          <Button
            variant="ghost"
            className="w-full text-danger"
            onClick={async () => {
              if (!confirm('Descartar este treino? Nada dele será salvo.')) return;
              timer.stop();
              await discardWorkout(workout.id);
              navigate('/');
            }}
          >
            <Trash2 size={18} /> Descartar treino
          </Button>
        )}
      </main>

      <ExercisePickerModal open={adding} onClose={() => setAdding(false)} onPick={(ex) => addExerciseToWorkout(workout.id, ex.id)} />

      <Modal
        open={finishing}
        onClose={() => setFinishing(false)}
        title="Finalizar treino?"
        footer={
          <>
            <Button className="flex-1" onClick={() => setFinishing(false)}>
              Continuar treinando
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
                if (advancedToWeek != null) setAdvancedMsg(`Semana concluída! Seu programa avança para a semana ${advancedToWeek + 1}.`);
                window.scrollTo({ top: 0 });
              }}
            >
              <Check size={18} /> Finalizar
            </Button>
          </>
        }
      >
        <div className="space-y-2 text-sm">
          <p>
            {fmtDuration(now - workout.startedAt)} · {done.filter((l) => l.type !== 'warmup').length} séries válidas ·{' '}
            {Math.round(volume).toLocaleString('pt-BR')} {settings.unit} levantados
          </p>
          {logs.length - done.length > 0 && (
            <p className="text-amber-400">
              {logs.length - done.length === 1 ? '1 série não marcada será removida.' : `${logs.length - done.length} séries não marcadas serão removidas.`}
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
          <span className="text-2xl font-black tabular-nums">{over ? 'VAI!' : fmtClock(t.remaining)}</span>
          <span className="min-w-0 flex-1 truncate text-xs text-muted">{t.state.label}</span>
          <IconButton label="Tirar 15 segundos" onClick={() => t.adjust(-15)}>
            <Minus size={18} />
          </IconButton>
          <IconButton label="Somar 15 segundos" onClick={() => t.adjust(15)}>
            <Plus size={18} />
          </IconButton>
          <IconButton label="Pular descanso" onClick={t.stop}>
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
      const label = log.type === 'warmup' ? 'Aq' : log.type === 'drop' ? 'D' : `${workNo}${log.type === 'amrap' ? '+' : ''}`;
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
            {ex?.name ?? 'Exercício desconhecido'}
          </h2>
          {swappedFrom && <p className="text-xs text-muted">Trocado de {swappedFrom}</p>}
        </div>
        {plateLoaded && (
          <IconButton label="Calculadora de anilhas" onClick={() => setPlates(true)}>
            <Weight size={20} />
          </IconButton>
        )}
        <IconButton label="Opções do exercício" onClick={() => setMenu(true)}>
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
              Usar
            </button>
          )}
        </div>
      )}

      <div className="mt-2 grid grid-cols-[1.5rem_minmax(0,1fr)_3.75rem_2.75rem_3rem_2.5rem] items-center gap-1 px-3 text-center text-[10px] font-semibold uppercase tracking-wide text-muted">
        <span aria-label="Série">#</span>
        <span className="text-left">Anterior</span>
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
          <Plus size={16} /> Série
        </Button>
        <Button size="sm" variant="ghost" className="flex-1" onClick={() => addSet(workout.id, we.id, 'warmup')}>
          <Plus size={16} /> Aquecimento
        </Button>
        <Button size="sm" variant="ghost" className="flex-1" onClick={() => setRestEdit(true)}>
          <Timer size={16} /> {we.restSec ?? ex?.defaultRestSec ?? settings.defaultRestSec}s
        </Button>
      </div>

      {/* Options */}
      <Modal open={menu} onClose={() => setMenu(false)} title={ex?.name ?? 'Exercício'}>
        <div className="grid gap-2">
          <Button className="justify-start" onClick={() => (setMenu(false), setSwapPick(true))}>
            <Repeat size={18} /> Trocar exercício
          </Button>
          {ex && (
            <Link to={`/progress/exercise/${ex.id}`}>
              <Button className="w-full justify-start">
                <LineChart size={18} /> Histórico e gráficos
              </Button>
            </Link>
          )}
          {plateLoaded && (
            <Button className="justify-start" onClick={() => (setMenu(false), setPlates(true))}>
              <Weight size={18} /> Calculadora de anilhas
            </Button>
          )}
          <Button className="justify-start" onClick={() => (moveExerciseInWorkout(workout.id, we.id, -1), setMenu(false))}>
            <ArrowUp size={18} /> Mover para cima
          </Button>
          <Button className="justify-start" onClick={() => (moveExerciseInWorkout(workout.id, we.id, 1), setMenu(false))}>
            <ArrowDown size={18} /> Mover para baixo
          </Button>
          <Button
            variant="danger"
            className="justify-start"
            onClick={() => {
              if (confirm(`Remover ${ex?.name ?? 'este exercício'} deste treino?`)) removeExerciseFromWorkout(workout.id, we.id);
              setMenu(false);
            }}
          >
            <Trash2 size={18} /> Remover do treino
          </Button>
        </div>
      </Modal>

      <RestEditModal
        open={restEdit}
        onClose={() => setRestEdit(false)}
        value={we.restSec ?? ex?.defaultRestSec ?? settings.defaultRestSec}
        onSave={async (sec, always) => {
          if (always && ex) await setDefaultRest(ex.id, sec);
          else await setWorkoutRest(workout.id, we.id, sec);
          setRestEdit(false);
          toast(always ? `Descanso padrão: ${sec}s em todos os treinos` : `Descanso de ${sec}s só neste treino`);
        }}
      />

      <PlateCalculatorModal open={plates} onClose={() => setPlates(false)} initialWeight={plateWeight} />

      <ExercisePickerModal open={swapPick} onClose={() => setSwapPick(false)} title="Trocar por…" onPick={(e) => setSwapTo(e)} />

      <Modal open={!!swapTo} onClose={() => setSwapTo(null)} title={`Trocar por ${swapTo?.name ?? ''}`}>
        <div className="grid gap-2">
          <p className="text-sm text-muted">Séries, reps e alvos de RPE continuam iguais.</p>
          <Button className="justify-start" onClick={() => doSwap(false)}>
            Só neste treino
          </Button>
          {workout.programId && we.slotKey && (
            <Button variant="primary" className="justify-start" onClick={() => doSwap(true)}>
              Este treino + todas as semanas restantes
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
  onSave: (sec: number, always: boolean) => void;
}) {
  const [sec, setSec] = useState<number | undefined>(value);
  useEffect(() => setSec(value), [value, open]);
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Tempo de descanso"
      footer={
        <div className="grid flex-1 gap-2">
          <Button variant="primary" disabled={sec == null} onClick={() => sec != null && onSave(sec, true)}>
            Salvar como padrão do exercício
          </Button>
          <Button disabled={sec == null} onClick={() => sec != null && onSave(sec, false)}>
            Só neste treino
          </Button>
        </div>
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
        <Field label="Segundos">
          <NumberInput value={sec} onValue={setSec} step={15} min={0} className="h-11" />
        </Field>
        <p className="text-xs text-muted">O padrão vale para este exercício em todos os treinos e programas, inclusive neste.</p>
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
  const [w, setW] = useState(log.weight ? showNum(log.weight) : '');
  const [r, setR] = useState(log.reps ? String(log.reps) : '');
  const [focus, setFocus] = useState<'w' | 'r' | null>(null);
  const [menu, setMenu] = useState(false);
  useEffect(() => {
    if (focus !== 'w') setW(log.weight ? showNum(log.weight) : '');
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
  const short = repsShort(log);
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
        aria-label={`Opções da série ${label}`}
      >
        {label}
      </button>

      <button
        type="button"
        className="min-w-0 text-left leading-tight"
        disabled={!prev || log.completed}
        onClick={() => prev && save({ weight: prev.weight, reps: prev.reps, rpe: prev.rpe })}
        title={prev ? 'Toque para copiar' : undefined}
      >
        <span className="block truncate text-[12px] text-zinc-300 tabular-nums">
          {prev ? `${showNum(prev.weight)}×${prev.reps}${prev.rpe != null ? ` @${rir ? 10 - prev.rpe : prev.rpe}` : ''}` : '—'}
        </span>
        {log.prFlags?.length ? (
          <span className="mt-0.5 inline-flex items-center gap-1 rounded-full bg-amber-400 px-1.5 text-[10px] font-black uppercase text-amber-950" title={log.prFlags.map((f) => PR_LABEL[f]).join(', ')}>
            <Trophy size={10} strokeWidth={3} /> {log.prFlags.includes('e1rm') ? 'Recorde e1RM' : log.prFlags.includes('weight') ? 'Maior carga' : 'Recorde reps'}
          </span>
        ) : short > 0 ? (
          <span className="block truncate text-[10px] font-semibold text-amber-400">{short === 1 ? 'faltou 1' : `faltaram ${short}`}</span>
        ) : (
          target && <span className="block truncate text-[10px] text-zinc-500">{target}</span>
        )}
      </button>

      <input
        type="text"
        inputMode="decimal"
        value={w}
        placeholder={log.suggestedWeight != null ? showNum(log.suggestedWeight) : ''}
        onFocus={(e) => (setFocus('w'), e.target.select())}
        onChange={(e) => {
          setW(e.target.value);
          void save({ weight: parseNum(e.target.value) || 0 });
        }}
        onBlur={() => (setFocus(null), onWeightCommitted())}
        className={cx(
          'h-11 w-full rounded-lg border bg-bg text-center text-base font-bold outline-none placeholder:font-normal placeholder:text-zinc-500 focus:border-accent',
          log.completed ? 'border-transparent' : 'border-line',
        )}
        aria-label="Carga"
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
        title={log.rpe != null ? rirLabel(log.rpe) : 'Esforço: RPE 10 = nada sobrando, 8 = sobram 2 reps'}
        className={cx(
          'h-11 w-full appearance-none rounded-lg border bg-bg text-center text-sm font-semibold outline-none focus:border-accent',
          log.completed ? 'border-transparent' : 'border-line',
          log.rpe == null && 'text-zinc-500',
        )}
        aria-label={rir ? 'Reps de reserva' : 'RPE'}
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
        aria-label={log.completed ? 'Desmarcar série' : 'Concluir série'}
      >
        <Check size={22} strokeWidth={3} />
      </button>

      <Modal open={menu} onClose={() => setMenu(false)} title={`Série ${label}`}>
        <div className="grid gap-2">
          {log.rpe != null && (
            <p className="rounded-lg bg-bg p-2 text-sm text-muted">
              RPE {log.rpe} = {rirLabel(log.rpe)}
            </p>
          )}
          {log.type !== 'drop' && log.type !== 'warmup' && (
            <Button className="justify-start" onClick={() => (onAddDrop(), setMenu(false))}>
              <Plus size={18} /> Adicionar drop set depois desta
            </Button>
          )}
          {(['working', 'warmup', 'amrap'] as const)
            .filter((t) => t !== log.type && log.type !== 'drop')
            .map((t) => (
              <Button key={t} className="justify-start" onClick={() => (save({ type: t }), setMenu(false))}>
                Marcar como {t === 'amrap' ? 'AMRAP (máximo de reps possível)' : t === 'warmup' ? 'aquecimento' : 'série válida'}
              </Button>
            ))}
          <Button variant="danger" className="justify-start" onClick={() => (deleteSet(log), setMenu(false))}>
            <Trash2 size={18} /> Excluir série
          </Button>
        </div>
      </Modal>
    </div>
  );
}
