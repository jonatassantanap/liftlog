import { describe, expect, it } from 'vitest';
import { CHIME_SECONDS, restClipWav } from '../lib/restAudio';

describe('background rest track', () => {
  it('is a valid 8-bit mono WAV: silence for the rest, then the beeps', () => {
    const w = restClipWav(90);
    const v = new DataView(w.buffer);
    expect(String.fromCharCode(...w.slice(0, 4))).toBe('RIFF');
    expect(String.fromCharCode(...w.slice(8, 12))).toBe('WAVE');
    const rate = v.getUint32(24, true);
    const n = v.getUint32(40, true);
    expect(n).toBe(w.length - 44);
    expect(n / rate).toBeCloseTo(90 + CHIME_SECONDS, 1);
    const silence = w.slice(44, 44 + 90 * rate);
    expect(silence.every((b) => b === 128)).toBe(true);
    const chime = w.slice(44 + 90 * rate);
    expect(Math.max(...chime) - Math.min(...chime)).toBeGreaterThan(200); // loud
  });
});
