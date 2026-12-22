import { describe, expect, it } from 'vitest';
import { ALL_CHORDS, chordMidis, chordPitchClasses, getChord } from '../src/music/chords';
import { freqToMidi, midiToFreq, noteNameWithOctave } from '../src/music/notes';

describe('nốt', () => {
  it('đổi qua lại giữa MIDI và tần số', () => {
    expect(midiToFreq(69)).toBeCloseTo(440);
    expect(freqToMidi(82.41)).toBeCloseTo(40, 1);
    expect(noteNameWithOctave(40)).toBe('E2');
  });
});

describe('thư viện hợp âm', () => {
  it('có 30 hợp âm, tên không trùng', () => {
    expect(ALL_CHORDS).toHaveLength(30);
    expect(new Set(ALL_CHORDS.map((c) => c.name)).size).toBe(30);
  });

  it('C bấm ra đúng các nốt C, E, G', () => {
    expect(chordMidis(getChord('C'))).toEqual([48, 52, 55, 60, 64]);
    expect([...chordPitchClasses(getChord('C'))].sort((a, b) => a - b)).toEqual([0, 4, 7]);
  });

  it('mọi thế bấm có ít nhất 3 nốt khác nhau và không giãn tay quá 4 phím', () => {
    for (const ch of ALL_CHORDS) {
      expect(chordPitchClasses(ch).size, ch.name).toBeGreaterThanOrEqual(3);
      const pressed = ch.frets.filter((f) => f > 0);
      expect(Math.max(...pressed) - Math.min(...pressed), ch.name).toBeLessThanOrEqual(4);
    }
  });
});
