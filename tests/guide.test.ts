// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { startGuide, VIEW_HINTS } from '../src/ui/guide';

const html = readFileSync(resolve(import.meta.dirname, '../index.html'), 'utf8');

describe('hướng dẫn bắt đầu', () => {
  beforeEach(() => {
    document.body.innerHTML = html.split('<body>')[1].split('<script')[0];
    localStorage.clear();
    Element.prototype.scrollIntoView = () => {};
  });

  it('người mới thấy hướng dẫn, ẩn đi thì lần sau vẫn ẩn và mở lại được', () => {
    startGuide(
      () => {},
      () => {},
    );
    const box = document.getElementById('guide')!;
    const show = document.getElementById('guideShow')!;
    expect(box.hidden).toBe(false);
    expect(show.hidden).toBe(true);
    document.getElementById('guideHide')!.click();
    expect(box.hidden).toBe(true);
    expect(show.hidden).toBe(false);

    startGuide(
      () => {},
      () => {},
    );
    expect(box.hidden).toBe(true);
    show.click();
    expect(box.hidden).toBe(false);
  });

  it('nút trong hướng dẫn mở đúng màn hình và bấm hộ nút micro', () => {
    const went: string[] = [];
    let mic = 0;
    const g = startGuide(
      (v) => went.push(v),
      () => mic++,
    );
    (document.querySelector('#guide [data-go="tuner"]') as HTMLElement).click();
    (document.querySelector('#guide [data-go="practice"]') as HTMLElement).click();
    expect(went).toEqual(['tuner', 'practice']);
    document.getElementById('gMic')!.click();
    expect(mic).toBe(1);
    g.setMic(true);
    expect(document.getElementById('gStepMic')!.classList.contains('done')).toBe(true);
    expect(document.getElementById('gMic')!.textContent).toBe('Micro đang bật');
  });

  it('màn hình nào cũng có một dòng giải thích', () => {
    for (const v of ['practice', 'play', 'learn', 'tuner']) {
      expect(document.querySelector(`#tabs [data-view="${v}"]`)).not.toBeNull();
      expect(VIEW_HINTS[v].length).toBeGreaterThan(10);
    }
  });
});
