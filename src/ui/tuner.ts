import type { MicInput } from '../audio/mic';
import { rms } from '../dsp/chroma';
import { yin } from '../dsp/yin';
import { noteNameWithOctave } from '../music/notes';
import { TUNINGS, nearestNote, nearestString, type Tuning } from '../music/tunings';
import type { TunerFrame } from '../recordings';
import { store } from '../storage';
import { LiveChart } from './livechart';
import { recordControl, recordingList } from './recordings';
import type { View } from './view';

/** Trong khoảng này (cent) coi là đã chuẩn. */
export const IN_TUNE_CENTS = 3;

/**
 * Làm mượt kết quả đo: bỏ khung yếu hoặc không rõ cao độ, lấy trung vị 5 khung gần nhất
 * rồi làm mượt hàm mũ, để kim đứng yên thay vì rung.
 */
export class PitchTracker {
  private recent: number[] = [];
  private smooth = 0;
  private lastGood = -Infinity;
  gate = 0.008;
  minClarity = 0.85;
  /** Kết quả YIN của khung gần nhất, chưa làm mượt (để ghi vào bản thu). */
  lastRaw: { freq: number; clarity: number } | null = null;
  lastLevel = 0;

  /** Trả về tần số đã làm mượt, hoặc null nếu không có nốt rõ. */
  push(buf: Float32Array, sampleRate: number, now: number): number | null {
    const level = rms(buf);
    this.lastLevel = level;
    this.lastRaw = null;
    if (level > this.gate) {
      const p = yin(buf, sampleRate);
      if (p) this.lastRaw = { freq: p.freq, clarity: p.clarity };
      if (p && p.clarity >= this.minClarity) {
        // nhảy sang nốt khác hẳn (quá 1 nửa cung): bắt đầu lại
        if (this.recent.length && Math.abs(12 * Math.log2(p.freq / this.recent[this.recent.length - 1])) > 1) {
          this.recent = [];
          this.smooth = 0;
        }
        this.recent.push(p.freq);
        if (this.recent.length > 5) this.recent.shift();
        const med = [...this.recent].sort((a, b) => a - b)[this.recent.length >> 1];
        this.smooth = this.smooth ? this.smooth * 0.7 + med * 0.3 : med;
        this.lastGood = now;
      }
    }
    if (now - this.lastGood > 600) {
      this.recent = [];
      this.smooth = 0;
      return null;
    }
    return this.smooth || null;
  }
}

function el<T extends HTMLElement = HTMLElement>(id: string): T {
  return document.getElementById(id) as T;
}

/** Vẽ kim lệch cent: -50 đến +50 cent trên một cung tròn. */
function gauge(cents: number | null): string {
  const W = 300,
    H = 170,
    cx = 150,
    cy = 158,
    r = 130;
  const ang = (c: number) => ((Math.max(-50, Math.min(50, c)) / 50) * 70 * Math.PI) / 180;
  const pt = (c: number, rr: number) => [cx + rr * Math.sin(ang(c)), cy - rr * Math.cos(ang(c))];
  let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Kim lệch cao độ">`;
  for (let c = -50; c <= 50; c += 10) {
    const [x1, y1] = pt(c, r),
      [x2, y2] = pt(c, c === 0 ? r - 22 : r - 12);
    s += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${c === 0 ? 'var(--ok)' : 'var(--mute)'}" stroke-width="${c === 0 ? 4 : 2}"/>`;
  }
  const [lx, ly] = pt(-50, r + 14),
    [rx, ry] = pt(50, r + 14);
  s += `<text x="${lx}" y="${ly}" text-anchor="middle" font-size="12" fill="var(--mute)">−50</text>`;
  s += `<text x="${rx}" y="${ry}" text-anchor="middle" font-size="12" fill="var(--mute)">+50</text>`;
  if (cents != null) {
    const [nx, ny] = pt(cents, r - 6);
    const ok = Math.abs(cents) <= IN_TUNE_CENTS;
    s += `<line x1="${cx}" y1="${cy}" x2="${nx}" y2="${ny}" stroke="${ok ? 'var(--ok)' : 'var(--acc)'}" stroke-width="4" stroke-linecap="round"/>`;
  }
  s += `<circle cx="${cx}" cy="${cy}" r="7" fill="var(--ink)"/>`;
  return s + '</svg>';
}

/** Màn hình lên dây: tự nhận dây đang gảy, kim lệch theo cent. */
export function startTuner(): View {
  const $tuning = el<HTMLSelectElement>('tuning');
  const $a4 = el<HTMLInputElement>('a4');
  const $auto = el<HTMLInputElement>('autoString');
  $tuning.innerHTML = TUNINGS.map((t) => `<option value="${t.id}">${t.label}</option>`).join('');
  $tuning.value = store.get('tuning', 'standard');
  $a4.value = String(store.get('a4', 440));
  let tuning: Tuning = TUNINGS.find((t) => t.id === $tuning.value) ?? TUNINGS[0];
  let a4 = +$a4.value || 440;
  let selected: number | null = null; // dây chọn tay khi tắt tự nhận
  const done = new Set<number>();
  const tracker = new PitchTracker();
  let mic: MicInput | null = null;
  // kết quả hiển thị gần nhất, để ghi vào bản thu
  let shownCents: number | null = null;
  let shownString: number | null = null;
  let frames: TunerFrame[] = [];
  const list = recordingList(el('tRecList'), 'tuner');
  const $live = el<HTMLCanvasElement>('tLive');
  const live = new LiveChart($live, 'tuner', IN_TUNE_CENTS);
  const recorder = recordControl('tuner', el<HTMLButtonElement>('tRec'), el('tRecNote'), {
    onStart: () => {
      frames = [];
      list.stopPlayback();
      $live.hidden = false;
      live.reset();
    },
    onStop: () => {
      live.stop();
      $live.hidden = true;
    },
    collect: () => ({
      settings: {
        a4,
        tuning: tuning.id,
        inTuneCents: IN_TUNE_CENTS,
        autoString: $auto.checked,
        selectedString: selected == null ? null : 6 - selected,
      },
      frames,
    }),
    onSaved: () => void list.refresh(),
  });

  function renderStrings(active: number | null): void {
    el('tStrings').innerHTML = tuning.strings
      .map((m, i) => {
        const cls = [i === active ? 'on' : '', done.has(i) ? 'done' : ''].join(' ');
        return `<button class="chip ${cls}" data-s="${i}" aria-pressed="${i === active}">${6 - i}<br><small class="nn">${noteNameWithOctave(m)}</small></button>`;
      })
      .join('');
  }

  function show(freq: number | null): void {
    shownCents = null;
    shownString = null;
    if (freq == null) {
      el('tNote').textContent = '–';
      el('tCents').textContent = mic ? 'Gảy một dây' : 'Bật micro để lên dây';
      el('tCents').className = 'status';
      el('gauge').innerHTML = gauge(null);
      el('tFreq').textContent = '';
      return;
    }
    let label: string, cents: number, active: number | null;
    if ($auto.checked || selected == null) {
      const r = nearestString(freq, tuning, a4);
      if (Math.abs(r.cents) > 300) {
        const n = nearestNote(freq, a4);
        label = n.noteLabel;
        cents = n.cents;
        active = null;
      } else {
        label = `Dây ${r.stringNumber} · ${r.noteLabel}`;
        cents = r.cents;
        active = r.index;
      }
    } else {
      const target = tuning.strings[selected];
      cents = 1200 * Math.log2(freq / (a4 * 2 ** ((target - 69) / 12)));
      label = `Dây ${6 - selected} · ${noteNameWithOctave(target)}`;
      active = selected;
    }
    el('tNote').textContent = label;
    shownCents = cents;
    shownString = active == null ? null : 6 - active;
    const ok = Math.abs(cents) <= IN_TUNE_CENTS;
    if (ok && active != null) done.add(active);
    el('tCents').textContent = ok
      ? 'Chuẩn rồi'
      : `${cents > 0 ? '+' : '−'}${Math.abs(cents).toFixed(0)} cent · ${cents > 0 ? 'cao, nới dây ra' : 'thấp, căng dây lên'}`;
    el('tCents').className = 'status ' + (ok ? 'ok' : 'bad');
    el('gauge').innerHTML = gauge(cents);
    el('tFreq').textContent = `${freq.toFixed(1)} Hz`;
    renderStrings(active);
  }

  $tuning.onchange = () => {
    tuning = TUNINGS.find((t) => t.id === $tuning.value) ?? TUNINGS[0];
    store.set('tuning', tuning.id);
    done.clear();
    renderStrings(null);
  };
  $a4.onchange = () => {
    a4 = Math.min(450, Math.max(430, +$a4.value || 440));
    $a4.value = String(a4);
    store.set('a4', a4);
  };
  el('tStrings').addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-s]');
    if (!b) return;
    selected = +b.dataset.s!;
    $auto.checked = false;
    renderStrings(selected);
  });
  $auto.onchange = () => {
    if ($auto.checked) selected = null;
  };

  renderStrings(null);
  show(null);

  return {
    onMic(m) {
      mic = m;
      recorder.setMic(m);
      show(null);
    },
    onFrame(window, now) {
      if (!mic) return;
      // YIN chỉ cần khoảng 4096 mẫu cuối (đủ cho 2 chu kỳ của nốt thấp nhất)
      const n = Math.min(window.length, mic.sampleRate > 50000 ? 8192 : 4096);
      const hz = tracker.push(window.subarray(window.length - n), mic.sampleRate, now);
      show(hz);
      const t = recorder.now();
      if (t != null) live.push(t, tracker.lastLevel, shownCents);
      if (t != null)
        frames.push({
          t: +t.toFixed(3),
          raw: tracker.lastRaw ? +tracker.lastRaw.freq.toFixed(3) : null,
          clarity: tracker.lastRaw ? +tracker.lastRaw.clarity.toFixed(3) : null,
          hz: hz == null ? null : +hz.toFixed(3),
          cents: shownCents == null ? null : +shownCents.toFixed(2),
          string: shownString,
          level: +tracker.lastLevel.toFixed(5),
        });
    },
    onShow(visible) {
      if (!visible) {
        void recorder.stop();
        list.stopPlayback();
      }
    },
  };
}
