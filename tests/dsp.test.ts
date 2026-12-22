import { describe, expect, it } from 'vitest';
import { karplusStrong, mulberry32, renderChord } from '../src/audio/synth';
import { computeChroma } from '../src/dsp/chroma';
import { fftSizeFor, magnitudeSpectrum } from '../src/dsp/fft';
import { buildTemplates, personalTemplate, scoreAll } from '../src/dsp/match';
import { analyzeSamples } from '../src/dsp/offline';
import { evaluate, syntheticClips } from '../src/harness/evaluate';
import { ALL_CHORDS, getChord } from '../src/music/chords';

const SR = 48000;
const templates = buildTemplates(ALL_CHORDS);

function sine(freq: number, n: number, sr = SR): Float32Array {
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = Math.sin((2 * Math.PI * freq * i) / sr);
  return out;
}

describe('FFT', () => {
  it('đỉnh phổ nằm đúng tần số của sóng sin', () => {
    const n = 8192;
    const mag = magnitudeSpectrum(sine(1000, n));
    let k = 0;
    for (let i = 1; i < mag.length; i++) if (mag[i] > mag[k]) k = i;
    expect((k * SR) / n).toBeCloseTo(1000, -1);
  });

  it('chọn cỡ cửa sổ theo thời gian', () => {
    expect(fftSizeFor(48000)).toBe(16384);
    expect(fftSizeFor(44100)).toBe(16384);
  });
});

describe('chroma', () => {
  it('sóng sin La 440 Hz rơi vào ô A', () => {
    const v = computeChroma(sine(440, 16384), SR);
    expect(v.indexOf(Math.max(...v))).toBe(9);
  });
});

describe('nhận hợp âm trên bản tổng hợp', () => {
  it('chroma của C tổng hợp cho điểm cao nhất là C', () => {
    const s = renderChord(getChord('C'), SR, { rand: mulberry32(3) });
    const win = s.subarray(SR / 2, SR / 2 + 16384);
    expect(scoreAll(computeChroma(win, SR), templates)[0][0]).toBe('C');
  });

  it('chấm đúng một lần quạt G', () => {
    const s = renderChord(getChord('G'), SR, { rand: mulberry32(5) });
    expect(analyzeSamples(s, 'G', { sampleRate: SR, templates }).success).toBe(true);
  });

  it('nhận đúng ít nhất 28 trên 30 bản tổng hợp ở mức Vừa (điều kiện xong của giai đoạn 0)', () => {
    const s = evaluate(syntheticClips(SR));
    const ok = s.results.filter((r) => r.accepted).length;
    expect(ok).toBeGreaterThanOrEqual(28);
  });

  it('Karplus-Strong có hạt giống cho cùng kết quả', () => {
    expect(karplusStrong(110, SR, 0.1, mulberry32(1))).toEqual(karplusStrong(110, SR, 0.1, mulberry32(1)));
  });
});

describe('hợp âm dễ lẫn (giai đoạn 3)', () => {
  const PAIRS: [string, string][] = [
    ['Am', 'Am7'],
    ['Am', 'C'],
    ['Em', 'Cmaj7'],
    ['A', 'Asus2'],
    ['D', 'Dsus2'],
    ['D', 'Dsus4'],
    ['C', 'Cadd9'],
    ['Em', 'Em7'],
    ['E', 'E7'],
    ['G', 'G7'],
    ['C', 'Cmaj7'],
    ['A', 'A7'],
  ];
  const strum = (name: string, seed: number) =>
    renderChord(getChord(name), SR, { rand: mulberry32(seed * 77 + name.length), seconds: 2 });
  const accepted = (play: string, target: string, seed: number) =>
    analyzeSamples(strum(play, seed), target, { sampleRate: SR, templates }).success;

  it('đánh Am không được tính là Am7 hay C, và ngược lại', () => {
    for (const [a, b] of [
      ['Am', 'Am7'],
      ['Am', 'C'],
      ['Em', 'Cmaj7'],
      ['D', 'Dsus4'],
    ])
      for (const seed of [1, 2]) {
        expect(accepted(a, b, seed), `${a} → ${b}`).toBe(false);
        expect(accepted(b, a, seed), `${b} → ${a}`).toBe(false);
      }
  });

  it('tổng số lần nhận nhầm trên 48 lần đánh cặp dễ lẫn không quá 14 (bản cũ: 26)', () => {
    let fa = 0;
    for (const [a, b] of PAIRS)
      for (const [p, t] of [
        [a, b],
        [b, a],
      ])
        for (const seed of [1, 2]) if (accepted(p, t, seed)) fa++;
    expect(fa).toBeLessThanOrEqual(14);
  });

  it('bù được đàn lệch tông 30 cent', () => {
    const s = renderChord(getChord('C'), SR, { rand: mulberry32(4), detuneCents: -30 });
    expect(analyzeSamples(s, 'C', { sampleRate: SR, templates }).success).toBe(true);
  });

  it('mẫu cá nhân thay hình dạng chroma nhưng giữ nốt của thế bấm', () => {
    const t = templates.find((x) => x.name === 'G')!;
    const p = personalTemplate(t, [[1, 0, 0.2, 0, 0, 0, 0, 1, 0, 0, 0, 0.8]]);
    expect(p.pcs).toEqual(t.pcs);
    expect(p.raw[0]).toBe(1);
    expect(p.vec).not.toEqual(t.vec);
  });
});

describe('chuyển hợp âm', () => {
  it('nhận được G ngay sau C khi C vẫn còn ngân (chỉ phân tích phần sau lần gảy)', () => {
    const c = renderChord(getChord('C'), SR, { rand: mulberry32(6), seconds: 2.5 });
    const g = renderChord(getChord('G'), SR, { rand: mulberry32(7), seconds: 2 });
    const start = Math.round(SR * 0.8);
    const mix = new Float32Array(start + g.length);
    // tay chặn bớt dây cũ: C nhỏ đi còn 30% khi gảy G
    for (let i = 0; i < c.length && i < mix.length; i++) mix[i] += c[i] * (i < start ? 1 : 0.3);
    for (let i = 0; i < g.length; i++) mix[start + i] += g[i];
    const r = analyzeSamples(mix.subarray(start - Math.round(SR * 0.2)), 'G', { sampleRate: SR, templates });
    expect(r.success).toBe(true);
  });
});
