import { PIXEL_HEIGHT, PIXEL_WIDTH } from "../shared/pixelTrailer";

/**
 * The pixel trailer, drawn straight into a 320×180 canvas.
 *
 * There is no video file behind this. A ten-scene trailer encoded as H.264
 * would be a megabyte to download before the first sentence could be read, a
 * second copy for the light theme, and a poster frame that no longer matches
 * the film once either changes. What the trailer explains is shapes — a host
 * resolving, a banner being refused, entries chaining into a root — and shapes
 * redraw more sharply at this size than footage of them ever would.
 *
 * Everything is drawn on an integer grid with a five-by-seven bitmap font,
 * because a browser-scaled TTF at eight pixels is a smear that only looks
 * retro once it has been upscaled. The palette is deliberately small and
 * borrows the report's meaning: green, amber and red only ever carry a verdict,
 * and every other hue here is decoration.
 *
 * The numbers are the sample dossier's own — the address it resolved, the ASN
 * it found, the seven instruments that bind, the twenty-one it excludes, the
 * score of 47, the nine ledger entries and the root they hash to. A trailer
 * with invented figures would be the one place on the page a reader could not
 * check against the report the page already cites.
 */

type Ctx = CanvasRenderingContext2D;

const C = {
  void: "#05070d",
  grid: "#0a1120",
  panel: "#0d1526",
  panel2: "#121c33",
  line: "#223050",
  ink: "#0b1020",
  paper: "#e9eefb",
  paper2: "#c9d4ea",
  white: "#ffffff",
  dim: "#8b9ab9",
  faint: "#4a5a80",
  blue: "#6a9bff",
  violet: "#a78bfa",
  teal: "#38e0c8",
  green: "#37d399",
  amber: "#f2b73f",
  red: "#ff6b6b",
} as const;

/* ── A five-by-seven font ───────────────────────────────────────────────────
   One string per glyph, rows separated by "|". Only what the film prints is
   here; an unknown character falls back to "?", so a typo in a caption is
   visible rather than invisible. */

const GLYPHS: Record<string, string> = {
  A: "01110|10001|10001|11111|10001|10001|10001",
  B: "11110|10001|10001|11110|10001|10001|11110",
  C: "01110|10001|10000|10000|10000|10001|01110",
  D: "11110|10001|10001|10001|10001|10001|11110",
  E: "11111|10000|10000|11110|10000|10000|11111",
  F: "11111|10000|10000|11110|10000|10000|10000",
  G: "01110|10001|10000|10111|10001|10001|01111",
  H: "10001|10001|10001|11111|10001|10001|10001",
  I: "11111|00100|00100|00100|00100|00100|11111",
  J: "00111|00010|00010|00010|00010|10010|01100",
  K: "10001|10010|10100|11000|10100|10010|10001",
  L: "10000|10000|10000|10000|10000|10000|11111",
  M: "10001|11011|10101|10101|10001|10001|10001",
  N: "10001|11001|10101|10011|10001|10001|10001",
  O: "01110|10001|10001|10001|10001|10001|01110",
  P: "11110|10001|10001|11110|10000|10000|10000",
  Q: "01110|10001|10001|10001|10101|10010|01101",
  R: "11110|10001|10001|11110|10100|10010|10001",
  S: "01111|10000|10000|01110|00001|00001|11110",
  T: "11111|00100|00100|00100|00100|00100|00100",
  U: "10001|10001|10001|10001|10001|10001|01110",
  V: "10001|10001|10001|10001|10001|01010|00100",
  W: "10001|10001|10001|10101|10101|11011|10001",
  X: "10001|10001|01010|00100|01010|10001|10001",
  Y: "10001|10001|01010|00100|00100|00100|00100",
  Z: "11111|00001|00010|00100|01000|10000|11111",
  "0": "01110|10001|10011|10101|11001|10001|01110",
  "1": "00100|01100|00100|00100|00100|00100|01110",
  "2": "01110|10001|00001|00010|00100|01000|11111",
  "3": "11111|00010|00100|00010|00001|10001|01110",
  "4": "00010|00110|01010|10010|11111|00010|00010",
  "5": "11111|10000|11110|00001|00001|10001|01110",
  "6": "00110|01000|10000|11110|10001|10001|01110",
  "7": "11111|00001|00010|00100|01000|01000|01000",
  "8": "01110|10001|10001|01110|10001|10001|01110",
  "9": "01110|10001|10001|01111|00001|00010|01100",
  " ": "00000|00000|00000|00000|00000|00000|00000",
  ".": "00000|00000|00000|00000|00000|01100|01100",
  ",": "00000|00000|00000|00000|01100|01100|00100",
  ":": "00000|01100|01100|00000|01100|01100|00000",
  "/": "00001|00010|00010|00100|01000|01000|10000",
  "-": "00000|00000|00000|11111|00000|00000|00000",
  "+": "00000|00100|00100|11111|00100|00100|00000",
  "=": "00000|00000|11111|00000|11111|00000|00000",
  ">": "01000|00100|00010|00001|00010|00100|01000",
  "#": "01010|01010|11111|01010|11111|01010|01010",
  "%": "11001|11010|00010|00100|01000|01011|10011",
  "?": "01110|10001|00001|00010|00100|00000|00100",
  "!": "00100|00100|00100|00100|00100|00000|00100",
  "'": "00100|00100|00000|00000|00000|00000|00000",
  "(": "00010|00100|01000|01000|01000|00100|00010",
  ")": "01000|00100|00010|00010|00010|00100|01000",
};

const FONT = new Map<string, string[]>(
  Object.entries(GLYPHS).map(([glyph, rows]) => [glyph, rows.split("|")]),
);

/* ── Primitives ───────────────────────────────────────────────────────────── */

function px(
  ctx: Ctx,
  x: number,
  y: number,
  w: number,
  h: number,
  colour: string,
): void {
  ctx.fillStyle = colour;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

/** A panel with a one-pixel edge, the way an old dialog was drawn. */
function panel(
  ctx: Ctx,
  x: number,
  y: number,
  w: number,
  h: number,
  fill: string = C.panel,
  edge: string = C.line,
): void {
  px(ctx, x, y, w, h, edge);
  px(ctx, x + 1, y + 1, w - 2, h - 2, fill);
}

/** Draws a string and returns its width, so a caller can lay out beside it. */
function text(
  ctx: Ctx,
  value: string,
  x: number,
  y: number,
  colour: string,
  scale = 1,
): number {
  let cursor = x;
  for (const character of value.toUpperCase()) {
    const rows = FONT.get(character) ?? FONT.get("?") ?? [];
    for (let row = 0; row < rows.length; row += 1) {
      const bits = rows[row] ?? "";
      for (let col = 0; col < bits.length; col += 1) {
        if (bits[col] === "1") {
          px(ctx, cursor + col * scale, y + row * scale, scale, scale, colour);
        }
      }
    }
    cursor += 6 * scale;
  }
  return cursor - x;
}

function textWidth(value: string, scale = 1): number {
  return value.length * 6 * scale - scale;
}

const clamp01 = (value: number): number => Math.max(0, Math.min(1, value));

/** A reveal that starts at `from` and finishes `span` later. */
const after = (progress: number, from: number, span: number): number =>
  clamp01((progress - from) / span);

function tick(ctx: Ctx, x: number, y: number, colour: string): void {
  px(ctx, x, y + 4, 2, 2, colour);
  px(ctx, x + 2, y + 6, 2, 2, colour);
  px(ctx, x + 4, y + 2, 2, 2, colour);
  px(ctx, x + 6, y, 2, 2, colour);
  px(ctx, x + 8, y - 2, 2, 2, colour);
}

function cross(ctx: Ctx, x: number, y: number, colour: string): void {
  for (let step = 0; step < 5; step += 1) {
    px(ctx, x + step * 2, y + step * 1.5, 2, 2, colour);
    px(ctx, x + 8 - step * 2, y + step * 1.5, 2, 2, colour);
  }
}

/** The little crawler that walks the page cards. */
function crawler(ctx: Ctx, x: number, y: number, now: number): void {
  const bob = Math.floor(now / 180) % 2 === 0 ? 0 : 1;
  px(ctx, x, y + bob, 16, 9, C.blue);
  px(ctx, x + 3, y + 3 + bob, 4, 4, C.ink);
  px(ctx, x + 4, y + 4 + bob, 2, 2, C.teal);
  px(ctx, x + 11, y + 3 + bob, 3, 2, C.teal);
  px(ctx, x - 2, y + 2 + bob, 2, 5, C.dim);
  px(ctx, x + 16, y + 2 + bob, 2, 5, C.dim);
  px(ctx, x + 2, y + 9 + bob, 3, 2, C.dim);
  px(ctx, x + 11, y + 9 + bob, 3, 2, C.dim);
  // The antenna, and the light that says it is working.
  px(ctx, x + 7, y - 4 + bob, 1, 4, C.dim);
  px(
    ctx,
    x + 6,
    y - 6 + bob,
    3,
    2,
    Math.floor(now / 300) % 2 === 0 ? C.red : C.amber,
  );
}

/** The bell a webhook rings. */
function bell(ctx: Ctx, x: number, y: number, colour: string): void {
  px(ctx, x + 3, y, 6, 2, colour);
  px(ctx, x + 1, y + 2, 10, 2, colour);
  px(ctx, x + 1, y + 4, 10, 5, colour);
  px(ctx, x, y + 9, 12, 2, colour);
  px(ctx, x + 5, y + 12, 2, 2, colour);
}

/* ── The frame every scene sits in ────────────────────────────────────────── */

function grid(ctx: Ctx): void {
  for (let x = 0; x < PIXEL_WIDTH; x += 16)
    px(ctx, x, 0, 1, PIXEL_HEIGHT, C.grid);
  for (let y = 0; y < PIXEL_HEIGHT; y += 16)
    px(ctx, 0, y, PIXEL_WIDTH, 1, C.grid);
}

function hud(ctx: Ctx, index: number, now: number): void {
  text(
    ctx,
    `PX ${String(index + 1).padStart(2, "0")}/${String(
      PIXEL_TOTAL_SCENES,
    ).padStart(2, "0")}`,
    8,
    6,
    C.faint,
  );
  const blink = Math.floor(now / 500) % 2 === 0;
  if (blink) px(ctx, PIXEL_WIDTH - 32, 7, 4, 4, C.red);
  text(ctx, "REC", PIXEL_WIDTH - 24, 6, blink ? C.dim : C.faint);
  text(ctx, "CODEFORWHAT · SOVEREIGN AUDITOR", 8, PIXEL_HEIGHT - 10, C.faint);
  text(ctx, "320X180", PIXEL_WIDTH - 50, PIXEL_HEIGHT - 10, C.faint);
}

/** Scanlines last, so the texture covers the picture rather than sitting in it. */
function scanlines(ctx: Ctx): void {
  for (let y = 0; y < PIXEL_HEIGHT; y += 3) {
    px(ctx, 0, y, PIXEL_WIDTH, 1, "rgba(0, 0, 0, 0.18)");
  }
}

/* ── 00 · The address ─────────────────────────────────────────────────────── */

function sceneAddress(ctx: Ctx, progress: number, now: number): void {
  panel(ctx, 16, 26, 288, 122);
  text(ctx, "01 · RESOLVE", 24, 32, C.teal);

  const command = "AUDIT EXAMPLE.COM";
  const shown = Math.floor(after(progress, 0, 0.4) * command.length);
  const typed = text(ctx, `> ${command.slice(0, shown)}`, 26, 46, C.paper);
  const caretOn = Math.floor(now / 360) % 2 === 0;
  if (caretOn && shown < command.length) {
    px(ctx, 26 + typed + 2, 46, 4, 7, C.teal);
  }

  const rows: [string, string][] = [
    ["AAAA", "2606:4700::AC42"],
    ["ASN", "AS13335 CLOUDFLARE"],
    ["GEO", "US · TENNESSEE"],
  ];
  rows.forEach(([key, value], at) => {
    if (progress <= 0.36 + at * 0.15) return;
    const y = 66 + at * 18;
    text(ctx, key, 30, y, C.dim);
    text(ctx, value, 84, y, C.paper);
  });

  // The resolved host, as a pixel globe with one lit dot.
  const globeX = 258;
  const globeY = 108;
  for (let step = 0; step < 28; step += 1) {
    const angle = (step / 28) * Math.PI * 2;
    px(
      ctx,
      globeX + Math.cos(angle) * 18,
      globeY + Math.sin(angle) * 13,
      2,
      2,
      progress > 0.7 ? C.teal : C.faint,
    );
  }
  px(ctx, globeX + 2, globeY - 6, 3, 3, C.red);
  text(ctx, "RESOLVED", 232, 132, C.dim);
}

/* ── 01 · The crawl ───────────────────────────────────────────────────────── */

function sceneCrawl(ctx: Ctx, progress: number, now: number): void {
  text(ctx, "02 · CRAWL", 16, 24, C.teal);

  for (let card = 0; card < 4; card += 1) {
    const x = 16 + card * 73;
    panel(ctx, x, 38, 66, 74);
    text(ctx, `PAGE ${card + 1}`, x + 6, 44, C.dim);
    const bars = [44, 34, 50];
    bars.forEach((width, row) => {
      const grow = after(progress, 0.1 + card * 0.12 + row * 0.04, 0.2);
      px(ctx, x + 6, 56 + row * 8, Math.max(2, width * grow), 4, C.faint);
    });
    if (progress > 0.28 + card * 0.16) {
      tick(ctx, x + 6, 90, C.green);
      text(ctx, "200", x + 22, 90, C.green);
    }
  }

  // The crawler walks the row of pages, which is the point of the scene: a
  // crawl is a sequence, not a fetch of the home page.
  const at = clamp01(progress / 0.9);
  crawler(ctx, 18 + at * 262, 120, now);
  text(ctx, "25 PAGES · 3 LEVELS · ROBOTS OK", 16, 146, C.dim);
}

/* ── 02 · The render ──────────────────────────────────────────────────────── */

function sceneRender(ctx: Ctx, progress: number): void {
  text(ctx, "03 · RENDER", 16, 24, C.teal);
  panel(ctx, 16, 36, 288, 112);
  px(ctx, 17, 37, 286, 12, C.panel2);
  [C.red, C.amber, C.green].forEach((colour, at) => {
    px(ctx, 22 + at * 8, 41, 4, 4, colour);
  });
  text(ctx, "EXAMPLE.COM", 50, 40, C.dim);

  // The page, built as the visitor's browser would build it.
  panel(ctx, 24, 56, 120, 76, C.paper, C.paper2);
  const lines: [number, number][] = [
    [8, 46],
    [28, 74],
    [48, 58],
    [68, 34],
  ];
  for (const [offset, width] of lines) {
    const grow = after(progress, 0.08 + offset / 300, 0.32);
    px(ctx, 30, 62 + offset, Math.max(2, width * grow), 5, C.paper2);
  }

  // The waterfall: who was called, in what order.
  const requests = [
    { start: 0.0, width: 64 },
    { start: 0.1, width: 30 },
    { start: 0.2, width: 18 },
    { start: 0.28, width: 44 },
    { start: 0.42, width: 14 },
  ];
  requests.forEach((request, at) => {
    const y = 58 + at * 12;
    px(ctx, 156, y, 132, 8, C.panel2);
    const grow = after(progress, 0.16 + request.start, 0.3);
    px(
      ctx,
      157,
      y + 1,
      Math.max(1, request.width * 1.6 * grow),
      6,
      at === 3 ? C.violet : C.blue,
    );
  });

  // The shutter. A capture is the one piece of evidence a re-run cannot fake.
  const flash = after(progress, 0.62, 0.08) * (1 - after(progress, 0.7, 0.12));
  if (flash > 0) {
    ctx.globalAlpha = Math.min(0.85, flash);
    px(ctx, 24, 56, 120, 76, C.white);
    ctx.globalAlpha = 1;
  }
  if (progress > 0.6) {
    text(ctx, "CAPTURE 001", 24, 136, C.teal);
  }
  text(ctx, "DOM · JS · COOKIES", 156, 136, C.dim);
}

/* ── 03 · The consent banner ──────────────────────────────────────────────── */

function sceneConsent(ctx: Ctx, progress: number): void {
  text(ctx, "04 · REFUSE", 16, 24, C.teal);
  panel(ctx, 32, 34, 256, 104);
  text(ctx, "WE VALUE YOUR PRIVACY", 44, 42, C.paper);
  [64, 42].forEach((width, row) => {
    px(ctx, 44, 58 + row * 8, width, 4, C.faint);
  });

  const refused = progress > 0.52;
  // Accept is the easy button, so it is the quiet one.
  panel(ctx, 44, 112, 84, 18, refused ? C.panel : C.panel2, C.line);
  text(ctx, "ACCEPT", 58, 117, C.dim);
  panel(
    ctx,
    178,
    112,
    84,
    18,
    refused ? C.teal : C.panel2,
    refused ? C.teal : C.line,
  );
  text(ctx, "REJECT", 196, 117, refused ? C.ink : C.teal);

  // The cursor, travelling to the refusal and pressing it.
  const travel = clamp01((progress - 0.2) / 0.3);
  const cursorX = 268 - travel * 60;
  const cursorY = 96 + travel * 30;
  px(ctx, cursorX, cursorY, 2, 9, C.paper);
  px(ctx, cursorX + 2, cursorY + 9, 3, 2, C.paper);
  px(ctx, cursorX + 4, cursorY + 7, 3, 2, C.paper);

  if (progress > 0.58) {
    const left = Math.max(0, 6 - Math.floor((progress - 0.58) / 0.05));
    for (let dot = 0; dot < 6; dot += 1) {
      px(ctx, 40 + dot * 10, 150, 6, 6, dot < left ? C.violet : C.faint);
    }
    text(ctx, `TRACKERS ${left}`, 110, 150, left === 0 ? C.green : C.amber);
  } else {
    text(ctx, "TRACKERS ?", 110, 150, C.dim);
  }
}

/* ── 04 · The headers ─────────────────────────────────────────────────────── */

function sceneHeaders(ctx: Ctx, progress: number): void {
  text(ctx, "05 · HEADERS", 16, 24, C.teal);
  const rows: [string, boolean][] = [
    ["STRICT-TRANSPORT", false],
    ["CONTENT-SECURITY", false],
    ["X-CONTENT-TYPE", false],
    ["REFERRER-POLICY", false],
    ["PERMISSIONS-POLICY", false],
    ["HTTPS · TLS", true],
  ];
  rows.forEach(([name, ok], at) => {
    const y = 38 + at * 15;
    const shown = progress > 0.08 + at * 0.1;
    text(ctx, name, 16, y, shown ? (ok ? C.paper : C.dim) : C.faint);
    if (!shown) return;
    if (ok) tick(ctx, 266, y, C.green);
    else cross(ctx, 264, y, C.red);
  });

  const score = Math.round(after(progress, 0.3, 0.5) * 12);
  text(ctx, `HEADERS ${score}/100`, 16, 132, score < 50 ? C.amber : C.green);
  px(ctx, 16, 144, 288, 8, C.panel2);
  px(ctx, 17, 145, Math.max(1, 286 * (score / 100)), 6, C.amber);
}

/* ── 05 · What binds ──────────────────────────────────────────────────────── */

function chip(
  ctx: Ctx,
  value: string,
  x: number,
  y: number,
  colour: string,
): number {
  const width = textWidth(value) + 8;
  panel(ctx, x, y, width, 15, C.panel2, colour);
  text(ctx, value, x + 4, y + 4, colour);
  return width;
}

function sceneBinding(ctx: Ctx, progress: number): void {
  text(ctx, "06 · BINDING", 16, 24, C.teal);
  panel(ctx, 16, 34, 288, 18, C.panel2);
  text(ctx, "US · AS13335 · CLOUDFLARE", 24, 39, C.paper);

  text(ctx, "BINDING 7", 16, 60, C.green);
  const binding = ["GDPR", "CCPA", "ADA", "FTC", "VPPA", "CIPA", "STATE"];
  binding.forEach((name, at) => {
    if (progress <= 0.1 + at * 0.07) return;
    const row = at < 4 ? 0 : 1;
    const col = at < 4 ? at : at - 4;
    chip(ctx, name, 16 + col * 38, 72 + row * 20, C.green);
  });

  text(ctx, "EXCLUDED 21", 176, 60, C.dim);
  for (let dot = 0; dot < 21; dot += 1) {
    const col = dot % 7;
    const row = Math.floor(dot / 7);
    if (progress <= 0.35 + dot * 0.012) continue;
    px(ctx, 176 + col * 15, 74 + row * 13, 9, 9, C.faint);
  }
  text(ctx, "EVERY EXCLUSION HAS A REASON", 16, 146, C.dim);
}

/* ── 06 · The score ───────────────────────────────────────────────────────── */

function sceneScore(ctx: Ctx, progress: number): void {
  text(ctx, "07 · SCORE", 16, 24, C.teal);

  const cx = 90;
  const cy = 94;
  const radius = 40;
  const steps = 84;
  for (let step = 0; step < steps; step += 1) {
    const angle = (step / steps) * Math.PI * 2 - Math.PI / 2;
    px(
      ctx,
      cx + Math.cos(angle) * radius,
      cy + Math.sin(angle) * radius,
      3,
      3,
      C.faint,
    );
  }
  const swept = Math.floor(steps * 0.47 * after(progress, 0.08, 0.55));
  for (let step = 0; step < swept; step += 1) {
    const angle = (step / steps) * Math.PI * 2 - Math.PI / 2;
    px(
      ctx,
      cx + Math.cos(angle) * radius,
      cy + Math.sin(angle) * radius,
      3,
      3,
      C.amber,
    );
  }
  const number = Math.round(47 * after(progress, 0.15, 0.6));
  const width = textWidth(String(number), 4);
  text(ctx, String(number), cx - width / 2, cy - 14, C.paper, 4);
  text(ctx, "/ 100", cx - 15, cy + 20, C.dim);

  text(ctx, "NON CONFORMING", 152, 46, C.amber);

  const families: [string, number][] = [
    ["EU", 50],
    ["US", 69],
  ];
  families.forEach(([name, value], at) => {
    const y = 66 + at * 26;
    text(ctx, name, 152, y, C.dim);
    px(ctx, 178, y, 100, 8, C.panel2);
    const grow = after(progress, 0.35 + at * 0.12, 0.4);
    px(
      ctx,
      179,
      y + 1,
      Math.max(1, 98 * (value / 100) * grow),
      6,
      at === 0 ? C.violet : C.blue,
    );
    text(ctx, String(value), 286, y, C.paper);
  });

  text(ctx, "5 BLOCKING · 13 MANUAL", 152, 128, C.dim);
  text(ctx, "ONE NUMBER, ONE VERDICT", 16, 150, C.dim);
}

/* ── 07 · The dossier ─────────────────────────────────────────────────────── */

function sceneDossier(ctx: Ctx, progress: number): void {
  text(ctx, "08 · DOSSIER", 16, 24, C.teal);

  // A stack of sheets: the document is a file, not a screen.
  px(ctx, 40, 34, 150, 108, C.paper2);
  px(ctx, 37, 37, 150, 108, C.paper2);
  px(ctx, 34, 40, 150, 108, C.paper);
  px(ctx, 34, 40, 150, 14, C.ink);

  text(ctx, "DOSSIER", 40, 44, C.paper);
  text(ctx, "EXAMPLE.COM", 40, 62, C.ink);
  text(ctx, "47", 40, 76, C.ink, 3);
  text(ctx, "9 ENTRIES · SEALED", 40, 112, C.ink);
  panel(ctx, 104, 108, 72, 18, C.paper, C.green);
  text(ctx, "HMAC OK", 110, 113, C.green);

  const contents = ["SCOPE", "HOSTING", "TRACKING", "EVIDENCE", "REMEDIATION"];
  contents.forEach((line, at) => {
    const y = 46 + at * 18;
    const at2 = after(progress, 0.15 + at * 0.11, 0.25);
    if (at2 <= 0) return;
    text(ctx, line, 204, y, C.dim);
    px(ctx, 204 + textWidth(line) + 6, y + 3, 74 * at2, 1, C.faint);
  });
  text(ctx, "THE RECORD, WRITTEN UP", 204, 142, C.dim);
}

/* ── 08 · The seal ────────────────────────────────────────────────────────── */

function sceneSeal(ctx: Ctx, progress: number): void {
  text(ctx, "09 · SEAL", 16, 24, C.teal);

  const hashes = ["AF87A6", "8B1C4E", "C07D92", "137D97"];
  hashes.forEach((hash, at) => {
    const x = 16 + at * 74;
    const revealed = progress > 0.08 + at * 0.16;
    panel(ctx, x, 56, 62, 42, C.panel2, at === 3 ? C.teal : C.line);
    text(ctx, hash, x + 6, 62, revealed ? C.paper : C.faint);
    text(
      ctx,
      at === 3 ? "ROOT" : `E${at + 1}`,
      x + 6,
      80,
      revealed ? (at === 3 ? C.teal : C.dim) : C.faint,
    );
    if (at < 3) text(ctx, ">", x + 64, 72, C.faint);
  });

  const line = 50 * after(progress, 0.6, 0.3);
  px(ctx, 206, 104, line, 2, C.teal);
  text(ctx, "CHAINED · HMAC-SHA-256", 16, 112, C.paper);
  text(ctx, "9 ENTRIES", 16, 128, C.dim);
  if (progress > 0.72) {
    tick(ctx, 92, 126, C.green);
    text(ctx, "SIGNATURE VERIFIED", 106, 128, C.green);
  }
  text(ctx, "ALTERED AFTERWARDS? IT CANNOT VERIFY.", 16, 148, C.dim);
}

/* ── 09 · The watch and the share link ────────────────────────────────────── */

function sceneWatch(ctx: Ctx, progress: number, now: number): void {
  text(ctx, "10 · WATCH & SHARE", 16, 24, C.teal);

  panel(ctx, 16, 34, 136, 96);
  text(ctx, "MONTHLY", 24, 40, C.dim);
  for (let day = 0; day < 28; day += 1) {
    const col = day % 7;
    const row = Math.floor(day / 7);
    const lit = progress > 0.15 && day === 17;
    px(ctx, 24 + col * 16, 54 + row * 15, 12, 11, lit ? C.amber : C.panel2);
  }
  text(ctx, "EVERY 30 DAYS", 24, 116, C.dim);

  // The arrow that makes it a loop rather than a one-off.
  const pulse = Math.floor(now / 400) % 2 === 0;
  px(ctx, 158, 78, 4, 10, pulse ? C.teal : C.faint);
  px(ctx, 162, 74, 6, 4, pulse ? C.teal : C.faint);
  px(ctx, 168, 72, 6, 8, pulse ? C.teal : C.faint);

  panel(ctx, 176, 34, 128, 42, C.panel2);
  bell(ctx, 184, 40, C.amber);
  text(ctx, "WEBHOOK", 200, 42, C.paper);
  text(ctx, "TRACKER ADDED", 184, 62, progress > 0.35 ? C.amber : C.faint);

  panel(ctx, 176, 84, 128, 46, C.panel2);
  text(ctx, "/SHARE/8F3A", 184, 90, C.teal);
  text(ctx, "READ ONLY", 184, 104, C.dim);
  text(ctx, "90 DAYS · REVOCABLE", 184, 116, progress > 0.55 ? C.dim : C.faint);

  text(ctx, "THE SITE KEEPS CHANGING. SO DOES THE RECORD.", 16, 146, C.dim);
}

/* ── The reel ─────────────────────────────────────────────────────────────── */

const PIXEL_TOTAL_SCENES = 10;

type Scene = (ctx: Ctx, progress: number, now: number) => void;

const SCENES: readonly Scene[] = [
  sceneAddress,
  sceneCrawl,
  sceneRender,
  sceneConsent,
  sceneHeaders,
  sceneBinding,
  sceneScore,
  sceneDossier,
  sceneSeal,
  sceneWatch,
];

/**
 * Paint one frame.
 *
 * Exported for the component and nothing else: a frame is a pure function of
 * (scene, progress, clock) and holds no state, so a paused film redrawn on a
 * resize is the same picture it was before the resize.
 */
export function drawPixelFrame(
  ctx: Ctx,
  index: number,
  progress: number,
  now: number,
): void {
  ctx.clearRect(0, 0, PIXEL_WIDTH, PIXEL_HEIGHT);
  px(ctx, 0, 0, PIXEL_WIDTH, PIXEL_HEIGHT, C.void);
  grid(ctx);

  const scene = SCENES[index] ?? SCENES[0];
  scene?.(ctx, clamp01(progress), now);

  hud(ctx, index, now);
  scanlines(ctx);
}
