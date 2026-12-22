/** Tên 12 nốt theo thứ tự pitch class (C = 0). */
export const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const;
export type NoteName = (typeof NOTE_NAMES)[number];

/** Nốt MIDI của 6 dây buông, chỉnh dây chuẩn, từ dây 6 (E2) đến dây 1 (E4). */
export const STANDARD_TUNING = [40, 45, 50, 55, 59, 64] as const;

/** Tên dây dùng trên sơ đồ, từ dây 6 đến dây 1. */
export const STRING_LABELS = ['E', 'A', 'D', 'G', 'B', 'e'] as const;

export function pitchClass(midi: number): number {
  return ((Math.round(midi) % 12) + 12) % 12;
}

export function midiToFreq(midi: number, a4 = 440): number {
  return a4 * 2 ** ((midi - 69) / 12);
}

export function freqToMidi(freq: number, a4 = 440): number {
  return 69 + 12 * Math.log2(freq / a4);
}

export function noteName(midi: number): NoteName {
  return NOTE_NAMES[pitchClass(midi)];
}

/** Tên nốt kèm quãng tám, ví dụ 40 → "E2". */
export function noteNameWithOctave(midi: number): string {
  const r = Math.round(midi);
  return `${noteName(r)}${Math.floor(r / 12) - 1}`;
}
