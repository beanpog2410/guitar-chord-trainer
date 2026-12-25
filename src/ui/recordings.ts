import { audioContext, type MicInput } from '../audio/mic';
import { encodeWav, int16ToFloat32 } from '../audio/pcm';
import { startCapture, type Capture } from '../audio/recorder';
import {
  deleteRecording,
  fileBase,
  getAudio,
  listRecordings,
  newId,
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
  hooks: { onStart?(): void; collect(seconds: number, t0: number): Body<K>; onSaved(): void },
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

/** Vẽ diễn biến bản thu: đường độ lệch cent (lên dây) hoặc các ô nhịp đúng sai (vòng hợp âm). */
export function timelineSvg(meta: RecordingMeta): string {
  const W = 600,
    H = meta.kind === 'tuner' ? 160 : 90;
  const x = (t: number) => (Math.max(0, Math.min(meta.seconds, t)) / meta.seconds) * W;
  let s = `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" class="tl" role="img" aria-label="Diễn biến bản thu">`;
  if (meta.kind === 'tuner') {
    const inTune = meta.settings.inTuneCents;
    const y = (c: number) => H / 2 - (Math.max(-50, Math.min(50, c)) / 50) * (H / 2 - 6);
    s += `<rect x="0" y="${y(inTune)}" width="${W}" height="${y(-inTune) - y(inTune)}" fill="var(--ok)" opacity="0.18"/>`;
    s += `<line x1="0" y1="${H / 2}" x2="${W}" y2="${H / 2}" stroke="var(--ok)" stroke-width="1"/>`;
    for (const c of [-25, 25])
      s += `<line x1="0" y1="${y(c)}" x2="${W}" y2="${y(c)}" stroke="var(--line)" stroke-dasharray="3 4"/>`;
    let path = '';
    let prev: number | null = null;
    for (const f of meta.frames) {
      if (f.cents == null) {
        prev = null;
        continue;
      }
      path += `${prev == null ? 'M' : 'L'}${x(f.t).toFixed(1)},${y(f.cents).toFixed(1)}`;
      prev = f.cents;
    }
    s += `<path d="${path}" fill="none" stroke="var(--acc)" stroke-width="2" vector-effect="non-scaling-stroke"/>`;
    s += `<text x="4" y="12" font-size="11" fill="var(--mute)">+50</text><text x="4" y="${H - 3}" font-size="11" fill="var(--mute)">−50</text>`;
  } else {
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
      s += `<rect x="${x0}" y="22" width="${Math.max(1, x1 - x0 - 1)}" height="40" rx="3" fill="${fill}" opacity="0.85"/>`;
      s += `<text x="${x0 + 3}" y="47" font-size="12" fill="#fff">${b.chord}</text>`;
    }
    for (const st of meta.strums)
      s += `<line x1="${x(st.t)}" y1="66" x2="${x(st.t)}" y2="84" stroke="${st.type === 'success' ? 'var(--ok)' : 'var(--acc)'}" stroke-width="2" vector-effect="non-scaling-stroke"/>`;
    s += `<text x="4" y="14" font-size="11" fill="var(--mute)">Ô nhịp: xanh đúng giờ, vàng lệch nhịp, đỏ trượt · vạch dưới: lần gảy</text>`;
  }
  return (
    s +
    `<line class="ph" x1="0" y1="0" x2="0" y2="${H}" stroke="var(--ink)" stroke-width="2" vector-effect="non-scaling-stroke" visibility="hidden"/></svg>`
  );
}

export interface RecordingList {
  refresh(): Promise<void>;
  stopPlayback(): void;
}

/** Danh sách bản thu của một loại: nghe lại, xem diễn biến, tải WAV và số đo, chia sẻ, xoá. */
export function recordingList(container: HTMLElement, kind: Kind): RecordingList {
  let items: RecordingMeta[] = [];
  let open: string | null = null;
  let player: { src: AudioBufferSourceNode; id: string; start: number; offset: number; raf: number } | null = null;

  function stopPlayback(): void {
    if (!player) return;
    const p = player;
    player = null;
    p.src.onended = null;
    try {
      p.src.stop();
    } catch {
      /* đã dừng */
    }
    cancelAnimationFrame(p.raf);
    const ph = container.querySelector<SVGLineElement>(`[data-rec="${p.id}"] .ph`);
    ph?.setAttribute('visibility', 'hidden');
    const b = container.querySelector<HTMLButtonElement>(`[data-rec="${p.id}"] [data-act="play"]`);
    if (b) b.textContent = '▶ Nghe lại';
  }

  async function play(meta: RecordingMeta, from = 0): Promise<void> {
    stopPlayback();
    const pcm = await getAudio(meta.id);
    if (!pcm) return;
    const ctx = audioContext();
    const buf = ctx.createBuffer(1, pcm.length, meta.sampleRate);
    buf.getChannelData(0).set(int16ToFloat32(pcm));
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.connect(ctx.destination);
    src.start(0, from);
    const row = container.querySelector<HTMLElement>(`[data-rec="${meta.id}"]`);
    const ph = row?.querySelector<SVGLineElement>('.ph');
    const btn = row?.querySelector<HTMLButtonElement>('[data-act="play"]');
    if (btn) btn.textContent = '■ Dừng nghe';
    player = { src, id: meta.id, start: ctx.currentTime, offset: from, raf: 0 };
    const p = player;
    src.onended = () => stopPlayback();
    const step = () => {
      if (player !== p) return;
      const t = p.offset + ctx.currentTime - p.start;
      const xx = (Math.min(t, meta.seconds) / meta.seconds) * 600;
      ph?.setAttribute('x1', String(xx));
      ph?.setAttribute('x2', String(xx));
      ph?.setAttribute('visibility', 'visible');
      p.raf = requestAnimationFrame(step);
    };
    step();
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
            <b>${when}</b> · ${fmtTime(m.seconds)} · ${sub}<br><span>${line}</span>
          </button>
          ${
            isOpen
              ? `<div class="rec-body">
            <div class="tlwrap" data-act="seek" title="Bấm vào một chỗ để nghe từ đó">${timelineSvg(m)}</div>
            <div class="row">
              <button class="btn small" data-act="play">▶ Nghe lại</button>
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
      case 'play':
        if (player?.id === meta.id) stopPlayback();
        else await play(meta);
        break;
      case 'seek': {
        const svg = actEl.querySelector('svg')!;
        const r = svg.getBoundingClientRect();
        const ev = e as MouseEvent;
        await play(meta, Math.max(0, ((ev.clientX - r.left) / r.width) * meta.seconds));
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
    render();
  }

  void refresh();
  return { refresh, stopPlayback };
}
