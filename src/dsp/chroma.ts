import { freqToMidi } from '../music/notes';
import { magnitudeSpectrum } from './fft';

export interface ChromaOptions {
  /** Tần số thấp nhất và cao nhất được xét (Hz). */
  minFreq: number;
  maxFreq: number;
  /** Bỏ đỉnh yếu hơn tỉ lệ này so với đỉnh mạnh nhất. */
  peakFloor: number;
  /** Bỏ đỉnh lệch quá chừng này nửa cung so với nốt gần nhất. */
  maxDeviation: number;
  /** Tần số La chuẩn. */
  a4: number;
}

export const DEFAULT_CHROMA_OPTIONS: ChromaOptions = {
  minFreq: 70,
  maxFreq: 1400,
  peakFloor: 0.04,
  maxDeviation: 0.35,
  a4: 440,
};

export interface SpectralPeak {
  freq: number;
  midi: number;
  mag: number;
}

/** Tìm các đỉnh phổ (cực đại cục bộ) trong khoảng tần số, có nội suy parabol. */
export function findPeaks(
  mag: Float32Array,
  sampleRate: number,
  fftSize: number,
  opts: ChromaOptions = DEFAULT_CHROMA_OPTIONS,
): SpectralPeak[] {
  const bw = sampleRate / fftSize;
  const lo = Math.max(1, Math.floor(opts.minFreq / bw));
  const hi = Math.min(mag.length - 2, Math.ceil(opts.maxFreq / bw));
  let mx = 0;
  for (let k = lo - 1; k <= hi + 1; k++) if (mag[k] > mx) mx = mag[k];
  const peaks: SpectralPeak[] = [];
  if (mx <= 0) return peaks;
  for (let k = lo; k <= hi; k++) {
    const m = mag[k];
    if (m < mx * opts.peakFloor || m < mag[k - 1] || m < mag[k + 1]) continue;
    const a = mag[k - 1],
      c = mag[k + 1];
    const denom = a - 2 * m + c;
    const p = denom === 0 ? 0 : (0.5 * (a - c)) / denom;
    const freq = (k + p) * bw;
    peaks.push({ freq, midi: freqToMidi(freq, opts.a4), mag: m });
  }
  return peaks;
}

/** Cộng biên độ các đỉnh vào 12 ô nốt. */
export function peaksToChroma(peaks: SpectralPeak[], opts: ChromaOptions = DEFAULT_CHROMA_OPTIONS): number[] {
  const v = new Array<number>(12).fill(0);
  for (const pk of peaks) {
    const r = Math.round(pk.midi);
    if (Math.abs(pk.midi - r) > opts.maxDeviation) continue;
    v[((r % 12) + 12) % 12] += pk.mag;
  }
  return v;
}

/** Từ một đoạn mẫu âm thanh (độ dài luỹ thừa của 2) ra chroma 12 nốt. */
export function computeChroma(
  samples: Float32Array,
  sampleRate: number,
  opts: ChromaOptions = DEFAULT_CHROMA_OPTIONS,
): number[] {
  const mag = magnitudeSpectrum(samples);
  return peaksToChroma(findPeaks(mag, sampleRate, samples.length, opts), opts);
}

export function rms(samples: Float32Array, start = 0, end = samples.length): number {
  let e = 0;
  for (let i = start; i < end; i++) e += samples[i] * samples[i];
  return Math.sqrt(e / Math.max(1, end - start));
}

/**
 * Ước lượng độ lệch tông chung (nửa cung, trong khoảng -0,5 đến 0,5) từ các đỉnh phổ,
 * bằng trung bình vòng tròn của phần lẻ cao độ, có trọng số theo biên độ.
 */
export function estimateTuningOffset(peaks: readonly SpectralPeak[]): number {
  let x = 0,
    y = 0;
  for (const p of peaks) {
    const a = 2 * Math.PI * (p.midi - Math.round(p.midi));
    x += p.mag * Math.cos(a);
    y += p.mag * Math.sin(a);
  }
  if (x === 0 && y === 0) return 0;
  return Math.atan2(y, x) / (2 * Math.PI);
}

/** Nốt trầm: đỉnh mạnh thấp nhất dưới `maxFreq`. Trả về pitch class hoặc null. */
export function findBass(
  peaks: readonly SpectralPeak[],
  offset = 0,
  maxFreq = 260,
  floor = 0.25,
  maxDeviation = 0.35,
): number | null {
  let mx = 0;
  for (const p of peaks) if (p.mag > mx) mx = p.mag;
  let best: SpectralPeak | null = null;
  for (const p of peaks) {
    if (p.freq > maxFreq || p.mag < mx * floor) continue;
    const m = p.midi - offset;
    if (Math.abs(m - Math.round(m)) > maxDeviation) continue;
    if (!best || p.freq < best.freq) best = p;
  }
  if (!best) return null;
  const r = Math.round(best.midi - offset);
  return ((r % 12) + 12) % 12;
}

export interface FrameAnalysis {
  chroma: number[];
  bass: number | null;
  /** Độ lệch tông chung ước lượng được (nửa cung). */
  offset: number;
}

/** Phân tích một cửa sổ: chroma đã bù lệch tông, nốt trầm và độ lệch tông. */
export function analyzeFrame(
  samples: Float32Array,
  sampleRate: number,
  opts: ChromaOptions = DEFAULT_CHROMA_OPTIONS,
  autoTune = true,
  offsetHint?: number,
): FrameAnalysis {
  const mag = magnitudeSpectrum(samples);
  const peaks = findPeaks(mag, sampleRate, samples.length, opts);
  const offset = offsetHint ?? (autoTune ? estimateTuningOffset(peaks) : 0);
  const shifted = offset ? peaks.map((p) => ({ ...p, midi: p.midi - offset })) : peaks;
  return { chroma: peaksToChroma(shifted, opts), bass: findBass(peaks, offset), offset };
}
