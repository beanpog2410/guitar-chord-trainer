import { audioContext, type MicInput } from './mic';
import { PcmBuffer } from './pcm';

export interface Capture {
  /** Thời điểm bắt đầu thu theo đồng hồ AudioContext (giây). Mốc 0 của mọi số đo đi kèm. */
  readonly t0: number;
  readonly sampleRate: number;
  /** Số giây đã thu. */
  seconds(): number;
  /** Đã đủ độ dài tối đa (tự ngừng gom mẫu). */
  full(): boolean;
  /** Ngừng thu và trả về mẫu 16 bit. */
  stop(): Int16Array;
}

/**
 * Thu đúng tín hiệu micro mà app đang phân tích (cùng tần số lấy mẫu, chưa nén), để sau này chạy lại thuật toán
 * trên file. Dùng ScriptProcessorNode vì Safari trên iPhone chạy được mà không cần file worklet riêng.
 */
export function startCapture(mic: MicInput, maxSeconds = 300): Capture {
  const ctx = audioContext();
  const pcm = new PcmBuffer(mic.sampleRate, maxSeconds);
  const node = ctx.createScriptProcessor(4096, 1, 1);
  const mute = ctx.createGain();
  mute.gain.value = 0; // ScriptProcessor chỉ chạy khi nối tới loa; nối qua âm lượng 0 để không phát ra tiếng
  node.onaudioprocess = (e) => pcm.push(e.inputBuffer.getChannelData(0));
  mic.source.connect(node);
  node.connect(mute);
  mute.connect(ctx.destination);
  const t0 = ctx.currentTime;
  return {
    t0,
    sampleRate: mic.sampleRate,
    seconds: () => pcm.seconds,
    full: () => pcm.full,
    stop() {
      node.onaudioprocess = null;
      try {
        mic.source.disconnect(node);
      } catch {
        /* micro đã tắt */
      }
      node.disconnect();
      mute.disconnect();
      return pcm.toInt16();
    },
  };
}
