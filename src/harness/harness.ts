import '../style.css';
import './harness.css';
import { DIFFICULTIES } from '../dsp/match';
import { evaluate, parseClipName, syntheticClips, type Clip, type Summary } from './evaluate';

const $ = (id: string) => document.getElementById(id)!;
let clips: Clip[] = [];

function esc(s: string): string {
  return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
}

async function decode(file: File): Promise<Clip | null> {
  const meta = parseClipName(file.name);
  if (!meta) return null;
  const ctx = new OfflineAudioContext(1, 1, 48000);
  const buf = await ctx.decodeAudioData(await file.arrayBuffer());
  const mono = new Float32Array(buf.length);
  for (let ch = 0; ch < buf.numberOfChannels; ch++) {
    const d = buf.getChannelData(ch);
    for (let i = 0; i < d.length; i++) mono[i] += d[i] / buf.numberOfChannels;
  }
  return { name: file.name, ...meta, samples: mono, sampleRate: buf.sampleRate };
}

async function addFiles(files: FileList | File[]): Promise<void> {
  const skipped: string[] = [];
  for (const f of files) {
    try {
      const c = await decode(f);
      if (c) clips.push(c);
      else skipped.push(f.name);
    } catch {
      skipped.push(f.name);
    }
  }
  $('count').textContent =
    `${clips.length} bản thu` + (skipped.length ? ` · bỏ qua ${skipped.length} file sai tên hoặc không đọc được` : '');
  run();
}

function renderSummary(s: Summary): string {
  const pct = (x: number) => (x * 100).toFixed(1) + '%';
  const labels = [...s.confusion.keys()];
  const heard = [...new Set([...s.confusion.values()].flatMap((r) => [...r.keys()]))];
  let t = `<h3>Mức ${s.difficulty.label}: nhận đúng ${pct(s.acceptRate)}</h3>`;
  t +=
    '<div class="scroll"><table><tr><th>đánh \\ nghe</th>' + heard.map((h) => `<th>${esc(h)}</th>`).join('') + '</tr>';
  for (const l of labels) {
    const row = s.confusion.get(l)!;
    t +=
      `<tr><th>${esc(l)}</th>` +
      heard.map((h) => `<td class="${h === l ? 'diag' : row.get(h) ? 'off' : ''}">${row.get(h) ?? ''}</td>`).join('') +
      '</tr>';
  }
  t += '</table></div>';
  const misses = s.results.filter((r) => r.clip.kind === 'dung' && !r.accepted);
  if (misses.length)
    t +=
      '<p class="hint">Không nhận: ' +
      misses.map((r) => `${esc(r.clip.name)} (nghe ${esc(r.heard ?? '?')})`).join(', ') +
      '</p>';
  return t;
}

function run(): void {
  if (!clips.length) {
    $('out').innerHTML = '';
    return;
  }
  $('out').innerHTML = DIFFICULTIES.map((d) => renderSummary(evaluate(clips, d))).join('');
}

const drop = $('drop');
drop.addEventListener('dragover', (e) => {
  e.preventDefault();
  drop.classList.add('over');
});
drop.addEventListener('dragleave', () => drop.classList.remove('over'));
drop.addEventListener('drop', (e) => {
  e.preventDefault();
  drop.classList.remove('over');
  if (e.dataTransfer?.files) void addFiles(e.dataTransfer.files);
});
($('pick') as HTMLInputElement).onchange = (e) => {
  const f = (e.target as HTMLInputElement).files;
  if (f) void addFiles(f);
};
$('synth').onclick = () => {
  clips = syntheticClips();
  $('count').textContent = `${clips.length} bản tổng hợp`;
  run();
};
$('clear').onclick = () => {
  clips = [];
  $('count').textContent = '';
  run();
};
