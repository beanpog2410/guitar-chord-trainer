import { chordMidis, type ChordShape } from '../music/chords';
import { pitchClass } from '../music/notes';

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
  pcs: Set<number>;
  vec: Vec12;
}

/**
 * Mẫu chroma của một thế bấm: mỗi dây cộng 1 vào nốt gốc,
 * 0,25 vào quãng 5 và 0,1 vào quãng 3 trưởng (xấp xỉ bồi âm).
 */
export function buildTemplate(ch: ChordShape): ChordTemplate {
  const t = new Array<number>(12).fill(0);
  const pcs = new Set<number>();
  for (const m of chordMidis(ch)) {
    const pc = pitchClass(m);
    pcs.add(pc);
    t[pc] += 1;
    t[(pc + 7) % 12] += 0.25;
    t[(pc + 4) % 12] += 0.1;
  }
  return { name: ch.name, pcs, vec: center(t) };
}

export type Score = [name: string, score: number];

/** Điểm cosine của chroma với từng mẫu, xếp từ cao xuống thấp. */
export function scoreAll(chroma: readonly number[], templates: readonly ChordTemplate[]): Score[] {
  const c = center(chroma);
  const out: Score[] = templates.map((t) => {
    let s = 0;
    for (let i = 0; i < 12; i++) s += c[i] * t.vec[i];
    return [t.name, s];
  });
  return out.sort((a, b) => b[1] - a[1]);
}

export interface Difficulty {
  label: string;
  /** Điểm tối thiểu của hợp âm mục tiêu. */
  threshold: number;
  /** Mục tiêu được kém điểm cao nhất tối đa chừng này. */
  margin: number;
}

export const DIFFICULTIES: Difficulty[] = [
  { label: 'Dễ', threshold: 0.45, margin: 0.06 },
  { label: 'Vừa', threshold: 0.58, margin: 0.03 },
  { label: 'Khó', threshold: 0.7, margin: 0.01 },
];

/** Khung này có tính là đánh đúng mục tiêu không. */
export function frameMatches(scores: readonly Score[], target: string, diff: Difficulty): boolean {
  const ts = scores.find((s) => s[0] === target);
  if (!ts) return false;
  return ts[1] > diff.threshold && ts[1] >= scores[0][1] - diff.margin;
}
