import { CheckCircle2, AlertTriangle, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { cx } from './ui';

type ToastMsg = { id: number; text: string; kind: 'ok' | 'error' | 'info' };

/** Show a short message at the top of the screen from anywhere. */
export function toast(text: string, kind: ToastMsg['kind'] = 'ok') {
  window.dispatchEvent(new CustomEvent('liftlog:toast', { detail: { text, kind } }));
}

export function ToastHost() {
  const [items, setItems] = useState<ToastMsg[]>([]);
  useEffect(() => {
    const on = (e: Event) => {
      const { text, kind } = (e as CustomEvent).detail;
      const id = Date.now() + Math.random();
      setItems((xs) => [...xs, { id, text, kind }]);
      setTimeout(() => setItems((xs) => xs.filter((x) => x.id !== id)), kind === 'error' ? 8000 : 4000);
    };
    window.addEventListener('liftlog:toast', on);
    return () => window.removeEventListener('liftlog:toast', on);
  }, []);
  if (!items.length) return null;
  return (
    <div className="pt-safe pointer-events-none fixed inset-x-0 top-2 z-[60] flex flex-col items-center gap-2 px-4">
      {items.map((t) => (
        <div
          key={t.id}
          role="status"
          className={cx(
            'pointer-events-auto flex w-full max-w-md items-start gap-2 rounded-xl border px-3 py-2.5 text-sm shadow-xl',
            t.kind === 'error' ? 'border-red-500/50 bg-red-950 text-red-100' : 'border-line bg-surface-2 text-zinc-100',
          )}
        >
          {t.kind === 'error' ? <AlertTriangle size={18} className="mt-0.5 shrink-0 text-red-300" /> : <CheckCircle2 size={18} className="mt-0.5 shrink-0 text-accent" />}
          <span className="flex-1">{t.text}</span>
          <button type="button" aria-label="Dismiss" onClick={() => setItems((xs) => xs.filter((x) => x.id !== t.id))}>
            <X size={16} />
          </button>
        </div>
      ))}
    </div>
  );
}
