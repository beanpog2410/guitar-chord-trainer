import { analyzeFrame, rms, DEFAULT_CHROMA_OPTIONS, type ChromaOptions } from './chroma';
import {
  distinguishingNotesOk,
  frameMatches,
  rivalMap,
  type NoteCheckOptions,
  scoreAll,
  DIFFICULTIES,
  type ChordTemplate,
  type Difficulty,
  type Score,
} from './match';

export type RecognizerEvent =
  | { type: 'onset'; time: number }
  | { type: 'success'; time: number; target: string; /** Thời điểm gảy (lúc phát hiện lần gảy). */ strumTime: number }
  | { type: 'miss'; time: number; target: string; heardAs: string | null }
  | {
      type: 'reset';
      time: number;
      /** Chroma trung bình của cả lần gảy, dùng để thu mẫu cá nhân. */ strumChroma: number[] | null;
    };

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
  /** Bù lệch tông chung của cả cây đàn. */
  autoTune?: boolean;
  /** Chỉ phân tích phần âm thanh sau lúc gảy, bỏ tiếng của hợp âm trước. */
  postOnsetOnly?: boolean;
  /** Dùng nốt trầm để phân biệt hợp âm. */
  useBass?: boolean;
  /** Bắt mục tiêu phải hơn hẳn các hợp âm dễ lẫn. */
  checkRivals?: boolean;
  /** Ghi đè việc kiểm tra nốt phân biệt của mức khắt khe; null để tắt. */
  noteCheck?: NoteCheckOptions | null;
}

interface StrumState {
  t: number;
  frames: number;
  hit: number;
  votes: Map<string, number>;
  bassVotes: number[];
  sum: number[];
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
  autoTune: boolean;
  postOnsetOnly: boolean;
  useBass: boolean;
  checkRivals: boolean;
  /** Độ lệch tông chung ước lượng được ở khung gần nhất (nửa cung). */
  tuningOffset = 0;
  /** Nốt trầm nghe được trong lần gảy hiện tại. */
  bass: number | null = null;

  /** Chroma đã làm mượt, để vẽ 12 cột. */
  readonly chroma: number[] = new Array<number>(12).fill(0);
  level = 0;
  lastScores: Score[] = [];

  private slow = 0;
  private quiet = 0;
  private ev: StrumState | null = null;
  private rivals: Map<string, Set<string>>;
  private byName: Map<string, ChordTemplate>;
  /** undefined = theo mức khắt khe. */
  noteCheckOverride: NoteCheckOptions | null | undefined;
  private masked: Float32Array | null = null;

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
    this.autoTune = o.autoTune ?? true;
    this.postOnsetOnly = o.postOnsetOnly ?? true;
    this.useBass = o.useBass ?? true;
    this.checkRivals = o.checkRivals ?? true;
    this.rivals = rivalMap(this.templates);
    this.byName = new Map(this.templates.map((t) => [t.name, t]));
    this.noteCheckOverride = o.noteCheck;
  }

  /** Đổi bộ mẫu, ví dụ sau khi thu mẫu cá nhân. */
  setTemplates(templates: ChordTemplate[]): void {
    this.templates = templates;
    this.rivals = rivalMap(templates);
    this.byName = new Map(templates.map((t) => [t.name, t]));
  }

  /** Kiểm tra nốt phân biệt với mọi hợp âm dễ lẫn của mục tiêu. */
  private notesOk(): boolean {
    const nc = this.noteCheckOverride === undefined ? this.difficulty.noteCheck : this.noteCheckOverride;
    if (!nc) return true;
    const t = this.byName.get(this.target);
    if (!t) return false;
    for (const r of this.rivals.get(this.target) ?? []) {
      const rt = this.byName.get(r);
      if (rt && !distinguishingNotesOk(this.chroma, t, rt, nc)) return false;
    }
    return true;
  }

  /** Bỏ phần mẫu trước lúc gảy (có làm mờ dần ở mép để tránh tiếng click trong phổ). */
  private afterOnset(window: Float32Array, now: number, t0: number): Float32Array {
    const n = window.length;
    const since = Math.round(((now - t0) / 1000) * this.sampleRate) + this.levelSamples;
    if (since >= n) return window;
    if (!this.masked || this.masked.length !== n) this.masked = new Float32Array(n);
    const m = this.masked;
    const start = n - since;
    m.fill(0, 0, start);
    const fade = Math.min(256, since);
    for (let i = start; i < n; i++) {
      const k = i - start;
      m[i] = k < fade ? window[i] * (k / fade) : window[i];
    }
    return m;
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
      this.ev = {
        t: now,
        frames: 0,
        hit: 0,
        votes: new Map(),
        bassVotes: new Array<number>(12).fill(0),
        sum: new Array<number>(12).fill(0),
        done: false,
      };
      this.chroma.fill(0);
      events.push({ type: 'onset', time: now });
    }

    const ev = this.ev;
    if (ev && level > this.gate) {
      this.quiet = 0;
      ev.frames++;
      const input = this.postOnsetOnly ? this.afterOnset(window, now, ev.t) : window;
      const fa = analyzeFrame(input, this.sampleRate, this.chromaOptions, this.autoTune);
      this.tuningOffset = fa.offset;
      for (let i = 0; i < 12; i++) this.chroma[i] = this.chroma[i] * 0.6 + fa.chroma[i] * 0.4;
      if (fa.bass != null) ev.bassVotes[fa.bass]++;
      const fm = Math.max(...fa.chroma) || 1;
      for (let i = 0; i < 12; i++) ev.sum[i] += fa.chroma[i] / fm;
      let bass: number | null = null;
      const bv = Math.max(...ev.bassVotes);
      if (this.useBass && bv > 0) bass = ev.bassVotes.indexOf(bv);
      this.bass = bass;
      if (ev.frames > 3) this.lastScores = scoreAll(this.chroma, this.templates, { bass });
      if (ev.frames > 3 && !ev.done && this.target) {
        const sc = this.lastScores;
        const top = sc[0][0];
        ev.votes.set(top, (ev.votes.get(top) ?? 0) + 1);
        if (
          frameMatches(sc, this.target, this.difficulty, this.checkRivals ? this.rivals.get(this.target) : undefined) &&
          this.notesOk()
        )
          ev.hit++;
        if (ev.hit >= this.hitsNeeded) {
          ev.done = true;
          events.push({ type: 'success', time: now, target: this.target, strumTime: ev.t });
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
        const strumChroma = ev.frames > 10 ? ev.sum.map((x) => x / ev.frames) : null;
        this.ev = null;
        this.chroma.fill(0);
        events.push({ type: 'reset', time: now, strumChroma });
      }
    }
    return events;
  }
}
