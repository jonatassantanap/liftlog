import Dexie from 'dexie';
import { useLiveQuery } from 'dexie-react-hooks';
import { CloudUpload, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { db } from '../db/db';
import { useSettings } from '../db/hooks';
import { weeklyBackupDue } from '../lib/weeks';
import { BackupButton } from './BackupButton';
import { IconButton } from './ui';

/** How many things have been logged (sets, food, exercise kcal, weigh-ins, photos). Goes up on every new log. */
function useLogCount() {
  return useLiveQuery(async () => {
    const [sets, food, burns, weights, photos] = await Promise.all([
      db.setLogs.where('[exerciseId+completedAt]').between([Dexie.minKey, Dexie.minKey], [Dexie.maxKey, Dexie.maxKey]).count(),
      db.foodEntries.count(),
      db.burns.count(),
      db.bodyweights.count(),
      db.photos.count(),
    ]);
    return sets + food + burns + weights + photos;
  }, []);
}

/** The week's backup is due (no backup since Sunday 00:00), re-checked when the date changes. */
export function useWeeklyBackupDue(): boolean {
  const s = useSettings();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 60_000);
    const onVis = () => document.visibilityState === 'visible' && setNow(Date.now());
    document.addEventListener('visibilitychange', onVis);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, []);
  return weeklyBackupDue(s.lastBackupAt, now);
}

/**
 * Owner's rule: from Sunday on, remind about the weekly backup when the app opens and every time
 * something new is logged, until a backup is made that week. Not during a workout (it would pop up
 * after every set); the finished-workout screen offers its own backup.
 */
export function BackupReminder() {
  const due = useWeeklyBackupDue();
  const count = useLogCount();
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const last = useRef<number | undefined>(undefined);
  const opened = useRef(false);

  // First open of the app while due.
  useEffect(() => {
    if (due && count !== undefined && count > 0 && !opened.current) {
      opened.current = true;
      setOpen(true);
    }
  }, [due, count]);

  // Every new log while due.
  useEffect(() => {
    if (count === undefined) return;
    if (last.current !== undefined && count > last.current && due) setOpen(true);
    last.current = count;
  }, [count, due]);

  if (!open || !due || pathname.startsWith('/workout/')) return null;
  return (
    <div className="pt-safe fixed inset-x-0 top-16 z-40 px-3" role="dialog" aria-label="Lembrete de backup">
      <div className="mx-auto max-w-2xl space-y-2 rounded-2xl border border-amber-500/50 bg-zinc-900/95 p-3 shadow-2xl backdrop-blur">
        <div className="flex items-start gap-2">
          <CloudUpload size={20} className="mt-0.5 shrink-0 text-amber-300" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-amber-200">Backup da semana</p>
            <p className="text-xs text-zinc-400">Uma semana nova começou (domingo) e ainda não tem backup. Leva um toque e inclui treino e dieta.</p>
          </div>
          <IconButton label="Agora não" className="-mr-1 -mt-1" onClick={() => setOpen(false)}>
            <X size={18} />
          </IconButton>
        </div>
        <BackupButton className="w-full" onDone={() => setOpen(false)} />
      </div>
    </div>
  );
}
