import type { PlayBar, TunerFrame } from '../recordings';

export interface StringStat {
  string: number;
  frames: number;
  /** Trung vị độ lệch (cent) của các khung đo rõ trên dây này. */
  medianCents: number;
  /** Tỉ lệ khung nằm trong ngưỡng chuẩn. */
  inTune: number;
}

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/**
 * Tóm tắt bản thu lên dây theo từng dây: trung vị độ lệch và tỉ lệ khung đã chuẩn. Bỏ các khung lệch quá
 * 50 cent: đó thường là lúc đo nhầm quãng tám (bồi âm của dây trầm) chứ không phải dây lệch thật.
 */
export function tunerStats(frames: readonly TunerFrame[], inTuneCents = 3): StringStat[] {
  const by = new Map<number, number[]>();
  for (const f of frames)
    if (f.string != null && f.cents != null && Math.abs(f.cents) <= 50)
      by.set(f.string, [...(by.get(f.string) ?? []), f.cents]);
  return [...by.entries()]
    .sort((a, b) => b[0] - a[0])
    .map(([string, cs]) => ({
      string,
      frames: cs.length,
      medianCents: median(cs),
      inTune: cs.filter((c) => Math.abs(c) <= inTuneCents).length / cs.length,
    }));
}

export function playStats(bars: readonly PlayBar[]): { judged: number; ontime: number; late: number; miss: number } {
  const j = bars.filter((b) => b.result);
  return {
    judged: j.length,
    ontime: j.filter((b) => b.result === 'ontime').length,
    late: j.filter((b) => b.result === 'late').length,
    miss: j.filter((b) => b.result === 'miss').length,
  };
}

/** Một dòng tóm tắt bằng chữ cho danh sách bản thu. */
export function tunerLine(frames: readonly TunerFrame[], inTuneCents = 3): string {
  const st = tunerStats(frames, inTuneCents);
  if (!st.length) return 'Không đo được dây nào';
  return st
    .map((s) => `dây ${s.string} ${s.medianCents >= 0 ? '+' : '−'}${Math.abs(s.medianCents).toFixed(1)} cent`)
    .join(' · ');
}

export function playLine(bars: readonly PlayBar[]): string {
  const s = playStats(bars);
  if (!s.judged) return 'Chưa chấm ô nhịp nào';
  return `${s.ontime}/${s.judged} ô nhịp đúng giờ${s.late ? `, ${s.late} lệch nhịp` : ''}${s.miss ? `, ${s.miss} trượt` : ''}`;
}

export function fmtTime(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
