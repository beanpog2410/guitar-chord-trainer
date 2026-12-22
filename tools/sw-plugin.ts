import { createHash } from 'node:crypto';
import type { Plugin } from 'vite';

/**
 * Sinh service worker khi build: lưu sẵn mọi file của app (trang, JS, CSS, biểu tượng, font chữ Latin và
 * tiếng Việt) để app chạy được khi không có mạng. Tên bộ nhớ đệm đổi theo nội dung, nên mỗi bản mới
 * thay hẳn bản cũ.
 */
export function serviceWorker(): Plugin {
  return {
    name: 'gct-service-worker',
    apply: 'build',
    generateBundle(_opts, bundle) {
      const files = Object.keys(bundle).filter(
        (f) =>
          !f.endsWith('.map') &&
          // font: chỉ lưu sẵn bộ chữ Latin và tiếng Việt, các bộ khác tải khi cần
          (!/\.(woff2?|ttf)$/.test(f) || /(latin|vietnamese)/.test(f)) &&
          !/\.woff$/.test(f),
      );
      const statics = [
        './',
        'manifest.webmanifest',
        'icon-192.png',
        'icon-512.png',
        'icon-maskable-512.png',
        'apple-touch-icon.png',
      ];
      const precache = [...statics, ...files.filter((f) => f !== 'index.html')];
      const version = createHash('sha256').update(precache.join('\n')).digest('hex').slice(0, 12);
      const source = `// Sinh tự động khi build. Không sửa tay.
const CACHE = 'gct-${version}';
const PRECACHE = ${JSON.stringify(precache)};
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('gct-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  );
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  if (req.mode === 'navigate') {
    // trang: lấy bản mới khi có mạng, mất mạng thì dùng bản đã lưu
    e.respondWith(
      fetch(req)
        .then((res) => { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); return res; })
        .catch(() => caches.match(req).then((r) => r || caches.match('./'))),
    );
    return;
  }
  // file có mã băm trong tên: lấy từ bộ nhớ đệm trước
  e.respondWith(
    caches.match(req).then(
      (hit) => hit || fetch(req).then((res) => { if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); } return res; }),
    ),
  );
});
`;
      this.emitFile({ type: 'asset', fileName: 'sw.js', source });
    },
  };
}
