import { fftSizeFor } from '../dsp/fft';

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
  source: MediaStreamAudioSourceNode;
  sampleRate: number;
  /** Đọc cửa sổ mẫu mới nhất vào bộ đệm và trả về bộ đệm đó. */
  read(): Float32Array;
  stop(): void;
}

export async function openMic(): Promise<MicInput> {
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
