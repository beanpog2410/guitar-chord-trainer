/**
 * FFT cơ số 2 cho tín hiệu thực. Trả về biên độ của nửa phổ (N/2 ô).
 * Đây là hàm thuần, không cần Web Audio, để chạy được cả trong test.
 */

const windowCache = new Map<number, Float32Array>();
const twiddleCache = new Map<number, { cos: Float32Array; sin: Float32Array; rev: Uint32Array }>();

/** Cửa sổ Blackman (alpha = 0.16), giống cửa sổ AnalyserNode của trình duyệt dùng. */
export function blackmanWindow(n: number): Float32Array {
  let w = windowCache.get(n);
  if (w) return w;
  w = new Float32Array(n);
  const a0 = 0.42,
    a1 = 0.5,
    a2 = 0.08;
  for (let i = 0; i < n; i++) {
    const x = (2 * Math.PI * i) / n;
    w[i] = a0 - a1 * Math.cos(x) + a2 * Math.cos(2 * x);
  }
  windowCache.set(n, w);
  return w;
}

function tables(n: number) {
  let t = twiddleCache.get(n);
  if (t) return t;
  const cos = new Float32Array(n / 2),
    sin = new Float32Array(n / 2);
  for (let i = 0; i < n / 2; i++) {
    cos[i] = Math.cos((-2 * Math.PI * i) / n);
    sin[i] = Math.sin((-2 * Math.PI * i) / n);
  }
  const bits = Math.log2(n);
  const rev = new Uint32Array(n);
  for (let i = 0; i < n; i++) {
    let r = 0;
    for (let b = 0; b < bits; b++) r = (r << 1) | ((i >> b) & 1);
    rev[i] = r;
  }
  t = { cos, sin, rev };
  twiddleCache.set(n, t);
  return t;
}

export function isPowerOfTwo(n: number): boolean {
  return n > 0 && (n & (n - 1)) === 0;
}

/**
 * Tính phổ biên độ của `input` (độ dài phải là luỹ thừa của 2), có nhân cửa sổ Blackman.
 * Kết quả có N/2 phần tử; ô k ứng với tần số k * sampleRate / N.
 */
export function magnitudeSpectrum(input: Float32Array, out?: Float32Array): Float32Array {
  const n = input.length;
  if (!isPowerOfTwo(n)) throw new Error('Độ dài FFT phải là luỹ thừa của 2');
  const { cos, sin, rev } = tables(n);
  const win = blackmanWindow(n);
  const re = new Float32Array(n),
    im = new Float32Array(n);
  for (let i = 0; i < n; i++) re[rev[i]] = input[i] * win[i];
  for (let size = 2; size <= n; size <<= 1) {
    const half = size >> 1,
      step = n / size;
    for (let start = 0; start < n; start += size) {
      for (let j = 0; j < half; j++) {
        const k = j * step;
        const a = start + j,
          b = a + half;
        const tr = re[b] * cos[k] - im[b] * sin[k];
        const ti = re[b] * sin[k] + im[b] * cos[k];
        re[b] = re[a] - tr;
        im[b] = im[a] - ti;
        re[a] += tr;
        im[a] += ti;
      }
    }
  }
  const mag = out && out.length === n / 2 ? out : new Float32Array(n / 2);
  const scale = 1 / n;
  for (let k = 0; k < n / 2; k++) mag[k] = Math.hypot(re[k], im[k]) * scale;
  return mag;
}

/**
 * Chọn cỡ cửa sổ FFT theo thời gian thay vì số mẫu cố định, vì máy có thể chạy 44,1 hoặc 48 kHz.
 * Trả về luỹ thừa của 2 gần nhất với `seconds * sampleRate`.
 */
export function fftSizeFor(sampleRate: number, seconds = 0.34): number {
  const target = sampleRate * seconds;
  const lo = 2 ** Math.floor(Math.log2(target));
  const hi = lo * 2;
  return target - lo < hi - target ? lo : hi;
}
