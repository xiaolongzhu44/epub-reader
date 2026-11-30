import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const buildDir = path.resolve(__dirname, '../build');

fs.mkdirSync(buildDir, { recursive: true });

function clamp(v, min = 0, max = 1) {
  return v < min ? min : v > max ? max : v;
}

function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function mix(a, b, t) {
  return a + (b - a) * t;
}

function blendPixel(dst, r, g, b, a) {
  const alpha = clamp(a);
  if (alpha <= 0) return;
  const inv = 1 - alpha;
  const outA = alpha + dst[3] * inv;
  if (outA <= 0) return;
  dst[0] = (r * alpha + dst[0] * dst[3] * inv) / outA;
  dst[1] = (g * alpha + dst[1] * dst[3] * inv) / outA;
  dst[2] = (b * alpha + dst[2] * dst[3] * inv) / outA;
  dst[3] = outA;
}

function roundedRectSdf(px, py, cx, cy, hw, hh, r) {
  const qx = Math.abs(px - cx) - (hw - r);
  const qy = Math.abs(py - cy) - (hh - r);
  const outDist = Math.hypot(Math.max(qx, 0), Math.max(qy, 0));
  const inDist = Math.min(Math.max(qx, qy), 0);
  return outDist + inDist - r;
}

/**
 * Sample our crisp book icon at normalized coordinates u, v in [0, 1].
 * Returns [r, g, b, a] in [0, 1].
 */
function sampleIcon(u, v) {
  const out = [0, 0, 0, 0];
  const aa = 0.0045;

  // 1. Rounded app badge background (deep ink indigo to royal slate gradient)
  const bgSdf = roundedRectSdf(u, v, 0.5, 0.5, 0.455, 0.455, 0.19);
  const bgAlpha = 1 - smoothstep(-aa, aa, bgSdf);
  if (bgAlpha > 0) {
    const grad = clamp((u * 0.45 + v * 0.85) * 0.95);
    const r = mix(0.11, 0.18, grad);
    const g = mix(0.17, 0.29, grad);
    const b = mix(0.32, 0.47, grad);
    // Subtle top sheen
    const sheen = Math.max(0, 1 - v * 2.2) * 0.08;
    blendPixel(out, r + sheen, g + sheen, b + sheen * 1.1, bgAlpha);

    // Inner subtle border glow
    const borderBand = (1 - smoothstep(0.0, 0.016, Math.abs(bgSdf + 0.012))) * 0.18;
    if (borderBand > 0) {
      blendPixel(out, 0.72, 0.84, 1.0, borderBand * bgAlpha);
    }
  }

  // 2. Soft drop shadow beneath the book
  const shadowSdf = roundedRectSdf(u, v, 0.5, 0.545, 0.31, 0.235, 0.045);
  const shadowAlpha = (1 - smoothstep(-0.02, 0.06, shadowSdf)) * 0.34;
  if (shadowAlpha > 0 && bgAlpha > 0) {
    blendPixel(out, 0.03, 0.06, 0.13, shadowAlpha * bgAlpha);
  }

  // 3. Hardcover backing (warm leather / bronze cover peeking underneath pages)
  const coverSdf = roundedRectSdf(u, v, 0.5, 0.525, 0.315, 0.228, 0.042);
  const coverAlpha = 1 - smoothstep(-aa, aa, coverSdf);
  if (coverAlpha > 0) {
    const coverShade = mix(0.84, 0.68, clamp((v - 0.3) / 0.45));
    blendPixel(out, 0.85 * coverShade, 0.62 * coverShade, 0.36 * coverShade, coverAlpha);
  }

  // 4. Open left & right pages with gentle upward spine arch
  const spineDist = Math.abs(u - 0.5);
  const arch = Math.exp(-Math.pow(spineDist / 0.11, 2)) * 0.026;
  const pageTop = 0.305 + arch;
  const pageBottom = 0.715 + arch * 0.65;

  const leftPageSdf = roundedRectSdf(
    u,
    v,
    0.352,
    (pageTop + pageBottom) * 0.5,
    0.148,
    (pageBottom - pageTop) * 0.5,
    0.026
  );
  const rightPageSdf = roundedRectSdf(
    u,
    v,
    0.648,
    (pageTop + pageBottom) * 0.5,
    0.148,
    (pageBottom - pageTop) * 0.5,
    0.026
  );

  const leftAlpha = 1 - smoothstep(-aa, aa, leftPageSdf);
  const rightAlpha = 1 - smoothstep(-aa, aa, rightPageSdf);

  if (leftAlpha > 0) {
    // Ivory paper with soft crease shadow near spine
    const crease = smoothstep(0.0, 0.075, 0.5 - u);
    const shade = mix(0.86, 1.0, crease);
    blendPixel(out, 0.99 * shade, 0.975 * shade, 0.94 * shade, leftAlpha);
  }

  if (rightAlpha > 0) {
    const crease = smoothstep(0.0, 0.075, u - 0.5);
    const shade = mix(0.84, 0.99, crease);
    blendPixel(out, 0.985 * shade, 0.97 * shade, 0.935 * shade, rightAlpha);
  }

  // 5. Center spine groove line
  const grooveSdf = roundedRectSdf(u, v, 0.5, 0.52, 0.008, 0.195, 0.004);
  const grooveAlpha = (1 - smoothstep(-aa, aa, grooveSdf)) * 0.45;
  if (grooveAlpha > 0) {
    blendPixel(out, 0.25, 0.3, 0.4, grooveAlpha);
  }

  // 6. Crisp typography lines on left and right pages
  const lineYs = [0.405, 0.465, 0.525, 0.585, 0.645];
  for (let i = 0; i < lineYs.length; i++) {
    const ly = lineYs[i] + arch * 0.4;
    // Left page lines
    const lw = i === 0 ? 0.088 : i === 4 ? 0.068 : 0.098;
    const lcx = 0.25 + lw;
    const lSdf = roundedRectSdf(u, v, lcx, ly, lw, 0.011, 0.008);
    const lA = 1 - smoothstep(-aa, aa, lSdf);
    if (lA > 0 && leftAlpha > 0) {
      if (i === 0) {
        blendPixel(out, 0.2, 0.34, 0.56, lA * 0.85);
      } else {
        blendPixel(out, 0.36, 0.42, 0.52, lA * 0.55);
      }
    }

    // Right page lines (offset below bookmark on top rows)
    const rLeft = 0.545;
    const rRight = i < 2 ? 0.665 : i === 4 ? 0.71 : 0.745;
    const rw = (rRight - rLeft) * 0.5;
    const rcx = (rLeft + rRight) * 0.5;
    const rSdf = roundedRectSdf(u, v, rcx, ly, rw, 0.011, 0.008);
    const rA = 1 - smoothstep(-aa, aa, rSdf);
    if (rA > 0 && rightAlpha > 0) {
      if (i === 2) {
        // Warm highlight stroke symbolizing notes/highlights
        const hlSdf = roundedRectSdf(u, v, rcx, ly, rw + 0.01, 0.021, 0.009);
        const hlA = (1 - smoothstep(-aa, aa, hlSdf)) * 0.42;
        blendPixel(out, 0.99, 0.82, 0.28, hlA);
      }
      blendPixel(out, 0.36, 0.42, 0.52, rA * 0.58);
    }
  }

  // 7. Crimson-coral bookmark ribbon hanging from top-right page
  const bmLeft = 0.688;
  const bmRight = 0.746;
  const bmTop = 0.282;
  const bmBottom = 0.478;
  const bmCenter = (bmLeft + bmRight) * 0.5;
  const notchDepth = 0.032;
  const notchEdgeY = bmBottom - notchDepth * (1 - Math.abs(u - bmCenter) / ((bmRight - bmLeft) * 0.5));
  if (u >= bmLeft - aa && u <= bmRight + aa && v >= bmTop - aa && v <= bmBottom + aa) {
    const dx = Math.max(bmLeft - u, u - bmRight, bmTop - v, v - notchEdgeY);
    const bmA = 1 - smoothstep(-aa, aa, dx);
    if (bmA > 0) {
      const bmShade = mix(1.0, 0.82, clamp((v - bmTop) / (bmBottom - bmTop)));
      blendPixel(out, 0.92 * bmShade, 0.29 * bmShade, 0.32 * bmShade, bmA);
    }
  }

  return out;
}

function renderRgba(size) {
  const buf = Buffer.alloc(size * size * 4);
  // 2x2 supersampling for crisp edges at every icon resolution
  const offsets = [0.25, 0.75];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (const oy of offsets) {
        for (const ox of offsets) {
          const [sr, sg, sb, sa] = sampleIcon((x + ox) / size, (y + oy) / size);
          r += sr * sa;
          g += sg * sa;
          b += sb * sa;
          a += sa;
        }
      }
      const idx = (y * size + x) * 4;
      const outA = a / 4;
      if (outA > 0) {
        buf[idx] = Math.round(clamp(r / a) * 255);
        buf[idx + 1] = Math.round(clamp(g / a) * 255);
        buf[idx + 2] = Math.round(clamp(b / a) * 255);
        buf[idx + 3] = Math.round(clamp(outA) * 255);
      } else {
        buf[idx] = 0;
        buf[idx + 1] = 0;
        buf[idx + 2] = 0;
        buf[idx + 3] = 0;
      }
    }
  }
  return buf;
}

// --- Minimal PNG encoder ---
const crcTable = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  }
  crcTable[n] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePng(size, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = size * 4;
  const raw = Buffer.alloc((stride + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (stride + 1)] = 0; // filter None
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const compressed = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', compressed),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

// --- Windows ICO encoder (32-bit DIB BMP for <=128, PNG for 256) ---
function encodeIcoBmpEntry(size, rgba) {
  const headerSize = 40;
  const pixelBytes = size * size * 4;
  const maskRowStride = Math.ceil(size / 32) * 4;
  const maskBytes = maskRowStride * size;
  const buf = Buffer.alloc(headerSize + pixelBytes + maskBytes);

  // BITMAPINFOHEADER
  buf.writeUInt32LE(headerSize, 0);
  buf.writeInt32LE(size, 4);
  buf.writeInt32LE(size * 2, 8); // height * 2 (XOR + AND masks)
  buf.writeUInt16LE(1, 12); // planes
  buf.writeUInt16LE(32, 14); // bpp
  buf.writeUInt32LE(0, 16); // BI_RGB
  buf.writeUInt32LE(pixelBytes + maskBytes, 20);

  // Bottom-up BGRA pixels
  let offset = headerSize;
  for (let y = size - 1; y >= 0; y--) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      buf[offset++] = rgba[idx + 2]; // B
      buf[offset++] = rgba[idx + 1]; // G
      buf[offset++] = rgba[idx];     // R
      buf[offset++] = rgba[idx + 3]; // A
    }
  }

  // Bottom-up 1-bit AND mask (1 = transparent where alpha == 0)
  for (let y = size - 1; y >= 0; y--) {
    const rowStart = headerSize + pixelBytes + (size - 1 - y) * maskRowStride;
    for (let x = 0; x < size; x++) {
      const alpha = rgba[(y * size + x) * 4 + 3];
      if (alpha === 0) {
        buf[rowStart + (x >> 3)] |= 0x80 >> (x & 7);
      }
    }
  }
  return buf;
}

function encodeIco(sizes) {
  const entries = sizes.map((size) => {
    const rgba = renderRgba(size);
    const data = size >= 256 ? encodePng(size, rgba) : encodeIcoBmpEntry(size, rgba);
    return { size, data };
  });

  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type 1 = ICO
  header.writeUInt16LE(entries.length, 4);

  const dirEntries = [];
  let imageOffset = 6 + entries.length * 16;
  for (const entry of entries) {
    const dir = Buffer.alloc(16);
    dir[0] = entry.size >= 256 ? 0 : entry.size;
    dir[1] = entry.size >= 256 ? 0 : entry.size;
    dir[2] = 0; // palette count
    dir[3] = 0; // reserved
    dir.writeUInt16LE(1, 4); // planes
    dir.writeUInt16LE(32, 6); // bpp
    dir.writeUInt32LE(entry.data.length, 8);
    dir.writeUInt32LE(imageOffset, 12);
    dirEntries.push(dir);
    imageOffset += entry.data.length;
  }

  return Buffer.concat([header, ...dirEntries, ...entries.map((e) => e.data)]);
}

// Generate 512x512 PNG and multi-resolution ICO (16, 32, 48, 64, 128, 256)
const png512 = encodePng(512, renderRgba(512));
const pngPath = path.join(buildDir, 'icon.png');
fs.writeFileSync(pngPath, png512);

const icoBuf = encodeIco([16, 32, 48, 64, 128, 256]);
const icoPath = path.join(buildDir, 'icon.ico');
fs.writeFileSync(icoPath, icoBuf);

console.log(`Generated ${pngPath} (${png512.length} bytes)`);
console.log(`Generated ${icoPath} (${icoBuf.length} bytes)`);
