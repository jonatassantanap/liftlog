import { lazy, Suspense } from 'react';
import { BrowserRouter, Route, Routes, useLocation } from 'react-router-dom';
import { BottomNav } from './components/BottomNav';
import { BackupReminder } from './components/BackupReminder';
import { UpdatePrompt } from './components/UpdatePrompt';
import ExercisesPage from './pages/Exercises';
import HomePage from './pages/Home';
import ProgramBuilderPage from './pages/ProgramBuilder';
import ProgramsPage from './pages/Programs';
import ImportProgramPage from './pages/ImportProgram';
import SettingsPage from './pages/Settings';
import WorkoutPage, { RestTimerBar } from './pages/Workout';

// Chart-heavy pages load on demand (still precached for offline use).
const ProgressPage = lazy(() => import('./pages/Progress'));
const ExerciseStatsPage = lazy(() => import('./pages/ExerciseStats'));
const WrappedPage = lazy(() => import('./pages/Wrapped'));
const BodyPage = lazy(() => import('./pages/Body'));
const NutritionPage = lazy(() => import('./pages/Nutrition'));
const ImportHistoryPage = lazy(() => import('./pages/ImportHistory'));
import { RestTimerProvider } from './lib/restTimer';
import { ToastHost, toast } from './components/Toast';
import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { driveReturn } from './lib/driveReturn';
import { db } from './db/db';
import { syncClosures } from './db/nutritionStore';
import { isoDate } from './lib/stats';

export default function App() {
  return (
    <RestTimerProvider>
    <BrowserRouter basename={import.meta.env.BASE_URL.replace(/\/$/, '')}>
      <div className="min-h-dvh pb-24">
        <Suspense fallback={null}>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/programs" element={<ProgramsPage />} />
          <Route path="/programs/import" element={<ImportProgramPage />} />
          <Route path="/programs/:id" element={<ProgramBuilderPage />} />
          <Route path="/exercises" element={<ExercisesPage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/workout/:id" element={<WorkoutPage />} />
          <Route path="/progress" element={<ProgressPage />} />
          <Route path="/progress/exercise/:id" element={<ExerciseStatsPage />} />
          <Route path="/progress/wrapped/:year" element={<WrappedPage />} />
          <Route path="/body" element={<BodyPage />} />
          <Route path="/nutrition/:aba?" element={<NutritionPage />} />
          <Route path="/history/import" element={<ImportHistoryPage />} />
          <Route path="*" element={<HomePage />} />
        </Routes>
        </Suspense>
      </div>
      <FloatingTimer />
      <ToastHost />
      <DriveReturn />
      <DayCloser />
      <BackupReminder />
      <BottomNav />
      <UpdatePrompt />
    </BrowserRouter>
    </RestTimerProvider>
  );
}

/** Keep the rest timer visible when you leave the workout screen. */
function FloatingTimer() {
  const { pathname } = useLocation();
  if (pathname.startsWith('/workout/')) return null;
  return <RestTimerBar floating />;
}

/**
 * Close finished food-diary days (freeze their energy settings for the cofrinho).
 * Trigger: a later date exists, i.e. on open, on return to the foreground, at midnight
 * while open, and whenever the set of logged days changes.
 */
function DayCloser() {
  const [today, setToday] = useState(() => isoDate(Date.now()));
  const dates = useLiveQuery(() => db.foodEntries.orderBy('date').uniqueKeys(), []);
  useEffect(() => {
    const tick = () => setToday(isoDate(Date.now()));
    const onVis = () => document.visibilityState === 'visible' && tick();
    const id = setInterval(tick, 60_000);
    document.addEventListener('visibilitychange', onVis);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, []);
  const key = dates?.join('|');
  useEffect(() => {
    if (key !== undefined) void syncClosures(today);
  }, [key, today]);
  return null;
}

/** Finish what the user started before Google sign-in (connect or back up). */
function DriveReturn() {
  useEffect(() => {
    const r = driveReturn;
    if (!r) return;
    if (r.error) return void toast(r.error, 'error');
    if (r.intent === 'connect') return void toast('Google Drive conectado.');
    import('./lib/googleDrive').then(({ backupToDrive }) =>
      backupToDrive()
        .then(() => toast('Backup salvo no Google Drive (pasta LiftLog Backups).'))
        .catch((e: Error) => toast(e.message, 'error')),
    );
  }, []);
  return null;
}
