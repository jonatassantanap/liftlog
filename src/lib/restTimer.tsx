import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useSettings } from '../db/hooks';

interface TimerState {
  endAt: number;
  total: number;
  label?: string;
}

interface RestTimerApi {
  state: TimerState | null;
  /** Seconds left (0 when idle). Updates ~4×/s while running. */
  remaining: number;
  start: (seconds: number, label?: string) => void;
  adjust: (deltaSec: number) => void;
  stop: () => void;
}

const KEY = 'liftlog.restTimer';
const Ctx = createContext<RestTimerApi | null>(null);

// ---------------------------------------------------------------- audio

let audioCtx: AudioContext | null = null;

/** Must be called from a user gesture (iOS only allows audio after one). */
export function unlockAudio() {
  try {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    audioCtx ??= new AC();
    if (audioCtx.state === 'suspended') void audioCtx.resume();
  } catch {
    /* audio unavailable */
  }
}

export function playChime() {
  if (!audioCtx) return;
  const t0 = audioCtx.currentTime;
  [0, 0.22, 0.44].forEach((offset, i) => {
    const osc = audioCtx!.createOscillator();
    const gain = audioCtx!.createGain();
    osc.type = 'sine';
    osc.frequency.value = i === 2 ? 1320 : 880;
    gain.gain.setValueAtTime(0.0001, t0 + offset);
    gain.gain.exponentialRampToValueAtTime(0.5, t0 + offset + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + offset + 0.2);
    osc.connect(gain).connect(audioCtx!.destination);
    osc.start(t0 + offset);
    osc.stop(t0 + offset + 0.22);
  });
}

// ---------------------------------------------------------------- notifications

export async function ensureNotificationPermission(): Promise<boolean> {
  if (!('Notification' in window)) return false;
  if (Notification.permission === 'granted') return true;
  if (Notification.permission === 'denied') return false;
  try {
    return (await Notification.requestPermission()) === 'granted';
  } catch {
    return false;
  }
}

async function notify(title: string, body: string) {
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  try {
    // Android Chrome only allows notifications via the service worker.
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg) await reg.showNotification(title, { body, tag: 'rest-timer', icon: `${import.meta.env.BASE_URL}pwa-192.png` });
    else new Notification(title, { body, tag: 'rest-timer' });
  } catch {
    /* ignore */
  }
}

// ---------------------------------------------------------------- provider

function load(): TimerState | null {
  try {
    const raw = localStorage.getItem(KEY);
    const s = raw ? (JSON.parse(raw) as TimerState) : null;
    return s && s.endAt > Date.now() - 5000 ? s : null;
  } catch {
    return null;
  }
}

function save(s: TimerState | null) {
  try {
    if (s) localStorage.setItem(KEY, JSON.stringify(s));
    else localStorage.removeItem(KEY);
  } catch {
    /* storage unavailable */
  }
}

export function RestTimerProvider({ children }: { children: ReactNode }) {
  const settings = useSettings();
  const [state, setState] = useState<TimerState | null>(load);
  const [now, setNow] = useState(() => Date.now());
  const fired = useRef(false);
  const prefs = useRef(settings);
  prefs.current = settings;

  const set = useCallback((s: TimerState | null) => {
    fired.current = false;
    save(s);
    setState(s);
    setNow(Date.now());
  }, []);

  useEffect(() => {
    if (!state) return;
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, [state]);

  // Fire once when the countdown hits zero.
  useEffect(() => {
    if (!state || fired.current || now < state.endAt) return;
    fired.current = true;
    if (prefs.current.restTimerSound) playChime();
    if (prefs.current.restTimerVibrate) navigator.vibrate?.([300, 120, 300]);
    if (document.visibilityState === 'hidden') void notify('Rest is over', state.label ? `Next: ${state.label}` : 'Time for your next set');
    const t = setTimeout(() => set(null), 2500);
    return () => clearTimeout(t);
  }, [now, state, set]);

  const api = useMemo<RestTimerApi>(
    () => ({
      state,
      remaining: state ? Math.max(0, Math.ceil((state.endAt - now) / 1000)) : 0,
      start: (seconds, label) => {
        unlockAudio();
        if (seconds > 0) set({ endAt: Date.now() + seconds * 1000, total: seconds, label });
      },
      adjust: (d) => state && set({ ...state, endAt: Math.max(Date.now() + 1000, state.endAt + d * 1000), total: Math.max(1, state.total + d) }),
      stop: () => set(null),
    }),
    [state, now, set],
  );

  return <Ctx.Provider value={api}>{children}</Ctx.Provider>;
}

export function useRestTimer(): RestTimerApi {
  const c = useContext(Ctx);
  if (!c) throw new Error('useRestTimer outside RestTimerProvider');
  return c;
}

export const fmtClock = (sec: number) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
