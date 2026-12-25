import { fftSizeFor } from '../dsp/fft';
import { karplusStrong } from './synth';

let ctx: AudioContext | null = null;

/** AudioContext dùng chung. Trình duyệt chỉ cho chạy sau khi người dùng bấm vào trang. */
export function audioContext(): AudioContext {
  if (!ctx) {
    const Ctor =
      window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    ctx = new Ctor();
  }
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}

export interface MicInput {
  stream: MediaStream;
  analyser: AnalyserNode;
  /** Nguồn micro trong đồ thị Web Audio, để nối thêm bộ thu. */
  source: AudioNode;
  sampleRate: number;
  /** Đọc cửa sổ mẫu mới nhất vào bộ đệm và trả về bộ đệm đó. */
  read(): Float32Array;
  stop(): void;
}

/**
 * Micro giả để thử app trên máy không có micro (mở trang với ?fakemic=1): lặp lại tiếng gảy dây 6, dây 5 và
 * dây 1 tổng hợp bằng Karplus-Strong, mỗi tiếng 2 giây. Không phát ra loa.
 */
function fakeMic(): MicInput {
  const a = audioContext();
  const sr = a.sampleRate;
  const notes = [82.41, 110, 329.63];
  const buf = a.createBuffer(1, sr * 2 * notes.length, sr);
  const ch = buf.getChannelData(0);
  notes.forEach((f, i) =>
    ch.set(
      karplusStrong(f, sr, 2, Math.random, 0.998).map((x) => x * 0.5),
      i * sr * 2,
    ),
  );
  const src = a.createBufferSource();
  src.buffer = buf;
  src.loop = true;
  const analyser = a.createAnalyser();
  analyser.fftSize = fftSizeFor(sr);
  analyser.smoothingTimeConstant = 0;
  src.connect(analyser);
  src.start();
  const out = new Float32Array(analyser.fftSize);
  return {
    stream: new MediaStream(),
    analyser,
    source: src,
    sampleRate: sr,
    read() {
      analyser.getFloatTimeDomainData(out);
      return out;
    },
    stop() {
      src.stop();
      src.disconnect();
    },
  };
}

export async function openMic(fake = false): Promise<MicInput> {
  if (fake) return fakeMic();
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
  });
  const a = audioContext();
  const analyser = a.createAnalyser();
  analyser.fftSize = fftSizeFor(a.sampleRate);
  analyser.smoothingTimeConstant = 0;
  const src = a.createMediaStreamSource(stream);
  src.connect(analyser);
  const buf = new Float32Array(analyser.fftSize);
  return {
    stream,
    analyser,
    source: src,
    sampleRate: a.sampleRate,
    read() {
      analyser.getFloatTimeDomainData(buf);
      return buf;
    },
    stop() {
      stream.getTracks().forEach((t) => t.stop());
      src.disconnect();
    },
  };
}
