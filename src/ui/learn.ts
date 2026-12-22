import { playEvent } from '../audio/backing';
import { audioContext, type MicInput } from '../audio/mic';
import { mulberry32, playChord, playNote } from '../audio/synth';
import { NoteDetector, scorePhrase, type ExpectedNote, type NoteEvent, type NoteResult } from '../dsp/notes';
import {
  generateLick,
  midiAt,
  pentatonicBoxes,
  positionsOf,
  scaleBox,
  type FretPos,
  type LickNote,
} from '../music/fretboard';
import { LIBRARY_BY_NAME } from '../music/library';
import { NOTE_NAMES, STANDARD_TUNING, noteName, pitchClass } from '../music/notes';
import {
  FLAT_NAMES,
  MAJOR_SCALE,
  MINOR_PENTATONIC,
  QUALITY_BY_ID,
  ROOT_NAMES,
  chordName,
  chordSpelling,
  degreeOf,
  diatonicChords,
  keyName,
  scaleNotes,
} from '../music/theory';
import { store } from '../storage';
import { chordDiagram } from './diagram';
import { fretboardSvg, type FretDot } from './fretboard';
import type { View } from './view';

type LessonId = 'chords' | 'fretboard' | 'keys' | 'scales' | 'ear' | 'licks';

export const LESSONS: { id: LessonId; title: string; blurb: string }[] = [
  { id: 'chords', title: 'Cấu tạo hợp âm', blurb: 'Quãng 1, 3, 5, 7 và vì sao maj7 khác 7' },
  { id: 'fretboard', title: 'Nốt trên cần đàn', blurb: 'Tên nốt ở phím 0–12, gảy đúng nốt app hỏi' },
  { id: 'keys', title: 'Giọng và capo', blurb: '7 hợp âm của mỗi giọng, vòng quãng năm' },
  { id: 'scales', title: 'Âm giai', blurb: 'Âm giai trưởng và ngũ cung thứ, luyện theo metronome' },
  { id: 'ear', title: 'Luyện tai', blurb: 'Nghe và đoán hợp âm, quãng' },
  { id: 'licks', title: 'Câu nốt ngắn', blurb: 'Câu 1–2 ô nhịp để chơi xen giữa các hợp âm' },
];

interface Progress {
  tries: number;
  correct: number;
}

/** Tên nốt theo cách viết của tên hợp âm: hợp âm dùng dấu giáng thì gọi nốt bằng dấu giáng. */
function noteLabel(pc: number, chord: string): string {
  return /^[A-G]b/.test(chord) ? FLAT_NAMES[pc] : NOTE_NAMES[pc];
}

function el<T extends HTMLElement = HTMLElement>(id: string): T {
  return document.getElementById(id) as T;
}

const rootOptions = (sel: number) =>
  ROOT_NAMES.map((n, i) => `<option value="${i}"${i === sel ? ' selected' : ''}>${n}</option>`).join('');

/** Màn hình học nhạc lý: danh sách bài và nội dung từng bài. */
export function startLearn(): View {
  const progress = store.get<Record<string, Progress>>('learn', {});
  let lesson: LessonId = store.get<LessonId>('lesson', 'chords');
  let mic: MicInput | null = null;
  const detector = new NoteDetector();
  /** Bài đang nghe micro: nhận từng nốt nghe được. */
  let onNote: ((n: NoteEvent) => void) | null = null;
  let cleanup: (() => void) | null = null;

  function bump(ok: boolean): void {
    const p = (progress[lesson] ??= { tries: 0, correct: 0 });
    p.tries++;
    if (ok) p.correct++;
    store.set('learn', progress);
    renderMenu();
  }

  function renderMenu(): void {
    el('lMenu').innerHTML = LESSONS.map((l) => {
      const p = progress[l.id];
      const meta = p ? `${p.correct}/${p.tries} câu đúng` : 'Chưa học';
      return `<button class="lesson${l.id === lesson ? ' on' : ''}" data-lesson="${l.id}"><b>${l.title}</b><span>${l.blurb}</span><small>${meta}</small></button>`;
    }).join('');
  }

  function open(id: LessonId): void {
    cleanup?.();
    cleanup = null;
    onNote = null;
    lesson = id;
    store.set('lesson', id);
    renderMenu();
    const body = el('lBody');
    ({
      chords: chordsLesson,
      fretboard: fretboardLesson,
      keys: keysLesson,
      scales: scalesLesson,
      ear: earLesson,
      licks: licksLesson,
    })[id](body);
  }

  // ---------- 1. Cấu tạo hợp âm ----------
  function chordsLesson(body: HTMLElement): void {
    const pairs = [
      ['min', 'm7'],
      ['maj', '7'],
      ['maj', 'maj7'],
      ['maj', '6'],
      ['maj', 'add9'],
      ['min', 'm6'],
      ['dim', 'dim7'],
      ['dim', 'm7b5'],
    ] as const;
    let shown = 'Am7';
    let labelMode: 'finger' | 'note' | 'degree' = 'degree';
    body.innerHTML = `
      <h2>Cấu tạo hợp âm</h2>
      <p>Mỗi hợp âm là vài nốt xếp theo quãng tính từ nốt gốc (1). Hợp âm trưởng là 1, 3, 5; thứ là 1, b3, 5.
      Thêm b7 được hợp âm 7 (át), thêm 7 (cách nốt gốc nửa cung) được maj7: vì vậy C7 có Bb, còn Cmaj7 có B.</p>
      <div class="row"><label for="lcChord" class="inl">Hợp âm</label><select id="lcChord" class="inl"></select>
        <div class="seg" id="lcMode"><button data-m="degree">Quãng</button><button data-m="note">Tên nốt</button><button data-m="finger">Ngón</button></div>
        <button class="btn small" id="lcPlay">▶ Nghe</button></div>
      <div class="lc-show"><div id="lcDia"></div><div class="formula big" id="lcFormula"></div></div>
      <h3>Câu đố</h3>
      <p class="quiz" id="lcQ"></p>
      <div class="chips" id="lcAns"></div>
      <p class="status" id="lcRes"></p>`;
    el<HTMLSelectElement>('lcChord').innerHTML = [...LIBRARY_BY_NAME.values()]
      .filter((c) => c.bass == null)
      .map((c) => `<option${c.name === shown ? ' selected' : ''}>${c.name}</option>`)
      .join('');
    const draw = () => {
      const c = LIBRARY_BY_NAME.get(shown)!;
      const s = c.shapes[0];
      const labels =
        labelMode === 'finger'
          ? undefined
          : s.frets.map((f, i) => {
              if (f < 0) return '';
              const pc = pitchClass(STANDARD_TUNING[i] + f);
              return labelMode === 'note' ? NOTE_NAMES[pc] : (degreeOf(pc, c.root, c.quality) ?? '');
            });
      el('lcDia').innerHTML = chordDiagram(s, labels);
      el('lcFormula').innerHTML = chordSpelling(c.root, c.quality)
        .map((x) => `<span><b>${x.note}</b><i>${x.degree}</i></span>`)
        .join('');
      document
        .querySelectorAll<HTMLElement>('#lcMode button')
        .forEach((b) => b.classList.toggle('on', b.dataset.m === labelMode));
    };
    let answer = 0;
    const ask = () => {
      const [from, to] = pairs[Math.floor(Math.random() * pairs.length)];
      const root = Math.floor(Math.random() * 12);
      const qa = QUALITY_BY_ID.get(from)!,
        qb = QUALITY_BY_ID.get(to)!;
      const extra = qb.intervals.find((i) => !qa.intervals.includes(i))!;
      answer = (root + extra) % 12;
      el('lcQ').textContent = `Thêm nốt nào vào ${chordName(root, qa)} để thành ${chordName(root, qb)}?`;
      // nốt đen ghi cả hai tên (C#/Db) để khớp với tên hợp âm dùng dấu thăng hay giáng
      el('lcAns').innerHTML = NOTE_NAMES.map(
        (n, i) => `<button class="chip" data-a="${i}">${n.includes('#') ? `${n}/${FLAT_NAMES[i]}` : n}</button>`,
      ).join('');
      el('lcRes').textContent = '';
      el('lcRes').dataset.q = `${chordName(root, qb)}|${qb.degrees[qb.intervals.indexOf(extra)]}`;
    };
    el<HTMLSelectElement>('lcChord').onchange = (e) => {
      shown = (e.target as HTMLSelectElement).value;
      draw();
    };
    el('lcMode').onclick = (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-m]');
      if (b) {
        labelMode = b.dataset.m as typeof labelMode;
        draw();
      }
    };
    el('lcPlay').onclick = () => playChord(audioContext(), LIBRARY_BY_NAME.get(shown)!.shapes[0]);
    el('lcAns').onclick = (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-a]');
      if (!b) return;
      const ok = +b.dataset.a! === answer;
      bump(ok);
      const [name, deg] = (el('lcRes').dataset.q ?? '|').split('|');
      el('lcRes').textContent = ok
        ? `Đúng! ${noteLabel(answer, name)} là quãng ${deg} của ${name}.`
        : `Chưa đúng. Cần thêm ${noteLabel(answer, name)} (quãng ${deg}).`;
      el('lcRes').className = 'status ' + (ok ? 'ok' : 'bad');
      setTimeout(ask, ok ? 1200 : 2200);
    };
    draw();
    ask();
  }

  // ---------- 2. Nốt trên cần đàn ----------
  function fretboardLesson(body: HTMLElement): void {
    let showAll = false;
    let q: { string: number; pc: number } = { string: 3, pc: 5 };
    let marks: FretDot[] = [];
    body.innerHTML = `
      <h2>Nốt trên cần đàn</h2>
      <p>Mỗi phím cao hơn nửa cung. Giữa các nốt cách nhau một cung (C–D, D–E, F–G, G–A, A–B) có một nốt thăng/giáng;
      E–F và B–C chỉ cách nửa cung. Phím 12 lặp lại dây buông, cao hơn một quãng tám.</p>
      <label class="check"><input type="checkbox" id="lfAll" /> Hiện tên mọi nốt</label>
      <div class="board" id="lfBoard"></div>
      <p class="quiz" id="lfQ"></p>
      <p class="hint" id="lfHow"></p>
      <p class="status" id="lfRes"></p>
      <button class="btn small" id="lfSkip">Câu khác</button>`;
    const draw = () => {
      const dots: FretDot[] = showAll
        ? Array.from({ length: 6 }, (_, s) =>
            Array.from({ length: 13 }, (_, f) => ({
              string: s,
              fret: f,
              label: noteName(STANDARD_TUNING[s] + f),
              tone: 'mute' as const,
            })),
          ).flat()
        : [];
      el('lfBoard').innerHTML = fretboardSvg([...dots, ...marks], 12, true);
    };
    const ask = () => {
      q = { string: Math.floor(Math.random() * 6), pc: Math.floor(Math.random() * 12) };
      marks = [];
      el('lfQ').textContent =
        `Gảy nốt ${NOTE_NAMES[q.pc]} trên dây ${6 - q.string} (${['E trầm', 'A', 'D', 'G', 'B', 'e cao'][q.string]}).`;
      el('lfHow').textContent = mic
        ? 'App đang nghe: gảy nốt đó, hoặc bấm vào ô phím trên hình.'
        : 'Bấm vào ô phím trên hình, hoặc bật micro rồi gảy.';
      el('lfRes').textContent = '';
      draw();
    };
    const check = (pos: FretPos | null, heardMidi?: number) => {
      const targets = positionsOf(q.pc).filter((p) => p.string === q.string);
      let ok: boolean;
      if (pos) ok = pos.string === q.string && pitchClass(midiAt(pos)) === q.pc;
      else ok = targets.some((t) => midiAt(t) === heardMidi);
      bump(ok);
      marks = targets.map((t) => ({ ...t, label: NOTE_NAMES[q.pc], tone: 'ok' as const }));
      if (pos && !ok) marks.push({ ...pos, label: noteName(midiAt(pos)), tone: 'bad' });
      el('lfRes').textContent = ok
        ? `Đúng: phím ${targets.map((t) => t.fret).join(' hoặc ')}.`
        : `Chưa đúng${heardMidi != null ? `, app nghe ra ${noteName(heardMidi)}` : ''}. ${NOTE_NAMES[q.pc]} ở phím ${targets.map((t) => t.fret).join(' và ')}.`;
      el('lfRes').className = 'status ' + (ok ? 'ok' : 'bad');
      draw();
      setTimeout(ask, ok ? 1300 : 2500);
    };
    el('lfAll').onchange = (e) => {
      showAll = (e.target as HTMLInputElement).checked;
      draw();
    };
    el('lfBoard').onclick = (e) => {
      const r = (e.target as Element).closest('[data-s]') as SVGElement | null;
      if (r) check({ string: +r.dataset.s!, fret: +r.dataset.f! });
    };
    el('lfSkip').onclick = ask;
    let busy = 0;
    onNote = (n) => {
      if (performance.now() < busy) return;
      busy = performance.now() + 1500;
      check(null, n.midi);
    };
    ask();
  }

  // ---------- 3. Giọng và capo ----------
  function keysLesson(body: HTMLElement): void {
    let tonic = 0;
    let mode: 'major' | 'minor' = 'major';
    body.innerHTML = `
      <h2>Giọng và capo</h2>
      <p>Mỗi giọng có 7 hợp âm lấy từ âm giai của nó. Bậc viết hoa là hợp âm trưởng, viết thường là thứ, ° là giảm.
      Bài hát thường dùng I, IV, V và vi. Đi vòng quãng năm (C → G → D…) mỗi bước thêm một dấu thăng.</p>
      <div class="row"><label class="inl" for="lkKey">Giọng</label><select class="inl" id="lkKey">${rootOptions(0)}</select>
        <div class="seg" id="lkMode"><button data-m="major">Trưởng</button><button data-m="minor">Thứ</button></div></div>
      <p class="hint" id="lkScale"></p>
      <div class="dia7" id="lkChords"></div>
      <h3>Vòng quãng năm</h3>
      <div class="circle" id="lkCircle"></div>
      <h3>Capo</h3>
      <p>Bài ở giọng <select class="inl" id="lkWant">${rootOptions(2)}</select> mà bạn muốn bấm thế giọng
      <select class="inl" id="lkShape">${['C', 'G', 'D', 'A', 'E'].map((n) => `<option value="${ROOT_NAMES.indexOf(n as (typeof ROOT_NAMES)[number])}">${n}</option>`).join('')}</select>:</p>
      <p class="status" id="lkCapo"></p>`;
    const draw = () => {
      const dia = diatonicChords(tonic, mode);
      el('lkScale').textContent =
        `Âm giai ${keyName(tonic, mode)}: ${scaleNotes(tonic, mode === 'major' ? MAJOR_SCALE : [0, 2, 3, 5, 7, 8, 10]).join(' ')}`;
      el('lkChords').innerHTML = dia
        .map((c) => `<button class="dchord" data-c="${c.name}"><small>${c.numeral}</small><b>${c.name}</b></button>`)
        .join('');
      document
        .querySelectorAll<HTMLElement>('#lkMode button')
        .forEach((b) => b.classList.toggle('on', b.dataset.m === mode));
      const fifths = Array.from({ length: 12 }, (_, i) => (i * 7) % 12);
      el('lkCircle').innerHTML = fifths
        .map(
          (r) =>
            `<span class="${r === tonic ? 'on' : ''}">${ROOT_NAMES[r]}<small>${ROOT_NAMES[(r + 9) % 12]}m</small></span>`,
        )
        .join('');
      const want = +el<HTMLSelectElement>('lkWant').value,
        shape = +el<HTMLSelectElement>('lkShape').value;
      const capo = (want - shape + 12) % 12;
      el('lkCapo').textContent =
        capo === 0
          ? `Không cần capo: bấm thế giọng ${ROOT_NAMES[shape]} là đúng giọng.`
          : `Kẹp capo ở phím ${capo}, bấm các thế của giọng ${ROOT_NAMES[shape]}${capo > 7 ? ' (capo cao quá, nên chọn thế khác)' : ''}.`;
    };
    el('lkKey').onchange = (e) => {
      tonic = +(e.target as HTMLSelectElement).value;
      draw();
    };
    el('lkMode').onclick = (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-m]');
      if (b) {
        mode = b.dataset.m as typeof mode;
        draw();
      }
    };
    el('lkWant').onchange = draw;
    el('lkShape').onchange = draw;
    el('lkChords').onclick = (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-c]');
      const c = b && LIBRARY_BY_NAME.get(b.dataset.c!);
      if (c) playChord(audioContext(), c.shapes[0]);
    };
    draw();
  }

  // ---------- luyện câu nốt theo metronome (dùng cho âm giai và câu nốt ngắn) ----------
  interface Run {
    expected: ExpectedNote[];
    heard: NoteEvent[];
    end: number;
  }
  let run: Run | null = null;

  /** Đếm vào 4 phách rồi chạy câu; trả về thời điểm (giây, đồng hồ AudioContext) của phách đầu câu. */
  function countIn(bpm: number, totalBeats: number, demo: { notes: { midi: number; beat: number }[] } | null): number {
    const ctx = audioContext();
    const beat = 60 / bpm;
    const t0 = ctx.currentTime + 0.2 + beat * 4;
    for (let i = 0; i < 4 + Math.ceil(totalBeats); i++)
      playEvent(
        ctx,
        ctx.destination,
        { kind: 'click', time: 0, accent: i % 4 === 0 },
        ctx.currentTime + 0.2 + i * beat,
      );
    if (demo) for (const n of demo.notes) playNote(ctx, n.midi, t0 + n.beat * beat, 1, 0.4);
    return t0;
  }

  function startRun(
    notes: { midi: number; beat: number }[],
    bpm: number,
    resultEl: HTMLElement,
    after: (r: NoteResult[]) => void,
  ): void {
    if (!mic) {
      resultEl.textContent = 'Bật micro để app chấm.';
      resultEl.className = 'status bad';
      return;
    }
    const last = notes.length ? notes[notes.length - 1].beat : 0;
    const t0 = countIn(bpm, last + 1, null);
    const beatMs = 60000 / bpm;
    run = {
      expected: notes.map((n) => ({ midi: n.midi, time: t0 * 1000 + n.beat * beatMs })),
      heard: [],
      end: t0 * 1000 + (last + 1.5) * beatMs,
    };
    resultEl.textContent = 'Đếm 4 phách rồi bắt đầu…';
    resultEl.className = 'status';
    const wait = () => {
      if (!run) return;
      if (audioContext().currentTime * 1000 < run.end) {
        requestAnimationFrame(wait);
        return;
      }
      const res = scorePhrase(run.expected, run.heard);
      run = null;
      after(res);
    };
    requestAnimationFrame(wait);
  }

  function summary(res: NoteResult[]): string {
    const c = (k: NoteResult) => res.filter((r) => r === k).length;
    return `${c('ontime')}/${res.length} nốt đúng nhịp${c('late') ? `, ${c('late')} đúng nốt nhưng lệch nhịp` : ''}${c('wrong') ? `, ${c('wrong')} sai nốt` : ''}${c('miss') ? `, ${c('miss')} không nghe thấy` : ''}.`;
  }

  // ---------- 4. Âm giai ----------
  function scalesLesson(body: HTMLElement): void {
    let tonic = 9,
      kind: 'major' | 'penta' = 'penta',
      box = 0;
    body.innerHTML = `
      <h2>Âm giai</h2>
      <p>Âm giai trưởng có 7 nốt theo khoảng cung–cung–nửa–cung–cung–cung–nửa. Ngũ cung thứ có 5 nốt (1, b3, 4, 5, b7),
      dễ chơi và hay dùng để chơi câu xen. Mỗi âm giai chia thành các thế gọn trong 4–5 phím.</p>
      <div class="row"><label class="inl" for="lsKey">Chủ âm</label><select class="inl" id="lsKey">${rootOptions(9)}</select>
        <div class="seg" id="lsKind"><button data-k="penta">Ngũ cung thứ</button><button data-k="major">Trưởng</button></div>
        <label class="inl" for="lsBox">Thế</label><select class="inl" id="lsBox">${[1, 2, 3, 4, 5].map((i) => `<option value="${i - 1}">${i}</option>`).join('')}</select></div>
      <p class="hint" id="lsNotes"></p>
      <div class="board" id="lsBoard"></div>
      <div class="row"><button class="btn small" id="lsHear">▶ Nghe lên xuống</button><button class="btn pri small" id="lsGo">Chơi theo metronome</button>
        <label class="inl">Tempo <input type="number" id="lsBpm" value="70" min="40" max="160" class="num"></label></div>
      <p class="status" id="lsRes"></p>`;
    const notes = (): FretPos[] => {
      if (kind === 'penta') return pentatonicBoxes(tonic)[box].notes;
      const start = (pentatonicBoxes((tonic + 9) % 12)[box].start + 12) % 12; // thế trưởng cùng vùng với ngũ cung của giọng thứ song song
      return scaleBox(tonic, MAJOR_SCALE, start, 4);
    };
    const updown = () => {
      const n = notes();
      return [...n, ...n.slice(0, -1).reverse()].map((p, i) => ({ midi: midiAt(p), beat: i }));
    };
    const draw = (marks?: NoteResult[]) => {
      const n = notes();
      const ivs = kind === 'penta' ? MINOR_PENTATONIC : MAJOR_SCALE;
      el('lsNotes').textContent =
        `${kind === 'penta' ? 'Ngũ cung thứ' : 'Âm giai trưởng'} ${ROOT_NAMES[tonic]}: ${scaleNotes(tonic, ivs).join(' ')}. Chấm đậm là nốt chủ âm.`;
      el('lsBoard').innerHTML = fretboardSvg(
        n.map((p, i) => ({
          ...p,
          label: noteName(midiAt(p)),
          tone: marks
            ? marks[i] === 'ontime'
              ? 'ok'
              : marks[i] === 'miss'
                ? 'mute'
                : 'bad'
            : pitchClass(midiAt(p)) === tonic
              ? 'root'
              : 'acc',
        })),
        15,
      );
      document
        .querySelectorAll<HTMLElement>('#lsKind button')
        .forEach((b) => b.classList.toggle('on', b.dataset.k === kind));
    };
    el('lsKey').onchange = (e) => {
      tonic = +(e.target as HTMLSelectElement).value;
      draw();
    };
    el('lsKind').onclick = (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-k]');
      if (b) {
        kind = b.dataset.k as typeof kind;
        draw();
      }
    };
    el('lsBox').onchange = (e) => {
      box = +(e.target as HTMLSelectElement).value;
      draw();
    };
    el('lsHear').onclick = () => countIn(+el<HTMLInputElement>('lsBpm').value, updown().length, { notes: updown() });
    el('lsGo').onclick = () => {
      const seq = updown();
      startRun(seq, +el<HTMLInputElement>('lsBpm').value, el('lsRes'), (res) => {
        const half = res.slice(0, notes().length);
        draw(half);
        bump(res.filter((r) => r === 'ontime').length / res.length >= 0.8);
        el('lsRes').textContent = summary(res);
        el('lsRes').className = 'status ' + (res.every((r) => r === 'ontime') ? 'ok' : '');
      });
    };
    draw();
  }

  // ---------- 5. Luyện tai ----------
  function earLesson(body: HTMLElement): void {
    const CHORD_SETS: Record<string, string[]> = {
      '1': ['maj', 'min'],
      '2': ['maj', 'min', '7'],
      '3': ['maj', 'min', '7', 'maj7', 'm7'],
      '4': ['maj', 'min', '7', 'maj7', 'm7', 'dim', 'aug', 'sus4'],
    };
    const INTERVALS = [
      [3, 'Quãng 3 thứ'],
      [4, 'Quãng 3 trưởng'],
      [5, 'Quãng 4'],
      [7, 'Quãng 5'],
      [9, 'Quãng 6 trưởng'],
      [10, 'Quãng 7 thứ'],
      [11, 'Quãng 7 trưởng'],
      [12, 'Quãng 8'],
    ] as const;
    let mode: 'chord' | 'interval' = 'chord';
    let level = '1';
    let answer = '';
    let play = () => {};
    let streak = 0;
    body.innerHTML = `
      <h2>Luyện tai</h2>
      <p>Nghe rồi chọn đáp án. Hợp âm trưởng nghe sáng, thứ nghe buồn, 7 nghe như muốn đi tiếp, maj7 nghe mơ màng.</p>
      <div class="row"><div class="seg" id="leMode"><button data-m="chord">Hợp âm</button><button data-m="interval">Quãng</button></div>
        <select class="inl" id="leLevel"><option value="1">Trưởng, thứ</option><option value="2">+ hợp âm 7</option><option value="3">+ maj7, m7</option><option value="4">+ dim, aug, sus4</option></select></div>
      <div class="row"><button class="btn pri" id="lePlay">▶ Nghe</button><span class="hint" id="leStreak"></span></div>
      <div class="chips" id="leAns"></div>
      <p class="status" id="leRes"></p>`;
    const ask = () => {
      const ctx = audioContext();
      const root = 45 + Math.floor(Math.random() * 12);
      el('leLevel').hidden = mode !== 'chord';
      if (mode === 'chord') {
        const set = CHORD_SETS[level];
        answer = set[Math.floor(Math.random() * set.length)];
        const q = QUALITY_BY_ID.get(answer)!;
        play = () => {
          const t = ctx.currentTime + 0.05;
          [0, ...q.intervals.filter((i) => i !== 0)].forEach((iv, k) =>
            playNote(ctx, root + iv + (iv < 3 && k > 0 ? 12 : 0), t + k * 0.04, 2, 0.25),
          );
        };
        el('leAns').innerHTML = set
          .map((id) => `<button class="chip" data-a="${id}">${QUALITY_BY_ID.get(id)!.label}</button>`)
          .join('');
      } else {
        const [iv] = INTERVALS[Math.floor(Math.random() * INTERVALS.length)];
        answer = String(iv);
        play = () => {
          playNote(ctx, root, ctx.currentTime + 0.05, 1.2);
          playNote(ctx, root + iv, ctx.currentTime + 0.75, 1.2);
        };
        el('leAns').innerHTML = INTERVALS.map(([v, l]) => `<button class="chip" data-a="${v}">${l}</button>`).join('');
      }
      el('leRes').textContent = '';
      play();
    };
    const setMode = (m: typeof mode) => {
      mode = m;
      document
        .querySelectorAll<HTMLElement>('#leMode button')
        .forEach((b) => b.classList.toggle('on', b.dataset.m === m));
      ask();
    };
    el('leMode').onclick = (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-m]');
      if (b) setMode(b.dataset.m as typeof mode);
    };
    el('leLevel').onchange = (e) => {
      level = (e.target as HTMLSelectElement).value;
      ask();
    };
    el('lePlay').onclick = () => play();
    el('leAns').onclick = (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-a]');
      if (!b) return;
      const ok = b.dataset.a === answer;
      bump(ok);
      streak = ok ? streak + 1 : 0;
      el('leStreak').textContent = streak > 1 ? `Đúng liền ${streak} câu` : '';
      const label =
        mode === 'chord' ? QUALITY_BY_ID.get(answer)!.label : INTERVALS.find(([v]) => String(v) === answer)![1];
      el('leRes').textContent = ok
        ? `Đúng, ${label.toLowerCase()}.`
        : `Chưa đúng, đó là ${label.toLowerCase()}. Nghe lại nhé.`;
      el('leRes').className = 'status ' + (ok ? 'ok' : 'bad');
      if (ok) setTimeout(ask, 1000);
      else setTimeout(play, 600);
    };
    // ẩn trên màn hình đầu: chỉ phát khi người dùng bấm, vì trình duyệt chặn âm thanh tự phát
    mode = 'chord';
    document
      .querySelectorAll<HTMLElement>('#leMode button')
      .forEach((b) => b.classList.toggle('on', b.dataset.m === mode));
    el('leAns').innerHTML = CHORD_SETS[level]
      .map((id) => `<button class="chip" data-a="${id}">${QUALITY_BY_ID.get(id)!.label}</button>`)
      .join('');
    el('lePlay').onclick = () => {
      el('lePlay').onclick = () => play();
      ask();
    };
  }

  // ---------- 6. Câu nốt ngắn ----------
  function licksLesson(body: HTMLElement): void {
    let tonic = 9,
      bars: 1 | 2 = 1,
      seed = Math.floor(Math.random() * 1e6),
      lick: LickNote[] = [];
    body.innerHTML = `
      <h2>Câu nốt ngắn</h2>
      <p>Câu 1–2 ô nhịp trong thế 1 của ngũ cung thứ, kết ở nốt chủ âm, để chơi xen vào chỗ chuyển hợp âm.
      Ở giọng trưởng, dùng ngũ cung thứ của giọng thứ song song (C trưởng → A thứ).</p>
      <div class="row"><label class="inl" for="llKey">Giọng thứ</label><select class="inl" id="llKey">${rootOptions(9)}</select>
        <div class="seg" id="llBars"><button data-b="1">1 ô nhịp</button><button data-b="2">2 ô nhịp</button></div>
        <label class="inl">Tempo <input type="number" id="llBpm" value="70" min="40" max="160" class="num"></label></div>
      <div class="tabsheet" id="llTab"></div>
      <div class="board" id="llBoard"></div>
      <div class="row"><button class="btn small" id="llHear">▶ Nghe mẫu</button><button class="btn pri small" id="llGo">Chơi và chấm</button><button class="btn small" id="llNew">Câu khác</button></div>
      <p class="status" id="llRes"></p>`;
    const draw = (res?: NoteResult[]) => {
      lick = generateLick(tonic, bars, seed);
      // tab: 6 dòng, mỗi nốt một cột
      const rows = ['e', 'B', 'G', 'D', 'A', 'E'].map((name, r) => {
        const s = 5 - r;
        return `<div class="trow"><span>${name}</span>${lick
          .map((n, i) => `<span class="${res ? res[i] : ''}">${n.string === s ? n.fret : '–'}</span>`)
          .join('')}</div>`;
      });
      const beats = `<div class="trow beats"><span></span>${lick.map((n) => `<span>${Number.isInteger(n.beat) ? n.beat + 1 : '&'}</span>`).join('')}</div>`;
      el('llTab').innerHTML = rows.join('') + beats;
      el('llBoard').innerHTML = fretboardSvg(
        lick.map((n, i) => ({ ...n, label: String(i + 1), tone: res ? (res[i] === 'ontime' ? 'ok' : 'bad') : 'acc' })),
        15,
      );
      document
        .querySelectorAll<HTMLElement>('#llBars button')
        .forEach((b) => b.classList.toggle('on', +b.dataset.b! === bars));
    };
    const seq = () => lick.map((n) => ({ midi: midiAt(n), beat: n.beat }));
    el('llKey').onchange = (e) => {
      tonic = +(e.target as HTMLSelectElement).value;
      draw();
    };
    el('llBars').onclick = (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-b]');
      if (b) {
        bars = +b.dataset.b! as 1 | 2;
        draw();
      }
    };
    el('llNew').onclick = () => {
      seed = Math.floor(mulberry32(seed)() * 1e6);
      el('llRes').textContent = '';
      draw();
    };
    el('llHear').onclick = () => countIn(+el<HTMLInputElement>('llBpm').value, bars * 4, { notes: seq() });
    el('llGo').onclick = () =>
      startRun(seq(), +el<HTMLInputElement>('llBpm').value, el('llRes'), (res) => {
        draw(res);
        const ok = res.filter((r) => r === 'ontime').length / res.length >= 0.8;
        bump(ok);
        el('llRes').textContent = summary(res);
        el('llRes').className = 'status ' + (ok ? 'ok' : '');
      });
    draw();
  }

  el('lMenu').onclick = (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-lesson]');
    if (b) open(b.dataset.lesson as LessonId);
  };
  open(lesson);

  return {
    onMic(m) {
      mic = m;
      if (lesson === 'fretboard') open('fretboard');
    },
    onFrame(window) {
      if (!mic) return;
      const now = audioContext().currentTime * 1000;
      const n = detector.process(window, mic.sampleRate, now);
      if (!n) return;
      if (run) run.heard.push(n);
      onNote?.(n);
    },
    onShow(visible) {
      if (!visible) run = null;
    },
  };
}
