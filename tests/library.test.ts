import { describe, expect, it } from 'vitest';
import { LIBRARY, LIBRARY_BY_NAME, shapePitchClasses } from '../src/music/library';
import {
  chordSpelling,
  chordTones,
  diatonicChords,
  progressionInKey,
  QUALITY_BY_ID,
  scaleNotes,
  MAJOR_SCALE,
} from '../src/music/theory';
import { assignFingers } from '../src/music/voicings';

describe('thư viện hợp âm', () => {
  const shapes = LIBRARY.flatMap((c) => c.shapes.map((s) => ({ c, s })));

  it('có ít nhất 120 thế bấm (điều kiện xong của giai đoạn 6)', () => {
    expect(shapes.length).toBeGreaterThanOrEqual(120);
    expect(LIBRARY.length).toBeGreaterThanOrEqual(150);
  });

  it('mọi thế bấm ra đúng nốt theo công thức và đủ nốt bắt buộc', () => {
    for (const { c, s } of shapes) {
      const tones = new Set(chordTones(c.root, c.quality));
      if (c.bass != null) tones.add(c.bass);
      const pcs = shapePitchClasses(s);
      for (const p of pcs) expect(tones.has(p), `${s.name} ${s.frets.join(' ')}`).toBe(true);
      const required = c.quality.intervals
        .filter((i) => !(c.quality.optional ?? []).includes(i))
        .map((i) => (c.root + i) % 12);
      for (const r of required) expect(pcs.includes(r), `${s.name} thiếu nốt`).toBe(true);
    }
  });

  it('nốt trầm nhất là nốt gốc, hoặc nốt bass với hợp âm có dấu /', () => {
    for (const { c, s } of shapes) expect(shapePitchClasses(s)[0], s.name).toBe(c.bass ?? c.root);
  });

  it('không giãn tay quá 4 phím, không có dây câm kẹp giữa, bấm được bằng 4 ngón', () => {
    for (const { s } of shapes) {
      const pressed = s.frets.filter((f) => f > 0);
      if (pressed.length) expect(Math.max(...pressed) - Math.min(...pressed), s.name).toBeLessThanOrEqual(3);
      const played = s.frets.map((f, i) => (f >= 0 ? i : -1)).filter((i) => i >= 0);
      for (let i = played[0]; i <= played[played.length - 1]; i++)
        expect(s.frets[i], `${s.name} câm giữa`).toBeGreaterThanOrEqual(0);
      expect(Math.max(...s.fingers), s.name).toBeLessThanOrEqual(4);
      s.frets.forEach((f, i) => expect(f > 0 ? s.fingers[i] > 0 : s.fingers[i] === 0, s.name).toBe(true));
    }
  });

  it('giữ thế bấm quen thuộc làm thế đầu tiên', () => {
    expect(LIBRARY_BY_NAME.get('C')!.shapes[0].frets).toEqual([-1, 3, 2, 0, 1, 0]);
    expect(LIBRARY_BY_NAME.get('F')!.shapes[0].frets).toEqual([1, 3, 3, 2, 1, 1]);
    expect(LIBRARY_BY_NAME.get('D/F#')).toBeDefined();
  });

  it('xếp ngón chặn cho thế chặn kiểu E', () => {
    expect(assignFingers([3, 5, 5, 4, 3, 3])).toEqual([1, 3, 4, 2, 1, 1]);
    expect(assignFingers([-1, 3, 2, 0, 1, 0])).toEqual([0, 3, 2, 0, 1, 0]);
  });
});

describe('nhạc lý', () => {
  it('cấu tạo Am7 là A C E G', () => {
    expect(chordSpelling(9, QUALITY_BY_ID.get('m7')!)).toEqual([
      { note: 'A', degree: '1' },
      { note: 'C', degree: 'b3' },
      { note: 'E', degree: '5' },
      { note: 'G', degree: 'b7' },
    ]);
  });

  it('giọng nào cũng ra đúng 7 hợp âm', () => {
    for (let t = 0; t < 12; t++)
      for (const mode of ['major', 'minor'] as const) expect(diatonicChords(t, mode)).toHaveLength(7);
    expect(diatonicChords(0, 'major').map((c) => c.name)).toEqual(['C', 'Dm', 'Em', 'F', 'G', 'Am', 'Bdim']);
    expect(diatonicChords(9, 'minor').map((c) => c.numeral)).toEqual(['i', 'ii°', 'III', 'iv', 'v', 'VI', 'VII']);
  });

  it('vòng I–V–vi–IV ở giọng G là G D Em C', () => {
    expect(progressionInKey(['I', 'V', 'vi', 'IV'], 7, 'major')).toEqual(['G', 'D', 'Em', 'C']);
  });

  it('âm giai F trưởng dùng Bb', () => {
    expect(scaleNotes(5, MAJOR_SCALE)).toEqual(['F', 'G', 'A', 'Bb', 'C', 'D', 'E']);
  });
});
