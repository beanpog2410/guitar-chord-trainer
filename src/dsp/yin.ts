/**
 * Đo cao độ một nốt bằng thuật toán YIN (de Cheveigné & Kawahara, 2002):
 * hàm sai khác, chuẩn hoá theo trung bình tích luỹ, lấy điểm cắt ngưỡng đầu tiên, nội suy parabol.
 * Chính xác hơn lấy đỉnh FFT với nốt trầm, vì không bị giới hạn bởi độ rộng ô tần số.
 */

export interface PitchResult {
  /** Tần số đo được (Hz). */
  freq: number;
  /** Độ tin cậy 0–1 (1 trừ giá trị hàm YIN tại chu kỳ tìm được). */
  clarity: number;
}

export interface YinOptions {
  minFreq?: number;
  maxFreq?: number;
  threshold?: number;
}

export function yin(buf: Float32Array, sampleRate: number, o: YinOptions = {}): PitchResult | null {
  const minFreq = o.minFreq ?? 60;
  const maxFreq = o.maxFreq ?? 1200;
  const threshold = o.threshold ?? 0.12;
  const maxTau = Math.min(Math.floor(sampleRate / minFreq), Math.floor(buf.length / 2));
  const minTau = Math.max(2, Math.floor(sampleRate / maxFreq));
  if (maxTau <= minTau + 2) return null;
  const w = buf.length - maxTau;
  const d = new Float32Array(maxTau + 1);
  for (let tau = 1; tau <= maxTau; tau++) {
    let s = 0;
    for (let i = 0; i < w; i++) {
      const x = buf[i] - buf[i + tau];
      s += x * x;
    }
    d[tau] = s;
  }
  // chuẩn hoá theo trung bình tích luỹ
  const cmnd = new Float32Array(maxTau + 1);
  cmnd[0] = 1;
  let running = 0;
  for (let tau = 1; tau <= maxTau; tau++) {
    running += d[tau];
    cmnd[tau] = running > 0 ? (d[tau] * tau) / running : 1;
  }
  let tau = -1;
  for (let t = minTau; t < maxTau; t++) {
    if (cmnd[t] < threshold) {
      while (t + 1 < maxTau && cmnd[t + 1] < cmnd[t]) t++;
      tau = t;
      break;
    }
  }
  if (tau < 0) {
    // không cắt ngưỡng: lấy cực tiểu toàn cục nhưng báo độ tin cậy thấp
    let best = minTau;
    for (let t = minTau; t < maxTau; t++) if (cmnd[t] < cmnd[best]) best = t;
    tau = best;
  }
  let better = tau;
  if (tau > 1 && tau < maxTau) {
    const a = cmnd[tau - 1],
      b = cmnd[tau],
      c = cmnd[tau + 1];
    const den = a - 2 * b + c;
    if (den !== 0) better = tau + (0.5 * (a - c)) / den;
  }
  return { freq: sampleRate / better, clarity: Math.max(0, Math.min(1, 1 - cmnd[tau])) };
}
