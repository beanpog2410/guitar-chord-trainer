import { computeChroma, rms, DEFAULT_CHROMA_OPTIONS, type ChromaOptions } from './chroma';
import { frameMatches, scoreAll, DIFFICULTIES, type ChordTemplate, type Difficulty, type Score } from './match';

export type RecognizerEvent =
  | { type: 'onset'; time: number }
  | { type: 'success'; time: number; target: string }
  | { type: 'miss'; time: number; target: string; heardAs: string | null }
  | { type: 'reset'; time: number };

export interface RecognizerOptions {
  sampleRate: number;
  templates: ChordTemplate[];
  /** Ngưỡng âm lượng (RMS) để coi là có tiếng đàn. */
  gate?: number;
  difficulty?: Difficulty;
  chroma?: ChromaOptions;
  /** Số mẫu cuối cửa sổ dùng để đo âm lượng. */
  levelSamples?: number;
  /** Lần gảy mới phải mạnh hơn mức nền chừng này lần. */
  onsetRatio?: number;
  /** Không nhận lần gảy mới trong khoảng này (ms). */
  refractoryMs?: number;
  /** Số khung đạt cần có để tính đúng. */
  hitsNeeded?: number;
}

interface StrumState {
  t: number;
  frames: number;
  hit: number;
  votes: Map<string, number>;
  done: boolean;
}

/**
 * Bộ nhận hợp âm theo từng khung. Không phụ thuộc trình duyệt: mỗi khung nhận
 * một cửa sổ mẫu âm thanh và thời điểm (ms), trả về sự kiện nếu có.
 * Cùng một lớp này chạy với micro (main.ts) và với file thu sẵn (trang chấm thử).
 */
export class ChordRecognizer {
  readonly sampleRate: number;
  templates: ChordTemplate[];
  target = '';
  gate: number;
  difficulty: Difficulty;
  chromaOptions: ChromaOptions;
  levelSamples: number;
  onsetRatio: number;
  refractoryMs: number;
  hitsNeeded: number;

  /** Chroma đã làm mượt, để vẽ 12 cột. */
  readonly chroma: number[] = new Array<number>(12).fill(0);
  level = 0;
  lastScores: Score[] = [];

  private slow = 0;
  private quiet = 0;
  private ev: StrumState | null = null;

  constructor(o: RecognizerOptions) {
    this.sampleRate = o.sampleRate;
    this.templates = o.templates;
    this.gate = o.gate ?? 0.012;
    this.difficulty = o.difficulty ?? DIFFICULTIES[1];
    this.chromaOptions = o.chroma ?? DEFAULT_CHROMA_OPTIONS;
    this.levelSamples = o.levelSamples ?? 2048;
    this.onsetRatio = o.onsetRatio ?? 1.7;
    this.refractoryMs = o.refractoryMs ?? 300;
    this.hitsNeeded = o.hitsNeeded ?? 5;
  }

  get listening(): boolean {
    return this.ev !== null;
  }

  /** Huỷ lần gảy đang chấm, ví dụ khi đổi hợp âm mục tiêu. */
  cancel(): void {
    this.ev = null;
    this.chroma.fill(0);
  }

  process(window: Float32Array, now: number): RecognizerEvent[] {
    const events: RecognizerEvent[] = [];
    this.lastScores = [];
    const n = window.length;
    const level = rms(window, Math.max(0, n - this.levelSamples), n);
    this.level = level;
    const onset =
      level > this.gate && level > this.slow * this.onsetRatio && (!this.ev || now - this.ev.t > this.refractoryMs);
    this.slow = this.slow * 0.95 + level * 0.05;

    if (onset) {
      this.ev = { t: now, frames: 0, hit: 0, votes: new Map(), done: false };
      this.chroma.fill(0);
      events.push({ type: 'onset', time: now });
    }

    const ev = this.ev;
    if (ev && level > this.gate) {
      this.quiet = 0;
      ev.frames++;
      const v = computeChroma(window, this.sampleRate, this.chromaOptions);
      for (let i = 0; i < 12; i++) this.chroma[i] = this.chroma[i] * 0.6 + v[i] * 0.4;
      if (ev.frames > 3) this.lastScores = scoreAll(this.chroma, this.templates);
      if (ev.frames > 3 && !ev.done && this.target) {
        const sc = this.lastScores;
        const top = sc[0][0];
        ev.votes.set(top, (ev.votes.get(top) ?? 0) + 1);
        if (frameMatches(sc, this.target, this.difficulty)) ev.hit++;
        if (ev.hit >= this.hitsNeeded) {
          ev.done = true;
          events.push({ type: 'success', time: now, target: this.target });
        }
      }
    } else if (ev) {
      if (++this.quiet > 12) {
        if (!ev.done && ev.frames > 10) {
          let best: string | null = null,
            bestN = 0;
          for (const [k, c] of ev.votes)
            if (c > bestN) {
              best = k;
              bestN = c;
            }
          events.push({
            type: 'miss',
            time: now,
            target: this.target,
            heardAs: best && best !== this.target ? best : null,
          });
        }
        this.ev = null;
        this.chroma.fill(0);
        events.push({ type: 'reset', time: now });
      }
    }
    return events;
  }
}
