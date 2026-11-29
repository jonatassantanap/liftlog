import { Archive, ArchiveRestore, ArrowLeft, Trash2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useState } from 'react';
import { ExerciseBrowser } from '../components/ExerciseBrowser';
import { ExerciseFormModal } from '../components/ExerciseForm';
import { IconButton, PageHeader } from '../components/ui';
import { db } from '../db/db';
import type { Exercise } from '../db/types';

async function isExerciseInUse(id: string): Promise<boolean> {
  const logged = await db.setLogs.where('exerciseId').equals(id).count();
  if (logged) return true;
  const programs = await db.programs.toArray();
  return programs.some((p) => p.weeks.some((w) => w.days.some((d) => d.exercises.some((e) => e.exerciseId === id))));
}

export default function ExercisesPage() {
  const [editing, setEditing] = useState<Exercise | null>(null);
  const [showArchived, setShowArchived] = useState(false);

  const toggleArchive = (e: Exercise) => db.exercises.update(e.id, { archived: !e.archived, updatedAt: Date.now() });

  const remove = async (e: Exercise) => {
    if (await isExerciseInUse(e.id)) {
      if (confirm(`"${e.name}" is used in a program or workout log. Archive it instead? (Hidden from pickers, history kept.)`)) {
        await toggleArchive(e);
      }
      return;
    }
    if (confirm(`Delete "${e.name}" permanently?`)) await db.exercises.delete(e.id);
  };

  return (
    <>
      <PageHeader
        left={
          <Link to="/progress" className="-ml-2 inline-flex h-9 w-9 items-center justify-center rounded-lg hover:bg-surface-2" aria-label="Back">
            <ArrowLeft size={20} />
          </Link>
        }
        title="Exercise library"
        right={
          <IconButton label={showArchived ? 'Hide archived' : 'Show archived'} onClick={() => setShowArchived((v) => !v)}>
            {showArchived ? <ArchiveRestore size={20} className="text-accent" /> : <Archive size={20} />}
          </IconButton>
        }
      />
      <main className="mx-auto max-w-2xl px-4 py-4">
        <ExerciseBrowser
          showArchived={showArchived}
          selectOnCreate={false}
          onSelect={setEditing}
          renderRight={(e) => (
            <div className="flex pr-2">
              {e.archived ? (
                <IconButton label="Unarchive" onClick={() => toggleArchive(e)}>
                  <ArchiveRestore size={18} />
                </IconButton>
              ) : e.isCustom ? (
                <IconButton label="Delete" onClick={() => remove(e)}>
                  <Trash2 size={18} />
                </IconButton>
              ) : (
                <IconButton label="Archive" onClick={() => toggleArchive(e)}>
                  <Archive size={18} />
                </IconButton>
              )}
            </div>
          )}
        />
      </main>
      <ExerciseFormModal open={!!editing} exercise={editing} onClose={() => setEditing(null)} />
    </>
  );
}
