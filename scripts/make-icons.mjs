// Gera os ícones do app (PNG + ICO) desenhando a marca em 32 unidades.
// Sem dependências: PNG codificado à mão com zlib.
import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';

const OUT = new URL('../src-tauri/icons/', import.meta.url);
mkdirSync(OUT, { recursive: true });

const GREEN = [31, 100, 73];
const CREAM = [247, 246, 236];
const MARKER = [239, 224, 122];

// Elementos da marca em coordenadas 0..32
const BARS = [
  [7, 8.6, 15.5, 2.4],
  [7, 14.6, 18.5, 2.4],
  [7, 20.6, 8.5, 2.4],
];
const CURSOR = [18.2, 19.6, 6.4, 6.0];

function insideRoundRect(x, y, [rx, ry, w, h], radius) {
  if (x < rx || y < ry || x > rx + w || y > ry + h) return false;
  const cx = Math.min(Math.max(x, rx + radius), rx + w - radius);
  const cy = Math.min(Math.max(y, ry + radius), ry + h - radius);
  return (x - cx) ** 2 + (y - cy) ** 2 <= radius ** 2 || (x >= rx + radius && x <= rx + w - radius) || (y >= ry + radius && y <= ry + h - radius);
}

function colorAt(x, y) {
  if (!insideRoundRect(x, y, [0, 0, 32, 32], 8)) return [0, 0, 0, 0];
  if (insideRoundRect(x, y, CURSOR, 1.5)) return [...MARKER, 255];
  for (const bar of BARS) {
    if (insideRoundRect(x, y, bar, bar[3] / 2)) return [...CREAM, 255];
  }
  return [...GREEN, 255];
}

function render(size) {
  const scale = 32 / size;
  const samples = size <= 48 ? 4 : 2;
  const data = Buffer.alloc(size * size * 4);
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < samples; sy++) {
        for (let sx = 0; sx < samples; sx++) {
          const x = (px + (sx + 0.5) / samples) * scale;
          const y = (py + (sy + 0.5) / samples) * scale;
          const [cr, cg, cb, ca] = colorAt(x, y);
          const alpha = ca / 255;
          r += cr * alpha;
          g += cg * alpha;
          b += cb * alpha;
          a += alpha;
        }
      }
      const count = samples * samples;
      const alpha = a / count;
      const offset = (py * size + px) * 4;
      data[offset] = alpha > 0 ? Math.round(r / a) : 0;
      data[offset + 1] = alpha > 0 ? Math.round(g / a) : 0;
      data[offset + 2] = alpha > 0 ? Math.round(b / a) : 0;
      data[offset + 3] = Math.round(alpha * 255);
    }
  }
  return data;
}

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) crc = crcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, body) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(body.length);
  const typeBuffer = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuffer, body])));
  return Buffer.concat([length, typeBuffer, body, crc]);
}

function png(size) {
  const rgba = render(size);
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    rgba.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header[8] = 8;
  header[9] = 6;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function ico(sizes) {
  const images = sizes.map((size) => ({ size, data: png(size) }));
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);
  const entries = [];
  let offset = 6 + images.length * 16;
  for (const image of images) {
    const entry = Buffer.alloc(16);
    entry[0] = image.size >= 256 ? 0 : image.size;
    entry[1] = image.size >= 256 ? 0 : image.size;
    entry.writeUInt16LE(1, 4);
    entry.writeUInt16LE(32, 6);
    entry.writeUInt32LE(image.data.length, 8);
    entry.writeUInt32LE(offset, 12);
    offset += image.data.length;
    entries.push(entry);
  }
  return Buffer.concat([header, ...entries, ...images.map((image) => image.data)]);
}

const files = [
  ['icon.png', png(512)],
  ['32x32.png', png(32)],
  ['128x128.png', png(128)],
  ['128x128@2x.png', png(256)],
  ['icon.ico', ico([16, 32, 48, 64, 128, 256])],
];

for (const [name, data] of files) {
  writeFileSync(new URL(name, OUT), data);
  console.log(`${name}: ${data.length} bytes`);
}
