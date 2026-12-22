import type { MicInput } from '../audio/mic';

export interface View {
  /** Gọi khi micro bật (có `mic`) hoặc tắt (null). */
  onMic(mic: MicInput | null): void;
  /** Gọi mỗi khung hình khi view đang hiện và micro đang bật. */
  onFrame(window: Float32Array, now: number): void;
  /** Gọi khi chuyển sang hoặc rời view. */
  onShow?(visible: boolean): void;
}
