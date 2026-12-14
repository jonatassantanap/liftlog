import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { emptyData, normalizeData } from './lib/data';
import { loadRaw, requestPersistence, saveData } from './lib/storage';
import type { AppData } from './lib/types';

export type SaveState = { state: 'idle' } | { state: 'saving' } | { state: 'saved'; at: number } | { state: 'error'; message: string };

interface Store {
  data: AppData;
  /** Atualiza os dados com uma função pura; o salvamento é automático. */
  update: (fn: (d: AppData) => AppData) => void;
  save: SaveState;
}

const Ctx = createContext<Store | null>(null);

export function useStore(): Store {
  const s = useContext(Ctx);
  if (!s) throw new Error('useStore fora do StoreProvider');
  return s;
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<AppData | null>(null);
  const [save, setSave] = useState<SaveState>({ state: 'idle' });
  const loadedRef = useRef<AppData | null>(null);
  const latestRef = useRef<AppData | null>(null);
  const timerRef = useRef<number | undefined>(undefined);
  const dirtyRef = useRef(false);

  useEffect(() => {
    let alive = true;
    loadRaw()
      .then((raw) => {
        if (!alive) return;
        const d = raw === undefined ? emptyData() : normalizeData(raw);
        loadedRef.current = d;
        setData(d);
      })
      .catch(() => {
        if (!alive) return;
        const d = emptyData();
        loadedRef.current = d;
        setData(d);
      });
    requestPersistence();
    return () => {
      alive = false;
    };
  }, []);

  const flush = useCallback(async () => {
    const d = latestRef.current;
    if (!d || !dirtyRef.current) return;
    dirtyRef.current = false;
    try {
      await saveData(d);
      setSave({ state: 'saved', at: Date.now() });
    } catch (err) {
      dirtyRef.current = true;
      setSave({ state: 'error', message: err instanceof Error ? err.message : 'Falha ao salvar' });
    }
  }, []);

  // Salvamento automático (debounce curto) sempre que os dados mudam.
  useEffect(() => {
    if (!data) return;
    latestRef.current = data;
    if (data === loadedRef.current) return; // acabou de carregar: nada a salvar
    dirtyRef.current = true;
    setSave({ state: 'saving' });
    window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(flush, 350);
  }, [data, flush]);

  // Garante o salvamento ao fechar/trocar de app.
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === 'hidden') {
        window.clearTimeout(timerRef.current);
        void flush();
      }
    };
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', onHide);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', onHide);
    };
  }, [flush]);

  const update = useCallback((fn: (d: AppData) => AppData) => {
    setData((d) => (d ? fn(d) : d));
  }, []);

  if (!data) {
    return (
      <div className="grid min-h-dvh place-items-center text-slate-500" role="status">
        Carregando…
      </div>
    );
  }
  return <Ctx.Provider value={{ data, update, save }}>{children}</Ctx.Provider>;
}
