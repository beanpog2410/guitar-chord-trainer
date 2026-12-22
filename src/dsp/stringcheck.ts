import type { ChordShape } from '../music/chords';
import { STANDARD_TUNING, freqToMidi } from '../music/notes';
import { rms } from './chroma';
import { yin } from './yin';

export type StringVerdict = 'ok' | 'muted' | 'wrongfret' | 'ringing' | 'silent-ok';

export interface StringResult {
  /** Chỉ số dây, 0 = dây 6. */
  string: number;
  verdict: StringVerdict;
  /** Nốt nghe được (MIDI, có phần lẻ), nếu có. */
  heard?: number;
  expected?: number;
}

/**
 * Kiểm tra từng dây của một thế bấm: bạn gảy lần lượt từ dây trầm lên, app đo cao độ từng tiếng.
 * Dây cần đánh: đúng (cùng nốt), sai phím (lệch từ nửa cung), hoặc câm (không có cao độ rõ, hoặc tắt nhanh).
 * Dây phải câm (x): gảy vào mà có tiếng rõ thì báo "có tiếng".
 */
export class StringChecker {
  readonly order: number[];
  index = 0;
  readonly results: StringResult[] = [];
  gate = 0.01;
  /** Không có tiếng gảy sau chừng này ms thì coi là câm. */
  timeoutMs = 4000;
  /** Sau lần gảy, đợi tối đa chừng này ms để có cao độ rõ. */
  settleMs = 900;
  private startedAt: number | null = null;
  private onsetAt: number | null = null;
  private pitches: number[] = [];
  private slow = 0;
  private lastLoud = 0;

  constructor(
    readonly shape: ChordShape,
    readonly tuning: readonly number[] = STANDARD_TUNING,
  ) {
    // dây câm x cũng được kiểm tra (phải không có tiếng), trừ khi cả thế không có dây câm
    this.order = [0, 1, 2, 3, 4, 5];
  }

  get done(): boolean {
    return this.index >= this.order.length;
  }

  get current(): number | null {
    return this.done ? null : this.order[this.index];
  }

  expectedMidi(s: number): number | null {
    const f = this.shape.frets[s];
    return f < 0 ? null : this.tuning[s] + f;
  }

  /** Bỏ qua dây hiện tại (ví dụ dây câm không cần thử). */
  skip(): void {
    const s = this.current;
    if (s == null) return;
    this.results.push({ string: s, verdict: this.expectedMidi(s) == null ? 'silent-ok' : 'muted' });
    this.next();
  }

  private next(): void {
    this.index++;
    this.startedAt = null;
    this.onsetAt = null;
    this.pitches = [];
  }

  private finish(forced: boolean, ended: boolean): StringResult {
    const s = this.current!;
    const exp = this.expectedMidi(s);
    const med = this.pitches.length ? [...this.pitches].sort((a, b) => a - b)[this.pitches.length >> 1] : undefined;
    // tiếng có cao độ rõ nhưng tắt nhanh (dưới 250 ms) cũng là câm
    const short = ended && this.onsetAt != null && this.lastLoud - this.onsetAt < 250;
    let verdict: StringVerdict;
    if (exp == null) verdict = med != null && !short ? 'ringing' : 'silent-ok';
    else if (med == null || (forced && this.pitches.length < 3) || short) verdict = 'muted';
    else {
      // so cả quãng tám: dây buông bấm nhầm phím 12 vẫn tính là sai phím
      verdict = Math.abs(med - exp) < 0.5 ? 'ok' : 'wrongfret';
    }
    const r: StringResult = { string: s, verdict, heard: med, expected: exp ?? undefined };
    this.results.push(r);
    this.next();
    return r;
  }

  /** Đưa vào một khung âm thanh; trả về kết quả khi xong một dây. */
  process(buf: Float32Array, sampleRate: number, now: number): StringResult | null {
    if (this.done) return null;
    if (this.startedAt == null) this.startedAt = now;
    const level = rms(buf, Math.max(0, buf.length - 2048));
    const onset = level > this.gate && level > this.slow * 2;
    this.slow = this.slow * 0.9 + level * 0.1;
    if (level > this.gate) this.lastLoud = now;
    if (this.onsetAt == null) {
      if (onset) this.onsetAt = now;
      else if (now - this.startedAt > this.timeoutMs) return this.finish(true, true);
      return null;
    }
    if (level > this.gate) {
      const p = yin(buf.length > 4096 ? buf.subarray(buf.length - 4096) : buf, sampleRate, {
        minFreq: 70,
        maxFreq: 1400,
      });
      if (p && p.clarity > 0.85) this.pitches.push(freqToMidi(p.freq));
    }
    // đủ tiếng rõ, hoặc hết thời gian chờ, hoặc tiếng đã tắt
    const ended = now - this.lastLoud > 150;
    if (this.pitches.length >= 8 || now - this.onsetAt > this.settleMs || ended)
      return this.finish(now - this.onsetAt > this.settleMs, ended);
    return null;
  }
}

const STRING_NAMES = ['6', '5', '4', '3', '2', '1'];

/** Tóm tắt kết quả bằng lời, kèm gợi ý nguyên nhân hay gặp. */
export function summarize(shape: ChordShape, results: readonly StringResult[]): string[] {
  const lines: string[] = [];
  for (const r of results) {
    const n = `Dây ${STRING_NAMES[r.string]}`;
    if (r.verdict === 'muted') {
      // dây buông bị câm thường do ngón bấm dây trầm hơn ngay bên cạnh chạm vào;
      // dây có bấm thì thường do ngón đó chưa đủ lực hoặc chưa sát phím
      const below = r.string - 1;
      const nb = below >= 0 && shape.frets[below] > 0 ? shape.fingers[below] : 0;
      const touch = nb ? `ngón ${nb} (đang bấm dây ${STRING_NAMES[below]}) có thể chạm vào, thử dựng ngón cao hơn` : '';
      if (shape.frets[r.string] > 0) {
        const own = `ngón ${shape.fingers[r.string]} bấm chưa đủ lực hoặc chưa sát phím ${shape.frets[r.string]}`;
        lines.push(`${n} câm: ${own}${touch ? `, hoặc ${touch}` : ''}.`);
      } else lines.push(`${n} câm: ${touch || 'kiểm tra xem có ngón nào chạm vào dây này không'}.`);
    } else if (r.verdict === 'wrongfret') {
      const diff = r.heard != null && r.expected != null ? Math.round(r.heard - r.expected) : 0;
      lines.push(
        `${n} nghe lệch ${Math.abs(diff)} nửa cung ${diff > 0 ? 'cao' : 'thấp'} hơn: kiểm tra đúng phím ${shape.frets[r.string]} chưa, hoặc dây chưa lên chuẩn.`,
      );
    } else if (r.verdict === 'ringing')
      lines.push(`${n} phải câm mà vẫn có tiếng: tránh gảy dây này hoặc dùng ngón chặn tiếng.`);
  }
  if (!lines.length) lines.push('Mọi dây đều đúng. Tốt lắm!');
  return lines;
}
