import { useLiveQuery } from 'dexie-react-hooks';
import { CalendarRange, Dumbbell, Play } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useExerciseMap } from '../components/ExerciseBrowser';
import { Button, Card, EmptyState, PageHeader } from '../components/ui';
import { db } from '../db/db';
import { summarizeSets } from '../lib/program';

export default function HomePage() {
  const active = useLiveQuery(async () => (await db.programs.where('status').equals('active').first()) ?? null, []);
  const counts = useLiveQuery(async () => ({ programs: await db.programs.count(), exercises: await db.exercises.count() }), []);
  const exMap = useExerciseMap();

  const week = active?.weeks[active.currentWeekIndex];

  return (
    <>
      <PageHeader title="LiftLog" />
      <main className="mx-auto max-w-2xl space-y-4 px-4 py-4">
        {active === undefined ? null : active && week ? (
          <>
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-muted">Active program</p>
              <Link to={`/programs/${active.id}`} className="text-2xl font-black">
                {active.name}
              </Link>
              <p className="text-sm text-muted">
                Week {active.currentWeekIndex + 1} of {active.weeks.length}
                {week.isDeload && ' · Deload'}
              </p>
            </div>
            {week.days.map((d) => (
              <Card key={d.id} className="space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-lg font-bold">{d.name}</h2>
                  <Button variant="primary" size="sm" disabled title="Workout logger arrives in Phase 2">
                    <Play size={16} /> Start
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
            ))}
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
      </main>
    </>
  );
}
