import { audioContext, type MicInput } from '../audio/mic';
import { barEvents, Transport, type BarInfo, type Parts } from '../audio/backing';
import { buildTemplate, DIFFICULTIES } from '../dsp/match';
import { ChordRecognizer, type RecognizerEvent } from '../dsp/recognizer';
import { ALL_CHORDS } from '../music/chords';
import { LIBRARY_BY_NAME } from '../music/library';
import { PROGRESSIONS, parseCustom, progressionChords } from '../music/progressions';
import { STYLES, STYLE_BY_ID, type Style } from '../music/styles';
import { ROOT_NAMES, keyName } from '../music/theory';
import type { PlayStrum } from '../recordings';
import { store } from '../storage';
import { chordDiagram } from './diagram';
import { rms } from '../dsp/chroma';
import { LiveChart } from './livechart';
import { recordControl, recordingList } from './recordings';
import type { View } from './view';

/** Đổi đúng hợp âm trong khoảng này quanh phách đầu ô nhịp thì tính là đúng giờ (giây). */
export const ON_TIME_WINDOW = 0.15;

type BarResult = 'ontime' | 'late' | 'miss';

interface ScheduledBar extends BarInfo {
  chord: string;
  pass: number;
  result?: BarResult;
}

/**
 * Chấm một ô nhịp: có lần gảy được nhận đúng hợp âm, và lần gảy đó cách phách đầu ô nhịp
 * không quá `window` giây thì đúng giờ; nhận đúng nhưng lệch hơn thì trễ; không nhận được thì trượt.
 */
export function judgeBar(barTime: number, strumTimes: readonly number[], window = ON_TIME_WINDOW): BarResult {
  if (!strumTimes.length) return 'miss';
  return strumTimes.some((t) => Math.abs(t - barTime) <= window) ? 'ontime' : 'late';
}

function el<T extends HTMLElement = HTMLElement>(id: string): T {
  return document.getElementById(id) as T;
}

/** Màn hình chơi theo vòng hợp âm với metronome và nhạc nền tự sinh. */
export function startPlay(): View {
  const $key = el<HTMLSelectElement>('pKey');
  const $prog = el<HTMLSelectElement>('pProg');
  const $custom = el<HTMLInputElement>('pCustom');
  const $style = el<HTMLSelectElement>('pStyle');
  const $bpm = el<HTMLInputElement>('pBpm');
  const $bars = el<HTMLSelectElement>('pBars');
  const $auto = el<HTMLInputElement>('pAuto');
  const partBoxes = {
    click: el<HTMLInputElement>('pClick'),
    drums: el<HTMLInputElement>('pDrums'),
    bass: el<HTMLInputElement>('pBass'),
    pad: el<HTMLInputElement>('pPad'),
  };

  $key.innerHTML = ROOT_NAMES.map((n, i) => `<option value="${i}">${n}</option>`).join('');
  $prog.innerHTML =
    PROGRESSIONS.map((p) => `<option value="${p.id}">${p.label}</option>`).join('') +
    '<option value="custom">Tự nhập vòng hợp âm…</option>';
  $style.innerHTML = STYLES.map((s) => `<option value="${s.id}">${s.label}</option>`).join('');
  const saved = store.get('play', {
    key: 7,
    prog: 'pop',
    custom: 'C G Am F',
    style: 'pop',
    bpm: 80,
    bars: 1,
    auto: false,
  });
  $key.value = String(saved.key);
  $prog.value = saved.prog;
  $custom.value = saved.custom;
  $style.value = saved.style;
  $bpm.value = String(saved.bpm);
  $bars.value = String(saved.bars);
  $auto.checked = saved.auto;

  let mic: MicInput | null = null;
  let rec: ChordRecognizer | null = null;
  let transport: Transport | null = null;
  let chords: string[] = [];
  let bars: ScheduledBar[] = [];
  let strums = new Map<number, number[]>(); // ô nhịp → các lần gảy được nhận đúng
  let currentBar = -1;
  let lastPassReported = -1;
  let recStrums: PlayStrum[] = [];
  const list = recordingList(el('pRecList'), 'play');
  const $live = el<HTMLCanvasElement>('pLive');
  const live = new LiveChart($live, 'play');
  const recorder = recordControl('play', el<HTMLButtonElement>('pRec'), el('pRecNote'), {
    onStart: () => {
      recStrums = [];
      list.stopPlayback();
      $live.hidden = false;
      live.reset();
    },
    onStop: () => {
      live.stop();
      $live.hidden = true;
    },
    collect: (seconds, t0) => {
      return {
        settings: {
          bpm: +$bpm.value,
          style: style().id,
          chords: [...chords],
          difficulty: rec?.difficulty.label ?? DIFFICULTIES[0].label,
          windowSeconds: ON_TIME_WINDOW,
        },
        bars: bars
          .filter((b) => b.time - t0 >= -0.05 && b.time - t0 <= seconds)
          .map((b) => ({ index: b.index, chord: b.chord, t: +(b.time - t0).toFixed(3), result: b.result ?? null })),
        strums: recStrums,
      };
    },
    onSaved: () => void list.refresh(),
  });

  function save(): void {
    store.set('play', {
      key: +$key.value,
      prog: $prog.value,
      custom: $custom.value,
      style: $style.value,
      bpm: +$bpm.value,
      bars: +$bars.value,
      auto: $auto.checked,
    });
  }

  const style = (): Style => STYLE_BY_ID.get($style.value) ?? STYLES[0];
  const parts = (): Parts => ({
    click: partBoxes.click.checked,
    drums: partBoxes.drums.checked,
    bass: partBoxes.bass.checked,
    pad: partBoxes.pad.checked,
  });

  function computeChords(): void {
    $custom.hidden = $prog.value !== 'custom';
    $key.disabled = $prog.value === 'custom';
    let list: string[];
    let note = '';
    if ($prog.value === 'custom') {
      const r = parseCustom($custom.value);
      list = r.chords;
      if (r.unknown.length) note = `Chưa có trong thư viện: ${r.unknown.join(', ')}`;
    } else {
      const p = PROGRESSIONS.find((x) => x.id === $prog.value)!;
      list = progressionChords(p, +$key.value);
      note = `Giọng ${keyName(+$key.value, p.mode)}`;
    }
    const per = +$bars.value || 1;
    chords = list.flatMap((c) => Array<string>(per).fill(c));
    el('pNote').textContent = note;
    renderRow(-1);
    showChord(chords[0] ?? null, chords[1] ?? null);
    if (rec) rec.setTemplates(templatesFor());
  }

  function templatesFor() {
    const names = new Set([...ALL_CHORDS.map((c) => c.name), ...chords]);
    return [...names]
      .filter((n) => LIBRARY_BY_NAME.has(n))
      .map((n) => buildTemplate(LIBRARY_BY_NAME.get(n)!.shapes[0]));
  }

  function renderRow(active: number): void {
    const byIndex = new Map(bars.filter((b) => b.result).map((b) => [b.index % Math.max(1, chords.length), b.result!]));
    el('pRow').innerHTML = chords
      .map((c, i) => {
        const r = byIndex.get(i);
        return `<span class="pbar${i === active ? ' on' : ''}${r ? ' ' + r : ''}">${c}</span>`;
      })
      .join('');
  }

  function showChord(cur: string | null, next: string | null): void {
    el('pChord').textContent = cur ?? '–';
    el('pNext').textContent = next ? `Tiếp: ${next}` : '';
    const lib = cur ? LIBRARY_BY_NAME.get(cur) : undefined;
    el('pDia').innerHTML = lib ? chordDiagram(lib.shapes[0]) : '';
  }

  function renderStrum(step: number): void {
    const st = style();
    el('pStrum').innerHTML = [...st.strum]
      .map((ch, i) => {
        const sym = ch === 'D' ? '↓' : ch === 'U' ? '↑' : '·';
        const beat = i % (st.steps / st.beats) === 0;
        return `<span class="st${i === step ? ' on' : ''}${beat ? ' beat' : ''}">${sym}</span>`;
      })
      .join('');
    el('pTip').textContent = st.tip;
  }

  function start(): void {
    if (!chords.length) {
      el('pStatus').textContent = 'Chưa có hợp âm nào trong vòng.';
      return;
    }
    const ctx = audioContext();
    bars = [];
    strums = new Map();
    currentBar = -1;
    lastPassReported = -1;
    const st = style();
    transport?.stop();
    transport = new Transport(
      ctx,
      st,
      +$bpm.value,
      (i) => {
        const name = chords[i % chords.length];
        const lib = LIBRARY_BY_NAME.get(name)!;
        return barEvents(st, transport?.bpm ?? +$bpm.value, lib.root, lib.shapes[0], parts());
      },
      (b) => bars.push({ ...b, chord: chords[b.index % chords.length], pass: Math.floor(b.index / chords.length) }),
    );
    transport.start(60 / +$bpm.value); // chừa một phách để bạn đặt tay
    el('pStart').textContent = 'Dừng';
    el('pStatus').textContent = mic ? 'Chơi theo nhạc nền. App chấm mỗi ô nhịp.' : 'Đang phát. Bật micro để app chấm.';
    requestAnimationFrame(uiLoop);
  }

  function stop(): void {
    transport?.stop();
    transport = null;
    el('pStart').textContent = 'Bắt đầu';
    renderStrum(-1);
  }

  /** Cập nhật hợp âm hiện tại, hình gảy và kết quả theo đồng hồ âm thanh. */
  function uiLoop(): void {
    if (!transport) return;
    requestAnimationFrame(uiLoop);
    const now = transport.ctx.currentTime;
    const st = style();
    // ô nhịp đang chơi, và ô sắp tới (đổi mục tiêu chấm sớm hơn phách đầu một chút)
    const playing = [...bars].reverse().find((b) => b.time <= now);
    const upcoming = bars.find((b) => b.time > now);
    if (playing && playing.index !== currentBar) {
      currentBar = playing.index;
      renderRow(playing.index % chords.length);
      showChord(playing.chord, chords[(playing.index + 1) % chords.length]);
      // chấm ô nhịp trước
      const prev = bars.find((b) => b.index === playing.index - 1);
      if (prev && rec) {
        prev.result = judgeBar(prev.time, strums.get(prev.index) ?? []);
        renderRow(playing.index % chords.length);
      }
      reportPass(playing);
    }
    if (rec) {
      const tgt = upcoming && upcoming.time - now < ON_TIME_WINDOW + 0.05 ? upcoming : playing;
      if (tgt && rec.target !== tgt.chord) rec.target = tgt.chord;
    }
    if (playing) {
      const pos = (now - playing.time) / transport.barSeconds;
      renderStrum(Math.min(st.steps - 1, Math.floor(pos * st.steps)));
    }
  }

  function reportPass(playing: ScheduledBar): void {
    const pass = playing.pass - 1;
    if (pass < 0 || pass === lastPassReported || !rec) return;
    lastPassReported = pass;
    const done = bars.filter((b) => b.pass === pass && b.result);
    const ok = done.filter((b) => b.result === 'ontime').length;
    const late = done.filter((b) => b.result === 'late').length;
    el('pStatus').textContent =
      `Lượt ${pass + 1}: ${ok}/${done.length} ô nhịp đổi đúng giờ${late ? `, ${late} ô đúng hợp âm nhưng lệch nhịp` : ''}.`;
    if ($auto.checked && done.length && ok / done.length >= 0.8 && transport) {
      const bpm = Math.min(200, +$bpm.value + 4);
      $bpm.value = String(bpm);
      el('pBpmVal').textContent = String(bpm);
      transport.bpm = bpm;
      el('pStatus').textContent += ` Tăng tempo lên ${bpm}.`;
      save();
    }
  }

  function onEvent(e: RecognizerEvent): void {
    const t0 = recorder.t0();
    if (t0 != null && (e.type === 'success' || e.type === 'miss')) {
      const at = (e.type === 'success' ? e.strumTime : e.time) / 1000 - t0;
      live.mark(at, e.type === 'success', e.type === 'success' ? e.target : (e.heardAs ?? '?'));
      recStrums.push({
        t: +at.toFixed(3),
        chord: e.target,
        type: e.type,
        ...(e.type === 'miss' ? { heardAs: e.heardAs } : {}),
      });
    }
    if (e.type !== 'success') return;
    // gán lần gảy cho ô nhịp có phách đầu gần nhất và đúng hợp âm đó
    // lần gảy được phát hiện trễ hơn tiếng gảy thật khoảng nửa đoạn đo âm lượng (≈ 20 ms)
    const t = e.strumTime / 1000 - 0.02;
    const cand = bars
      .filter((b) => b.chord === e.target && Math.abs(b.time - t) < (transport?.barSeconds ?? 2))
      .sort((a, b) => Math.abs(a.time - t) - Math.abs(b.time - t))[0];
    if (cand) strums.set(cand.index, [...(strums.get(cand.index) ?? []), t]);
  }

  // ---------- sự kiện ----------
  for (const e of [$key, $prog, $bars])
    e.onchange = () => {
      computeChords();
      save();
    };
  $custom.oninput = () => {
    computeChords();
    save();
  };
  $style.onchange = () => {
    const st = style();
    $bpm.value = String(st.bpm);
    el('pBpmVal').textContent = String(st.bpm);
    renderStrum(-1);
    save();
    if (transport) start();
  };
  $bpm.oninput = () => {
    el('pBpmVal').textContent = $bpm.value;
    if (transport) transport.bpm = +$bpm.value;
    save();
  };
  $auto.onchange = save;
  el('pStart').onclick = () => (transport ? stop() : start());

  el('pBpmVal').textContent = $bpm.value;
  computeChords();
  renderStrum(-1);

  return {
    onMic(m) {
      mic = m;
      recorder.setMic(m);
      rec = m
        ? new ChordRecognizer({ sampleRate: m.sampleRate, templates: templatesFor(), difficulty: DIFFICULTIES[0] })
        : null;
    },
    onFrame(window) {
      const tr = recorder.now();
      if (tr != null) live.push(tr, rms(window, Math.max(0, window.length - 2048)));
      if (!rec || !transport) return;
      // dùng chung đồng hồ AudioContext với nhạc nền để so thời điểm gảy với phách
      const evs = rec.process(window, transport.ctx.currentTime * 1000);
      evs.forEach(onEvent);
    },
    onShow(visible) {
      if (!visible) {
        stop();
        void recorder.stop();
        list.stopPlayback();
      }
    },
  };
}
