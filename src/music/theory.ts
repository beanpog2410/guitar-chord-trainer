import { NOTE_NAMES } from './notes';

/** Tên nốt dùng dấu thăng hoặc giáng, tuỳ giọng. */
export const FLAT_NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'] as const;

/** Nốt gốc hay dùng khi gọi tên hợp âm trên guitar. */
export const ROOT_NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'] as const;

export type Level = 1 | 2 | 3 | 4;
export const LEVEL_LABELS: Record<Level, string> = { 1: 'Mới học', 2: 'Cơ bản', 3: 'Trung cấp', 4: 'Nâng cao' };

export interface ChordQuality {
  id: string;
  /** Hậu tố trong tên hợp âm, ví dụ "m7". */
  suffix: string;
  label: string;
  /** Quãng tính từ nốt gốc, theo nửa cung. */
  intervals: readonly number[];
  /** Tên quãng tương ứng, ví dụ "1", "b3", "5". */
  degrees: readonly string[];
  /** Các quãng có thể bỏ khi bấm (thường là quãng 5). */
  optional?: readonly number[];
  level: Level;
}

export const QUALITIES: ChordQuality[] = [
  { id: 'maj', suffix: '', label: 'Trưởng', intervals: [0, 4, 7], degrees: ['1', '3', '5'], level: 1 },
  { id: 'min', suffix: 'm', label: 'Thứ', intervals: [0, 3, 7], degrees: ['1', 'b3', '5'], level: 1 },
  { id: '5', suffix: '5', label: 'Power chord', intervals: [0, 7], degrees: ['1', '5'], level: 2 },
  {
    id: '7',
    suffix: '7',
    label: 'Bảy (át)',
    intervals: [0, 4, 7, 10],
    degrees: ['1', '3', '5', 'b7'],
    optional: [7],
    level: 2,
  },
  {
    id: 'm7',
    suffix: 'm7',
    label: 'Thứ bảy',
    intervals: [0, 3, 7, 10],
    degrees: ['1', 'b3', '5', 'b7'],
    optional: [7],
    level: 2,
  },
  {
    id: 'maj7',
    suffix: 'maj7',
    label: 'Bảy trưởng',
    intervals: [0, 4, 7, 11],
    degrees: ['1', '3', '5', '7'],
    optional: [7],
    level: 3,
  },
  { id: 'sus2', suffix: 'sus2', label: 'Treo 2', intervals: [0, 2, 7], degrees: ['1', '2', '5'], level: 2 },
  { id: 'sus4', suffix: 'sus4', label: 'Treo 4', intervals: [0, 5, 7], degrees: ['1', '4', '5'], level: 2 },
  { id: 'add9', suffix: 'add9', label: 'Thêm 9', intervals: [0, 4, 7, 2], degrees: ['1', '3', '5', '9'], level: 3 },
  { id: '6', suffix: '6', label: 'Sáu', intervals: [0, 4, 7, 9], degrees: ['1', '3', '5', '6'], level: 3 },
  { id: 'm6', suffix: 'm6', label: 'Thứ sáu', intervals: [0, 3, 7, 9], degrees: ['1', 'b3', '5', '6'], level: 4 },
  {
    id: '9',
    suffix: '9',
    label: 'Chín',
    intervals: [0, 4, 7, 10, 2],
    degrees: ['1', '3', '5', 'b7', '9'],
    optional: [7],
    level: 4,
  },
  { id: 'dim', suffix: 'dim', label: 'Giảm', intervals: [0, 3, 6], degrees: ['1', 'b3', 'b5'], level: 3 },
  {
    id: 'dim7',
    suffix: 'dim7',
    label: 'Bảy giảm',
    intervals: [0, 3, 6, 9],
    degrees: ['1', 'b3', 'b5', 'bb7'],
    level: 4,
  },
  { id: 'aug', suffix: 'aug', label: 'Tăng', intervals: [0, 4, 8], degrees: ['1', '3', '#5'], level: 4 },
  {
    id: 'm7b5',
    suffix: 'm7b5',
    label: 'Nửa giảm',
    intervals: [0, 3, 6, 10],
    degrees: ['1', 'b3', 'b5', 'b7'],
    level: 4,
  },
];

export const QUALITY_BY_ID: ReadonlyMap<string, ChordQuality> = new Map(QUALITIES.map((q) => [q.id, q]));

export function chordName(root: number, q: ChordQuality, bass?: number): string {
  const base = ROOT_NAMES[root] + q.suffix;
  return bass == null || bass === root ? base : `${base}/${ROOT_NAMES[bass]}`;
}

export function chordTones(root: number, q: ChordQuality): number[] {
  return q.intervals.map((i) => (root + i) % 12);
}

/** Tên quãng của một nốt (pitch class) trong hợp âm, hoặc null nếu không thuộc hợp âm. */
export function degreeOf(pc: number, root: number, q: ChordQuality): string | null {
  const i = q.intervals.findIndex((iv) => (root + iv) % 12 === pc);
  return i < 0 ? null : q.degrees[i];
}

/** Các nốt của hợp âm kèm tên quãng, viết theo dấu thăng hoặc giáng hợp với nốt gốc. */
export function chordSpelling(root: number, q: ChordQuality): { note: string; degree: string }[] {
  const flats =
    ROOT_NAMES[root].includes('b') ||
    ['F'].includes(ROOT_NAMES[root]) ||
    (q.degrees.some((d) => d.startsWith('b')) && !ROOT_NAMES[root].includes('#'));
  const names = flats ? FLAT_NAMES : NOTE_NAMES;
  return q.intervals.map((iv, i) => ({ note: names[(root + iv) % 12], degree: q.degrees[i] }));
}

// ---------- giọng và âm giai ----------

export const MAJOR_SCALE = [0, 2, 4, 5, 7, 9, 11];
export const NATURAL_MINOR_SCALE = [0, 2, 3, 5, 7, 8, 10];
export const MINOR_PENTATONIC = [0, 3, 5, 7, 10];
export const MAJOR_PENTATONIC = [0, 2, 4, 7, 9];

export interface DiatonicChord {
  numeral: string;
  root: number;
  quality: ChordQuality;
  name: string;
}

const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'];

/** Bảy hợp âm (bộ ba) của một giọng trưởng hoặc thứ, tính từ âm giai. */
export function diatonicChords(tonic: number, mode: 'major' | 'minor'): DiatonicChord[] {
  const scale = mode === 'major' ? MAJOR_SCALE : NATURAL_MINOR_SCALE;
  return scale.map((_, i) => {
    const r = scale[i],
      third = (scale[(i + 2) % 7] - r + 12) % 12,
      fifth = (scale[(i + 4) % 7] - r + 12) % 12;
    const qid = third === 4 ? (fifth === 8 ? 'aug' : 'maj') : fifth === 6 ? 'dim' : 'min';
    const q = QUALITY_BY_ID.get(qid)!;
    let numeral = ROMAN[i];
    if (qid !== 'maj' && qid !== 'aug') numeral = numeral.toLowerCase();
    if (qid === 'dim') numeral += '°';
    const root = (tonic + r) % 12;
    return { numeral, root, quality: q, name: chordName(root, q) };
  });
}

/** Đổi vòng hợp âm viết bằng số La Mã (theo giọng) thành tên hợp âm. */
export function progressionInKey(numerals: readonly string[], tonic: number, mode: 'major' | 'minor'): string[] {
  const dia = diatonicChords(tonic, mode);
  return numerals.map((n) => {
    const d = dia.find((c) => c.numeral === n) ?? dia.find((c) => c.numeral.toLowerCase() === n.toLowerCase());
    if (!d) throw new Error(`Không có bậc ${n} trong giọng`);
    return d.name;
  });
}

export function keyName(tonic: number, mode: 'major' | 'minor'): string {
  return `${ROOT_NAMES[tonic]}${mode === 'minor' ? 'm' : ''}`;
}

/** Chuỗi nốt của âm giai, theo tên dấu thăng/giáng hay dùng. */
export function scaleNotes(tonic: number, intervals: readonly number[]): string[] {
  const useFlats = [5, 10, 3, 8, 1, 6].includes(tonic);
  return intervals.map((i) => (useFlats ? FLAT_NAMES : NOTE_NAMES)[(tonic + i) % 12]);
}
