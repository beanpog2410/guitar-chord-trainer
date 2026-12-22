/** Lưu cài đặt và thống kê trong localStorage. Giữ tiền tố "lha_" để không mất dữ liệu của bản cũ. */
const PREFIX = 'lha_';

export const store = {
  get<T>(key: string, fallback: T): T {
    try {
      const v = localStorage.getItem(PREFIX + key);
      return v ? (JSON.parse(v) as T) : fallback;
    } catch {
      return fallback;
    }
  },
  set(key: string, value: unknown): void {
    try {
      localStorage.setItem(PREFIX + key, JSON.stringify(value));
    } catch {
      /* bộ nhớ đầy hoặc bị chặn: bỏ qua */
    }
  },
};
