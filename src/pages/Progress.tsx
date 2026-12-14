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
  return `${new Date(t).toLocaleDateString('pt-BR', o)} – ${new Date(end).toLocaleDateString('pt-BR', o)}`;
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
        label: new Date(start).toLocaleDateString('pt-BR', { day: 'numeric', month: 'numeric' }),
        title: `Semana de ${new Date(start).toLocaleDateString('pt-BR', { day: 'numeric', month: 'short' })} · ${s.workouts} treinos`,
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
        title="Progresso"
        right={
          <Link to="/exercises" className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm text-zinc-300 hover:bg-surface-2">
            <Library size={18} /> Biblioteca
          </Link>
        }
      />
      <main className="mx-auto max-w-2xl space-y-4 px-4 py-4">
        {view && data && data.workouts.length === 0 && (
          <EmptyState
            icon={<Dumbbell size={48} />}
            title="Nenhum treino ainda"
            body="Termine seu primeiro treino e o resumo, os recordes e os gráficos aparecem aqui."
            action={
              <Link to="/history/import" className="text-sm text-accent underline">
                Importar histórico de outro app
              </Link>
            }
          />
        )}

        {view && data && data.workouts.length > 0 && (
          <>
            {/* Weekly recap */}
            <Card className="space-y-3">
              <div className="flex items-center gap-1">
                <IconButton label="Semana anterior" onClick={() => setWeekOffset((o) => o - 1)}>
                  <ChevronLeft size={20} />
                </IconButton>
                <div className="flex-1 text-center">
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted">{weekOffset === 0 ? 'Esta semana' : weekOffset === -1 ? 'Semana passada' : 'Semana'}</p>
                  <p className="text-sm font-semibold">{fmtWeek(view.thisWeek)}</p>
                </div>
                <IconButton label="Próxima semana" disabled={weekOffset >= 0} onClick={() => setWeekOffset((o) => Math.min(0, o + 1))}>
                  <ChevronRight size={20} />
                </IconButton>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <Stat label="Treinos" value={String(view.cur.workouts)} delta={view.cur.workouts - view.prev.workouts} />
                <Stat label="Tempo" value={fmtHours(view.cur.durationMs)} delta={Math.round((view.cur.durationMs - view.prev.durationMs) / 60000)} deltaUnit="min" />
                <Stat label="Volume total" value={fmtTonnage(view.cur.tonnage, unit)} delta={Math.round(view.cur.tonnage - view.prev.tonnage)} deltaUnit={unit} />
                <Stat label="Séries recorde" value={String(view.cur.prs)} delta={view.cur.prs - view.prev.prs} />
              </div>
              <p className="flex items-center justify-center gap-1.5 text-sm">
                <Flame size={16} className={view.streak ? 'text-amber-400' : 'text-zinc-600'} />
                {view.streak ? (
                  <span>
                    Sequência de <b>{view.streak} semana{view.streak === 1 ? '' : 's'}</b> treinando
                  </span>
                ) : (
                  <span className="text-muted">Treine esta semana para começar uma sequência</span>
                )}
              </p>
            </Card>

            <Card>
              <h2 className="mb-2 text-sm font-bold">Volume semanal ({unit}) · últimas 12 semanas</h2>
              <Bars data={view.weeks} name="Volume" format={(v) => fmtTonnage(v, unit)} />
            </Card>

            {view.years.map((y) => (
              <Link
                key={y}
                to={`/progress/wrapped/${y}`}
                className="flex items-center gap-3 rounded-2xl bg-gradient-to-r from-lime-500/20 to-sky-500/20 p-4 ring-1 ring-line"
              >
                <Gift size={24} className="text-accent" />
                <div className="flex-1">
                  <p className="font-black">Sua retrospectiva {y}</p>
                  <p className="text-xs text-muted">{y === new Date().getFullYear() ? 'O ano até agora' : 'Seu ano de treinos'}</p>
                </div>
                <ChevronRight size={18} />
              </Link>
            ))}

            <section className="space-y-2">
              <h2 className="px-1 text-sm font-bold uppercase tracking-wide text-zinc-300">Exercícios</h2>
              <ul className="divide-y divide-line/50 overflow-hidden rounded-2xl border border-line/60 bg-surface">
                {view.exercises.map((e) => (
                  <li key={e.id}>
                    <Link to={`/progress/exercise/${e.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-surface-2">
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-semibold">{exMap.get(e.id)?.name ?? 'Exercício desconhecido'}</p>
                        <p className="text-xs text-muted">
                          {e.sessions} {e.sessions === 1 ? 'sessão' : 'sessões'} · último {new Date(e.last).toLocaleDateString('pt-BR', { day: 'numeric', month: 'short' })}
                        </p>
                      </div>
                      {e.best > 0 && (
                        <div className="text-right">
                          <p className="font-bold tabular-nums">
                            {Math.round(e.best)} <span className="text-xs font-normal text-muted">{unit}</span>
                          </p>
                          <p className="text-[11px] text-muted">melhor 1RM est.</p>
                        </div>
                      )}
                      {e.trend !== 0 &&
                        (e.trend > 0 ? (
                          <TrendingUp size={16} className="text-accent" aria-label="Subiu vs 4 semanas atrás" />
                        ) : (
                          <TrendingDown size={16} className="text-zinc-500" aria-label="Caiu vs 4 semanas atrás" />
                        ))}
                      <ChevronRight size={16} className="text-zinc-600" />
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
            <Link to="/history/import" className="block py-2 text-center text-sm text-muted underline">
              Importar histórico de outro app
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
          {delta > 0 ? '▲' : '▼'} {Math.abs(delta).toLocaleString('pt-BR')}
          {deltaUnit ? ` ${deltaUnit}` : ''} vs semana anterior
        </p>
      )}
    </div>
  );
}
