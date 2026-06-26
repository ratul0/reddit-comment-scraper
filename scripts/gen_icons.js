// Generates simple valid PNG icons (Reddit-orange rounded square with a white
// speech-bubble dot) at 16/48/128 px. No external dependencies (uses zlib).
const fs = require("fs");
const path = require("path");
const zlib = require("zlib");

function crc32(buf) {
  let c = ~0;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, "ascii");
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crc]);
}

function makePNG(size) {
  const px = (x, y) => {
    // Rounded square mask.
    const r = size * 0.22;
    const inX = Math.min(x, size - 1 - x);
    const inY = Math.min(y, size - 1 - y);
    if (inX < r && inY < r) {
      const dx = r - inX;
      const dy = r - inY;
      if (dx * dx + dy * dy > r * r) return [0, 0, 0, 0];
    }
    // White comment dot in the center.
    const cx = size / 2;
    const cy = size / 2;
    const dotR = size * 0.26;
    const d = Math.hypot(x - cx + size * 0.04, y - cy - size * 0.02);
    if (d < dotR) return [255, 255, 255, 255];
    // Reddit orange.
    return [255, 69, 0, 255];
  };

  const raw = Buffer.alloc((size * 4 + 1) * size);
  let o = 0;
  for (let y = 0; y < size; y++) {
    raw[o++] = 0; // filter: none
    for (let x = 0; x < size; x++) {
      const [r, g, b, a] = px(x, y);
      raw[o++] = r;
      raw[o++] = g;
      raw[o++] = b;
      raw[o++] = a;
    }
  }

  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  const idat = zlib.deflateSync(raw);
  return Buffer.concat([
    sig,
    chunk("IHDR", ihdr),
    chunk("IDAT", idat),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

const outDir = path.join(__dirname, "..", "icons");
fs.mkdirSync(outDir, { recursive: true });
for (const size of [16, 48, 128]) {
  fs.writeFileSync(path.join(outDir, `icon${size}.png`), makePNG(size));
  console.log("wrote icon" + size + ".png");
}
