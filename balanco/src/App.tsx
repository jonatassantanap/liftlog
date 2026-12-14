import { Apple, CalendarDays, Check, CloudOff, Loader2, Scale, Settings as SettingsIcon, TriangleAlert } from 'lucide-react';
import { useCallback, useEffect, useState, type ComponentType } from 'react';
import { cx } from './components/ui';
import { today } from './lib/dates';
import { Foods } from './pages/Foods';
import { Settings } from './pages/Settings';
import { Today } from './pages/Today';
import { Weight } from './pages/Weight';
import { useStore } from './store';

type Tab = 'hoje' | 'alimentos' | 'peso' | 'ajustes';
const TABS: { id: Tab; label: string; icon: ComponentType<{ className?: string }> }[] = [
  { id: 'hoje', label: 'Hoje', icon: CalendarDays },
  { id: 'alimentos', label: 'Alimentos', icon: Apple },
  { id: 'peso', label: 'Peso', icon: Scale },
  { id: 'ajustes', label: 'Ajustes', icon: SettingsIcon },
];

const tabFromHash = (): Tab => {
  const h = window.location.hash.replace(/^#\/?/, '') as Tab;
  return TABS.some((t) => t.id === h) ? h : 'hoje';
};

function SaveIndicator() {
  const { save } = useStore();
  const [online, setOnline] = useState(navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);
  return (
    <div className="flex items-center gap-2 text-xs text-slate-500" aria-live="polite">
      {!online && (
        <span className="flex items-center gap-1 rounded-full bg-slate-100 px-2 py-1" title="Sem internet: tudo continua funcionando">
          <CloudOff className="size-3.5" /> offline
        </span>
      )}
      {save.state === 'saving' && (
        <span className="flex items-center gap-1">
          <Loader2 className="size-3.5 animate-spin" /> Salvando…
        </span>
      )}
      {save.state === 'saved' && (
        <span className="flex items-center gap-1 text-brand-700">
          <Check className="size-3.5" /> Salvo {new Date(save.at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
        </span>
      )}
      {save.state === 'idle' && (
        <span className="flex items-center gap-1">
          <Check className="size-3.5" /> Dados no aparelho
        </span>
      )}
      {save.state === 'error' && (
        <span className="flex items-center gap-1 text-red-600" title={save.message}>
          <TriangleAlert className="size-3.5" /> Erro ao salvar
        </span>
      )}
    </div>
  );
}

export default function App() {
  const [tab, setTabState] = useState<Tab>(tabFromHash);
  const [date, setDate] = useState(today);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    const onHash = () => setTabState(tabFromHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 2600);
    return () => window.clearTimeout(t);
  }, [toast]);

  const setTab = useCallback((t: Tab) => {
    if (window.location.hash !== `#/${t}`) window.location.hash = `/${t}`;
    setTabState(t);
    window.scrollTo({ top: 0 });
  }, []);

  return (
    <div className="min-h-dvh pb-24 md:pb-8">
      <header className="safe-top sticky top-0 z-30 border-b border-slate-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center gap-3 px-4 py-2.5">
          <img src="./icons/icon.svg" alt="" className="size-8" />
          <div className="mr-auto leading-tight">
            <h1 className="font-bold">Balanço</h1>
            <p className="hidden text-xs text-slate-500 sm:block">Diário de energia</p>
          </div>
          <nav className="hidden gap-1 md:flex" aria-label="Seções">
            {TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                aria-current={tab === t.id ? 'page' : undefined}
                className={cx('flex items-center gap-1.5 rounded-xl px-3 py-2 text-sm font-medium', tab === t.id ? 'bg-brand-50 text-brand-800' : 'text-slate-600 hover:bg-slate-100')}
              >
                <t.icon className="size-4" /> {t.label}
              </button>
            ))}
          </nav>
          <SaveIndicator />
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-4">
        {tab === 'hoje' && <Today date={date} setDate={setDate} goSettings={() => setTab('ajustes')} />}
        {tab === 'alimentos' && <Foods date={date} notify={setToast} />}
        {tab === 'peso' && <Weight />}
        {tab === 'ajustes' && <Settings />}
      </main>

      {toast && (
        <div role="status" className="fixed inset-x-0 bottom-24 z-40 mx-auto w-fit max-w-[90vw] rounded-full bg-slate-900 px-4 py-2 text-sm text-white shadow-lg md:bottom-6">
          {toast}
        </div>
      )}

      <nav className="safe-bottom fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 backdrop-blur md:hidden" aria-label="Seções">
        <div className="mx-auto grid max-w-md grid-cols-4">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              aria-current={tab === t.id ? 'page' : undefined}
              className={cx('flex flex-col items-center gap-0.5 py-2 text-[11px] font-medium', tab === t.id ? 'text-brand-700' : 'text-slate-500')}
            >
              <t.icon className="size-6" />
              {t.label}
            </button>
          ))}
        </div>
      </nav>
    </div>
  );
}
