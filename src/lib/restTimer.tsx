import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useSettings } from '../db/hooks';
import type { RestVolume } from '../db/types';
import { REST_GAIN, isAndroid, playShortChime, prepareShortChime, restAudioPlaying, startRestAudio, stopRestAudio } from './restAudio';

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

/**
 * End-of-rest alert: two rounds of three beeps. Louder than a plain sine:
 * each beep mixes a sine and a triangle wave (more harmonics, easier to hear
 * over gym noise and on small phone speakers), holds at full level, and goes
 * through a limiter so it stays loud without crackling.
 */
export function playChime(volume: RestVolume = 'high') {
  if (!audioCtx) return;
  const ctx = audioCtx;
  const t0 = ctx.currentTime + 0.02;

  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -6;
  limiter.knee.value = 0;
  limiter.ratio.value = 20;
  limiter.attack.value = 0.002;
  limiter.release.value = 0.1;
  const master = ctx.createGain();
  master.gain.value = REST_GAIN[volume];
  limiter.connect(master).connect(ctx.destination);

  const beep = (start: number, freq: number, length: number) => {
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, start);
    env.gain.exponentialRampToValueAtTime(1, start + 0.01);
    env.gain.setValueAtTime(1, start + length - 0.06);
    env.gain.exponentialRampToValueAtTime(0.0001, start + length);
    env.connect(limiter);
    for (const type of volume === 'max' ? (['square', 'triangle'] as const) : (['sine', 'triangle'] as const)) {
      const osc = ctx.createOscillator();
      osc.type = type;
      osc.frequency.value = freq;
      osc.connect(env);
      osc.start(start);
      osc.stop(start + length + 0.02);
    }
  };

  // Frequencies in the range phone speakers reproduce loudest.
  const pattern: Array<[number, number, number]> = [
    [0, 1175, 0.18],
    [0.26, 1175, 0.18],
    [0.52, 1760, 0.32],
  ];
  for (const round of [0, 1.1]) for (const [at, f, len] of pattern) beep(t0 + round + at, f, len);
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
    // renotify: with a fixed tag, Android would otherwise replace the previous rest's notification
    // silently (no sound, no vibration). vibrate works here even when navigator.vibrate is blocked.
    const opts = { body, tag: 'rest-timer', renotify: true, silent: false, vibrate: [300, 120, 300], requireInteraction: false, icon: `${import.meta.env.BASE_URL}pwa-192.png` } as NotificationOptions;
    if (reg) await reg.showNotification(title, opts);
    else new Notification(title, opts);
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

  /** Long background track: iPhone (default on), Android only if asked (it pauses the music). */
  const bgSound = () =>
    prefs.current.restTimerSound && (isAndroid() ? prefs.current.restTimerTrackAndroid === true : prefs.current.restTimerBackground !== false);
  /** Android without the track: a short beep that only ducks the music. */
  const shortSound = () => prefs.current.restTimerSound && isAndroid() && !bgSound();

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
    // The background track beeps by itself; only beep here when it isn't playing.
    if (prefs.current.restTimerSound && !restAudioPlaying()) {
      if (!(shortSound() && playShortChime())) playChime(prefs.current.restTimerVolume);
    }
    if (prefs.current.restTimerVibrate) navigator.vibrate?.([300, 120, 300]);
    if (document.visibilityState === 'hidden') void notify('Descanso acabou', state.label ? `Próximo: ${state.label}` : 'Hora da próxima série');
    const t = setTimeout(() => set(null), 2500);
    return () => clearTimeout(t);
  }, [now, state, set]);

  const api = useMemo<RestTimerApi>(
    () => ({
      state,
      remaining: state ? Math.max(0, Math.ceil((state.endAt - now) / 1000)) : 0,
      start: (seconds, label) => {
        unlockAudio();
        if (seconds <= 0) return;
        const endAt = Date.now() + seconds * 1000;
        if (bgSound()) startRestAudio(endAt, label, prefs.current.restTimerVolume);
        else if (shortSound()) prepareShortChime(prefs.current.restTimerVolume);
        set({ endAt, total: seconds, label });
      },
      adjust: (d) => {
        if (!state) return;
        const endAt = Math.max(Date.now() + 1000, state.endAt + d * 1000);
        if (bgSound()) startRestAudio(endAt, state.label, prefs.current.restTimerVolume);
        set({ ...state, endAt, total: Math.max(1, state.total + d) });
      },
      stop: () => {
        stopRestAudio();
        set(null);
      },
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
