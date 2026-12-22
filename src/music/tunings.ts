import { freqToMidi, midiToFreq, noteNameWithOctave } from './notes';

export interface Tuning {
  id: string;
  label: string;
  /** Nốt MIDI của dây 6 đến dây 1. */
  strings: readonly number[];
}

export const TUNINGS: Tuning[] = [
  { id: 'standard', label: 'Chuẩn (E A D G B E)', strings: [40, 45, 50, 55, 59, 64] },
  { id: 'dropd', label: 'Drop D (D A D G B E)', strings: [38, 45, 50, 55, 59, 64] },
  { id: 'halfdown', label: 'Hạ nửa cung (Eb Ab Db Gb Bb Eb)', strings: [39, 44, 49, 54, 58, 63] },
];

export interface StringReading {
  /** Chỉ số dây trong mảng (0 = dây 6). */
  index: number;
  /** Số dây theo cách gọi thường ngày (6 là dây trầm nhất). */
  stringNumber: number;
  noteLabel: string;
  /** Lệch so với nốt chuẩn của dây, tính bằng cent (âm là thấp). */
  cents: number;
}

/** Tìm dây gần nhất với tần số đo được, và lệch bao nhiêu cent. */
export function nearestString(freq: number, tuning: Tuning, a4 = 440): StringReading {
  const m = freqToMidi(freq, a4);
  let best = 0;
  for (let i = 1; i < tuning.strings.length; i++)
    if (Math.abs(tuning.strings[i] - m) < Math.abs(tuning.strings[best] - m)) best = i;
  const target = tuning.strings[best];
  return {
    index: best,
    stringNumber: 6 - best,
    noteLabel: noteNameWithOctave(target),
    cents: 1200 * Math.log2(freq / midiToFreq(target, a4)),
  };
}

/** Cao độ gần nhất bất kể dây, cho chế độ lên dây tự do. */
export function nearestNote(freq: number, a4 = 440): { noteLabel: string; cents: number; midi: number } {
  const m = freqToMidi(freq, a4);
  const r = Math.round(m);
  return { noteLabel: noteNameWithOctave(r), cents: (m - r) * 100, midi: r };
}
