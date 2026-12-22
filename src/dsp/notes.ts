import { rms } from './chroma';
import { yin } from './yin';
import { freqToMidi } from '../music/notes';

export interface NoteEvent {
  midi: number;
  /** Thời điểm bắt đầu nốt (ms). */
  time: number;
  /** Lệch so với nốt gần nhất (cent). */
  cents: number;
}

/**
 * Nhận từng nốt đơn: báo một nốt khi cao độ đứng yên vài khung liền,
 * và báo lại khi đổi sang nốt khác hoặc khi gảy lại (âm lượng bật lên).
 */
export class NoteDetector {
  gate = 0.01;
  minClarity = 0.8;
  stableFrames = 3;
  a4 = 440;
  private cand: { midi: number; time: number; n: number; cents: number } | null = null;
  private current: number | null = null;
  private slow = 0;
  private quiet = 0;
  private lastOnset = -Infinity;

  process(buf: Float32Array, sampleRate: number, now: number): NoteEvent | null {
    const level = rms(buf, Math.max(0, buf.length - 2048));
    // lần gảy mới: âm lượng bật lên so với mức nền, cách lần trước ít nhất 150 ms
    const onset = level > this.gate && level > this.slow * 1.8 && now - this.lastOnset > 150;
    if (onset) this.lastOnset = now;
    this.slow = this.slow * 0.9 + level * 0.1;
    if (level < this.gate) {
      if (++this.quiet > 6) {
        this.current = null;
        this.cand = null;
      }
      return null;
    }
    this.quiet = 0;
    if (onset) this.current = null; // gảy lại cùng nốt vẫn được tính
    const p = yin(buf.length > 4096 ? buf.subarray(buf.length - 4096) : buf, sampleRate, {
      minFreq: 70,
      maxFreq: 1400,
    });
    if (!p || p.clarity < this.minClarity) return null;
    const m = freqToMidi(p.freq, this.a4);
    const r = Math.round(m);
    if (this.cand && this.cand.midi === r) this.cand.n++;
    else this.cand = { midi: r, time: now, n: 1, cents: (m - r) * 100 };
    if (this.cand.n >= this.stableFrames && this.current !== r) {
      this.current = r;
      return { midi: r, time: this.cand.time, cents: this.cand.cents };
    }
    return null;
  }
}

export interface ExpectedNote {
  midi: number;
  /** Thời điểm nốt cần vang (ms), cùng đồng hồ với NoteEvent. */
  time: number;
}

export type NoteResult = 'ontime' | 'late' | 'wrong' | 'miss';

/**
 * Chấm một câu nốt: mỗi nốt mong đợi ghép với nốt nghe được gần nhất về thời gian.
 * Đúng nốt và lệch không quá `windowMs` là đúng nhịp; đúng nốt mà lệch hơn (trong nửa khoảng cách
 * tới nốt kế) là lệch nhịp; sai cao độ là sai nốt; không có gì là trượt.
 */
export function scorePhrase(
  expected: readonly ExpectedNote[],
  heard: readonly NoteEvent[],
  windowMs = 100,
): NoteResult[] {
  const used = new Set<number>();
  return expected.map((e, i) => {
    const gapBefore = i > 0 ? e.time - expected[i - 1].time : 600;
    const gapAfter = i < expected.length - 1 ? expected[i + 1].time - e.time : 600;
    const lo = e.time - gapBefore / 2,
      hi = e.time + gapAfter / 2;
    let best = -1;
    for (let k = 0; k < heard.length; k++) {
      if (used.has(k) || heard[k].time < lo || heard[k].time > hi) continue;
      if (best < 0) best = k;
      const better = heard[k].midi === e.midi && heard[best].midi !== e.midi;
      const closer = Math.abs(heard[k].time - e.time) < Math.abs(heard[best].time - e.time);
      if (better || (closer && (heard[k].midi === e.midi) === (heard[best].midi === e.midi))) best = k;
    }
    if (best < 0) return 'miss';
    used.add(best);
    const h = heard[best];
    if (h.midi !== e.midi) return 'wrong';
    return Math.abs(h.time - e.time) <= windowMs ? 'ontime' : 'late';
  });
}
