import { ArrowLeft, CalendarDays, Clock, Dumbbell, Flame, Trophy, TrendingUp, Weight } from 'lucide-react';
import { useMemo, type ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Bars } from '../components/charts';
import { useExerciseMap } from '../components/ExerciseBrowser';
import { Card, PageHeader } from '../components/ui';
import { useSettings } from '../db/hooks';
import { MUSCLE_LABEL } from '../lib/labels';
import { fmtHours, fmtTonnage } from '../lib/stats';
import { computeWrapped, tonnageComparison } from '../lib/wrapped';
import { useTrainingData } from './Progress';

const MONTHS = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'];
const MONTH_NAMES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];

export default function WrappedPage() {
  const year = Number(useParams().year) || new Date().getFullYear();
  const data = useTrainingData();
  const exMap = useExerciseMap();
  const unit = useSettings().unit;
  const w = useMemo(() => (data ? computeWrapped(year, data.workouts, data.logs, exMap) : null), [data, year, exMap]);
  const name = (id: string) => exMap.get(id)?.name ?? 'Desconhecido';

  return (
    <>
      <PageHeader
        left={
          <Link to="/progress" className="-ml-2 inline-flex h-9 w-9 items-center justify-center rounded-lg hover:bg-surface-2" aria-label="Voltar">
            <ArrowLeft size={20} />
          </Link>
        }
        title={`Retrospectiva ${year}`}
      />
      {w && (
        <main className="mx-auto max-w-2xl space-y-4 px-4 py-4">
          <div className="rounded-3xl bg-gradient-to-br from-lime-500/25 via-surface to-sky-500/20 p-6 text-center ring-1 ring-line">
            <p className="text-sm font-semibold uppercase tracking-widest text-accent">Seu ano de treinos</p>
            <p className="mt-2 text-7xl font-black tabular-nums">{w.workouts}</p>
            <p className="text-lg font-bold">treinos</p>
            <p className="mt-1 text-sm text-muted">
              {fmtHours(w.durationMs)} de treino · {w.activeWeeks} semanas ativas
              {year === new Date().getFullYear() ? ' até agora' : ''}
            </p>
          </div>

          {w.workouts === 0 ? (
            <p className="text-center text-muted">Nenhum treino registrado em {year}.</p>
          ) : (
            <>
              <Hero icon={<Weight />} label="Total levantado" value={fmtTonnage(w.tonnage, unit)} sub={tonnageComparison(w.tonnage, unit)} />
              <div className="grid grid-cols-2 gap-3">
                <Mini icon={<Dumbbell size={18} />} label="Séries válidas" value={w.sets.toLocaleString('pt-BR')} />
                <Mini icon={<TrendingUp size={18} />} label="Reps" value={w.reps.toLocaleString('pt-BR')} />
                <Mini icon={<Trophy size={18} />} label="Séries recorde" value={String(w.prs)} />
                <Mini icon={<Flame size={18} />} label="Maior sequência" value={`${w.longestStreak} sem.`} />
                {w.favoriteDay && <Mini icon={<CalendarDays size={18} />} label="Dia favorito" value={w.favoriteDay} />}
                {w.favoriteTime && <Mini icon={<Clock size={18} />} label="Costuma treinar de" value={w.favoriteTime} />}
              </div>

              {w.topExercises.length > 0 && (
                <Card>
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted">Seu exercício nº 1</p>
                  <p className="text-2xl font-black">{name(w.topExercises[0].id)}</p>
                  <p className="text-sm text-muted">
                    {w.topExercises[0].sessions} sessões · {w.topExercises[0].sets} séries
                  </p>
                  {w.topExercises.length > 1 && (
                    <ol className="mt-3 space-y-1 text-sm" start={2}>
                      {w.topExercises.slice(1).map((e, i) => (
                        <li key={e.id} className="flex justify-between">
                          <span>
                            <span className="mr-2 text-muted">{i + 2}.</span>
                            {name(e.id)}
                          </span>
                          <span className="text-muted tabular-nums">{e.sessions} sessões</span>
                        </li>
                      ))}
                    </ol>
                  )}
                </Card>
              )}

              {w.gains.length > 0 && (
                <Card>
                  <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">Maiores ganhos de força (1RM est.)</p>
                  <ul className="space-y-2">
                    {w.gains.map((g) => (
                      <li key={g.id} className="flex items-center justify-between gap-3">
                        <span className="min-w-0 truncate font-semibold">{name(g.id)}</span>
                        <span className="shrink-0 text-sm tabular-nums">
                          <span className="text-muted">
                            {Math.round(g.from)} → {Math.round(g.to)} {unit}
                          </span>{' '}
                          <b className="text-accent">+{g.pct}%</b>
                        </span>
                      </li>
                    ))}
                  </ul>
                </Card>
              )}

              {w.muscles.length > 0 && (
                <Card>
                  <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">Músculos mais treinados (séries válidas)</p>
                  <ul className="space-y-1.5">
                    {w.muscles.map((m) => (
                      <li key={m.muscle} className="grid grid-cols-[6.5rem_1fr_2.5rem] items-center gap-2 text-sm">
                        <span>{MUSCLE_LABEL[m.muscle]}</span>
                        <span className="h-2.5 rounded-full bg-bg">
                          <span className="block h-full rounded-full bg-[#65a30d]" style={{ width: `${(m.sets / w.muscles[0].sets) * 100}%` }} />
                        </span>
                        <span className="text-right text-muted tabular-nums">{m.sets}</span>
                      </li>
                    ))}
                  </ul>
                </Card>
              )}

              <Card>
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">Treinos por mês</p>
                <Bars
                  name="Treinos"
                  height={180}
                  format={(v) => `${v} treino${v === 1 ? '' : 's'}`}
                  data={w.months.map((v, i) => ({ label: MONTHS[i], title: MONTH_NAMES[i], v }))}
                />
              </Card>
            </>
          )}
        </main>
      )}
    </>
  );
}

function Hero({ icon, label, value, sub }: { icon: ReactNode; label: string; value: string; sub?: string }) {
  return (
    <Card className="text-center">
      <div className="mx-auto mb-1 w-fit text-accent">{icon}</div>
      <p className="text-xs font-semibold uppercase tracking-wide text-muted">{label}</p>
      <p className="text-4xl font-black tabular-nums">{value}</p>
      {sub && <p className="mt-1 text-sm text-zinc-300">{sub}</p>}
    </Card>
  );
}

function Mini({ icon, label, value }: { icon: ReactNode; label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-line/60 bg-surface p-3">
      <p className="flex items-center gap-1.5 text-xs text-muted">
        <span className="text-accent">{icon}</span>
        {label}
      </p>
      <p className="text-xl font-black tabular-nums">{value}</p>
    </div>
  );
}
