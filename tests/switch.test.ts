import { describe, expect, it } from 'vitest';
import { mulberry32, renderChord } from '../src/audio/synth';
import { buildTemplates } from '../src/dsp/match';
import { ChordRecognizer } from '../src/dsp/recognizer';
import { getChord } from '../src/music/chords';

const SR = 48000;

/** Đổi qua lại hai hợp âm đều đặn; chấm từng lần đổi như chế độ chuyển hợp âm. */
function switchRun(a: string, b: string, period: number, n = 20) {
  const total = Math.round(SR * (period * n + 1));
  const s = new Float32Array(total);
  const strums: number[] = [];
  for (let k = 0; k < n; k++) {
    const st = Math.round(SR * (0.2 + k * period));
    for (let i = st; i < total; i++) s[i] *= 0.25; // tay chặn tiếng hợp âm cũ
    const c = renderChord(getChord(k % 2 ? b : a), SR, { rand: mulberry32(100 + k), seconds: period + 0.6 });
    for (let i = 0; i < c.length && st + i < total; i++) s[st + i] += c[i];
    strums.push((st / SR) * 1000);
  }
  const rec = new ChordRecognizer({
    sampleRate: SR,
    templates: buildTemplates([getChord(a), getChord(b)]),
    continuous: true,
  });
  const lat: number[] = [];
  const got = new Set<number>();
  const win = new Float32Array(16384);
  let k = -1;
  for (let end = 800; end <= total; end += 800) {
    win.fill(0);
    win.set(s.subarray(Math.max(0, end - 16384), end), 16384 - Math.min(16384, end));
    const t = (end / SR) * 1000;
    while (k + 1 < n && t >= strums[k + 1] - 30) rec.target = ++k % 2 ? b : a;
    for (const e of rec.process(win, t))
      if (e.type === 'success' && k >= 0 && !got.has(k) && t < (strums[k + 1] ?? Infinity)) {
        got.add(k);
        lat.push(t - strums[k]);
      }
  }
  return { hits: got.size, maxLat: Math.max(...lat) };
}

describe('bắt kịp chuyển hợp âm nhanh (giai đoạn 5)', () => {
  for (const [a, b] of [
    ['C', 'G'],
    ['Am', 'Em'],
    ['G', 'D'],
  ])
    it(`đổi ${a}↔${b} mỗi 0,5 giây: nhận ít nhất 90% lần đổi, trễ không quá 250 ms`, () => {
      const r = switchRun(a, b, 0.5);
      expect(r.hits).toBeGreaterThanOrEqual(18);
      expect(r.maxLat).toBeLessThanOrEqual(250);
    });
});
