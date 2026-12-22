import { describe, expect, it } from 'vitest';
import { mulberry32 } from '../src/audio/synth';
import { yin } from '../src/dsp/yin';
import { midiToFreq } from '../src/music/notes';
import { TUNINGS, nearestString } from '../src/music/tunings';
import { PitchTracker } from '../src/ui/tuner';

const SR = 48000;

/** Dây gảy tổng hợp: 8 bồi âm đúng tần số, tắt dần, cộng chút nhiễu. */
function pluck(freq: number, seconds = 1.5, seed = 1): Float32Array {
  const rand = mulberry32(seed);
  const n = Math.round(SR * seconds);
  const out = new Float32Array(n);
  for (let h = 1; h <= 8; h++) {
    const a = 1 / h,
      ph = rand() * 2 * Math.PI;
    for (let i = 0; i < n; i++)
      out[i] += a * Math.exp((-i / SR) * (1 + h * 0.6)) * Math.sin(2 * Math.PI * freq * h * (i / SR) + ph);
  }
  for (let i = 0; i < n; i++) out[i] = out[i] * 0.2 + (rand() - 0.5) * 0.002;
  return out;
}

const cents = (a: number, b: number) => 1200 * Math.log2(a / b);

describe('YIN', () => {
  it('đo đúng 6 dây chỉnh chuẩn trong ±1 cent', () => {
    for (const m of TUNINGS[0].strings) {
      const f = midiToFreq(m);
      const p = yin(pluck(f).subarray(4800, 4800 + 4096), SR)!;
      expect(p.clarity).toBeGreaterThan(0.85);
      expect(Math.abs(cents(p.freq, f))).toBeLessThan(1);
    }
  });

  it('nhận ra dây lệch 20 cent', () => {
    const f = midiToFreq(45) * 2 ** (-20 / 1200);
    const p = yin(pluck(f).subarray(4800, 4800 + 4096), SR)!;
    const r = nearestString(p.freq, TUNINGS[0]);
    expect(r.stringNumber).toBe(5);
    expect(r.cents).toBeCloseTo(-20, 0);
  });

  it('không báo cao độ rõ với tiếng ồn', () => {
    const rand = mulberry32(9);
    const noise = new Float32Array(4096).map(() => rand() - 0.5);
    const p = yin(noise, SR);
    expect(p === null || p.clarity < 0.85).toBe(true);
  });
});

describe('kim lên dây', () => {
  it('đứng yên trong ±0,5 cent sau 0,5 giây, đúng ±3 cent', () => {
    const f = midiToFreq(50) * 2 ** (7 / 1200);
    const s = pluck(f, 2);
    const t = new PitchTracker();
    const out: [number, number][] = [];
    for (let end = 4096; end < s.length; end += 800) {
      const now = (end / SR) * 1000;
      const v = t.push(s.subarray(end - 4096, end), SR, now);
      if (v) out.push([now, cents(v, midiToFreq(50))]);
    }
    const settled = out.filter(([now]) => now > 600 && now < 1600).map(([, c]) => c);
    expect(settled.length).toBeGreaterThan(10);
    expect(Math.max(...settled) - Math.min(...settled)).toBeLessThan(0.5);
    for (const c of settled) expect(Math.abs(c - 7)).toBeLessThan(3);
  });
});
