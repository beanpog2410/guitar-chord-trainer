import { audioContext, type MicInput } from '../audio/mic';
import { encodeWav } from '../audio/pcm';
import { startCapture, type Capture } from '../audio/recorder';
import {
  deleteRecording,
  fileBase,
  getAudio,
  listRecordings,
  newId,
  computePeaks,
  saveRecording,
  type RecordingMeta,
} from '../recordings';
import { fmtTime, playLine, tunerLine } from './recsummary';

declare const __APP_VERSION__: string;
const APP_VERSION = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : 'dev';

type Kind = RecordingMeta['kind'];
type Body<K extends Kind> = Omit<Extract<RecordingMeta, { kind: K }>, keyof BaseFields | 'kind'>;
type BaseFields = Pick<RecordingMeta, 'id' | 'startedAt' | 'sampleRate' | 'seconds' | 'appVersion' | 'userAgent'>;

export interface RecordControl {
  /** Đang thu thì trả về số giây tính từ lúc bắt đầu thu theo đồng hồ âm thanh, không thu thì null. */
  now(): number | null;
  /** Mốc 0 của bản thu theo đồng hồ AudioContext. */
  t0(): number | null;
  setMic(mic: MicInput | null): void;
  /** Dừng và lưu nếu đang thu (ví dụ khi rời màn hình). */
  stop(): Promise<void>;
}

/**
 * Nút Thu: bấm để bắt đầu thu micro, bấm lần nữa để dừng và lưu kèm số đo. `collect` trả về số đo và cài đặt
 * lúc dừng; `onSaved` để làm mới danh sách.
 */
export function recordControl<K extends Kind>(
  kind: K,
  button: HTMLButtonElement,
  note: HTMLElement,
  hooks: { onStart?(): void; onStop?(): void; collect(seconds: number, t0: number): Body<K>; onSaved(): void },
): RecordControl {
  let mic: MicInput | null = null;
  let cap: Capture | null = null;
  let startedAt = '';
  let timer = 0;

  const idle = () => {
    button.textContent = '⏺ Thu lại';
    button.classList.remove('rec');
    button.setAttribute('aria-pressed', 'false');
  };
  idle();

  async function stop(): Promise<void> {
    if (!cap) return;
    const c = cap;
    cap = null;
    clearInterval(timer);
    const pcm = c.stop();
    idle();
    hooks.onStop?.();
    if (pcm.length < c.sampleRate * 0.5) {
      note.textContent = 'Bản thu ngắn quá nửa giây nên không lưu.';
      return;
    }
    const seconds = pcm.length / c.sampleRate;
    const meta = {
      id: newId(),
      kind,
      startedAt,
      sampleRate: c.sampleRate,
      seconds,
      appVersion: APP_VERSION,
      userAgent: navigator.userAgent,
      peaks: computePeaks(pcm),
      ...hooks.collect(seconds, c.t0),
    } as unknown as RecordingMeta;
    try {
      await saveRecording(meta, pcm);
      note.textContent = `Đã lưu bản thu ${fmtTime(seconds)} ở danh sách bên dưới.`;
      hooks.onSaved();
    } catch {
      note.textContent = 'Không lưu được bản thu. Có thể trình duyệt đang ở chế độ ẩn danh hoặc đầy bộ nhớ.';
    }
  }

  button.onclick = () => {
    if (cap) return void stop();
    if (!mic) {
      note.textContent = 'Bật micro ở trên cùng trước rồi bấm Thu lại.';
      return;
    }
    cap = startCapture(mic);
    startedAt = new Date().toISOString();
    hooks.onStart?.();
    button.classList.add('rec');
    button.setAttribute('aria-pressed', 'true');
    const tick = () => {
      if (!cap) return;
      button.textContent = `■ Dừng thu ${fmtTime(cap.seconds())}`;
      if (cap.full()) {
        note.textContent = 'Đã đủ 5 phút, app tự dừng thu.';
        void stop();
      }
    };
    tick();
    timer = window.setInterval(tick, 500);
    note.textContent = 'Đang thu. App ghi lại cả âm thanh lẫn kết quả đo để bạn xem lại.';
  };

  return {
    now: () => (cap ? audioContext().currentTime - cap.t0 : null),
    t0: () => cap?.t0 ?? null,
    setMic(m) {
      mic = m;
      if (!m) void stop();
    },
    stop,
  };
}

// ---------- danh sách bản thu ----------

function download(name: string, data: BlobPart, type: string): void {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

function measurementsJson(meta: RecordingMeta): string {
  return JSON.stringify({ ...meta, wav: `${fileBase(meta)}.wav` }, null, 1);
}

/** Dạng sóng từ biên độ từng đoạn, vẽ trong khung W×H, đối xứng quanh đường giữa. */
function wavePath(peaks: readonly number[], W: number, y0: number, h: number): string {
  if (!peaks.length) return '';
  const m = Math.max(0.02, ...peaks);
  const step = W / peaks.length;
  let top = '',
    bottom = '';
  peaks.forEach((p, i) => {
    const a = (p / m) * (h / 2);
    top += `${i ? 'L' : 'M'}${(i * step).toFixed(1)},${(y0 + h / 2 - a).toFixed(1)}`;
  });
  for (let i = peaks.length - 1; i >= 0; i--) {
    const a = (peaks[i] / m) * (h / 2);
    bottom += `L${(i * step).toFixed(1)},${(y0 + h / 2 + a).toFixed(1)}`;
  }
  return top + bottom + 'Z';
}

/** Hình dạng sóng nhỏ cho dòng tóm tắt của bản thu. */
export function waveThumb(peaks: readonly number[] | undefined): string {
  if (!peaks?.length) return '';
  return `<svg viewBox="0 0 400 40" preserveAspectRatio="none" class="wthumb" aria-hidden="true"><path d="${wavePath(peaks, 400, 2, 36)}" fill="var(--wood)" opacity="0.6"/></svg>`;
}

/**
 * Vẽ diễn biến bản thu: dạng sóng ở trên, dưới là đường độ lệch cent (lên dây) hoặc các ô nhịp đúng sai
 * (vòng hợp âm). Có vạch `.ph` để chạy theo khi nghe lại.
 */
export function timelineSvg(meta: RecordingMeta, peaks = meta.peaks ?? []): string {
  const W = 600;
  const WH = 50; // phần dạng sóng
  const H = WH + (meta.kind === 'tuner' ? 150 : 80);
  const x = (t: number) => (Math.max(0, Math.min(meta.seconds, t)) / meta.seconds) * W;
  let s = `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" class="tl" role="img" aria-label="Diễn biến bản thu">`;
  s += `<path d="${wavePath(peaks, W, 4, WH - 8)}" fill="var(--wood)" opacity="0.55"/>`;
  s += `<line x1="0" y1="${WH}" x2="${W}" y2="${WH}" stroke="var(--line)"/>`;
  if (meta.kind === 'tuner') {
    const inTune = meta.settings.inTuneCents;
    const top = WH,
      h = 150,
      mid = top + h / 2;
    const y = (c: number) => mid - (Math.max(-50, Math.min(50, c)) / 50) * (h / 2 - 8);
    s += `<rect x="0" y="${y(inTune)}" width="${W}" height="${y(-inTune) - y(inTune)}" fill="var(--ok)" opacity="0.18"/>`;
    s += `<line x1="0" y1="${mid}" x2="${W}" y2="${mid}" stroke="var(--ok)" stroke-width="1" vector-effect="non-scaling-stroke"/>`;
    for (const c of [-25, 25])
      s += `<line x1="0" y1="${y(c)}" x2="${W}" y2="${y(c)}" stroke="var(--line)" stroke-dasharray="3 4" vector-effect="non-scaling-stroke"/>`;
    let path = '';
    let pen = false;
    for (const f of meta.frames) {
      if (f.cents == null) {
        pen = false;
        continue;
      }
      path += `${pen ? 'L' : 'M'}${x(f.t).toFixed(1)},${y(f.cents).toFixed(1)}`;
      pen = true;
    }
    if (path)
      s += `<path d="${path}" fill="none" stroke="var(--acc)" stroke-width="2.5" vector-effect="non-scaling-stroke"/>`;
    else
      s += `<text x="${W / 2}" y="${mid - 6}" text-anchor="middle" font-size="13" fill="var(--mute)">Không có khung nào đo được cao độ</text>`;
    s += `<text x="4" y="${top + 13}" font-size="11" fill="var(--mute)">+50 cent</text><text x="4" y="${top + h - 4}" font-size="11" fill="var(--mute)">−50 cent</text>`;
  } else {
    const top = WH + 8;
    const barLen = meta.settings.bpm ? (60 / meta.settings.bpm) * 4 : 2;
    for (const b of meta.bars) {
      const fill =
        b.result === 'ontime'
          ? 'var(--ok)'
          : b.result === 'late'
            ? '#e0a23d'
            : b.result === 'miss'
              ? 'var(--acc)'
              : 'var(--line)';
      const x0 = x(b.t),
        x1 = x(b.t + barLen);
      s += `<rect x="${x0}" y="${top}" width="${Math.max(1, x1 - x0 - 1)}" height="36" rx="3" fill="${fill}" opacity="0.85"/>`;
      s += `<text x="${x0 + 3}" y="${top + 23}" font-size="12" fill="#fff">${b.chord}</text>`;
    }
    for (const st of meta.strums)
      s += `<line x1="${x(st.t)}" y1="${top + 42}" x2="${x(st.t)}" y2="${top + 62}" stroke="${st.type === 'success' ? 'var(--ok)' : 'var(--acc)'}" stroke-width="2" vector-effect="non-scaling-stroke"/>`;
    if (!meta.bars.length)
      s += `<text x="${W / 2}" y="${top + 23}" text-anchor="middle" font-size="13" fill="var(--mute)">Lúc thu chưa bấm Bắt đầu nên chưa có ô nhịp</text>`;
  }
  return (
    s +
    `<line class="ph" x1="0" y1="0" x2="0" y2="${H}" stroke="var(--ink)" stroke-width="2" vector-effect="non-scaling-stroke"/></svg>`
  );
}

function legend(meta: RecordingMeta): string {
  return meta.kind === 'tuner'
    ? 'Trên: dạng sóng. Dưới: kim lệch bao nhiêu cent theo thời gian, dải xanh là đã chuẩn.'
    : 'Trên: dạng sóng. Dưới: ô nhịp xanh đúng giờ, vàng lệch nhịp, đỏ trượt; vạch là lần gảy app nhận đúng (xanh) hoặc nhầm (đỏ).';
}

export interface RecordingList {
  refresh(): Promise<void>;
  stopPlayback(): void;
}

/** Danh sách bản thu của một loại: nghe lại, xem diễn biến, tải WAV và số đo, chia sẻ, xoá. */
export function recordingList(container: HTMLElement, kind: Kind): RecordingList {
  let items: RecordingMeta[] = [];
  let open: string | null = null;
  // trình phát cho bản thu đang mở (thẻ audio: có sẵn tạm dừng, tua, âm lượng của trình duyệt)
  let audio: HTMLAudioElement | null = null;
  let audioUrl = '';
  let raf = 0;

  function q<T extends Element>(sel: string): T | null {
    return open ? container.querySelector<T>(`[data-rec="${open}"] ${sel}`) : null;
  }

  function syncUi(): void {
    if (!audio || !open) return;
    const meta = items.find((m) => m.id === open);
    const dur = meta?.seconds || audio.duration || 1;
    const t = audio.currentTime;
    const xx = (Math.min(t, dur) / dur) * 600;
    const ph = q<SVGLineElement>('.ph');
    ph?.setAttribute('x1', String(xx));
    ph?.setAttribute('x2', String(xx));
    const pb = q<HTMLButtonElement>('[data-act="play"]');
    if (pb) pb.textContent = audio.paused ? '▶ Phát' : '⏸ Tạm dừng';
    const tm = q<HTMLElement>('.ptime');
    if (tm) tm.textContent = `${fmtTime(t)} / ${fmtTime(dur)}`;
  }

  function loop(): void {
    syncUi();
    if (audio && !audio.paused) raf = requestAnimationFrame(loop);
  }

  /** Dừng hẳn và bỏ trình phát (khi đóng bản thu, xoá, hoặc rời màn hình). */
  function stopPlayback(): void {
    cancelAnimationFrame(raf);
    if (audio) {
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
      audio = null;
    }
    if (audioUrl) URL.revokeObjectURL(audioUrl);
    audioUrl = '';
  }

  async function ensureAudio(meta: RecordingMeta): Promise<HTMLAudioElement | null> {
    if (audio) return audio;
    const pcm = await getAudio(meta.id);
    if (!pcm) return null;
    audioUrl = URL.createObjectURL(new Blob([encodeWav(pcm, meta.sampleRate)], { type: 'audio/wav' }));
    const a = new Audio(audioUrl);
    a.preload = 'auto';
    a.onplay = () => {
      cancelAnimationFrame(raf);
      loop();
    };
    a.onpause = a.onended = a.onseeked = () => syncUi();
    audio = a;
    if (!meta.peaks) {
      // bản thu cũ chưa có dạng sóng: tính lại rồi vẽ
      meta.peaks = computePeaks(pcm);
      const wrap = q<HTMLElement>('.tlwrap');
      if (wrap) wrap.innerHTML = timelineSvg(meta);
    }
    return a;
  }

  function render(): void {
    if (!items.length) {
      container.innerHTML = `<p class="hint">Chưa có bản thu nào. Bật micro rồi bấm ⏺ Thu lại.</p>`;
      return;
    }
    const canShare =
      typeof navigator.canShare === 'function' &&
      navigator.canShare({ files: [new File([''], 'a.wav', { type: 'audio/wav' })] });
    container.innerHTML = items
      .map((m) => {
        const when = new Date(m.startedAt).toLocaleString('vi-VN', {
          day: '2-digit',
          month: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
        });
        const line = m.kind === 'tuner' ? tunerLine(m.frames, m.settings.inTuneCents) : playLine(m.bars);
        const sub =
          m.kind === 'tuner'
            ? `La ${m.settings.a4} Hz`
            : `${m.settings.chords.slice(0, 8).join(' ')} · ${m.settings.bpm} BPM`;
        const isOpen = open === m.id;
        return `<li class="rec-item${isOpen ? ' open' : ''}" data-rec="${m.id}">
          <button class="rec-head" data-act="toggle" aria-expanded="${isOpen}">
            <span class="rec-title"><b>${when}</b> · ${fmtTime(m.seconds)} · ${sub}</span>
            <span class="rec-line">${line}</span>
            ${waveThumb(m.peaks)}
            <span class="rec-open">${isOpen ? 'Thu gọn ▴' : 'Xem biểu đồ và nghe lại ▾'}</span>
          </button>
          ${
            isOpen
              ? `<div class="rec-body">
            <div class="player">
              <button class="btn pri" data-act="play">▶ Phát</button>
              <button class="btn" data-act="stop">■ Dừng</button>
              <span class="ptime">0:00 / ${fmtTime(m.seconds)}</span>
            </div>
            <div class="tlwrap" data-act="seek" title="Bấm vào một chỗ để nghe từ đó">${timelineSvg(m)}</div>
            <p class="hint">${legend(m)} Bấm vào biểu đồ để nghe từ chỗ đó.</p>
            <div class="row">
              <button class="btn small" data-act="wav">Tải WAV</button>
              <button class="btn small" data-act="json">Tải số đo</button>
              ${canShare ? '<button class="btn small" data-act="share">Gửi đi</button>' : ''}
              <button class="btn small danger" data-act="del">Xoá</button>
            </div>
          </div>`
              : ''
          }
        </li>`;
      })
      .join('');
  }

  container.addEventListener('click', async (e) => {
    const t = e.target as Element;
    const actEl = t.closest<HTMLElement>('[data-act]');
    const row = t.closest<HTMLElement>('[data-rec]');
    if (!actEl || !row) return;
    const meta = items.find((m) => m.id === row.dataset.rec);
    if (!meta) return;
    switch (actEl.dataset.act) {
      case 'toggle':
        stopPlayback();
        open = open === meta.id ? null : meta.id;
        render();
        break;
      case 'play': {
        const a = await ensureAudio(meta);
        if (!a) break;
        if (a.paused) await a.play().catch(() => undefined);
        else a.pause();
        syncUi();
        break;
      }
      case 'stop':
        if (audio) {
          audio.pause();
          audio.currentTime = 0;
        }
        syncUi();
        break;
      case 'seek': {
        const svg = actEl.querySelector('svg')!;
        const r = svg.getBoundingClientRect();
        const ev = e as MouseEvent;
        const a = await ensureAudio(meta);
        if (!a) break;
        a.currentTime = Math.max(0, Math.min(meta.seconds, ((ev.clientX - r.left) / r.width) * meta.seconds));
        if (a.paused) await a.play().catch(() => undefined);
        syncUi();
        break;
      }
      case 'wav': {
        const pcm = await getAudio(meta.id);
        if (pcm) download(`${fileBase(meta)}.wav`, encodeWav(pcm, meta.sampleRate), 'audio/wav');
        break;
      }
      case 'json':
        download(`${fileBase(meta)}.json`, measurementsJson(meta), 'application/json');
        break;
      case 'share': {
        const pcm = await getAudio(meta.id);
        if (!pcm) break;
        const files = [
          new File([encodeWav(pcm, meta.sampleRate)], `${fileBase(meta)}.wav`, { type: 'audio/wav' }),
          new File([measurementsJson(meta)], `${fileBase(meta)}.json`, { type: 'application/json' }),
        ];
        try {
          await navigator.share({ files, title: 'Bản thu luyện guitar' });
        } catch {
          /* bạn đóng bảng chia sẻ */
        }
        break;
      }
      case 'del':
        if (!confirm('Xoá bản thu này? Không lấy lại được.')) break;
        stopPlayback();
        await deleteRecording(meta.id);
        if (open === meta.id) open = null;
        await refresh();
        break;
    }
  });

  async function refresh(): Promise<void> {
    try {
      items = (await listRecordings()).filter((m) => m.kind === kind);
    } catch {
      items = [];
      container.innerHTML = `<p class="hint">Trình duyệt này không cho lưu bản thu.</p>`;
      return;
    }
    // bản mới nhất mở sẵn, để thấy biểu đồ ngay sau khi thu
    if (items.length && (open == null || !items.some((m) => m.id === open))) open = items[0].id;
    stopPlayback();
    render();
  }

  void refresh();
  return { refresh, stopPlayback };
}
