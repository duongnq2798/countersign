// Draws the logo (same curve as web/public/icon.svg) as PNG files, without an image library.
import fs from 'node:fs'; import zlib from 'node:zlib';
const pts = []; let cur = [7, 21], last;
for (const [c1, c2, e] of [[[4, -13], [7, -13], [6, -4]], [null, [3, 6], [5, 1]], [null, [3, -3], [3, 0]], [null, [2, 2], [4, 1]]]) {
  const add = (d) => [cur[0] + d[0], cur[1] + d[1]], p1 = c1 ? add(c1) : [2 * cur[0] - last[0], 2 * cur[1] - last[1]], p2 = add(c2), p3 = add(e);
  for (let i = 0; i <= 40; i++) { const t = i / 40, u = 1 - t; pts.push([0, 1].map((k) => u ** 3 * cur[k] + 3 * u * u * t * p1[k] + 3 * u * t * t * p2[k] + t ** 3 * p3[k])); }
  cur = p3; last = p2;
}
const dist = (x, y) => { let m = 1e9; for (let i = 1; i < pts.length; i++) { const [a, b] = pts[i - 1], dx = pts[i][0] - a, dy = pts[i][1] - b, t = Math.max(0, Math.min(1, ((x - a) * dx + (y - b) * dy) / (dx * dx + dy * dy || 1))); m = Math.min(m, Math.hypot(x - a - t * dx, y - b - t * dy)); } return m; };
const chunk = (type, data) => { const b = Buffer.concat([Buffer.from(type), data]), o = Buffer.alloc(8); o.writeUInt32BE(data.length); o.writeUInt32BE(zlib.crc32(b), 4); return Buffer.concat([o.subarray(0, 4), b, o.subarray(4)]); };
for (const [n, file] of [[256, 'brand/logo-256.png'], [180, 'web/public/icon-180.png'], [512, 'web/public/icon-512.png']]) {
  const raw = Buffer.alloc(n * (3 * n + 1)), bg = [0xc9, 0xb6, 0xff], ink = [0x17, 0x13, 0x0f], s = 32 / n;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const a = Math.max(0, Math.min(1, (1.3 - dist((x + 0.5) * s, (y + 0.5) * s)) / s + 0.5)); for (let k = 0; k < 3; k++) raw[y * (3 * n + 1) + 1 + 3 * x + k] = Math.round(bg[k] + (ink[k] - bg[k]) * a); }
  const h = Buffer.alloc(13); h.writeUInt32BE(n); h.writeUInt32BE(n, 4); h.set([8, 2, 0, 0, 0], 8);
  fs.writeFileSync(new URL(`../${file}`, import.meta.url), Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', h), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]));
}
