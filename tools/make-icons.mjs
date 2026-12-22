// Vẽ biểu tượng app (ô vuông bo góc màu san hô, sơ đồ hợp âm trắng) và ghi PNG không cần thư viện ảnh.
import { writeFileSync, mkdirSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const crcTable = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc = (buf) => {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const c = Buffer.alloc(4);
  c.writeUInt32BE(crc(td));
  return Buffer.concat([len, td, c]);
}
function png(size, px) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      const [r, g, b, a] = px(x + 0.5, y + 0.5);
      const o = y * (size * 4 + 1) + 1 + x * 4;
      raw[o] = r;
      raw[o + 1] = g;
      raw[o + 2] = b;
      raw[o + 3] = a;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}
const BG = [232, 85, 61],
  FG = [255, 250, 243];
const sstep = (e0, e1, x) => Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
function icon(size, maskable) {
  const s = size;
  const pad = maskable ? 0 : s * 0.06,
    rad = maskable ? 0 : s * 0.22;
  // vùng an toàn của icon maskable là 80% giữa
  const k = maskable ? 0.78 : 1;
  return png(s, (x, y) => {
    // nền bo góc
    const dx = Math.max(pad + rad - x, 0, x - (s - pad - rad)),
      dy = Math.max(pad + rad - y, 0, y - (s - pad - rad));
    const inside = 1 - sstep(rad - 1, rad + 1, Math.hypot(dx, dy));
    if (inside <= 0) return [0, 0, 0, 0];
    // hệ toạ độ chuẩn hoá 0..1 quanh tâm, thu nhỏ theo k
    const u = 0.5 + (x / s - 0.5) / k,
      v = 0.5 + (y / s - 0.5) / k;
    let fg = 0;
    const lw = 0.0085;
    // 6 dây dọc, 4 phím ngang, lược đàn dày
    for (let i = 0; i < 6; i++) {
      const sx = 0.27 + i * 0.092;
      if (Math.abs(u - sx) < lw && v > 0.27 && v < 0.78) fg = 1;
    }
    for (let j = 1; j <= 4; j++) {
      const fy = 0.27 + j * 0.1275;
      if (Math.abs(v - fy) < lw * 0.9 && u > 0.27 - lw && u < 0.73 + lw) fg = 1;
    }
    if (Math.abs(v - 0.27) < lw * 3.2 && u > 0.27 - lw && u < 0.73 + lw) fg = 1;
    // 3 chấm bấm (thế C)
    for (const [si, fr] of [
      [1, 3],
      [2, 2],
      [4, 1],
    ]) {
      const cx = 0.27 + si * 0.092,
        cy = 0.27 + (fr - 0.5) * 0.1275;
      if (Math.hypot(u - cx, v - cy) < 0.042) fg = 1;
    }
    const c = fg ? FG : BG;
    return [c[0], c[1], c[2], Math.round(255 * inside)];
  });
}
const out = process.argv[2];
mkdirSync(out, { recursive: true });
writeFileSync(`${out}/icon-192.png`, icon(192, false));
writeFileSync(`${out}/icon-512.png`, icon(512, false));
writeFileSync(`${out}/icon-maskable-512.png`, icon(512, true));
writeFileSync(`${out}/apple-touch-icon.png`, icon(180, true));
console.log('ok');
