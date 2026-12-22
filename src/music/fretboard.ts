import { mulberry32 } from '../audio/synth';
import { STANDARD_TUNING } from './notes';
import { MINOR_PENTATONIC, MAJOR_SCALE } from './theory';

export interface FretPos {
  /** Chỉ số dây, 0 = dây 6 (E trầm). */
  string: number;
  fret: number;
}

export const midiAt = (p: FretPos): number => STANDARD_TUNING[p.string] + p.fret;

/** Mọi vị trí trên cần đàn (phím 0 đến `maxFret`) ra một nốt (pitch class). */
export function positionsOf(pc: number, maxFret = 12): FretPos[] {
  const out: FretPos[] = [];
  for (let s = 0; s < 6; s++)
    for (let f = 0; f <= maxFret; f++) if ((STANDARD_TUNING[s] + f) % 12 === pc) out.push({ string: s, fret: f });
  return out;
}

/**
 * Một thế âm giai trong khoảng 4–5 phím: mỗi dây lấy các nốt thuộc âm giai trong cửa sổ phím,
 * xếp từ thấp lên cao. `start` là phím đầu của cửa sổ.
 */
export function scaleBox(tonic: number, intervals: readonly number[], start: number, width = 4): FretPos[] {
  const pcs = new Set(intervals.map((i) => (tonic + i) % 12));
  const out: FretPos[] = [];
  for (let s = 0; s < 6; s++)
    for (let f = start; f <= start + width; f++)
      if (pcs.has((STANDARD_TUNING[s] + f) % 12)) out.push({ string: s, fret: f });
  // bỏ nốt trùng cao độ (cùng nốt trên hai dây kề nhau): giữ vị trí trên dây trầm hơn
  const seen = new Set<number>();
  return out
    .sort((a, b) => midiAt(a) - midiAt(b) || a.string - b.string)
    .filter((p) => (seen.has(midiAt(p)) ? false : (seen.add(midiAt(p)), true)));
}

/** Phím của nốt chủ âm trên dây 6, trong khoảng 0–11 (vị trí 1 của ngũ cung thứ bắt đầu ở đây). */
export function tonicFretOnLowE(tonic: number): number {
  return (tonic - (STANDARD_TUNING[0] % 12) + 12) % 12;
}

/** 5 thế của âm giai ngũ cung thứ, mỗi thế bắt đầu ở một nốt của âm giai trên dây 6. */
export function pentatonicBoxes(tonic: number): { start: number; notes: FretPos[] }[] {
  const base = tonicFretOnLowE(tonic);
  return MINOR_PENTATONIC.map((iv, i) => {
    const start = (base + iv) % 12;
    return { start, notes: scaleBox(tonic, MINOR_PENTATONIC, start, 3 + (i === 1 || i === 4 ? 1 : 0)) };
  });
}

export { MAJOR_SCALE };

export interface LickNote extends FretPos {
  /** Phách bắt đầu, tính từ đầu câu. */
  beat: number;
}

const RHYTHMS: number[][] = [
  [1, 1, 0.5, 0.5, 1],
  [0.5, 0.5, 0.5, 0.5, 1, 1],
  [1, 0.5, 0.5, 1, 1],
  [0.5, 0.5, 1, 0.5, 0.5, 1],
  [1.5, 0.5, 1, 1],
];

/**
 * Sinh một câu nốt ngắn 1–2 ô nhịp trong thế 1 của ngũ cung thứ: đi từng bậc là chính,
 * thỉnh thoảng nhảy, và kết thúc ở nốt chủ âm. Cùng `seed` cho cùng một câu.
 */
export function generateLick(tonic: number, bars: 1 | 2, seed: number): LickNote[] {
  const rand = mulberry32(seed);
  const box = pentatonicBoxes(tonic)[0].notes.filter((p) => p.string >= 1 && p.string <= 4);
  const rhythm: number[] = [];
  for (let b = 0; b < bars; b++) rhythm.push(...RHYTHMS[Math.floor(rand() * RHYTHMS.length)]);
  const roots = box.map((p, i) => [p, i] as const).filter(([p]) => midiAt(p) % 12 === tonic);
  let idx = roots.length ? roots[Math.floor(rand() * roots.length)][1] : 0;
  const out: LickNote[] = [];
  let beat = 0;
  rhythm.forEach((len, i) => {
    if (i === rhythm.length - 1 && roots.length) {
      // về chủ âm gần nhất
      idx = roots.reduce((a, b) => (Math.abs(b[1] - idx) < Math.abs(a[1] - idx) ? b : a))[1];
    } else if (i > 0) {
      const r = rand();
      const step = r < 0.4 ? 1 : r < 0.8 ? -1 : r < 0.9 ? 2 : -2;
      idx = Math.max(0, Math.min(box.length - 1, idx + step));
    }
    out.push({ ...box[idx], beat });
    beat += len;
  });
  return out;
}
