import { STANDARD_TUNING, pitchClass } from './notes';

/** Phím bấm cho 6 dây, từ dây 6 (E trầm) đến dây 1 (e cao). -1 là không đánh dây đó. */
export type Frets = readonly [number, number, number, number, number, number];

export interface ChordShape {
  name: string;
  frets: Frets;
  /** Ngón bấm cho từng dây (0 là dây buông hoặc không đánh). */
  fingers: Frets;
}

export interface ChordGroup {
  name: string;
  chords: ChordShape[];
}

const c = (name: string, frets: Frets, fingers: Frets): ChordShape => ({ name, frets, fingers });

export const CHORD_GROUPS: ChordGroup[] = [
  {
    name: 'Cơ bản',
    chords: [
      c('C', [-1, 3, 2, 0, 1, 0], [0, 3, 2, 0, 1, 0]),
      c('D', [-1, -1, 0, 2, 3, 2], [0, 0, 0, 1, 3, 2]),
      c('E', [0, 2, 2, 1, 0, 0], [0, 2, 3, 1, 0, 0]),
      c('G', [3, 2, 0, 0, 0, 3], [2, 1, 0, 0, 0, 3]),
      c('A', [-1, 0, 2, 2, 2, 0], [0, 0, 1, 2, 3, 0]),
      c('Am', [-1, 0, 2, 2, 1, 0], [0, 0, 2, 3, 1, 0]),
      c('Em', [0, 2, 2, 0, 0, 0], [0, 2, 3, 0, 0, 0]),
      c('Dm', [-1, -1, 0, 2, 3, 1], [0, 0, 0, 2, 3, 1]),
    ],
  },
  {
    name: 'Hợp âm 7',
    chords: [
      c('E7', [0, 2, 0, 1, 0, 0], [0, 2, 0, 1, 0, 0]),
      c('A7', [-1, 0, 2, 0, 2, 0], [0, 0, 2, 0, 3, 0]),
      c('D7', [-1, -1, 0, 2, 1, 2], [0, 0, 0, 2, 1, 3]),
      c('G7', [3, 2, 0, 0, 0, 1], [3, 2, 0, 0, 0, 1]),
      c('C7', [-1, 3, 2, 3, 1, 0], [0, 3, 2, 4, 1, 0]),
      c('B7', [-1, 2, 1, 2, 0, 2], [0, 2, 1, 3, 0, 4]),
      c('Am7', [-1, 0, 2, 0, 1, 0], [0, 0, 2, 0, 1, 0]),
      c('Em7', [0, 2, 0, 0, 0, 0], [0, 2, 0, 0, 0, 0]),
    ],
  },
  {
    name: 'Màu sắc (maj7, sus, add9)',
    chords: [
      c('Cmaj7', [-1, 3, 2, 0, 0, 0], [0, 3, 2, 0, 0, 0]),
      c('Fmaj7', [-1, -1, 3, 2, 1, 0], [0, 0, 3, 2, 1, 0]),
      c('Dmaj7', [-1, -1, 0, 2, 2, 2], [0, 0, 0, 1, 1, 1]),
      c('Asus2', [-1, 0, 2, 2, 0, 0], [0, 0, 1, 2, 0, 0]),
      c('Asus4', [-1, 0, 2, 2, 3, 0], [0, 0, 1, 2, 3, 0]),
      c('Dsus2', [-1, -1, 0, 2, 3, 0], [0, 0, 0, 1, 3, 0]),
      c('Dsus4', [-1, -1, 0, 2, 3, 3], [0, 0, 0, 1, 2, 3]),
      c('Cadd9', [-1, 3, 2, 0, 3, 0], [0, 2, 1, 0, 3, 0]),
    ],
  },
  {
    name: 'Hợp âm chặn',
    chords: [
      c('F', [1, 3, 3, 2, 1, 1], [1, 3, 4, 2, 1, 1]),
      c('Bm', [-1, 2, 4, 4, 3, 2], [0, 1, 3, 4, 2, 1]),
      c('F#m', [2, 4, 4, 2, 2, 2], [1, 3, 4, 1, 1, 1]),
      c('Bb', [-1, 1, 3, 3, 3, 1], [0, 1, 2, 3, 4, 1]),
      c('Gm', [3, 5, 5, 3, 3, 3], [1, 3, 4, 1, 1, 1]),
      c('Cm', [-1, 3, 5, 5, 4, 3], [0, 1, 3, 4, 2, 1]),
    ],
  },
];

export const ALL_CHORDS: ChordShape[] = CHORD_GROUPS.flatMap((g) => g.chords);

export const CHORDS_BY_NAME: ReadonlyMap<string, ChordShape> = new Map(ALL_CHORDS.map((ch) => [ch.name, ch]));

export function getChord(name: string): ChordShape {
  const ch = CHORDS_BY_NAME.get(name);
  if (!ch) throw new Error(`Không có hợp âm ${name}`);
  return ch;
}

/** Nốt MIDI của từng dây được đánh, theo thứ tự từ dây 6 đến dây 1. */
export function chordMidis(ch: ChordShape, tuning: readonly number[] = STANDARD_TUNING): number[] {
  const out: number[] = [];
  ch.frets.forEach((fr, s) => {
    if (fr >= 0) out.push(tuning[s] + fr);
  });
  return out;
}

export function chordPitchClasses(ch: ChordShape): Set<number> {
  return new Set(chordMidis(ch).map(pitchClass));
}

/** Các cặp mặc định cho chế độ chuyển hợp âm. */
export const SWITCH_PAIRS: [string, string][] = [
  ['C', 'G'],
  ['G', 'D'],
  ['Am', 'Em'],
  ['C', 'Am'],
  ['D', 'A'],
  ['E', 'A'],
  ['G', 'Em'],
  ['C', 'F'],
  ['Am', 'Dm'],
  ['D', 'Bm'],
  ['G', 'Cadd9'],
];
