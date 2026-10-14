#!/usr/bin/env node
/**
 * Generates every app icon in public/ from one vector mark.
 *
 * The skill's icon rule is that sizes are rendered from a single source rather
 * than hand-exported, so the artwork cannot drift between 180px and 512px.
 * Everything below is therefore written once in normalised coordinates and
 * scaled per output.
 *
 * Two details worth stating because they are easy to get wrong:
 *
 * - Icons are opaque squares. iOS applies its own mask and shadow to the
 *   touch icon, so pre-rounding the corners or shipping an alpha channel
 *   composites the artwork onto black. Output has alpha = 255 everywhere.
 * - The maskable variant scales the mark to 85%. Android crops icons to a
 *   circle covering 80% of the width, and anything outside that circle is
 *   cut away; at 85% the shield's farthest point sits at 0.31 of the width
 *   from centre, comfortably inside the 0.40 safe radius.
 *
 * The rasteriser supersamples coverage rather than colour: each pixel counts
 * how many of its SSxSS subsamples fall inside a polygon, which gives an
 * exact fractional edge instead of a box-downsampled one. There is no image
 * dependency — the PNG is written straight from zlib.
 *
 *   npm run icons
 */
import { deflateSync } from "node:zlib";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = join(HERE, "..", "public");

const SS = 4; // subsamples per pixel edge

// The mark's colours are the product's own tokens: --color-accent #0b6e63.
const BG_TOP = [17, 141, 128];
const BG_BOTTOM = [6, 63, 57];
const MARK = [255, 255, 255];

/* ------------------------------------------------------------------ vector */

function cubic(p0, c1, c2, p1, steps) {
  const out = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const u = 1 - t;
    out.push([
      u * u * u * p0[0] + 3 * u * u * t * c1[0] + 3 * u * t * t * c2[0] + t * t * t * p1[0],
      u * u * u * p0[1] + 3 * u * u * t * c1[1] + 3 * u * t * t * c2[1] + t * t * t * p1[1],
    ]);
  }
  return out;
}

/** The shield the app already draws in its header, as a closed polygon. */
function shield(scale) {
  const cx = 0.5;
  const mid = 0.51;
  const hw = 0.245 * scale;
  const top = mid - 0.265 * scale;
  const sideEnd = mid - 0.11 * scale;
  const bottom = mid + 0.265 * scale;

  const pts = [
    [cx - hw, top],
    [cx + hw, top],
    [cx + hw, sideEnd],
    ...cubic(
      [cx + hw, sideEnd],
      [cx + hw, mid + 0.075 * scale],
      [cx + hw * 0.58, mid + 0.205 * scale],
      [cx, bottom],
      40,
    ),
    ...cubic(
      [cx, bottom],
      [cx - hw * 0.58, mid + 0.205 * scale],
      [cx - hw, mid + 0.075 * scale],
      [cx - hw, sideEnd],
      40,
    ),
  ];
  return pts;
}

const CHECK = [
  [0.372, 0.512],
  [0.465, 0.604],
  [0.636, 0.415],
];
const CHECK_HALF = 0.029;

function circle(cx, cy, r, steps = 24) {
  const pts = [];
  for (let i = 0; i < steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
  }
  return pts;
}

/**
 * A stroke as a union of quads (one per segment) and discs (one per vertex).
 * Overlapping pieces of the same colour are invisible, which is much simpler
 * than resolving a single outline through the joins.
 */
function strokePaths(points, half, scale) {
  const p = points.map(([x, y]) => [
    0.5 + (x - 0.5) * scale,
    0.51 + (y - 0.51) * scale,
  ]);
  const paths = [];
  for (let i = 0; i + 1 < p.length; i++) {
    const [ax, ay] = p[i];
    const [bx, by] = p[i + 1];
    const dx = bx - ax;
    const dy = by - ay;
    const len = Math.hypot(dx, dy) || 1;
    const nx = (-dy / len) * half;
    const ny = (dx / len) * half;
    paths.push([
      [ax + nx, ay + ny],
      [bx + nx, by + ny],
      [bx - nx, by - ny],
      [ax - nx, ay - ny],
    ]);
  }
  for (const [x, y] of p) paths.push(circle(x, y, half));
  return paths;
}

/* -------------------------------------------------------------- rasteriser */

function coverage(size, paths) {
  const cov = new Float32Array(size * size);
  const per = new Float32Array(size * size);
  for (const path of paths) {
    per.fill(0);
    const px = path.map(([x, y]) => [x * size, y * size]);
    const n = px.length;
    const xs = [];
    for (let r = 0; r < size * SS; r++) {
      // Path coordinates are in target pixels, so the sub-row must be too:
      // reading r directly would walk the whole polygon across the first
      // 1/SS of the image and squash the mark into the top edge.
      const sy = (r + 0.5) / SS;
      const ty = (r / SS) | 0;
      xs.length = 0;
      for (let i = 0; i < n; i++) {
        const a = px[i];
        const b = px[(i + 1) % n];
        if ((a[1] <= sy && b[1] > sy) || (b[1] <= sy && a[1] > sy)) {
          xs.push(a[0] + ((sy - a[1]) / (b[1] - a[1])) * (b[0] - a[0]));
        }
      }
      if (xs.length < 2) continue;
      xs.sort((u, v) => u - v);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const lo = Math.max(0, xs[k]);
        const hi = Math.min(size, xs[k + 1]);
        if (hi <= lo) continue;
        let tx = Math.max(0, Math.floor(lo));
        const last = Math.min(size - 1, Math.ceil(hi) - 1);
        for (; tx <= last; tx++) {
          const overlap = Math.min(hi, tx + 1) - Math.max(lo, tx);
          if (overlap <= 0) continue;
          // One sub-row covers `overlap` of the width and 1/SS of the height,
          // and the SS sub-rows of a pixel sum to a whole pixel.
          per[ty * size + tx] += overlap / SS;
        }
      }
    }
    // Union across paths, not accumulation: the tick is built from quads and
    // discs that overlap heavily, and summing those would clip to white long
    // before the true edge.
    for (let i = 0; i < per.length; i++) if (per[i] > cov[i]) cov[i] = per[i];
  }
  return cov;
}

function render(size, scale) {
  const bg = new Float32Array(size * size * 3);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      // A gentle top-left to bottom-right ramp: flat fields read as a
      // placeholder, a ramp reads as a surface catching light.
      const t = (x + y) / (2 * (size - 1 || 1));
      const i = (y * size + x) * 3;
      for (let c = 0; c < 3; c++) {
        bg[i + c] = BG_TOP[c] + (BG_BOTTOM[c] - BG_TOP[c]) * t;
      }
    }
  }

  const shieldCov = coverage(size, [shield(scale)]);
  const checkCov = coverage(size, strokePaths(CHECK, CHECK_HALF, scale));

  const rgba = Buffer.alloc(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    // The tick is knocked out of the shield rather than drawn over it, so the
    // background gradient shows through the cut and there is no seam.
    const mark = shieldCov[i] * (1 - checkCov[i]);
    const b = i * 3;
    const o = i * 4;
    for (let c = 0; c < 3; c++) {
      rgba[o + c] = Math.round(bg[b + c] + (MARK[c] - bg[b + c]) * mark);
    }
    rgba[o + 3] = 255;
  }
  return rgba;
}

/* ---------------------------------------------------------------- PNG write */

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const body = Buffer.concat([Buffer.from(type, "latin1"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([len, body, crc]);
}

function encodePng(size, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // colour type: truecolour + alpha
  const stride = size * 4 + 1;
  const raw = Buffer.alloc(stride * size);
  for (let y = 0; y < size; y++) {
    raw[y * stride] = 0; // filter: none
    rgba.copy(raw, y * stride + 1, y * size * 4, (y + 1) * size * 4);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

/* ------------------------------------------------------------------- output */

const TARGETS = [
  // iOS ignores everything but an opaque 180px PNG, and applies its own mask.
  { file: "apple-icon.png", size: 180, scale: 1 },
  { file: "icon-192.png", size: 192, scale: 1 },
  { file: "icon-512.png", size: 512, scale: 1 },
  { file: "icon-maskable-512.png", size: 512, scale: 0.85 },
];

mkdirSync(OUT, { recursive: true });
for (const target of TARGETS) {
  const path = join(OUT, target.file);
  writeFileSync(path, encodePng(target.size, render(target.size, target.scale)));
  console.log(`${target.file}  ${target.size}x${target.size}  scale ${target.scale}`);
}
