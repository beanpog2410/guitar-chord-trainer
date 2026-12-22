import { CHORD_GROUPS, type ChordShape } from './chords';
import { STANDARD_TUNING, pitchClass } from './notes';
import { LEVEL_LABELS, QUALITIES, ROOT_NAMES, chordName, type ChordQuality, type Level } from './theory';
import { generateVoicings, pickPositions, toShape } from './voicings';

export interface LibraryChord {
  name: string;
  root: number;
  quality: ChordQuality;
  /** Nốt bass riêng (hợp âm có dấu /), nếu có. */
  bass?: number;
  level: Level;
  /** Các thế bấm, thế dễ và quen nhất đứng đầu. */
  shapes: ChordShape[];
}

/** Hợp âm có bass riêng hay gặp trong bài hát. */
const SLASH: [root: string, quality: string, bass: string][] = [
  ['G', 'maj', 'B'],
  ['C', 'maj', 'G'],
  ['C', 'maj', 'E'],
  ['D', 'maj', 'F#'],
  ['A', 'maj', 'C#'],
  ['F', 'maj', 'C'],
  ['Am', 'min', 'G'],
  ['Em', 'min', 'D'],
];

const CURATED = new Map<string, ChordShape>(CHORD_GROUPS.flatMap((g) => g.chords).map((c) => [c.name, c]));
const rootIndex = (n: string) => ROOT_NAMES.indexOf(n.replace('m', '') as (typeof ROOT_NAMES)[number]);

function isOpenShape(s: ChordShape): boolean {
  const pressed = s.frets.filter((f) => f > 0);
  return s.frets.some((f) => f === 0) && (pressed.length ? Math.max(...pressed) : 0) <= 3;
}

function build(root: number, q: ChordQuality, bass?: number): LibraryChord | null {
  const name = chordName(root, q, bass);
  const gen = pickPositions(generateVoicings(root, q, bass == null ? {} : { bass }), 3).map((v) =>
    toShape(root, q, v, bass),
  );
  const curated = CURATED.get(name);
  const shapes = curated ? [curated, ...gen.filter((g) => g.frets.join() !== curated.frets.join())].slice(0, 3) : gen;
  if (!shapes.length) return null;
  // trưởng/thứ không có thế bấm mở thì phải chặn, nên tính là cơ bản thay vì mới học
  let level = q.level;
  if (level === 1 && !isOpenShape(shapes[0])) level = 2;
  if (bass != null) level = Math.max(level, 2) as Level;
  return { name, root, quality: q, bass, level, shapes };
}

function buildLibrary(): LibraryChord[] {
  const out: LibraryChord[] = [];
  for (const q of QUALITIES)
    for (let r = 0; r < 12; r++) {
      const c = build(r, q);
      if (c) out.push(c);
    }
  for (const [rn, qid, bn] of SLASH) {
    const q = QUALITIES.find((x) => x.id === qid)!;
    const c = build(rootIndex(rn), q, ROOT_NAMES.indexOf(bn as (typeof ROOT_NAMES)[number]));
    if (c) out.push(c);
  }
  // giữ tên quen thuộc của bộ hợp âm cũ (A# viết thành Bb…) đã khớp vì ROOT_NAMES dùng Bb, Eb, Ab
  return out;
}

export const LIBRARY: LibraryChord[] = buildLibrary();
export const LIBRARY_BY_NAME: ReadonlyMap<string, LibraryChord> = new Map(LIBRARY.map((c) => [c.name, c]));

export function libraryShape(name: string, index = 0): ChordShape {
  const c = LIBRARY_BY_NAME.get(name);
  if (!c) throw new Error(`Không có hợp âm ${name}`);
  return c.shapes[Math.min(index, c.shapes.length - 1)];
}

export function libraryByLevel(): { level: Level; label: string; chords: LibraryChord[] }[] {
  return ([1, 2, 3, 4] as Level[]).map((level) => ({
    level,
    label: LEVEL_LABELS[level],
    chords: LIBRARY.filter((c) => c.level === level),
  }));
}

/** Nốt (pitch class) của một thế bấm, kiểm tra chéo với công thức. */
export function shapePitchClasses(s: ChordShape): number[] {
  return s.frets.flatMap((f, i) => (f >= 0 ? [pitchClass(STANDARD_TUNING[i] + f)] : []));
}
