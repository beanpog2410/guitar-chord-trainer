import type { ChordShape, Frets } from './chords';
import { STANDARD_TUNING } from './notes';
import { chordName, chordTones, type ChordQuality } from './theory';

/**
 * Sinh thế bấm cho một hợp âm bằng cách tìm trên cần đàn, thay vì gõ tay từng thế.
 * Mỗi thế bấm nằm gọn trong 4 phím, các dây đánh liền nhau (không có dây câm kẹp giữa),
 * nốt trầm là nốt gốc (hoặc nốt bass của hợp âm có bass riêng), đủ các nốt bắt buộc,
 * và bấm được bằng 4 ngón (có tính ngón chặn).
 */

export interface VoicingOptions {
  /** Nốt trầm mong muốn; mặc định là nốt gốc. */
  bass?: number;
  /** Số dây tối thiểu được đánh. */
  minStrings?: number;
  /** Phím cao nhất được xét làm vị trí bắt đầu. */
  maxPosition?: number;
}

export interface Voicing {
  frets: Frets;
  fingers: Frets;
  /** Phím thấp nhất được bấm (0 nếu chỉ có dây buông). */
  position: number;
  score: number;
}

/**
 * Xếp ngón cho một thế bấm. Đủ 4 nốt bấm trở xuống thì mỗi nốt một ngón; nhiều hơn thì ngón 1
 * chặn ở phím thấp nhất, 3 ngón còn lại cho các nốt cao hơn. Trả về null nếu không bấm được.
 */
export function assignFingers(frets: readonly number[]): Frets | null {
  const fingers = [0, 0, 0, 0, 0, 0];
  const pressed = frets.map((f, i) => [f, i] as const).filter(([f]) => f > 0);
  if (!pressed.length) return fingers as unknown as Frets;
  const minF = Math.min(...pressed.map(([f]) => f));
  let rest = [...pressed];
  let prev = 0;
  if (pressed.length > 4) {
    const atMin = pressed.filter(([f]) => f === minF).map(([, i]) => i);
    const lo = Math.min(...atMin),
      hi = Math.max(...atMin);
    for (let i = lo; i <= hi; i++) if (frets[i] < minF) return null;
    // chặn phủ cả các dây trong khoảng: dây nào cao hơn phím chặn thì ngón khác bấm đè lên
    for (let i = lo; i <= hi; i++) if (frets[i] === minF) fingers[i] = 1;
    rest = pressed.filter(([, i]) => fingers[i] === 0);
    prev = 1;
  }
  rest.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  for (const [f, i] of rest) {
    const fin = Math.max(prev + 1, f - minF + 1);
    if (fin > 4) return null;
    fingers[i] = fin;
    prev = fin;
  }
  return fingers as unknown as Frets;
}

function scoreVoicing(frets: readonly number[], position: number, root: number): number {
  const sounded = frets.filter((f) => f >= 0).length;
  const open = frets.filter((f) => f === 0).length;
  const pressed = frets.filter((f) => f > 0);
  const span = pressed.length ? Math.max(...pressed) - Math.min(...pressed) : 0;
  const openShape = open > 0 && (pressed.length ? Math.max(...pressed) : 0) <= 3;
  const maxPressed = pressed.length ? Math.max(...pressed) : 0;
  let s = sounded * 2 + (openShape ? 6 : 0) + open * 0.5 - span * 1.2 - position * 0.4;
  // dây buông lẫn với phím xa (từ phím 4) khó nghe đều và khó nhớ
  if (open > 0 && maxPressed > 3) s -= 3;
  // ưu tiên có nốt gốc ở dây cao nhất hoặc nhân đôi nốt gốc
  const pcs = frets.map((f, i) => (f >= 0 ? (STANDARD_TUNING[i] + f) % 12 : -1));
  s += pcs.filter((p) => p === root).length * 0.5;
  return s;
}

export function generateVoicings(root: number, q: ChordQuality, o: VoicingOptions = {}): Voicing[] {
  const tones = chordTones(root, q);
  const required = q.intervals.filter((i) => !(q.optional ?? []).includes(i)).map((i) => (root + i) % 12);
  const bass = o.bass ?? root;
  const toneSet = new Set([...tones, bass]);
  const minStrings = o.minStrings ?? (q.intervals.length <= 2 ? 2 : 4);
  const maxPos = o.maxPosition ?? 9;
  const found = new Map<string, Voicing>();

  for (let pos = 0; pos <= maxPos; pos++) {
    const lo = Math.max(1, pos),
      hi = pos === 0 ? 3 : pos + 3;
    // dây buông chỉ đi với thế bấm ở đầu cần đàn, để tay không phải với xa
    const allowOpen = pos <= 2;
    const options: number[][] = STANDARD_TUNING.map((open) => {
      const opts: number[] = [];
      if (allowOpen && toneSet.has(open % 12)) opts.push(0);
      for (let f = lo; f <= hi; f++) if (toneSet.has((open + f) % 12)) opts.push(f);
      return opts;
    });
    // dây trầm nhất được đánh phải ra nốt bass; các dây sau đó đánh liền đến dây cao nhất
    for (let first = 0; first <= 6 - minStrings; first++) {
      const bassOpts = options[first].filter((f) => (STANDARD_TUNING[first] + f) % 12 === bass);
      for (const bf of bassOpts) {
        const cur = new Array<number>(6).fill(-1);
        cur[first] = bf;
        const dfs = (s: number): void => {
          if (s >= first + minStrings) {
            // có thể dừng ở đây (các dây cao hơn câm)
            consider(cur);
          }
          if (s > 5) return;
          for (const f of options[s]) {
            cur[s] = f;
            dfs(s + 1);
          }
          cur[s] = -1;
        };
        dfs(first + 1);
      }
    }

    function consider(frets: number[]): void {
      const sounded = frets.map((f, i) => (f >= 0 ? (STANDARD_TUNING[i] + f) % 12 : -1)).filter((p) => p >= 0);
      for (const r of required) if (!sounded.includes(r)) return;
      if (bass !== root && !sounded.includes(root)) return;
      // nốt bass riêng (hợp âm /) chỉ được ở dây trầm nhất nếu nó không thuộc hợp âm
      if (!tones.includes(bass) && sounded.filter((p) => p === bass).length > 1) return;
      const pressed = frets.filter((f) => f > 0);
      if (pressed.length && Math.max(...pressed) - Math.min(...pressed) > 3) return;
      const fingers = assignFingers(frets);
      if (!fingers) return;
      const position = pressed.length ? Math.min(...pressed) : 0;
      const key = frets.join(',');
      if (found.has(key)) return;
      found.set(key, {
        frets: [...frets] as unknown as Frets,
        fingers,
        position,
        score: scoreVoicing(frets, position, root),
      });
    }
  }
  return [...found.values()].sort((a, b) => b.score - a.score);
}

/**
 * Chọn tối đa `n` thế bấm ở các đoạn khác nhau trên cần đàn (vị trí cách nhau ít nhất 3 phím),
 * thế tốt nhất đứng đầu.
 */
export function pickPositions(vs: readonly Voicing[], n = 3): Voicing[] {
  const out: Voicing[] = [];
  for (const v of vs) {
    if (out.every((o) => Math.abs(o.position - v.position) >= 3)) out.push(v);
    if (out.length >= n) break;
  }
  return out;
}

export function toShape(root: number, q: ChordQuality, v: Voicing, bass?: number): ChordShape {
  return { name: chordName(root, q, bass), frets: v.frets, fingers: v.fingers };
}
