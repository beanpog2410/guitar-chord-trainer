import { audioContext, type MicInput } from '../audio/mic';
import { playChord } from '../audio/synth';
import { ChordRecognizer, type RecognizerEvent } from '../dsp/recognizer';
import { buildTemplate, personalTemplate, DIFFICULTIES, type ChordTemplate } from '../dsp/match';
import { ALL_CHORDS, SWITCH_PAIRS, chordPitchClasses } from '../music/chords';
import { LIBRARY_BY_NAME, libraryByLevel, type LibraryChord } from '../music/library';
import { chordSpelling, ROOT_NAMES } from '../music/theory';
import { NOTE_NAMES } from '../music/notes';
import { store } from '../storage';
import { chordDiagram } from './diagram';
import { StringChecker, summarize } from '../dsp/stringcheck';
import type { View } from './view';

type Mode = 'single' | 'switch' | 'strings';

/** Cấu tạo hợp âm: tên nốt kèm quãng, ví dụ A (1) · C (b3) · E (5). */
function formula(c: LibraryChord): string {
  const parts = chordSpelling(c.root, c.quality).map((x) => `<b>${x.note}</b> <i>${x.degree}</i>`);
  const bass = c.bass != null ? ` · bass <b>${ROOT_NAMES[c.bass]}</b>` : '';
  return `${c.quality.label}: ${parts.join(' · ')}${bass}`;
}

function el<T extends HTMLElement = HTMLElement>(id: string): T {
  const e = document.getElementById(id);
  if (!e) throw new Error(`Thiếu phần tử #${id}`);
  return e as T;
}

/** Màn hình luyện hợp âm: chọn hợp âm, nghe micro, chấm điểm. */
export function startPractice(): View {
  /** Mẫu cá nhân: tối đa 3 chroma của mỗi hợp âm, thu trên chính cây đàn của bạn. */
  const personal = store.get<Record<string, number[][]>>('personal', {});
  const CALIB_STRUMS = 3;
  /** Thế bấm đang chọn của từng hợp âm (chỉ số trong danh sách thế bấm). */
  const shapeIdx = store.get<Record<string, number>>('shapeIdx', {});
  const shapeOf = (name: string) => {
    const c = LIBRARY_BY_NAME.get(name)!;
    return c.shapes[Math.min(shapeIdx[name] ?? 0, c.shapes.length - 1)];
  };
  const sel = new Set<string>(
    store.get<string[]>('sel', ['C', 'G', 'D', 'Em', 'Am']).filter((n) => LIBRARY_BY_NAME.has(n)),
  );
  if (!sel.size) sel.add('C');
  /** Bộ hợp âm app so khi chấm: 30 hợp âm quen thuộc, cộng các hợp âm bạn đang luyện. */
  const COMMON = ALL_CHORDS.map((c) => c.name);
  function buildAll(): ChordTemplate[] {
    const names = new Set([...COMMON, ...sel, target]);
    return [...names].map((n) => {
      const t = buildTemplate(shapeOf(n));
      return personal[n]?.length ? personalTemplate(t, personal[n]) : t;
    });
  }
  let calibLeft = 0;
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
  let templates = buildAll();
  function refreshTemplates(): void {
    templates = buildAll();
    if (rec?.continuous) rec = makeRecognizer();
    else rec?.setTemplates(templates);
  }

  const pair = (): [string, string] => $pair.value.split(',') as [string, string];

  function setStatus(t: string, cls = ''): void {
    const s = el('status');
    s.textContent = t;
    s.className = 'status ' + cls;
  }

  function setTarget(name: string): void {
    if (name !== target) calibLeft = 0;
    target = name;
    if (!templates.some((t) => t.name === name)) refreshTemplates();
    if (rec) {
      rec.target = name;
      // chế độ chuyển nhanh chấm liên tục, không bỏ lần gảy đang nghe
      if (!rec.continuous) rec.cancel();
    }
  }

  const LEVELS = libraryByLevel().map((l) => {
    const groups = new Map<string, { label: string; names: string[] }>();
    for (const c of l.chords) {
      const id = c.bass != null ? 'slash' : c.quality.id;
      const label = c.bass != null ? 'Có bass riêng' : c.quality.label;
      if (!groups.has(id)) groups.set(id, { label, names: [] });
      groups.get(id)!.names.push(c.name);
    }
    return { ...l, groups: [...groups.entries()].map(([id, g]) => ({ key: `${l.level}|${id}`, ...g })) };
  });
  const groupNames = new Map(LEVELS.flatMap((l) => l.groups.map((g) => [g.key, g.names] as const)));
  const openLevels = new Set<number>(store.get<number[]>('openLevels', [1, 2]));

  function chip(n: string): string {
    const mine = personal[n]?.length;
    return `<button class="chip${sel.has(n) ? ' on' : ''}${mine ? ' mine' : ''}" data-c="${n}" aria-pressed="${sel.has(n)}"${mine ? ' title="Đã có mẫu riêng"' : ''}>${n}${stats[n] ? `<small>${stats[n]}</small>` : ''}</button>`;
  }

  function renderGroups(): void {
    el('groups').innerHTML = LEVELS.map((l) => {
      const picked = l.chords.filter((c) => sel.has(c.name)).length;
      return `<details class="lvl" data-l="${l.level}"${openLevels.has(l.level) ? ' open' : ''}><summary>${l.label} <span class="cnt">${l.chords.length} hợp âm${picked ? ` · đang chọn ${picked}` : ''}</span></summary>${l.groups
        .map(
          (g) =>
            `<div class="grp"><h3>${g.label}<button data-g="${g.key}">chọn cả nhóm</button></h3><div class="chips">${g.names.map(chip).join('')}</div></div>`,
        )
        .join('')}</details>`;
    }).join('');
    const cur = $pair.value;
    $pair.innerHTML = SWITCH_PAIRS.map((p) => `<option value="${p.join(',')}">${p[0]} ↔ ${p[1]}</option>`).join('');
    if (cur) $pair.value = cur;
  }

  function show(): void {
    const c = shapeOf(target);
    const lib = LIBRARY_BY_NAME.get(target)!;
    el('cname').textContent = c.name;
    el('alt').hidden = lib.shapes.length < 2;
    el('alt').textContent = `Thế khác (${((shapeIdx[target] ?? 0) % lib.shapes.length) + 1}/${lib.shapes.length})`;
    el('formula').innerHTML = formula(lib);
    el('svg').innerHTML =
      mode === 'strings' && checker
        ? chordDiagram(c, undefined, {
            current: checker.current,
            verdicts: [0, 1, 2, 3, 4, 5].map((i) => checker!.results.find((r) => r.string === i)?.verdict),
          })
        : chordDiagram(c);
    const need = mode === 'single' ? +$repN.value : 0;
    el('reps').innerHTML = Array.from({ length: need }, (_, i) => `<i class="${i < reps ? 'on' : ''}"></i>`).join('');
    el('next').textContent = mode === 'single' && queue.length ? 'Tiếp theo: ' + queue[0] : '';
    el('calib').textContent = calibLeft
      ? 'Huỷ thu mẫu'
      : personal[target]?.length
        ? 'Thu lại mẫu của tôi'
        : 'Thu mẫu của tôi';
    el('clearCalib').hidden = !personal[target]?.length || calibLeft > 0;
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
    el('scRow').hidden = m !== 'strings';
    el('scList').hidden = m !== 'strings';
    el('reps').hidden = m === 'strings';
    clearInterval(swTimer);
    swEnd = 0;
    checker = null;
    if (mic) rec = makeRecognizer();
    if (m === 'strings') {
      startCheck();
    } else if (m === 'switch') {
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

  /**
   * Chế độ chuyển hợp âm chỉ cần phân biệt hai hợp âm của cặp, nên dùng bộ nhận liên tục với mẫu của đúng cặp đó:
   * nhanh hơn nhiều và không phụ thuộc bắt được lần gảy.
   */
  function makeRecognizer(): ChordRecognizer | null {
    if (!mic) return null;
    const sw = mode === 'switch';
    const r = new ChordRecognizer({
      sampleRate: mic.sampleRate,
      templates: sw ? pair().map((n) => templates.find((t) => t.name === n) ?? buildTemplate(shapeOf(n))) : templates,
      gate: +$gate.value,
      difficulty: DIFFICULTIES[+$diff.value],
      continuous: sw,
    });
    r.target = target;
    return r;
  }

  // ---------- kiểm tra từng dây ----------
  let checker: StringChecker | null = null;
  const STRING_NAME = ['6 (E trầm)', '5 (A)', '4 (D)', '3 (G)', '2 (B)', '1 (e cao)'];
  function promptString(): void {
    if (!checker) return;
    const s = checker.current;
    if (s == null) {
      const lines = summarize(shapeOf(target), checker.results);
      el('scList').innerHTML = lines.map((l) => `<li>${l}</li>`).join('');
      const bad = checker.results.filter(
        (r) => r.verdict === 'muted' || r.verdict === 'wrongfret' || r.verdict === 'ringing',
      );
      setStatus(
        bad.length ? `Xong ${target}: ${bad.length} dây cần sửa.` : `Xong ${target}: mọi dây đều đúng.`,
        bad.length ? 'bad' : 'ok',
      );
      if (!bad.length) success();
    } else {
      const f = shapeOf(target).frets[s];
      setStatus(
        f < 0
          ? `Dây ${STRING_NAME[s]} phải câm. Gảy thử, hoặc bấm Bỏ qua.`
          : `Gảy dây ${STRING_NAME[s]}, phím ${f}, rồi để ngân.`,
      );
    }
    show();
  }
  function startCheck(): void {
    checker = new StringChecker(shapeOf(target));
    el('scList').innerHTML = '';
    if (!mic) setStatus('Bật micro rồi gảy lần lượt từng dây, từ dây 6 lên dây 1.');
    else promptString();
    show();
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
      const l = groupNames.get(g.dataset.g!) ?? [];
      const all = l.every((n) => sel.has(n));
      l.forEach((n) => (all ? sel.delete(n) : sel.add(n)));
      if (!sel.size) sel.add(l[0]);
    }
    if (!c && !g) return;
    store.set('sel', [...sel]);
    refreshTemplates();
    renderGroups();
    if (mode === 'single' && !sel.has(target)) nextChord();
  });
  el('groups').addEventListener(
    'toggle',
    (e) => {
      const d = e.target as HTMLDetailsElement;
      if (!d.dataset?.l) return;
      if (d.open) openLevels.add(+d.dataset.l);
      else openLevels.delete(+d.dataset.l);
      store.set('openLevels', [...openLevels]);
    },
    true,
  );
  el('alt').onclick = () => {
    const c = LIBRARY_BY_NAME.get(target)!;
    shapeIdx[target] = ((shapeIdx[target] ?? 0) + 1) % c.shapes.length;
    store.set('shapeIdx', shapeIdx);
    refreshTemplates();
    show();
  };
  el('modeRow').addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-mode]');
    if (b) setMode(b.dataset.mode as Mode);
  });
  $pair.onchange = () => mode === 'switch' && setMode('switch');
  $repN.onchange = () => show();
  $diff.onchange = () => rec && (rec.difficulty = DIFFICULTIES[+$diff.value]);
  $gate.oninput = () => rec && (rec.gate = +$gate.value);
  el('scSkip').onclick = () => {
    checker?.skip();
    promptString();
  };
  el('scRedo').onclick = () => startCheck();
  el('skip').onclick = () => {
    nextChord();
    if (mode === 'strings') {
      startCheck();
      return;
    }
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
  el('play').onclick = () => playChord(audioContext(), shapeOf(target));
  el('calib').onclick = () => {
    if (calibLeft) {
      calibLeft = 0;
      // bỏ các lần thu dở, giữ mẫu đã lưu trước đó
      const saved = store.get<Record<string, number[][]>>('personal', {})[target];
      if (saved) personal[target] = saved;
      else delete personal[target];
      setStatus('Đã huỷ thu mẫu.');
    } else if (!mic) {
      setStatus('Hãy bật micro trước khi thu mẫu.', 'bad');
      return;
    } else {
      calibLeft = CALIB_STRUMS;
      rec?.cancel();
      setStatus(`Thu mẫu ${target}: bấm đúng thế, quạt đều tay và để ngân, ${CALIB_STRUMS} lần.`);
    }
    show();
  };
  el('clearCalib').onclick = () => {
    delete personal[target];
    store.set('personal', personal);
    refreshTemplates();
    setStatus(`Đã xoá mẫu riêng của ${target}, app quay lại mẫu chung.`);
    renderGroups();
    show();
  };

  // ---------- nghe micro ----------
  el('chroma').innerHTML = NOTE_NAMES.map(
    (n) => `<div class="col"><div class="bar"></div><span>${n}</span></div>`,
  ).join('');
  const bars = [...document.querySelectorAll<HTMLElement>('.bar')];

  function calibrate(ev: RecognizerEvent): void {
    if (ev.type !== 'reset' || !ev.strumChroma) return;
    const list = personal[target] && calibLeft < CALIB_STRUMS ? personal[target] : [];
    list.push(ev.strumChroma);
    personal[target] = list.slice(-CALIB_STRUMS);
    calibLeft--;
    if (calibLeft > 0) setStatus(`Đã thu ${CALIB_STRUMS - calibLeft}/${CALIB_STRUMS}. Gảy ${target} thêm lần nữa.`);
    else {
      store.set('personal', personal);
      refreshTemplates();
      setStatus(`Đã lưu mẫu ${target} của bạn. Từ giờ app chấm ${target} theo tiếng đàn của bạn.`, 'ok');
      renderGroups();
    }
    show();
  }

  function onEvent(ev: RecognizerEvent): void {
    if (calibLeft > 0) {
      calibrate(ev);
      return;
    }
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

  let tuneWarned = false;
  const offsets: number[] = [];
  function checkTuning(ev: RecognizerEvent): void {
    // gợi ý lên dây nếu nhiều lần gảy liền cho thấy cả cây đàn lệch tông
    if (ev.type !== 'reset' || !rec || tuneWarned) return;
    offsets.push(rec.tuningOffset);
    if (offsets.length > 6) offsets.shift();
    if (offsets.length >= 4) {
      const avg = offsets.reduce((a, b) => a + b, 0) / offsets.length;
      if (Math.abs(avg) > 0.15) {
        tuneWarned = true;
        el('tuneHint').hidden = false;
        el('tuneHint').textContent =
          `Đàn có vẻ ${avg < 0 ? 'thấp' : 'cao'} hơn chuẩn khoảng ${Math.round(Math.abs(avg) * 100)} cent. Nên lên dây lại ở mục Lên dây để app chấm chuẩn hơn.`;
      }
    }
  }

  const view: View = {
    onMic(m) {
      mic = m;
      if (!m) {
        rec = null;
        bars.forEach((b) => (b.style.height = '2%'));
        setStatus(mode === 'switch' ? 'Bấm Bắt đầu sau khi bật micro.' : 'Bật micro rồi gảy hợp âm.');
        return;
      }
      rec = makeRecognizer();
      setStatus(mode === 'switch' ? 'Micro sẵn sàng. Bấm Bắt đầu.' : 'Gảy hợp âm ' + target + '.');
      if (mode === 'strings') startCheck();
    },
    onFrame(window, now) {
      if (mode === 'strings') {
        if (!checker || !mic) return;
        const r = checker.process(window, mic.sampleRate, now);
        if (r) {
          const v = { ok: 'đúng', muted: 'câm', wrongfret: 'sai phím', ringing: 'có tiếng', 'silent-ok': 'câm, đúng' }[
            r.verdict
          ];
          el('scList').insertAdjacentHTML('beforeend', `<li>Dây ${STRING_NAME[r.string]}: ${v}</li>`);
          promptString();
        }
        return;
      }
      if (!rec) return;
      const evs = rec.process(window, now);
      el('lvl').style.width = Math.min(100, (rec.level / 0.1) * 100) + '%';
      el('gateMark').style.left = Math.min(100, (rec.gate / 0.1) * 100) + '%';
      if (rec.listening) {
        const mx = Math.max(...rec.chroma) || 1;
        rec.chroma.forEach((x, i) => (bars[i].style.height = Math.max(2, (x / mx) * 100) + '%'));
      }
      evs.forEach((e) => {
        onEvent(e);
        checkTuning(e);
      });
    },
  };

  renderGroups();
  setMode('single');
  return view;
}
