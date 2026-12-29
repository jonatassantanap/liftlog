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
  it('gets louder at each volume level, without clipping at the top', () => {
    const stats = (['low', 'medium', 'high', 'max'] as const).map((v) => {
      const x = [...restClipWav(0, v).slice(44)].map((b) => b - 128);
      return { rms: Math.sqrt(x.reduce((a, b) => a + b * b, 0) / x.length), peak: Math.max(...x.map(Math.abs)) };
    });
    expect(stats[1].rms / stats[0].rms).toBeCloseTo(2, 1);
    expect(stats[2].rms / stats[1].rms).toBeCloseTo(2, 1);
    expect(stats[3].rms / stats[2].rms).toBeGreaterThan(1.2);
    expect(stats[3].peak).toBeLessThanOrEqual(128);
    expect(restClipWav(0)).toEqual(restClipWav(0, 'high')); // default = the original level
  });
});
