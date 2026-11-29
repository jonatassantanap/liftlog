import { CalendarRange, ChartLine, House, PersonStanding, Settings } from 'lucide-react';
import { NavLink } from 'react-router-dom';
import { cx } from './ui';

const TABS = [
  { to: '/', label: 'Home', icon: House, end: true },
  { to: '/programs', label: 'Programs', icon: CalendarRange },
  { to: '/progress', label: 'Progress', icon: ChartLine },
  { to: '/body', label: 'Body', icon: PersonStanding },
  { to: '/settings', label: 'Settings', icon: Settings },
];

export function BottomNav() {
  return (
    <nav className="pb-safe fixed inset-x-0 bottom-0 z-30 border-t border-line/60 bg-bg/95 backdrop-blur">
      <div className="mx-auto flex max-w-2xl">
        {TABS.map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            className={({ isActive }) =>
              cx('flex flex-1 flex-col items-center gap-0.5 py-2 text-[11px] font-semibold', isActive ? 'text-accent' : 'text-zinc-500')
            }
          >
            <Icon size={22} />
            {label}
          </NavLink>
        ))}
      </div>
    </nav>
  );
}
