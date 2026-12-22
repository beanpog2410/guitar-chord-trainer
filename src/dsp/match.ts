import { chordMidis, type ChordShape } from '../music/chords';
import { midiToFreq, pitchClass } from '../music/notes';

export type Vec12 = number[];

/** Trừ trung bình rồi chuẩn hoá độ dài về 1, để so cosine. */
export function center(v: readonly number[]): Vec12 {
  const m = v.reduce((a, b) => a + b, 0) / v.length;
  const c = v.map((x) => x - m);
  const l = Math.hypot(...c) || 1;
  return c.map((x) => x / l);
}

export interface ChordTemplate {
  name: string;
  /** Các nốt (pitch class) có trong hợp âm. */
  pcs: Set<number>;
  /** Nốt trầm nhất được đánh. */
  bass: number;
  vec: Vec12;
  /** Mẫu chưa trừ trung bình, chuẩn hoá theo ô lớn nhất = 1, dùng để kiểm tra nốt phân biệt. */
  raw: Vec12;
}

/**
 * Trọng số bồi âm 1 đến 8 của một dây đàn dây sắt (xấp xỉ, giảm chậm vì dây sắt giàu bồi âm).
 * Bồi âm 7 thấp hơn nốt b7 khoảng 31 cent nên bộ phân tích bỏ qua (lệch quá 0,25 nửa cung), mẫu cũng không tính.
 * Chọn bằng cách so trên tiếng tổng hợp; cần chỉnh lại khi có bản thu đàn thật.
 */
export const HARMONIC_WEIGHTS = [1, 0.7, 0.55, 0.45, 0.35, 0.3, 0, 0.2];

export interface TemplateOptions {
  harmonics?: readonly number[];
  /** Bỏ bồi âm cao hơn tần số này, vì bộ phân tích không nhìn tới đó. */
  maxFreq?: number;
}

/**
 * Mẫu chroma của một thế bấm: mỗi dây cộng các bồi âm của nó (1, 2, 3… lần tần số gốc)
 * vào đúng nốt của bồi âm đó, theo trọng số giảm dần.
 */
export function buildTemplate(ch: ChordShape, o: TemplateOptions = {}): ChordTemplate {
  const weights = o.harmonics ?? HARMONIC_WEIGHTS;
  const maxFreq = o.maxFreq ?? 1400;
  const t = new Array<number>(12).fill(0);
  const midis = chordMidis(ch);
  const pcs = new Set<number>();
  for (const m of midis) {
    pcs.add(pitchClass(m));
    weights.forEach((w, i) => {
      const hm = m + 12 * Math.log2(i + 1);
      if (i > 0 && midiToFreq(hm) > maxFreq) return;
      t[pitchClass(hm)] += w;
    });
  }
  const mx = Math.max(...t) || 1;
  return { name: ch.name, pcs, bass: pitchClass(Math.min(...midis)), vec: center(t), raw: t.map((x) => x / mx) };
}

/**
 * Hai hợp âm dễ lẫn khi khác nhau 1 đến `maxDiff` nốt. Hai hợp âm cùng đúng các nốt
 * (C6 và Am7, các hợp âm dim7 cùng nhóm) không tính là dễ lẫn: nghe như nhau, chỉ khác nốt trầm.
 */
export function confusable(a: ChordTemplate, b: ChordTemplate, maxDiff = 2): boolean {
  if (a.name === b.name) return false;
  let diff = 0;
  for (const p of a.pcs) if (!b.pcs.has(p)) diff++;
  for (const p of b.pcs) if (!a.pcs.has(p)) diff++;
  return diff > 0 && diff <= maxDiff;
}

export type Score = [name: string, score: number];

export interface ScoreOptions {
  /** Nốt trầm nghe được (pitch class) hoặc null nếu không rõ. */
  bass?: number | null;
  /** Điểm cộng khi nốt trầm trùng nốt trầm của thế bấm, trừ khi nốt trầm không có trong hợp âm. */
  bassWeight?: number;
}

/** Điểm cosine của chroma với từng mẫu, có tính nốt trầm, xếp từ cao xuống thấp. */
export function scoreAll(
  chroma: readonly number[],
  templates: readonly ChordTemplate[],
  o: ScoreOptions = {},
): Score[] {
  const c = center(chroma);
  const bw = o.bassWeight ?? 0.05;
  const out: Score[] = templates.map((t) => {
    let s = 0;
    for (let i = 0; i < 12; i++) s += c[i] * t.vec[i];
    if (o.bass != null) {
      if (o.bass === t.bass) s += bw;
      else if (!t.pcs.has(o.bass)) s -= bw;
    }
    return [t.name, s];
  });
  return out.sort((a, b) => b[1] - a[1]);
}

export interface Difficulty {
  label: string;
  /** Điểm tối thiểu của hợp âm mục tiêu. */
  threshold: number;
  /** Mục tiêu được kém điểm cao nhất tối đa chừng này (chỉ với hợp âm không dễ lẫn). */
  margin: number;
  /** Mục tiêu phải hơn mọi hợp âm dễ lẫn ít nhất chừng này. */
  rivalMargin: number;
  /** Kiểm tra nốt phân biệt; null là không kiểm tra. */
  noteCheck: NoteCheckOptions | null;
}

export const DIFFICULTIES: Difficulty[] = [
  { label: 'Dễ', threshold: 0.45, margin: 0.06, rivalMargin: 0, noteCheck: null },
  {
    label: 'Vừa',
    threshold: 0.58,
    margin: 0.03,
    rivalMargin: 0.01,
    noteCheck: { extraTolerance: 0.35, presentFraction: 0.6 },
  },
  {
    label: 'Khó',
    threshold: 0.7,
    margin: 0.01,
    rivalMargin: 0.02,
    noteCheck: { extraTolerance: 0.2, presentFraction: 0.6 },
  },
];

/** Bảng hợp âm dễ lẫn của từng mục tiêu, lập một lần. */
export function rivalMap(templates: readonly ChordTemplate[]): Map<string, Set<string>> {
  const m = new Map<string, Set<string>>();
  for (const a of templates) m.set(a.name, new Set(templates.filter((b) => confusable(a, b)).map((b) => b.name)));
  return m;
}

/**
 * Khung này có tính là đánh đúng mục tiêu không. Mục tiêu phải trên ngưỡng, gần điểm cao nhất,
 * và hơn hẳn mọi hợp âm dễ lẫn (khác nhau một hai nốt), để đánh Am không được tính là Am7.
 */
export function frameMatches(
  scores: readonly Score[],
  target: string,
  diff: Difficulty,
  rivals?: ReadonlySet<string>,
): boolean {
  const ts = scores.find((s) => s[0] === target);
  if (!ts) return false;
  if (ts[1] <= diff.threshold || ts[1] < scores[0][1] - diff.margin) return false;
  if (rivals) for (const [n, s] of scores) if (rivals.has(n) && s > ts[1] - diff.rivalMargin) return false;
  return true;
}

export function buildTemplates(chords: readonly ChordShape[], o: TemplateOptions = {}): ChordTemplate[] {
  return chords.map((ch) => buildTemplate(ch, o));
}

export interface NoteCheckOptions {
  /** Nốt chỉ hợp âm dễ lẫn mới có được phép to hơn mức mẫu dự đoán chừng này (theo tỉ lệ so với ô lớn nhất). */
  extraTolerance: number;
  /** Nốt chỉ mục tiêu mới có phải đạt ít nhất tỉ lệ này của mức mẫu dự đoán. */
  presentFraction: number;
}

/**
 * Kiểm tra nốt phân biệt giữa mục tiêu và một hợp âm dễ lẫn: nốt riêng của mục tiêu phải có mặt,
 * nốt riêng của hợp âm kia không được to hơn mức mà bồi âm của mục tiêu giải thích được.
 * Ví dụ mục tiêu Am thì nốt G phải yếu, mục tiêu Am7 thì G phải có.
 */
export function distinguishingNotesOk(
  chroma: readonly number[],
  target: ChordTemplate,
  rival: ChordTemplate,
  o: NoteCheckOptions,
): boolean {
  const mx = Math.max(...chroma) || 1;
  for (const n of rival.pcs) if (!target.pcs.has(n) && chroma[n] / mx > target.raw[n] + o.extraTolerance) return false;
  for (const n of target.pcs) if (!rival.pcs.has(n) && chroma[n] / mx < target.raw[n] * o.presentFraction) return false;
  return true;
}

/**
 * Mẫu cá nhân: trung bình chroma của vài lần gảy hợp âm trên chính cây đàn của bạn.
 * Giữ nốt và nốt trầm theo thế bấm, chỉ thay hình dạng chroma.
 */
export function personalTemplate(base: ChordTemplate, strums: readonly (readonly number[])[]): ChordTemplate {
  if (!strums.length) return base;
  const avg = new Array<number>(12).fill(0);
  for (const s of strums) {
    const m = Math.max(...s) || 1;
    for (let i = 0; i < 12; i++) avg[i] += s[i] / m / strums.length;
  }
  const mx = Math.max(...avg) || 1;
  return { ...base, vec: center(avg), raw: avg.map((x) => x / mx) };
}
