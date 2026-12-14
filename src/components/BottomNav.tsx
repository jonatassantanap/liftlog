import { Apple, CalendarDays, CalendarRange, ChartLine, Dumbbell, PersonStanding, Settings, Utensils, type LucideIcon } from 'lucide-react';
import { useEffect } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { cx } from './ui';

/**
 * Two areas, each with its own tabs: Treino (strength) and Nutrição. Corpo and Ajustes are shared;
 * there the nav keeps showing the area you came from. The last tab is the switch to the other area
 * (it reopens the screen you were last on there).
 */
export type Area = 'treino' | 'nutricao';

type Tab = { to: string; label: string; icon: LucideIcon; end?: boolean };
const TABS: Record<Area, Tab[]> = {
  treino: [
    { to: '/', label: 'Treino', icon: Dumbbell, end: true },
    { to: '/programs', label: 'Programas', icon: CalendarRange },
    { to: '/progress', label: 'Progresso', icon: ChartLine },
    { to: '/body', label: 'Corpo', icon: PersonStanding },
  ],
  nutricao: [
    { to: '/nutrition', label: 'Hoje', icon: Utensils, end: true },
    { to: '/nutrition/semanas', label: 'Semanas', icon: CalendarDays },
    { to: '/nutrition/alimentos', label: 'Alimentos', icon: Apple },
    { to: '/body', label: 'Corpo', icon: PersonStanding },
  ],
};
const OTHER: Record<Area, { area: Area; label: string; icon: LucideIcon; home: string }> = {
  treino: { area: 'nutricao', label: 'Nutrição', icon: Apple, home: '/nutrition' },
  nutricao: { area: 'treino', label: 'Treino', icon: Dumbbell, home: '/' },
};

const SHARED = ['/body', '/settings'];
const KEY = 'healthlog-area';

export function areaOfPath(path: string): Area | null {
  if (SHARED.some((p) => path.startsWith(p))) return null;
  return path.startsWith('/nutrition') ? 'nutricao' : 'treino';
}

function readMemory(): { area: Area; last: Record<Area, string> } {
  try {
    const m = JSON.parse(localStorage.getItem(KEY) ?? '');
    if (m?.area && m?.last) return m;
  } catch {
    /* first run */
  }
  return { area: 'treino', last: { treino: '/', nutricao: '/nutrition' } };
}

/** The area the user is in now (shared pages belong to the one they came from). */
export function useArea(): Area {
  const { pathname } = useLocation();
  return areaOfPath(pathname) ?? readMemory().area;
}

export function BottomNav() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const area = useArea();

  useEffect(() => {
    const a = areaOfPath(pathname);
    if (!a) return;
    const m = readMemory();
    m.area = a;
    // Remember top-level screens only (not a single workout or a program being edited).
    if (a === 'nutricao' || ['/', '/programs', '/progress'].includes(pathname)) m.last[a] = pathname;
    localStorage.setItem(KEY, JSON.stringify(m));
  }, [pathname]);

  const other = OTHER[area];
  return (
    <nav className="pb-safe fixed inset-x-0 bottom-0 z-30 border-t border-line/60 bg-bg/95 backdrop-blur" aria-label={area === 'treino' ? 'Treino' : 'Nutrição'}>
      <div className="mx-auto flex max-w-2xl items-stretch">
        {TABS[area].map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            className={({ isActive }) =>
              cx('flex min-w-0 flex-1 flex-col items-center gap-0.5 py-2 text-[11px] font-semibold', isActive ? 'text-accent' : 'text-zinc-500')
            }
          >
            <Icon size={22} />
            {label}
          </NavLink>
        ))}
        <button
          type="button"
          onClick={() => navigate(readMemory().last[other.area] ?? other.home)}
          className="my-1.5 mr-2 flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-xl border border-line bg-surface-2 py-1 text-[11px] font-semibold text-zinc-200"
          aria-label={`Ir para ${other.label}`}
        >
          <other.icon size={20} className="text-accent" />
          {other.label} ⇄
        </button>
      </div>
    </nav>
  );
}

/** Gear in the page header: Ajustes is shared by both areas, so it lives up here instead of in the tabs. */
export function SettingsButton() {
  return (
    <Link to="/settings" aria-label="Ajustes" className="-mr-2 inline-flex h-10 w-10 items-center justify-center rounded-lg text-zinc-300 hover:bg-surface-2">
      <Settings size={21} />
    </Link>
  );
}
