import { fftSizeFor } from './fft';
import { ChordRecognizer, type RecognizerEvent, type RecognizerOptions } from './recognizer';

export interface OfflineResult {
  events: RecognizerEvent[];
  /** Hợp âm được bỏ phiếu nhiều nhất trong lần gảy đầu tiên (kể cả khi đúng mục tiêu). */
  topVote: string | null;
  success: boolean;
}

/**
 * Chạy bộ nhận hợp âm trên một bản thu, mô phỏng vòng lặp 60 khung/giây như khi dùng micro.
 */
export function analyzeSamples(
  samples: Float32Array,
  target: string,
  opts: Omit<RecognizerOptions, 'sampleRate'> & { sampleRate: number; frameRate?: number },
): OfflineResult {
  const rec = new ChordRecognizer(opts);
  rec.target = target;
  const sr = opts.sampleRate;
  const size = fftSizeFor(sr);
  const hop = Math.round(sr / (opts.frameRate ?? 60));
  const win = new Float32Array(size);
  const events: RecognizerEvent[] = [];
  const votes = new Map<string, number>();
  // thêm một đoạn lặng ở cuối để bộ nhận kết thúc lần gảy
  const total = samples.length + sr;
  for (let end = hop; end <= total; end += hop) {
    const start = end - size;
    win.fill(0);
    for (let i = 0; i < size; i++) {
      const j = start + i;
      if (j >= 0 && j < samples.length) win[i] = samples[j];
    }
    const t = (end / sr) * 1000;
    const evs = rec.process(win, t);
    if (rec.listening && rec.lastScores.length) {
      const top = rec.lastScores[0][0];
      votes.set(top, (votes.get(top) ?? 0) + 1);
    }
    events.push(...evs);
  }
  let topVote: string | null = null,
    bestN = 0;
  for (const [k, c] of votes)
    if (c > bestN) {
      topVote = k;
      bestN = c;
    }
  return { events, topVote, success: events.some((e) => e.type === 'success') };
}

/** Chroma trung bình của lần gảy đầu tiên trong bản thu (để thu mẫu cá nhân từ file). */
export function strumChromaOf(
  samples: Float32Array,
  opts: Omit<RecognizerOptions, 'sampleRate'> & { sampleRate: number },
): number[] | null {
  const r = analyzeSamples(samples, '', opts);
  for (const e of r.events) if (e.type === 'reset' && e.strumChroma) return e.strumChroma;
  return null;
}
