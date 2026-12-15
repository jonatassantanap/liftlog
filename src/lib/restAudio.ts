/**
 * Background rest alarm (Android and iPhone). Phones pause or throttle a web app's JavaScript in the
 * background, so a beep scheduled by code may never play. On Android the playing track also keeps
 * the page awake, so the end-of-rest notification and its vibration fire on time. Audio that is already playing keeps going, though: when the
 * rest starts (a tap), we play ONE audio track = silence for the rest time + the beeps at the end.
 * Trade-off: like any long audio playback, it pauses music from other apps (audio focus).
 */

const RATE = 11025; // 8-bit mono: ~11 KB per second of rest (2 min ≈ 1.3 MB)

/** Beep pattern (start s, frequency Hz, length s), same as the in-app chime: two rounds of three. */
const PATTERN: Array<[number, number, number]> = [0, 1.1].flatMap((r) => [
  [r, 1175, 0.18],
  [r + 0.26, 1175, 0.18],
  [r + 0.52, 1760, 0.32],
] as Array<[number, number, number]>);
export const CHIME_SECONDS = 2.1;

/** WAV bytes: `silenceSec` of silence, then the chime. */
export function restClipWav(silenceSec: number): Uint8Array {
  const silent = Math.max(0, Math.round(silenceSec * RATE));
  const n = silent + Math.round(CHIME_SECONDS * RATE);
  const buf = new Uint8Array(44 + n);
  const v = new DataView(buf.buffer);
  const str = (o: number, s: string) => [...s].forEach((c, i) => (buf[o + i] = c.charCodeAt(0)));
  str(0, 'RIFF');
  v.setUint32(4, 36 + n, true);
  str(8, 'WAVE');
  str(12, 'fmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); // PCM
  v.setUint16(22, 1, true); // mono
  v.setUint32(24, RATE, true);
  v.setUint32(28, RATE, true); // byte rate
  v.setUint16(32, 1, true); // block align
  v.setUint16(34, 8, true); // bits
  str(36, 'data');
  v.setUint32(40, n, true);
  buf.fill(128, 44); // 8-bit PCM silence
  for (const [at, f, len] of PATTERN) {
    const s0 = silent + Math.round(at * RATE);
    const m = Math.round(len * RATE);
    for (let i = 0; i < m; i++) {
      const t = i / RATE;
      const env = Math.min(1, t / 0.01, (len - t) / 0.06); // quick attack, short fade
      // Sine + a little 2nd/3rd harmonic: louder on small phone speakers.
      const x = 0.75 * Math.sin(2 * Math.PI * f * t) + 0.18 * Math.sin(4 * Math.PI * f * t) + 0.07 * Math.sin(6 * Math.PI * f * t);
      buf[44 + s0 + i] = Math.max(0, Math.min(255, Math.round(128 + 127 * env * x)));
    }
  }
  return buf;
}

let el: HTMLAudioElement | null = null;
let url: string | null = null;

/** Start (or restart) the track so the beeps land at `endAt`. Must run inside a tap on iOS. */
export function startRestAudio(endAt: number, label?: string) {
  try {
    stopRestAudio();
    const secs = (endAt - Date.now()) / 1000;
    if (secs <= 0) return;
    url = URL.createObjectURL(new Blob([restClipWav(secs) as BlobPart], { type: 'audio/wav' }));
    el ??= new Audio();
    el.src = url;
    el.preload = 'auto';
    if ('mediaSession' in navigator) {
      navigator.mediaSession.metadata = new MediaMetadata({ title: 'Descanso', artist: label ? `Próximo: ${label}` : 'HealthLog' });
    }
    void el.play().catch(() => stopRestAudio());
  } catch {
    stopRestAudio();
  }
}

export function stopRestAudio() {
  if (el) {
    el.pause();
    el.removeAttribute('src');
    el.load();
  }
  if (url) URL.revokeObjectURL(url);
  url = null;
}

/** True while the track is playing (then it will beep by itself; don't beep twice). */
export function restAudioPlaying(): boolean {
  return !!el && !el.paused && !!url;
}
