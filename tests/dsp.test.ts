import { describe, expect, it } from 'vitest';
import { karplusStrong, mulberry32, renderChord } from '../src/audio/synth';
import { computeChroma } from '../src/dsp/chroma';
import { fftSizeFor, magnitudeSpectrum } from '../src/dsp/fft';
import { buildTemplate, scoreAll } from '../src/dsp/match';
import { analyzeSamples } from '../src/dsp/offline';
import { evaluate, syntheticClips } from '../src/harness/evaluate';
import { ALL_CHORDS, getChord } from '../src/music/chords';

const SR = 48000;
const templates = ALL_CHORDS.map(buildTemplate);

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
