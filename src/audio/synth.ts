import { type ChordShape } from '../music/chords';
import { STANDARD_TUNING, midiToFreq } from '../music/notes';

/** Bộ sinh số ngẫu nhiên có hạt giống, để test cho ra cùng kết quả mỗi lần chạy. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Một dây gảy theo thuật toán Karplus-Strong. */
export function karplusStrong(
  freq: number,
  sampleRate: number,
  seconds: number,
  rand: () => number = Math.random,
  decay = 0.996,
): Float32Array {
  const n = Math.max(2, Math.round(sampleRate / freq));
  const len = Math.round(sampleRate * seconds);
  const out = new Float32Array(len);
  const r = new Float32Array(n);
  for (let i = 0; i < n; i++) r[i] = rand() * 2 - 1;
  for (let i = 0; i < len; i++) {
    const j = i % n,
      k = (j + 1) % n;
    out[i] = r[j];
    r[j] = decay * 0.5 * (r[j] + r[k]);
  }
  return out;
}

export interface RenderOptions {
  seconds?: number;
  /** Độ trễ giữa hai dây khi quạt (giây). */
  strumDelay?: number;
  gain?: number;
  rand?: () => number;
  /** Lệch tông chung của cả cây đàn, tính bằng cent. */
  detuneCents?: number;
  /** Bỏ hẳn tiếng của những dây này (chỉ số 0 = dây 6), để mô phỏng dây câm. */
  muteStrings?: number[];
}

/** Tổng hợp tiếng quạt cả hợp âm thành một mảng mẫu. */
export function renderChord(ch: ChordShape, sampleRate: number, o: RenderOptions = {}): Float32Array {
  const seconds = o.seconds ?? 2.5;
  const delay = o.strumDelay ?? 0.035;
  const gain = o.gain ?? 0.22;
  const rand = o.rand ?? Math.random;
  const detune = 2 ** ((o.detuneCents ?? 0) / 1200);
  const out = new Float32Array(Math.round(sampleRate * (seconds + delay * 6)));
  let k = 0;
  ch.frets.forEach((fr, s) => {
    if (fr < 0) return;
    const midi = STANDARD_TUNING[s] + fr;
    const offset = Math.round(k * delay * sampleRate);
    k++;
    if (o.muteStrings?.includes(s)) return;
    const tone = karplusStrong(midiToFreq(midi) * detune, sampleRate, seconds, rand);
    for (let i = 0; i < tone.length; i++) out[offset + i] += tone[i] * gain;
  });
  return out;
}

/** Phát tiếng hợp âm mẫu qua loa. */
export function playChord(ctx: AudioContext, ch: ChordShape): void {
  const data = renderChord(ch, ctx.sampleRate);
  const buf = ctx.createBuffer(1, data.length, ctx.sampleRate);
  buf.getChannelData(0).set(data);
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.connect(ctx.destination);
  src.start();
}

/** Phát một nốt đơn tại thời điểm `when` (giây theo đồng hồ AudioContext). */
export function playNote(ctx: AudioContext, midi: number, when = ctx.currentTime, seconds = 1.5, gain = 0.35): void {
  const data = karplusStrong(midiToFreq(midi), ctx.sampleRate, seconds);
  const buf = ctx.createBuffer(1, data.length, ctx.sampleRate);
  buf.getChannelData(0).set(data);
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const g = ctx.createGain();
  g.gain.value = gain;
  src.connect(g).connect(ctx.destination);
  src.start(when);
}
