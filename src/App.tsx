import { lazy, Suspense } from 'react';
import { BrowserRouter, Route, Routes, useLocation } from 'react-router-dom';
import { BottomNav } from './components/BottomNav';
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
const ImportHistoryPage = lazy(() => import('./pages/ImportHistory'));
import { RestTimerProvider } from './lib/restTimer';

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
          <Route path="/history/import" element={<ImportHistoryPage />} />
          <Route path="*" element={<HomePage />} />
        </Routes>
        </Suspense>
      </div>
      <FloatingTimer />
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
