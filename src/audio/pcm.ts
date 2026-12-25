/**
 * Bộ đệm mẫu âm thanh cho bản thu: gom từng khúc Float32 thành Int16 (16 bit, một kênh), có giới hạn độ dài,
 * và đóng gói thành file WAV. Không đụng tới Web Audio nên kiểm thử được bằng Vitest.
 */

/** Đổi một mẫu −1..1 sang số nguyên 16 bit. */
function toInt16(x: number): number {
  const s = Math.max(-1, Math.min(1, x));
  return s < 0 ? Math.round(s * 0x8000) : Math.round(s * 0x7fff);
}

export class PcmBuffer {
  private chunks: Int16Array[] = [];
  private count = 0;
  readonly maxSamples: number;

  constructor(
    readonly sampleRate: number,
    maxSeconds = 300,
  ) {
    this.maxSamples = Math.floor(sampleRate * maxSeconds);
  }

  /** Số mẫu đã gom. */
  get length(): number {
    return this.count;
  }
  get seconds(): number {
    return this.count / this.sampleRate;
  }
  /** Đã đủ độ dài tối đa. */
  get full(): boolean {
    return this.count >= this.maxSamples;
  }

  push(samples: Float32Array): void {
    const n = Math.min(samples.length, this.maxSamples - this.count);
    if (n <= 0) return;
    const out = new Int16Array(n);
    for (let i = 0; i < n; i++) out[i] = toInt16(samples[i]);
    this.chunks.push(out);
    this.count += n;
  }

  toInt16(): Int16Array {
    const out = new Int16Array(this.count);
    let o = 0;
    for (const c of this.chunks) {
      out.set(c, o);
      o += c.length;
    }
    return out;
  }
}

/** Đổi mẫu 16 bit về Float32 −1..1 để phát lại. */
export function int16ToFloat32(pcm: Int16Array): Float32Array {
  const out = new Float32Array(pcm.length);
  for (let i = 0; i < pcm.length; i++) out[i] = pcm[i] / (pcm[i] < 0 ? 0x8000 : 0x7fff);
  return out;
}

/** Đóng gói mẫu 16 bit một kênh thành file WAV (PCM). */
export function encodeWav(pcm: Int16Array, sampleRate: number): ArrayBuffer {
  const buf = new ArrayBuffer(44 + pcm.length * 2);
  const v = new DataView(buf);
  const str = (o: number, s: string) => [...s].forEach((ch, i) => v.setUint8(o + i, ch.charCodeAt(0)));
  str(0, 'RIFF');
  v.setUint32(4, 36 + pcm.length * 2, true);
  str(8, 'WAVE');
  str(12, 'fmt ');
  v.setUint32(16, 16, true); // cỡ khối fmt
  v.setUint16(20, 1, true); // PCM
  v.setUint16(22, 1, true); // một kênh
  v.setUint32(24, sampleRate, true);
  v.setUint32(28, sampleRate * 2, true); // byte mỗi giây
  v.setUint16(32, 2, true); // byte mỗi mẫu
  v.setUint16(34, 16, true); // bit mỗi mẫu
  str(36, 'data');
  v.setUint32(40, pcm.length * 2, true);
  new Int16Array(buf, 44).set(pcm);
  return buf;
}
