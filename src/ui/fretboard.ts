import type { FretPos } from '../music/fretboard';
import { STRING_LABELS } from '../music/notes';

export interface FretDot extends FretPos {
  label?: string;
  /** Màu: "acc" (mặc định), "ok", "mute", "root". */
  tone?: 'acc' | 'ok' | 'mute' | 'root' | 'bad';
}

/**
 * Vẽ cần đàn ngang, phím 0 đến `frets`, dây 1 (e cao) ở trên như cách đọc tab.
 * Mỗi ô phím có `data-s`/`data-f` để bấm chọn.
 */
export function fretboardSvg(dots: readonly FretDot[], frets = 12, clickable = false): string {
  const fw = 52,
    sh = 26,
    x0 = 34,
    y0 = 18;
  const W = x0 + fw * (frets + 0.6),
    H = y0 + sh * 5 + 34;
  const xOf = (f: number) => (f === 0 ? x0 - 14 : x0 + (f - 0.5) * fw);
  const yOf = (s: number) => y0 + (5 - s) * sh;
  let svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Cần đàn">`;
  svg += `<rect x="${x0}" y="${y0 - 6}" width="${fw * frets}" height="${sh * 5 + 12}" fill="var(--wood)" opacity=".12" rx="4"/>`;
  for (const m of [3, 5, 7, 9])
    svg += `<circle cx="${x0 + (m - 0.5) * fw}" cy="${y0 + sh * 2.5}" r="5" fill="var(--line)"/>`;
  svg += `<circle cx="${x0 + 11.5 * fw}" cy="${y0 + sh * 1.5}" r="5" fill="var(--line)"/><circle cx="${x0 + 11.5 * fw}" cy="${y0 + sh * 3.5}" r="5" fill="var(--line)"/>`;
  svg += `<rect x="${x0 - 3}" y="${y0 - 6}" width="5" height="${sh * 5 + 12}" fill="var(--ink)"/>`;
  for (let f = 1; f <= frets; f++)
    svg += `<line x1="${x0 + f * fw}" x2="${x0 + f * fw}" y1="${y0 - 6}" y2="${y0 + sh * 5 + 6}" stroke="var(--mute)" stroke-width="2"/>`;
  for (let s = 0; s < 6; s++)
    svg += `<line x1="${x0}" x2="${x0 + fw * frets}" y1="${yOf(s)}" y2="${yOf(s)}" stroke="var(--ink)" stroke-width="${(1 + (6 - s) * 0.3).toFixed(1)}"/><text x="8" y="${yOf(s) + 4}" font-size="12" fill="var(--mute)">${STRING_LABELS[s]}</text>`;
  for (let f = 1; f <= frets; f++)
    svg += `<text x="${x0 + (f - 0.5) * fw}" y="${H - 6}" text-anchor="middle" font-size="11" fill="var(--mute)">${f}</text>`;
  if (clickable)
    for (let s = 0; s < 6; s++)
      for (let f = 0; f <= frets; f++)
        svg += `<rect class="hit" data-s="${s}" data-f="${f}" x="${f === 0 ? x0 - 30 : x0 + (f - 1) * fw}" y="${yOf(s) - sh / 2}" width="${f === 0 ? 30 : fw}" height="${sh}" fill="transparent"/>`;
  const fill = { acc: 'var(--acc)', ok: 'var(--ok)', mute: 'var(--mute)', root: 'var(--ink)', bad: '#b33' };
  for (const d of dots) {
    const x = xOf(d.fret),
      y = yOf(d.string);
    svg += `<g pointer-events="none"><circle cx="${x}" cy="${y}" r="11" fill="${fill[d.tone ?? 'acc']}"/>`;
    if (d.label)
      svg += `<text x="${x}" y="${y + 4}" text-anchor="middle" font-size="${d.label.length > 2 ? 9 : 11}" font-weight="700" fill="var(--bg)">${d.label}</text>`;
    svg += '</g>';
  }
  return svg + '</svg>';
}
