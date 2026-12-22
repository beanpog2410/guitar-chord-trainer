import { audioContext, openMic, type MicInput } from '../audio/mic';
import { playChord } from '../audio/synth';
import { ChordRecognizer, type RecognizerEvent } from '../dsp/recognizer';
import { buildTemplate, DIFFICULTIES } from '../dsp/match';
import { ALL_CHORDS, CHORD_GROUPS, SWITCH_PAIRS, chordPitchClasses, getChord } from '../music/chords';
import { NOTE_NAMES } from '../music/notes';
import { store } from '../storage';
import { chordDiagram } from './diagram';

type Mode = 'single' | 'switch';

function el<T extends HTMLElement = HTMLElement>(id: string): T {
  const e = document.getElementById(id);
  if (!e) throw new Error(`Thiếu phần tử #${id}`);
  return e as T;
}

/** Màn hình luyện hợp âm: chọn hợp âm, nghe micro, chấm điểm. */
export function startPractice(): void {
  const templates = ALL_CHORDS.map(buildTemplate);
  const sel = new Set<string>(
    store.get<string[]>('sel', ['C', 'G', 'D', 'Em', 'Am']).filter((n) => templates.some((t) => t.name === n)),
  );
  if (!sel.size) sel.add('C');
  const stats = store.get<Record<string, number>>('stats', {});
  let best = store.get<number>('best', 0);

  const $pair = el<HTMLSelectElement>('pair');
  const $diff = el<HTMLSelectElement>('diff');
  const $repN = el<HTMLSelectElement>('repN');
  const $order = el<HTMLSelectElement>('order');
  const $gate = el<HTMLInputElement>('gate');

  let mode: Mode = 'single';
  let queue: string[] = [];
  let target = 'C';
  let reps = 0;
  let swCount = 0;
  let swEnd = 0;
  let swTimer: number | undefined;
  let mic: MicInput | null = null;
  let rec: ChordRecognizer | null = null;

  const pair = (): [string, string] => $pair.value.split(',') as [string, string];

  function setStatus(t: string, cls = ''): void {
    const s = el('status');
    s.textContent = t;
    s.className = 'status ' + cls;
  }

  function setTarget(name: string): void {
    target = name;
    if (rec) {
      rec.target = name;
      rec.cancel();
    }
  }

  function renderGroups(): void {
    el('groups').innerHTML = CHORD_GROUPS.map(
      (g, gi) =>
        `<div class="grp"><h3>${g.name}<button data-g="${gi}">chọn cả nhóm</button></h3><div class="chips">${g.chords
          .map(
            ({ name: n }) =>
              `<button class="chip${sel.has(n) ? ' on' : ''}" data-c="${n}" aria-pressed="${sel.has(n)}">${n}${stats[n] ? `<small>${stats[n]}</small>` : ''}</button>`,
          )
          .join('')}</div></div>`,
    ).join('');
    const cur = $pair.value;
    $pair.innerHTML = SWITCH_PAIRS.map((p) => `<option value="${p.join(',')}">${p[0]} ↔ ${p[1]}</option>`).join('');
    if (cur) $pair.value = cur;
  }

  function show(): void {
    const c = getChord(target);
    el('cname').textContent = c.name;
    el('svg').innerHTML = chordDiagram(c);
    const need = mode === 'single' ? +$repN.value : 0;
    el('reps').innerHTML = Array.from({ length: need }, (_, i) => `<i class="${i < reps ? 'on' : ''}"></i>`).join('');
    el('next').textContent = mode === 'single' && queue.length ? 'Tiếp theo: ' + queue[0] : '';
    const pcs = chordPitchClasses(c);
    document.querySelectorAll('.col').forEach((e, i) => e.classList.toggle('exp', pcs.has(i)));
  }

  function nextChord(): void {
    if (!queue.length) {
      const l = [...sel];
      if ($order.value === 'rand') {
        for (let i = l.length - 1; i > 0; i--) {
          const j = (Math.random() * (i + 1)) | 0;
          [l[i], l[j]] = [l[j], l[i]];
        }
        if (l.length > 1 && l[0] === target) l.push(l.shift()!);
      }
      queue = l;
    }
    setTarget(queue.shift()!);
    reps = 0;
    show();
  }

  function setMode(m: Mode): void {
    mode = m;
    document
      .querySelectorAll<HTMLElement>('[data-mode]')
      .forEach((b) => b.classList.toggle('pri', b.dataset.mode === m));
    el('timerRow').hidden = m !== 'switch';
    el('startSw').hidden = m !== 'switch';
    el('skip').hidden = m === 'switch';
    clearInterval(swTimer);
    swEnd = 0;
    if (m === 'switch') {
      setTarget(pair()[0]);
      el('timer').textContent = '60';
      el('sw').textContent = '0';
      el('best').textContent = String(best);
      setStatus('Bấm Bắt đầu, rồi đổi qua lại giữa hai hợp âm càng nhanh càng tốt.');
      show();
    } else {
      queue = [];
      nextChord();
      setStatus(mic ? 'Gảy hợp âm ' + target + '.' : 'Bật micro rồi gảy hợp âm.');
    }
  }

  function success(): void {
    stats[target] = (stats[target] ?? 0) + 1;
    store.set('stats', stats);
    const st = el('stage');
    st.classList.remove('flash');
    void st.offsetWidth;
    st.classList.add('flash');
    if (mode === 'switch') {
      if (!swEnd) {
        setStatus('Đúng rồi! Bấm Bắt đầu để tính giờ.', 'ok');
        return;
      }
      swCount++;
      el('sw').textContent = String(swCount);
      const [a, b] = pair();
      setTarget(target === a ? b : a);
      show();
      setStatus('Đúng! Giờ chuyển sang ' + target + '.', 'ok');
      return;
    }
    reps++;
    show();
    if (reps >= +$repN.value) {
      setStatus('Tuyệt! ' + target + ' xong.', 'ok');
      setTimeout(() => {
        nextChord();
        setStatus('Gảy hợp âm ' + target + '.');
      }, 900);
    } else setStatus(`Đúng rồi! Còn ${+$repN.value - reps} lần nữa.`, 'ok');
    renderGroups();
  }

  // ---------- sự kiện giao diện ----------
  el('groups').addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    const c = t.closest<HTMLElement>('[data-c]'),
      g = t.closest<HTMLElement>('[data-g]');
    if (c) {
      const n = c.dataset.c!;
      if (sel.has(n)) {
        if (sel.size > 1) sel.delete(n);
      } else sel.add(n);
    }
    if (g) {
      const l = CHORD_GROUPS[+g.dataset.g!].chords.map((x) => x.name);
      const all = l.every((n) => sel.has(n));
      l.forEach((n) => (all ? sel.delete(n) : sel.add(n)));
      if (!sel.size) sel.add(l[0]);
    }
    store.set('sel', [...sel]);
    renderGroups();
    if (mode === 'single' && !sel.has(target)) nextChord();
  });
  el('modeRow').addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-mode]');
    if (b) setMode(b.dataset.mode as Mode);
  });
  $pair.onchange = () => mode === 'switch' && setMode('switch');
  $repN.onchange = () => show();
  $diff.onchange = () => rec && (rec.difficulty = DIFFICULTIES[+$diff.value]);
  $gate.oninput = () => rec && (rec.gate = +$gate.value);
  el('skip').onclick = () => {
    nextChord();
    setStatus('Gảy hợp âm ' + target + '.');
  };
  el('startSw').onclick = () => {
    if (!mic) {
      setStatus('Hãy bật micro trước.', 'bad');
      return;
    }
    swCount = 0;
    el('sw').textContent = '0';
    setTarget(pair()[0]);
    show();
    swEnd = performance.now() + 60000;
    setStatus('Bắt đầu! Gảy ' + target + '.');
    clearInterval(swTimer);
    swTimer = window.setInterval(() => {
      const r = Math.max(0, Math.ceil((swEnd - performance.now()) / 1000));
      el('timer').textContent = String(r);
      if (!r) {
        clearInterval(swTimer);
        swEnd = 0;
        if (swCount > best) {
          best = swCount;
          store.set('best', best);
          el('best').textContent = String(best);
          setStatus(`Hết giờ: ${swCount} lần, kỷ lục mới!`, 'ok');
        } else setStatus(`Hết giờ: ${swCount} lần chuyển.`);
      }
    }, 250);
  };
  el('play').onclick = () => playChord(audioContext(), getChord(target));

  // ---------- nghe micro ----------
  el('chroma').innerHTML = NOTE_NAMES.map(
    (n) => `<div class="col"><div class="bar"></div><span>${n}</span></div>`,
  ).join('');
  const bars = [...document.querySelectorAll<HTMLElement>('.bar')];
  const $mic = el('mic');

  function onEvent(ev: RecognizerEvent): void {
    if (ev.type === 'success') success();
    else if (ev.type === 'miss')
      setStatus(
        ev.heardAs
          ? `Chưa đúng, nghe giống ${ev.heardAs}. Thử lại ${target} nhé.`
          : `Chưa rõ, gảy lại ${target} đều tay hơn.`,
        'bad',
      );
    else if (ev.type === 'reset') bars.forEach((b) => (b.style.height = '2%'));
  }

  function loop(): void {
    if (!mic || !rec) return;
    requestAnimationFrame(loop);
    const evs = rec.process(mic.read(), performance.now());
    el('lvl').style.width = Math.min(100, (rec.level / 0.1) * 100) + '%';
    el('gateMark').style.left = Math.min(100, (rec.gate / 0.1) * 100) + '%';
    if (rec.listening) {
      const mx = Math.max(...rec.chroma) || 1;
      rec.chroma.forEach((x, i) => (bars[i].style.height = Math.max(2, (x / mx) * 100) + '%'));
    }
    evs.forEach(onEvent);
  }

  $mic.onclick = async () => {
    if (mic) {
      mic.stop();
      mic = null;
      rec = null;
      $mic.textContent = 'Bật micro';
      $mic.classList.remove('on');
      return;
    }
    try {
      mic = await openMic();
      rec = new ChordRecognizer({
        sampleRate: mic.sampleRate,
        templates,
        gate: +$gate.value,
        difficulty: DIFFICULTIES[+$diff.value],
      });
      rec.target = target;
      $mic.textContent = 'Micro đang bật';
      $mic.classList.add('on');
      setStatus(mode === 'switch' ? 'Micro sẵn sàng. Bấm Bắt đầu.' : 'Gảy hợp âm ' + target + '.');
      loop();
    } catch {
      mic = null;
      setStatus('Không mở được micro. Hãy cho phép trình duyệt dùng micro rồi thử lại.', 'bad');
    }
  };

  renderGroups();
  setMode('single');
}
