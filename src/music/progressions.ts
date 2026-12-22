import { LIBRARY_BY_NAME } from './library';
import { diatonicChords, ROOT_NAMES } from './theory';

export interface Progression {
  id: string;
  label: string;
  /** Bậc hợp âm bằng số La Mã. Có thể thêm hậu tố như "7" (V7). */
  numerals: string[];
  mode: 'major' | 'minor';
}

export const PROGRESSIONS: Progression[] = [
  { id: 'pop', label: 'I–V–vi–IV (pop)', numerals: ['I', 'V', 'vi', 'IV'], mode: 'major' },
  { id: 'sad', label: 'vi–IV–I–V', numerals: ['vi', 'IV', 'I', 'V'], mode: 'major' },
  { id: 'fifties', label: 'I–vi–IV–V (thập niên 50)', numerals: ['I', 'vi', 'IV', 'V'], mode: 'major' },
  { id: 'canon', label: 'Vòng Canon', numerals: ['I', 'V', 'vi', 'iii', 'IV', 'I', 'IV', 'V'], mode: 'major' },
  { id: 'basic', label: 'I–IV–V–I', numerals: ['I', 'IV', 'V', 'I'], mode: 'major' },
  { id: 'jazz', label: 'ii–V–I', numerals: ['ii', 'V', 'I', 'I'], mode: 'major' },
  {
    id: 'blues',
    label: 'Blues 12 ô nhịp',
    numerals: ['I7', 'I7', 'I7', 'I7', 'IV7', 'IV7', 'I7', 'I7', 'V7', 'IV7', 'I7', 'V7'],
    mode: 'major',
  },
  { id: 'minor', label: 'i–VI–III–VII (giọng thứ)', numerals: ['i', 'VI', 'III', 'VII'], mode: 'minor' },
  { id: 'andalusian', label: 'i–VII–VI–V (Andalusia)', numerals: ['i', 'VII', 'VI', 'V'], mode: 'minor' },
];

/**
 * Đổi một bậc (có thể kèm hậu tố) thành tên hợp âm trong giọng. "V" ở giọng thứ được nâng thành hợp âm
 * trưởng như cách chơi thường gặp (giọng thứ hoà âm).
 */
export function resolveNumeral(numeral: string, tonic: number, mode: 'major' | 'minor'): string {
  const m = /^([ivIV]+°?)(.*)$/.exec(numeral);
  if (!m) throw new Error(`Bậc không hợp lệ: ${numeral}`);
  const [, base, suffix] = m;
  const dia = diatonicChords(tonic, mode);
  const idx = dia.findIndex((c) => c.numeral.replace('°', '').toLowerCase() === base.replace('°', '').toLowerCase());
  if (idx < 0) throw new Error(`Không có bậc ${numeral}`);
  const d = dia[idx];
  const upper = base[0] === base[0].toUpperCase();
  // viết hoa = trưởng, viết thường = thứ (theo cách ghi số La Mã)
  let quality = upper ? '' : 'm';
  if (d.quality.id === 'dim' && !upper) quality = 'dim';
  if (suffix === '7') quality = upper ? '7' : 'm7';
  else if (suffix) quality += suffix;
  return ROOT_NAMES[d.root] + quality;
}

export function progressionChords(p: Progression, tonic: number): string[] {
  return p.numerals.map((x) => resolveNumeral(x, tonic, p.mode));
}

/**
 * Đọc vòng hợp âm bạn tự gõ, ví dụ "C G Am F" hoặc "C | G | Am | F".
 * Trả về danh sách tên hợp âm và các tên không có trong thư viện.
 */
export function parseCustom(text: string): { chords: string[]; unknown: string[] } {
  const tokens = text
    .split(/[\s|,\-–]+/)
    .map((t) => t.trim())
    .filter(Boolean)
    .map((t) =>
      t
        .replace(/^([a-g])/, (c) => c.toUpperCase())
        .replace('♯', '#')
        .replace('♭', 'b'),
    );
  const alias: Record<string, string> = { 'A#': 'Bb', 'D#': 'Eb', 'G#': 'Ab', Db: 'C#', Gb: 'F#' };
  const chords: string[] = [],
    unknown: string[] = [];
  for (const t of tokens) {
    const fixed = t.replace(/^([A-G][#b]?)/, (r) => alias[r] ?? r).replace(/^([A-G][#b]?)M7$/, '$1maj7');
    if (LIBRARY_BY_NAME.has(fixed)) chords.push(fixed);
    else unknown.push(t);
  }
  return { chords, unknown };
}
