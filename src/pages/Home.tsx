import { useLiveQuery } from 'dexie-react-hooks';
import { Apple, CalendarRange, CheckCircle2, ChevronRight, Dumbbell, Play, Zap } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { BackupButton } from '../components/BackupButton';
import { useExerciseMap } from '../components/ExerciseBrowser';
import { useSettings } from '../db/hooks';
import { Button, Card, EmptyState, PageHeader, cx } from '../components/ui';
import { SettingsButton } from '../components/BottomNav';
import { db } from '../db/db';
import { summarizeSets } from '../lib/program';
import { useDay } from '../db/nutritionStore';
import { balanceWord, fmtBalance, goalIntake } from '../lib/nutrition';
import { fmtNum } from '../lib/num';
import { isoDate } from '../lib/stats';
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
      if (!confirm('Você já tem um treino em andamento. Abrir esse treino?')) return;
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
      <PageHeader title="Treino" right={<SettingsButton />} />
      <main className="mx-auto max-w-2xl space-y-4 px-4 py-4">
        {inProgress && (
          <Link to={`/workout/${inProgress.id}`} className="flex items-center gap-3 rounded-2xl bg-accent p-4 text-accent-ink">
            <Play size={22} fill="currentColor" />
            <div className="min-w-0 flex-1">
              <p className="text-xs font-bold uppercase">Treino em andamento</p>
              <p className="truncate text-lg font-black">{inProgress.name}</p>
            </div>
            <ChevronRight />
          </Link>
        )}

        {needsBackup && !inProgress && (
          <div className="space-y-2 rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4">
            <p className="text-sm font-semibold text-amber-200">
              {settings.lastBackupAt
                ? `Último backup há ${Math.floor((Date.now() - settings.lastBackupAt) / 864e5)} dias`
                : 'Seus dados só existem neste celular'}
            </p>
            <p className="text-xs text-amber-100/70">Salve uma cópia no iCloud Drive / Google Drive: se perder o celular, você não perde os dados.</p>
            <BackupButton className="w-full" />
          </div>
        )}

        <TodayEnergy />

        {active === undefined ? null : active && week ? (
          <>
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-muted">Programa ativo</p>
              <Link to={`/programs/${active.id}`} className="text-2xl font-black">
                {active.name}
              </Link>
              <p className="text-sm text-muted">
                Semana {active.currentWeekIndex + 1} de {active.weeks.length}
                {week.isDeload && ' · Deload'} · {trainable.filter((d) => doneKeys?.has(d.dayKey)).length}/{trainable.length} feitos
              </p>
            </div>
            {week.days.map((d) => {
              const isDone = doneKeys?.has(d.dayKey);
              const isNext = d.dayKey === nextDayKey;
              return (
                <Card key={d.id} className={cx('space-y-3', isNext && 'border-accent/60', isDone && 'opacity-60')}>
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      {isNext && <p className="text-[11px] font-bold uppercase text-accent">Próximo</p>}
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
                      <Play size={16} /> {isDone ? 'Repetir' : 'Começar'}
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
                    {!d.exercises.length && <li className="text-muted">Nenhum exercício ainda.</li>}
                  </ul>
                </Card>
              );
            })}
          </>
        ) : (
          <EmptyState
            icon={<Dumbbell size={48} />}
            title="Nenhum programa ativo"
            body={
              counts?.programs
                ? 'Abra Programas e ative um para ver seus próximos treinos aqui.'
                : `Comece montando um programa. ${counts?.exercises ?? 0} exercícios já estão na biblioteca.`
            }
            action={
              <Link to="/programs">
                <Button variant="primary">
                  <CalendarRange size={18} /> Ir para programas
                </Button>
              </Link>
            }
          />
        )}

        <Button className="w-full" disabled={busy} onClick={() => start(startEmptyWorkout)}>
          <Zap size={18} /> Treino livre (sem programa)
        </Button>

        {recent && recent.length > 0 && (
          <section className="space-y-2">
            <h2 className="pt-2 text-xs font-semibold uppercase tracking-wide text-muted">Treinos recentes</h2>
            {recent.map((w) => (
              <Link key={w.id} to={`/workout/${w.id}`} className="flex items-center gap-3 rounded-xl bg-surface px-4 py-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{w.name}</p>
                  <p className="text-xs text-muted">
                    {new Date(w.startedAt).toLocaleDateString('pt-BR', { weekday: 'short', day: 'numeric', month: 'short' })} ·{' '}
                    {Math.round(((w.endedAt ?? w.startedAt) - w.startedAt) / 60000)} min · {w.exercises.length} {w.exercises.length === 1 ? 'exercício' : 'exercícios'}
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

/** Today's energy balance at a glance (details in Nutrição). */
function TodayEnergy() {
  const { summary: s, entries, n } = useDay(isoDate(Date.now()));
  if (!entries) return null;
  return (
    <Link to="/nutrition" className="flex items-center gap-3 rounded-2xl border border-line/60 bg-surface p-4">
      <Apple size={22} className="shrink-0 text-accent" />
      <div className="min-w-0 flex-1">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted">Nutrição hoje</p>
        {entries.length ? (
          <p className="font-semibold leading-snug tabular-nums">
            {fmtNum(s.intake.kcal)} kcal consumidas <span className="whitespace-nowrap">· {fmtBalance(s.balance)} ({balanceWord(s.balance)})</span>
          </p>
        ) : (
          <p className="truncate font-semibold">{n.bmrConfigured ? 'Nada lançado ainda hoje' : 'Configure seu TMB e lance as refeições'}</p>
        )}
        {n.goal.enabled && (
          <p className="text-xs text-muted tabular-nums">
            {(() => {
              const left = Math.round(goalIntake(n, s) - s.intake.kcal);
              return left >= 0 ? `Meta: ainda cabem ${fmtNum(left)} kcal` : `Meta: passou ${fmtNum(-left)} kcal`;
            })()}
          </p>
        )}
      </div>
      <ChevronRight size={18} className="text-zinc-600" />
    </Link>
  );
}
