import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { serviceWorker } from '../tools/sw-plugin';

const root = resolve(import.meta.dirname, '..');

describe('cài như ứng dụng (giai đoạn 7)', () => {
  it('manifest có tên, chế độ standalone và biểu tượng 192, 512, maskable', () => {
    const m = JSON.parse(readFileSync(resolve(root, 'public/manifest.webmanifest'), 'utf8'));
    expect(m.display).toBe('standalone');
    expect(m.start_url).toBe('./');
    const sizes = m.icons.map((i: { sizes: string }) => i.sizes);
    expect(sizes).toContain('192x192');
    expect(sizes).toContain('512x512');
    expect(m.icons.some((i: { purpose?: string }) => i.purpose === 'maskable')).toBe(true);
    for (const i of m.icons)
      expect(
        readFileSync(resolve(root, 'public', i.src))
          .subarray(1, 4)
          .toString(),
      ).toBe('PNG');
  });

  it('trang không còn tải font từ Google Fonts', () => {
    const html = readFileSync(resolve(root, 'index.html'), 'utf8');
    expect(html).not.toContain('fonts.googleapis.com');
    expect(html).toContain('manifest.webmanifest');
  });

  it('service worker lưu sẵn JS, CSS và font Latin/tiếng Việt, bỏ font các bộ chữ khác', () => {
    const emitted: { fileName: string; source: string }[] = [];
    const plugin = serviceWorker();
    const bundle = Object.fromEntries(
      [
        'assets/main-abc.js',
        'assets/style-abc.css',
        'assets/inter-vietnamese-400-normal-x.woff2',
        'assets/inter-cyrillic-400-normal-x.woff2',
        'assets/inter-latin-400-normal-x.woff',
        'index.html',
      ].map((f) => [f, {}]),
    );
    const gen = plugin.generateBundle as unknown as (this: unknown, o: unknown, b: unknown) => void;
    gen.call({ emitFile: (f: { fileName: string; source: string }) => emitted.push(f) }, {}, bundle);
    expect(emitted).toHaveLength(1);
    expect(emitted[0].fileName).toBe('sw.js');
    const list = JSON.parse(/PRECACHE = (\[.*?\]);/s.exec(emitted[0].source)![1]) as string[];
    expect(list).toEqual(
      expect.arrayContaining([
        './',
        'manifest.webmanifest',
        'assets/main-abc.js',
        'assets/style-abc.css',
        'assets/inter-vietnamese-400-normal-x.woff2',
      ]),
    );
    expect(list).not.toContain('assets/inter-cyrillic-400-normal-x.woff2');
    expect(list).not.toContain('assets/inter-latin-400-normal-x.woff');
  });
});
