import { afterEach, describe, expect, it, vi } from 'vitest';
import { barEvents, Transport, type SoundEvent } from '../src/audio/backing';
import { LIBRARY_BY_NAME } from '../src/music/library';
import { PROGRESSIONS, parseCustom, progressionChords, resolveNumeral } from '../src/music/progressions';
import { STYLES, STYLE_BY_ID } from '../src/music/styles';
import { judgeBar } from '../src/ui/play';

const prog = (id: string) => PROGRESSIONS.find((p) => p.id === id)!;

describe('vòng hợp âm', () => {
  it('đổi bậc sang hợp âm theo giọng', () => {
    expect(progressionChords(prog('pop'), 7)).toEqual(['G', 'D', 'Em', 'C']);
    expect(progressionChords(prog('minor'), 9)).toEqual(['Am', 'F', 'C', 'G']);
    expect(progressionChords(prog('andalusian'), 9)).toEqual(['Am', 'G', 'F', 'E']);
    expect(progressionChords(prog('blues'), 9).slice(0, 10)).toEqual([
      'A7',
      'A7',
      'A7',
      'A7',
      'D7',
      'D7',
      'A7',
      'A7',
      'E7',
      'D7',
    ]);
    expect(resolveNumeral('ii', 0, 'major')).toBe('Dm');
  });

  it('mọi vòng có sẵn ở cả 12 giọng đều ra hợp âm có trong thư viện', () => {
    for (const p of PROGRESSIONS)
      for (let k = 0; k < 12; k++)
        for (const c of progressionChords(p, k)) expect(LIBRARY_BY_NAME.has(c), `${p.id} ${k} ${c}`).toBe(true);
  });

  it('đọc vòng tự nhập', () => {
    expect(parseCustom('c | g | Am, F')).toEqual({ chords: ['C', 'G', 'Am', 'F'], unknown: [] });
    expect(parseCustom('A#m7 D# Xyz').chords).toEqual(['Bbm7', 'Eb']);
    expect(parseCustom('A#m7 D# Xyz').unknown).toEqual(['Xyz']);
  });
});

describe('nhạc nền', () => {
  it('mỗi điệu có hình gảy đúng số bước', () => {
    for (const s of STYLES) {
      expect(s.strum).toHaveLength(s.steps);
      for (const k of ['kick', 'snare', 'hat'] as const) for (const n of s[k]) expect(n.step).toBeLessThan(s.steps);
    }
  });

  it('một ô nhịp pop ở 120 BPM có 4 tiếng metronome, phách đầu nhấn, bass theo nốt gốc', () => {
    const lib = LIBRARY_BY_NAME.get('A')!;
    const ev = barEvents(STYLE_BY_ID.get('pop')!, 120, lib.root, lib.shapes[0], {
      click: true,
      drums: true,
      bass: true,
      pad: true,
    });
    const clicks = ev.filter((e) => e.kind === 'click');
    expect(clicks.map((c) => c.time)).toEqual([0, 0.5, 1, 1.5]);
    expect(clicks[0]).toMatchObject({ accent: true });
    const bass = ev.find((e) => e.kind === 'bass') as Extract<SoundEvent, { kind: 'bass' }>;
    expect(bass.freq).toBeCloseTo(55, 1); // A1
    expect(ev.some((e) => e.kind === 'pad')).toBe(true);
  });
});

describe('metronome', () => {
  afterEach(() => vi.useRealTimers());

  it('không trôi quá 5 ms sau 5 phút', () => {
    vi.useFakeTimers();
    const ctx = { currentTime: 0, createGain: () => ({ gain: { value: 1 }, connect() {} }), destination: {} };
    const times: number[] = [];
    const st = STYLE_BY_ID.get('pop')!;
    const t = new Transport(
      ctx as unknown as AudioContext,
      st,
      97,
      (): SoundEvent[] => [
        { kind: 'click', time: 0, accent: true },
        ...[1, 2, 3].map((b) => ({ kind: 'click' as const, time: (b * 60) / 97, accent: false })),
      ],
      undefined,
      0.1,
      (_c, _o, _e, at) => times.push(at),
    );
    t.start(0.2);
    const step = 0.025;
    for (let s = 0; s < 300 / step; s++) {
      ctx.currentTime += step;
      vi.advanceTimersByTime(25);
    }
    t.stop();
    const beat = 60 / 97;
    expect(times.length).toBeGreaterThan(480);
    times.forEach((x, i) => expect(Math.abs(x - (0.2 + i * beat))).toBeLessThan(0.005));
  });
});

describe('chấm theo nhịp', () => {
  it('đúng giờ trong ±150 ms, trễ nếu lệch hơn, trượt nếu không nhận được', () => {
    expect(judgeBar(10, [10.12])).toBe('ontime');
    expect(judgeBar(10, [9.9])).toBe('ontime');
    expect(judgeBar(10, [10.3])).toBe('late');
    expect(judgeBar(10, [])).toBe('miss');
  });
});
