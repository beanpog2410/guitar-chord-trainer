import { describe, expect, it } from 'vitest';
import { mulberry32 } from '../src/audio/synth';
import { StringChecker, summarize, type StringResult } from '../src/dsp/stringcheck';
import { getChord } from '../src/music/chords';
import { STANDARD_TUNING, midiToFreq } from '../src/music/notes';

const SR = 48000;

function pluck(midi: number, seconds: number, seed: number, decay = 1.5): Float32Array {
  const f = midiToFreq(midi),
    rand = mulberry32(seed),
    n = Math.round(SR * seconds),
    out = new Float32Array(n);
  for (let h = 1; h <= 6; h++) {
    const ph = rand() * 6.28;
    for (let i = 0; i < n; i++)
      out[i] += (0.25 / h) * Math.exp((-i / SR) * decay * h) * Math.sin(2 * Math.PI * f * h * (i / SR) + ph);
  }
  return out;
}

function thud(seconds: number, seed: number): Float32Array {
  const rand = mulberry32(seed),
    n = Math.round(SR * seconds),
    out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = (rand() - 0.5) * 0.3 * Math.exp((-i / SR) * 60);
  return out;
}

/** Chạy bộ kiểm tra với một tiếng cho mỗi dây (null = không gảy). */
function run(shapeName: string, sounds: (Float32Array | null)[]): StringResult[] {
  const ck = new StringChecker(getChord(shapeName));
  let t = 0;
  const win = new Float32Array(4096);
  for (const snd of sounds) {
    const s = new Float32Array(Math.round(SR * 0.3) + (snd ? snd.length : SR * 4.5));
    if (snd) s.set(snd, Math.round(SR * 0.3));
    const idx = ck.index;
    for (let end = 800; end <= s.length && ck.index === idx; end += 800) {
      win.fill(0);
      win.set(s.subarray(Math.max(0, end - 4096), end), 4096 - Math.min(4096, end));
      ck.process(win, SR, t + (end / SR) * 1000);
    }
    t += (s.length / SR) * 1000 + 100;
  }
  return ck.results;
}

const C = getChord('C'); // x32010
const midiOf = (s: number, fret: number) => STANDARD_TUNING[s] + fret;

describe('kiểm tra từng dây', () => {
  it('đánh đúng cả thế C: mọi dây đúng, dây 6 câm đúng', () => {
    const sounds = C.frets.map((f, s) => (f < 0 ? null : pluck(midiOf(s, f), 1.2, s + 1)));
    const r = run('C', sounds);
    expect(r.map((x) => x.verdict)).toEqual(['silent-ok', 'ok', 'ok', 'ok', 'ok', 'ok']);
    expect(summarize(C, r)).toEqual(['Mọi dây đều đúng. Tốt lắm!']);
  });

  it('bắt được dây 2 câm (chỉ có tiếng cạch) và dây 4 sai phím', () => {
    const sounds = C.frets.map((f, s) => {
      if (f < 0) return null;
      if (s === 4) return thud(0.4, 9);
      if (s === 2) return pluck(midiOf(s, f + 1), 1.2, 3);
      return pluck(midiOf(s, f), 1.2, s + 1);
    });
    const r = run('C', sounds);
    expect(r[2].verdict).toBe('wrongfret');
    expect(r[4].verdict).toBe('muted');
    expect(r.filter((x) => x.verdict === 'ok')).toHaveLength(3);
    const text = summarize(C, r).join(' ');
    expect(text).toContain('Dây 2 câm');
    expect(text).toContain('ngón 1 bấm chưa đủ lực');
  });

  it('dây phải câm mà vẫn ngân thì báo có tiếng', () => {
    const sounds = C.frets.map((f, s) =>
      s === 0 ? pluck(40, 1.2, 7) : f < 0 ? null : pluck(midiOf(s, f), 1.2, s + 1),
    );
    expect(run('C', sounds)[0].verdict).toBe('ringing');
  });
});
