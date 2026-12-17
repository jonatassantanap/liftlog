import Dexie from 'dexie';
import { useLiveQuery } from 'dexie-react-hooks';
import { CloudUpload, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { db } from '../db/db';
import { useSettings } from '../db/hooks';
import { backupToDrive, validToken } from '../lib/googleDrive';
import { isoDate } from '../lib/stats';
import { dailyBackupDue, weeklyBackupDue } from '../lib/weeks';
import { toast } from './Toast';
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

const OFFERED_KEY = 'healthlog-daily-backup-offered';

/**
 * Owner's rules:
 * - Daily: the first thing logged each day (set, food, exercise kcal, weigh-in, photo) triggers a
 *   backup. Signed in to Google Drive → it goes up silently. Otherwise (no Drive, or the ~1 h Google
 *   sign-in expired) a one-tap sheet appears, once that day: sharing a file or going through Google
 *   needs a tap, a web app can't do it alone.
 * - Weekly: from Sunday on, remind when the app opens and every time something new is logged, until
 *   a backup is made that week.
 * The sheet waits while a workout is open (it would pop up after every set); the finished-workout
 * screen offers its own backup.
 */
export function BackupReminder() {
  const s = useSettings();
  const due = useWeeklyBackupDue();
  const count = useLogCount();
  const { pathname } = useLocation();
  const [open, setOpen] = useState<'' | 'weekly' | 'daily'>('');
  const last = useRef<number | undefined>(undefined);
  const opened = useRef(false);
  const busy = useRef(false);
  const dayDue = dailyBackupDue(s.lastBackupAt, Date.now());

  // First open of the app while due.
  useEffect(() => {
    if (due && count !== undefined && count > 0 && !opened.current) {
      opened.current = true;
      setOpen('weekly');
    }
  }, [due, count]);

  // Every new log.
  useEffect(() => {
    if (count === undefined) return;
    const grew = last.current !== undefined && count > last.current;
    last.current = count;
    if (!grew || busy.current) return;
    const today = isoDate(Date.now());
    if (s.dailyBackup !== false && dailyBackupDue(s.lastBackupAt, Date.now())) {
      if (s.googleClientId && s.driveAutoBackup && validToken()) {
        busy.current = true;
        backupToDrive()
          .then(() => toast('Backup do dia salvo no Google Drive.'))
          .catch(() => {
            localStorage.setItem(OFFERED_KEY, today);
            setOpen(due ? 'weekly' : 'daily');
          })
          .finally(() => (busy.current = false));
        return;
      }
      if (localStorage.getItem(OFFERED_KEY) !== today) {
        localStorage.setItem(OFFERED_KEY, today);
        setOpen(due ? 'weekly' : 'daily');
        return;
      }
    }
    if (due) setOpen('weekly');
  }, [count, due, s.dailyBackup, s.lastBackupAt, s.googleClientId, s.driveAutoBackup]);

  if (!open || pathname.startsWith('/workout/')) return null;
  if (open === 'weekly' ? !due : !dayDue) return null;
  return (
    <div className="pt-safe fixed inset-x-0 top-16 z-40 px-3" role="dialog" aria-label="Lembrete de backup">
      <div className="mx-auto max-w-2xl space-y-2 rounded-2xl border border-amber-500/50 bg-zinc-900/95 p-3 shadow-2xl backdrop-blur">
        <div className="flex items-start gap-2">
          <CloudUpload size={20} className="mt-0.5 shrink-0 text-amber-300" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-amber-200">{open === 'weekly' ? 'Backup da semana' : 'Backup do dia'}</p>
            <p className="text-xs text-zinc-400">
              {open === 'weekly'
                ? 'Uma semana nova começou (domingo) e ainda não tem backup. Leva um toque e inclui treino e dieta.'
                : 'Primeira anotação de hoje. Leva um toque e inclui treino e dieta.'}
            </p>
          </div>
          <IconButton label="Agora não" className="-mr-1 -mt-1" onClick={() => setOpen('')}>
            <X size={18} />
          </IconButton>
        </div>
        <BackupButton className="w-full" onDone={() => setOpen('')} />
      </div>
    </div>
  );
}
