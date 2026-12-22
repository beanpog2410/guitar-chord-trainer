import type { ChordShape } from '../music/chords';
import { STRING_LABELS } from '../music/notes';

/**
 * Vẽ sơ đồ hợp âm thành chuỗi SVG. `labels` (mỗi dây một chữ) thay số ngón trên các chấm,
 * ví dụ tên nốt hoặc tên quãng.
 */
export interface StringMarks {
  /** Dây đang chờ gảy (0 = dây 6). */
  current?: number | null;
  /** Kết quả từng dây: tô màu tên dây. */
  verdicts?: readonly (string | undefined)[];
}

export function chordDiagram(c: ChordShape, labels?: readonly string[], marks?: StringMarks): string {
  const NF = 5,
    x0 = 30,
    y0 = 56,
    sx = 28,
    fy = 36;
  const W = 200;
  // chừa đủ chỗ cho hàng tên dây dưới cùng (chữ cao khoảng 13px, nằm dưới phím cuối 22px)
  const labelY = y0 + fy * NF + 22;
  const H = labelY + 8;
  const played = c.frets.filter((x) => x > 0);
  const mx = Math.max(...played, 0),
    mn = played.length ? Math.min(...played) : 1;
  const base = mx > 5 ? mn : 1;
  let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Sơ đồ hợp âm ${c.name}">`;
  s += `<rect x="${x0}" y="${y0}" width="${sx * 5}" height="${fy * NF}" fill="var(--wood)" opacity=".12" rx="4"/>`;
  if (base === 1) s += `<rect x="${x0 - 2}" y="${y0 - 6}" width="${sx * 5 + 4}" height="7" rx="2" fill="var(--ink)"/>`;
  else
    s += `<text x="${x0 - 10}" y="${y0 + fy / 2 + 5}" text-anchor="end" font-size="15" fill="var(--mute)">${base}fr</text>`;
  for (let i = 1; i <= NF; i++)
    s += `<line x1="${x0}" x2="${x0 + sx * 5}" y1="${y0 + i * fy}" y2="${y0 + i * fy}" stroke="var(--mute)" stroke-width="2"/>`;
  for (let i = 0; i < 6; i++)
    s += `<line x1="${x0 + i * sx}" x2="${x0 + i * sx}" y1="${y0}" y2="${y0 + fy * NF}" stroke="var(--ink)" stroke-width="${2.6 - i * 0.3}"/>`;

  // ngón chặn: cùng một ngón bấm cùng một phím trên nhiều dây
  const byFinger = new Map<string, number[]>();
  c.fingers.forEach((fn, i) => {
    if (fn && c.frets[i] > 0) {
      const k = `${fn}_${c.frets[i]}`;
      byFinger.set(k, [...(byFinger.get(k) ?? []), i]);
    }
  });
  const barred = new Set<number>();
  for (const [k, a] of byFinger) {
    if (a.length < 2) continue;
    if (labels) continue;
    const fr = c.frets[a[0]] - base + 1,
      y = y0 + (fr - 0.5) * fy;
    s += `<rect x="${x0 + a[0] * sx - 11}" y="${y - 11}" width="${(a[a.length - 1] - a[0]) * sx + 22}" height="22" rx="11" fill="var(--acc)"/>`;
    s += `<text x="${x0 + ((a[0] + a[a.length - 1]) / 2) * sx}" y="${y + 5}" text-anchor="middle" font-size="14" font-weight="700" fill="#fff">${k.split('_')[0]}</text>`;
    a.forEach((i) => barred.add(i));
  }
  c.frets.forEach((fr, i) => {
    const x = x0 + i * sx;
    if (fr < 0) s += `<text x="${x}" y="${y0 - 16}" text-anchor="middle" font-size="16" fill="var(--mute)">×</text>`;
    else if (fr === 0) {
      s += `<circle cx="${x}" cy="${y0 - 21}" r="${labels ? 10 : 6}" fill="${labels ? 'var(--card)' : 'none'}" stroke="var(--ink)" stroke-width="2"/>`;
      if (labels)
        s += `<text x="${x}" y="${y0 - 17}" text-anchor="middle" font-size="11" font-weight="700" fill="var(--ink)">${labels[i]}</text>`;
    } else if (!barred.has(i)) {
      const y = y0 + (fr - base + 0.5) * fy;
      s += `<circle cx="${x}" cy="${y}" r="12" fill="var(--acc)"/><text x="${x}" y="${y + 5}" text-anchor="middle" font-size="${labels ? 11 : 14}" font-weight="700" fill="#fff">${labels ? labels[i] : c.fingers[i] || ''}</text>`;
    }
  });
  STRING_LABELS.forEach((n, i) => {
    const v = marks?.verdicts?.[i];
    const color = v === 'ok' || v === 'silent-ok' ? 'var(--ok)' : v ? 'var(--acc)' : 'var(--mute)';
    const cur = marks?.current === i;
    if (cur) s += `<rect x="${x0 + i * sx - 10}" y="${labelY - 14}" width="20" height="20" rx="6" fill="var(--ink)"/>`;
    s += `<text x="${x0 + i * sx}" y="${labelY}" text-anchor="middle" font-size="13" font-weight="${cur || v ? 700 : 400}" fill="${cur ? 'var(--bg)' : color}">${n}</text>`;
  });
  return s + '</svg>';
}
