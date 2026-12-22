/**
 * Các điệu đệm cho nhạc nền. Mỗi ô nhịp chia thành `steps` bước đều nhau
 * (16 bước = nốt móc kép ở nhịp 4/4; 12 bước = chùm ba ở nhịp 12/8).
 */

export interface StyleNote {
  step: number;
  /** Âm lượng 0–1. */
  vel?: number;
}

export interface BassNote extends StyleNote {
  /** Quãng tính từ nốt gốc của hợp âm (0 = gốc, 7 = quãng 5, 12 = quãng 8). */
  interval: number;
  /** Độ dài tính bằng bước. */
  len: number;
}

export interface Style {
  id: string;
  label: string;
  /** Tempo gợi ý. */
  bpm: number;
  /** Số phách mỗi ô nhịp (phách nghe thấy của metronome). */
  beats: number;
  /** Số bước mỗi ô nhịp. */
  steps: number;
  kick: StyleNote[];
  snare: StyleNote[];
  hat: StyleNote[];
  bass: BassNote[];
  /** Hình gảy gợi ý, một ký tự mỗi bước: D = gảy xuống, U = gảy lên, "-" = không gảy. */
  strum: string;
  /** Lời khuyên ngắn về cách gảy. */
  tip: string;
}

const n = (steps: number[], vel = 1): StyleNote[] => steps.map((step) => ({ step, vel }));

export const STYLES: Style[] = [
  {
    id: 'ballad',
    label: 'Ballad',
    bpm: 72,
    beats: 4,
    steps: 16,
    kick: n([0, 10]),
    snare: n([4, 12], 0.6),
    hat: n([0, 2, 4, 6, 8, 10, 12, 14], 0.35),
    bass: [
      { step: 0, interval: 0, len: 6 },
      { step: 8, interval: 7, len: 6 },
    ],
    strum: 'D---D-U---U-D-U-',
    tip: 'Gảy nhẹ, để hợp âm ngân. Hình gảy: xuống, xuống lên, lên xuống lên.',
  },
  {
    id: 'slowrock',
    label: 'Slow rock',
    bpm: 60,
    beats: 4,
    steps: 12,
    kick: n([0, 7]),
    snare: n([6], 0.8),
    hat: n([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], 0.3),
    bass: [
      { step: 0, interval: 0, len: 5 },
      { step: 6, interval: 7, len: 3 },
      { step: 9, interval: 12, len: 3 },
    ],
    strum: 'DDUDDUDDUDDU',
    tip: 'Nhịp 12/8: mỗi phách chia ba. Nhấn mạnh tiếng gảy đầu của mỗi phách.',
  },
  {
    id: 'pop',
    label: 'Pop',
    bpm: 96,
    beats: 4,
    steps: 16,
    kick: n([0, 6, 8]),
    snare: n([4, 12], 0.9),
    hat: n([0, 2, 4, 6, 8, 10, 12, 14], 0.4),
    bass: [
      { step: 0, interval: 0, len: 2 },
      { step: 2, interval: 0, len: 2 },
      { step: 4, interval: 0, len: 2 },
      { step: 6, interval: 0, len: 2 },
      { step: 8, interval: 0, len: 2 },
      { step: 10, interval: 0, len: 2 },
      { step: 12, interval: 7, len: 2 },
      { step: 14, interval: 0, len: 2 },
    ],
    strum: 'D---D-U---U-D-U-',
    tip: 'Hình gảy phổ biến nhất: xuống, xuống lên, lên xuống lên. Tay luôn đưa lên xuống đều theo nốt móc đơn.',
  },
  {
    id: 'bossa',
    label: 'Bossa nova',
    bpm: 120,
    beats: 4,
    steps: 16,
    kick: n([0, 6, 8, 14], 0.7),
    // tiếng gõ vành trống theo nhịp clave, gói gọn trong một ô nhịp
    snare: n([0, 3, 6, 10, 12], 0.45),
    hat: n([0, 2, 4, 6, 8, 10, 12, 14], 0.25),
    bass: [
      { step: 0, interval: 0, len: 5 },
      { step: 6, interval: 7, len: 2 },
      { step: 8, interval: 7, len: 5 },
      { step: 14, interval: 0, len: 2 },
    ],
    strum: 'D-D--D-D-D--D-D-',
    tip: 'Ngón cái đánh bass ở phách 1 và 3, các ngón kia bật hợp âm lệch nhịp. Gảy nhẹ và gọn.',
  },
];

export const STYLE_BY_ID: ReadonlyMap<string, Style> = new Map(STYLES.map((s) => [s.id, s]));

/** Thời điểm (giây, tính từ đầu ô nhịp) của một bước. */
export function stepTime(step: number, style: Style, bpm: number): number {
  const barSec = (60 / bpm) * style.beats;
  return (step / style.steps) * barSec;
}
