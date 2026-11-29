import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { BottomNav } from './components/BottomNav';
import { UpdatePrompt } from './components/UpdatePrompt';
import ExercisesPage from './pages/Exercises';
import HomePage from './pages/Home';
import ProgramBuilderPage from './pages/ProgramBuilder';
import ProgramsPage from './pages/Programs';
import SettingsPage from './pages/Settings';

export default function App() {
  return (
    <BrowserRouter basename={import.meta.env.BASE_URL.replace(/\/$/, '')}>
      <div className="min-h-dvh pb-24">
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/programs" element={<ProgramsPage />} />
          <Route path="/programs/:id" element={<ProgramBuilderPage />} />
          <Route path="/exercises" element={<ExercisesPage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="*" element={<HomePage />} />
        </Routes>
      </div>
      <BottomNav />
      <UpdatePrompt />
    </BrowserRouter>
  );
}
