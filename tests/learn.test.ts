// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { mulberry32 } from '../src/audio/synth';
import { NoteDetector, scorePhrase } from '../src/dsp/notes';
import { generateLick, midiAt, pentatonicBoxes, positionsOf } from '../src/music/fretboard';
import { midiToFreq } from '../src/music/notes';
import { MINOR_PENTATONIC } from '../src/music/theory';
import { LESSONS, startLearn } from '../src/ui/learn';

const SR = 48000;

function pluck(midi: number, seconds: number, seed: number): Float32Array {
  const f = midiToFreq(midi),
    rand = mulberry32(seed),
    n = Math.round(SR * seconds),
    out = new Float32Array(n);
  for (let h = 1; h <= 6; h++) {
    const ph = rand() * 6.28;
    for (let i = 0; i < n; i++)
      out[i] += (0.25 / h) * Math.exp((-i / SR) * (2 + h)) * Math.sin(2 * Math.PI * f * h * (i / SR) + ph);
  }
  return out;
}

describe('nhận nốt đơn', () => {
  it('nhận đúng chuỗi A3, C4, D4 và thời điểm bắt đầu mỗi nốt', () => {
    const midis = [57, 60, 62];
    const seg = Math.round(SR * 0.5);
    const s = new Float32Array(seg * 3 + SR / 2);
    midis.forEach((m, k) => s.set(pluck(m, 0.5, k + 1), k * seg));
    const d = new NoteDetector();
    const got: { midi: number; time: number }[] = [];
    for (let end = 4096; end <= s.length; end += 800) {
      const e = d.process(s.subarray(end - 4096, end), SR, (end / SR) * 1000);
      if (e) got.push(e);
    }
    expect(got.map((g) => g.midi)).toEqual(midis);
    got.forEach((g, k) => expect(Math.abs(g.time - k * 500)).toBeLessThan(150));
  });

  it('chấm câu nốt: đúng nhịp, lệch nhịp, sai nốt, trượt', () => {
    const exp = [0, 500, 1000, 1500].map((t, i) => ({ midi: 60 + i, time: t }));
    const heard = [
      { midi: 60, time: 30, cents: 0 },
      { midi: 61, time: 700, cents: 0 },
      { midi: 70, time: 1010, cents: 0 },
    ];
    expect(scorePhrase(exp, heard)).toEqual(['ontime', 'late', 'wrong', 'miss']);
  });
});

describe('cần đàn và câu nốt', () => {
  it('nốt F trên dây 4 ở phím 3 và 15 ngoài khoảng', () => {
    expect(
      positionsOf(5)
        .filter((p) => p.string === 2)
        .map((p) => p.fret),
    ).toEqual([3]);
  });

  it('thế 1 ngũ cung La thứ bắt đầu ở phím 5 và chỉ có nốt A C D E G', () => {
    const b = pentatonicBoxes(9)[0];
    expect(b.start).toBe(5);
    const pcs = new Set(b.notes.map((p) => midiAt(p) % 12));
    expect([...pcs].sort((a, c) => a - c)).toEqual(MINOR_PENTATONIC.map((i) => (9 + i) % 12).sort((a, c) => a - c));
  });

  it('câu nốt sinh ra nằm trong âm giai, kết ở chủ âm, cùng hạt giống cho cùng câu', () => {
    for (let seed = 1; seed < 30; seed++) {
      const l = generateLick(4, 2, seed);
      expect(generateLick(4, 2, seed)).toEqual(l);
      for (const n of l) expect(MINOR_PENTATONIC.map((i) => (4 + i) % 12)).toContain(midiAt(n) % 12);
      expect(midiAt(l[l.length - 1]) % 12).toBe(4);
      expect(l[l.length - 1].beat).toBeLessThan(8);
    }
  });
});

describe('màn hình học', () => {
  beforeAll(() => {
    const html = readFileSync(resolve(import.meta.dirname, '../index.html'), 'utf8');
    document.body.innerHTML = html.split('<body>')[1].split('<script')[0];
    localStorage.clear();
    startLearn();
  });

  it('có 6 bài và mở được từng bài', () => {
    expect(document.querySelectorAll('#lMenu .lesson')).toHaveLength(6);
    for (const l of LESSONS) {
      (document.querySelector(`[data-lesson="${l.id}"]`) as HTMLElement).click();
      expect(document.querySelector('#lBody h2')!.textContent).toBe(l.title);
    }
  });

  it('bài cần đàn chấm khi bấm vào ô phím', () => {
    (document.querySelector('[data-lesson="fretboard"]') as HTMLElement).click();
    const hit = document.querySelector('#lfBoard [data-s="0"][data-f="0"]') as Element;
    hit.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(document.getElementById('lfRes')!.textContent).not.toBe('');
  });
});
