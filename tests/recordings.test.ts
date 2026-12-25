// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PcmBuffer, encodeWav, int16ToFloat32 } from '../src/audio/pcm';
import { computePeaks, fileBase, type PlayMeta, type TunerMeta } from '../src/recordings';
import { timelineSvg, waveThumb } from '../src/ui/recordings';
import { playLine, tunerLine, tunerStats } from '../src/ui/recsummary';
import { startTuner } from '../src/ui/tuner';
import { startPlay } from '../src/ui/play';

const base = {
  id: 'x',
  startedAt: '2026-12-25T02:30:05.000Z',
  sampleRate: 48000,
  seconds: 4,
  appVersion: 'test',
  userAgent: 'test',
};

describe('bộ đệm và file WAV', () => {
  it('gom mẫu thành 16 bit và dừng ở độ dài tối đa', () => {
    const b = new PcmBuffer(1000, 1);
    b.push(new Float32Array([0, 0.5, -0.5, 1, -1, 2]));
    expect(Array.from(b.toInt16())).toEqual([0, 16384, -16384, 32767, -32768, 32767]);
    for (let i = 0; i < 300; i++) b.push(new Float32Array(10).fill(0.1));
    expect(b.length).toBe(1000);
    expect(b.full).toBe(true);
    expect(b.seconds).toBe(1);
  });

  it('file WAV có đầu file đúng và giữ nguyên mẫu', () => {
    const pcm = new Int16Array([0, 1000, -1000, 32767, -32768]);
    const buf = encodeWav(pcm, 44100);
    const v = new DataView(buf);
    const tag = (o: number) => String.fromCharCode(...new Uint8Array(buf, o, 4));
    expect(tag(0)).toBe('RIFF');
    expect(tag(8)).toBe('WAVE');
    expect(tag(36)).toBe('data');
    expect(v.getUint16(22, true)).toBe(1);
    expect(v.getUint32(24, true)).toBe(44100);
    expect(v.getUint16(34, true)).toBe(16);
    expect(v.getUint32(40, true)).toBe(10);
    expect(buf.byteLength).toBe(54);
    expect(Array.from(new Int16Array(buf, 44))).toEqual(Array.from(pcm));
    const f = int16ToFloat32(pcm);
    expect(f[3]).toBeCloseTo(1, 5);
    expect(f[4]).toBeCloseTo(-1, 5);
  });
});

describe('dạng sóng', () => {
  it('lấy biên độ lớn nhất của từng đoạn', () => {
    const pcm = new Int16Array(800);
    pcm[10] = 16384;
    pcm[799] = -32768;
    const p = computePeaks(pcm, 4);
    expect(p).toEqual([0.5, 0, 0, 1]);
    expect(waveThumb(p)).toContain('<path d="M0.0,');
    expect(waveThumb(undefined)).toBe('');
  });
});

describe('tóm tắt bản thu', () => {
  const frame = (t: number, string: number | null, cents: number | null) => ({
    t,
    raw: 82,
    clarity: 0.95,
    hz: 82,
    cents,
    string,
    level: 0.05,
  });
  const tuner: TunerMeta = {
    ...base,
    kind: 'tuner',
    settings: { a4: 440, tuning: 'standard', inTuneCents: 3, autoString: true, selectedString: null },
    frames: [
      frame(0, 6, -9),
      frame(0.1, 6, -7),
      frame(0.2, 6, -6),
      frame(0.3, null, null),
      frame(1, 1, 1),
      frame(1.1, 1, 2),
      frame(1.2, 4, 204),
    ],
  };

  it('tính trung vị độ lệch từng dây, dây trầm trước', () => {
    const st = tunerStats(tuner.frames);
    expect(st.map((s) => s.string)).toEqual([6, 1]);
    expect(st[0].medianCents).toBe(-7);
    expect(st[0].inTune).toBe(0);
    expect(st[1].inTune).toBe(1);
    expect(tunerLine(tuner.frames)).toBe('dây 6 −7.0 cent · dây 1 +1.5 cent');
  });

  it('đếm ô nhịp đúng giờ, lệch nhịp và trượt', () => {
    const bars = [
      { index: 0, chord: 'G', t: 0.5, result: 'ontime' as const },
      { index: 1, chord: 'D', t: 2.5, result: 'late' as const },
      { index: 2, chord: 'Em', t: 4.5, result: 'miss' as const },
      { index: 3, chord: 'C', t: 6.5, result: null },
    ];
    expect(playLine(bars)).toBe('1/3 ô nhịp đúng giờ, 1 lệch nhịp, 1 trượt');
  });

  it('vẽ diễn biến và đặt tên file theo loại và giờ', () => {
    expect(timelineSvg(tuner)).toContain('<path d="M0.0,');
    expect(timelineSvg(tuner, [0.2, 0.8, 0.4])).toContain('fill="var(--wood)"');
    expect(timelineSvg({ ...tuner, frames: [] })).toContain('Không có khung nào');
    const play: PlayMeta = {
      ...base,
      kind: 'play',
      settings: { bpm: 120, style: 'pop', chords: ['G', 'D'], difficulty: 'Dễ', windowSeconds: 0.15 },
      bars: [{ index: 0, chord: 'G', t: 0.5, result: 'ontime' }],
      strums: [{ t: 0.52, chord: 'G', type: 'success' }],
    };
    const svg = timelineSvg(play);
    expect(svg).toContain('>G</text>');
    expect(svg).toContain('var(--ok)');
    expect(fileBase(tuner)).toMatch(/^len-day-2026-12-25-\d{6}$/);
    expect(fileBase(play)).toMatch(/^vong-hop-am-/);
  });
});

describe('nút thu trên màn hình', () => {
  it('chưa bật micro thì nhắc bật micro, không bắt đầu thu', () => {
    const html = readFileSync(resolve(import.meta.dirname, '../index.html'), 'utf8');
    document.body.innerHTML = html.split('<body>')[1].split('<script')[0];
    startTuner();
    startPlay();
    for (const [btn, note] of [
      ['tRec', 'tRecNote'],
      ['pRec', 'pRecNote'],
    ]) {
      const b = document.getElementById(btn) as HTMLButtonElement;
      b.click();
      expect(document.getElementById(note)!.textContent).toMatch(/Bật micro/);
      expect(b.getAttribute('aria-pressed')).toBe('false');
    }
  });
});
