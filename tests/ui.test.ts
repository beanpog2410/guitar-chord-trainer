// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { getChord } from '../src/music/chords';
import { chordDiagram } from '../src/ui/diagram';
import { startPractice } from '../src/ui/practice';
import { startTuner } from '../src/ui/tuner';
import { startPlay } from '../src/ui/play';

describe('sơ đồ hợp âm', () => {
  it('hàng tên dây nằm trọn trong khung SVG', () => {
    const svg = chordDiagram(getChord('C'));
    const h = Number(/viewBox="0 0 \d+ (\d+)"/.exec(svg)![1]);
    const ys = [...svg.matchAll(/<text[^>]*y="([\d.]+)"[^>]*>[EADGBe]<\/text>/g)].map((m) => Number(m[1]));
    expect(ys).toHaveLength(6);
    // chữ cỡ 13px, phần dưới chân chữ cần thêm khoảng 4px
    for (const y of ys) expect(y + 4).toBeLessThanOrEqual(h);
  });
});

describe('màn hình luyện', () => {
  beforeAll(() => {
    const html = readFileSync(resolve(import.meta.dirname, '../index.html'), 'utf8');
    document.body.innerHTML = html.split('<body>')[1].split('<script')[0];
    localStorage.clear();
    startPractice();
    startTuner();
    startPlay();
  });

  it('chế độ từng hợp âm không hiện hàng hẹn giờ 60 giây', () => {
    expect(document.getElementById('timerRow')!.hidden).toBe(true);
    expect(document.getElementById('startSw')!.hidden).toBe(true);
  });

  it('chuyển sang chế độ chuyển hợp âm thì hiện hàng hẹn giờ, quay lại thì ẩn', () => {
    (document.querySelector('[data-mode="switch"]') as HTMLElement).click();
    expect(document.getElementById('timerRow')!.hidden).toBe(false);
    expect(document.getElementById('cname')!.textContent).toBe('C');
    (document.querySelector('[data-mode="single"]') as HTMLElement).click();
    expect(document.getElementById('timerRow')!.hidden).toBe(true);
  });

  it('vẽ đủ 12 cột nốt và 4 cấp độ hợp âm', () => {
    expect(document.querySelectorAll('.col')).toHaveLength(12);
    expect(document.querySelectorAll('details.lvl')).toHaveLength(4);
    expect(document.querySelectorAll('#groups .chip').length).toBeGreaterThanOrEqual(150);
  });

  it('hiện cấu tạo hợp âm và đổi được thế bấm', () => {
    expect(document.getElementById('formula')!.textContent).toMatch(/\(1\)|1/);
    const alt = document.getElementById('alt')!;
    const before = document.getElementById('svg')!.innerHTML;
    if (!alt.hidden) {
      alt.click();
      expect(document.getElementById('svg')!.innerHTML).not.toBe(before);
    }
  });

  it('màn hình lên dây có 6 dây và 3 kiểu lên dây', () => {
    expect(document.querySelectorAll('#tStrings .chip')).toHaveLength(6);
    expect(document.querySelectorAll('#tuning option')).toHaveLength(3);
    expect(document.getElementById('tNote')!.textContent).toBe('–');
  });

  it('màn hình vòng hợp âm hiện vòng I–V–vi–IV ở giọng G và hình gảy', () => {
    expect([...document.querySelectorAll('#pRow .pbar')].map((e) => e.textContent)).toEqual(['G', 'D', 'Em', 'C']);
    expect(document.querySelectorAll('#pStrum .st')).toHaveLength(16);
    const prog = document.getElementById('pProg') as HTMLSelectElement;
    prog.value = 'custom';
    prog.dispatchEvent(new Event('change'));
    expect(document.getElementById('pCustom')!.hidden).toBe(false);
  });
});
