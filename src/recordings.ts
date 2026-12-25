/**
 * Lưu bản thu trong IndexedDB của trình duyệt (không có máy chủ). Phần mô tả và số đo nằm ở kho "meta",
 * phần âm thanh nằm ở kho "audio", để mở danh sách không phải đọc cả âm thanh.
 */

/** Một khung đo của bộ lên dây. t tính bằng giây từ lúc bắt đầu thu. */
export interface TunerFrame {
  t: number;
  /** Tần số YIN đo được ở khung này, chưa làm mượt (Hz). */
  raw: number | null;
  /** Độ rõ cao độ của YIN, 0–1. */
  clarity: number | null;
  /** Tần số đã làm mượt mà kim hiển thị (Hz). */
  hz: number | null;
  /** Độ lệch kim hiển thị (cent). */
  cents: number | null;
  /** Số dây app nhận (1–6), null nếu không phải dây nào. */
  string: number | null;
  /** Âm lượng RMS của khung. */
  level: number;
}

export interface PlayBar {
  index: number;
  chord: string;
  /** Phách đầu ô nhịp, giây từ lúc bắt đầu thu. */
  t: number;
  result: 'ontime' | 'late' | 'miss' | null;
}

export interface PlayStrum {
  t: number;
  chord: string;
  /** success: app nhận đúng hợp âm mục tiêu; miss: nghe ra hợp âm khác (heardAs). */
  type: 'success' | 'miss';
  heardAs?: string | null;
}

interface MetaBase {
  id: string;
  /** Thời điểm bắt đầu, ISO 8601. */
  startedAt: string;
  sampleRate: number;
  seconds: number;
  /** Phiên bản app (mã commit) để biết bản thu được chấm bằng thuật toán nào. */
  appVersion: string;
  userAgent: string;
  /** Biên độ lớn nhất của từng đoạn bằng nhau (0–1), để vẽ dạng sóng mà không phải đọc âm thanh. */
  peaks?: number[];
}
export interface TunerMeta extends MetaBase {
  kind: 'tuner';
  settings: { a4: number; tuning: string; inTuneCents: number; autoString: boolean; selectedString: number | null };
  frames: TunerFrame[];
}
export interface PlayMeta extends MetaBase {
  kind: 'play';
  settings: { bpm: number; style: string; chords: string[]; difficulty: string; windowSeconds: number };
  bars: PlayBar[];
  strums: PlayStrum[];
}
export type RecordingMeta = TunerMeta | PlayMeta;

const DB = 'gct-recordings';
let dbp: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  if (!dbp)
    dbp = new Promise((resolve, reject) => {
      const r = indexedDB.open(DB, 1);
      r.onupgradeneeded = () => {
        r.result.createObjectStore('meta', { keyPath: 'id' });
        r.result.createObjectStore('audio');
      };
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => {
        dbp = null;
        reject(r.error);
      };
    });
  return dbp;
}

function done(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = tx.onabort = () => reject(tx.error);
  });
}

function req<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

export async function saveRecording(meta: RecordingMeta, pcm: Int16Array): Promise<void> {
  const db = await open();
  const tx = db.transaction(['meta', 'audio'], 'readwrite');
  tx.objectStore('meta').put(meta);
  tx.objectStore('audio').put(pcm.buffer, meta.id);
  await done(tx);
  // xin trình duyệt đừng tự xoá dữ liệu khi máy đầy bộ nhớ (trình duyệt có thể từ chối)
  void navigator.storage?.persist?.().catch(() => false);
}

/** Danh sách bản thu, mới nhất trước. */
export async function listRecordings(): Promise<RecordingMeta[]> {
  const db = await open();
  const all = await req(db.transaction('meta').objectStore('meta').getAll() as IDBRequest<RecordingMeta[]>);
  return all.sort((a, b) => b.startedAt.localeCompare(a.startedAt));
}

export async function getAudio(id: string): Promise<Int16Array | null> {
  const db = await open();
  const buf = await req(db.transaction('audio').objectStore('audio').get(id) as IDBRequest<ArrayBuffer | undefined>);
  return buf ? new Int16Array(buf) : null;
}

export async function deleteRecording(id: string): Promise<void> {
  const db = await open();
  const tx = db.transaction(['meta', 'audio'], 'readwrite');
  tx.objectStore('meta').delete(id);
  tx.objectStore('audio').delete(id);
  await done(tx);
}

/** Tên file gợi nhớ: loại, ngày giờ theo giờ máy. Ví dụ "lendây-2026-12-25-0930". */
export function fileBase(meta: RecordingMeta): string {
  const d = new Date(meta.startedAt);
  const p = (n: number) => String(n).padStart(2, '0');
  const stamp = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
  return `${meta.kind === 'tuner' ? 'len-day' : 'vong-hop-am'}-${stamp}`;
}

export function newId(): string {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

/** Chia bản thu thành `n` đoạn bằng nhau, lấy biên độ lớn nhất mỗi đoạn (0–1) để vẽ dạng sóng. */
export function computePeaks(pcm: Int16Array, n = 400): number[] {
  const out: number[] = [];
  const step = pcm.length / n;
  for (let i = 0; i < n; i++) {
    let m = 0;
    for (let j = Math.floor(i * step), e = Math.min(pcm.length, Math.floor((i + 1) * step)); j < e; j++) {
      const v = Math.abs(pcm[j]);
      if (v > m) m = v;
    }
    out.push(Math.round((m / 32768) * 1000) / 1000);
  }
  return out;
}
