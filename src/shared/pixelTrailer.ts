/**
 * The pixel trailer's timeline, as data.
 *
 * The component draws frames, but the question "which scene is the film in at
 * 00:23" is arithmetic, and arithmetic is the part worth testing. Keeping the
 * timings here also means the player, the chapter rail and the timecode cannot
 * disagree about how long the film is: they all read this one list.
 *
 * Ten scenes because the audit has ten steps a reader can name. A trailer that
 * skipped the seal would be selling a document with no proof behind it, and one
 * that skipped the schedule would be selling a single photograph of a site that
 * keeps changing.
 */

/** The picture is a fixed 320×180 grid, scaled up by CSS. 16:9, so the stage
 *  matches the film above it and no scene has to letterbox itself. */
export const PIXEL_WIDTH = 320;
export const PIXEL_HEIGHT = 180;

export interface PixelScene {
  /** Dwell time. Long enough to read the note under the frame, short enough
   *  that the last scene is not a minute away. */
  ms: number;
}

export const PIXEL_SCENES: readonly PixelScene[] = [
  { ms: 5000 }, // 00 the address
  { ms: 5200 }, // 01 the crawl
  { ms: 5000 }, // 02 the render
  { ms: 5200 }, // 03 the consent banner
  { ms: 4800 }, // 04 the headers
  { ms: 5200 }, // 05 what binds
  { ms: 5000 }, // 06 the score
  { ms: 5400 }, // 07 the dossier
  { ms: 5400 }, // 08 the seal
  { ms: 5400 }, // 09 the watch and the share link
];

export const PIXEL_TOTAL_MS = PIXEL_SCENES.reduce(
  (sum, scene) => sum + scene.ms,
  0,
);

export function pixelSceneStart(index: number): number {
  let start = 0;
  for (let at = 0; at < index && at < PIXEL_SCENES.length; at += 1) {
    start += PIXEL_SCENES[at]?.ms ?? 0;
  }
  return start;
}

/**
 * Where a moment in the film belongs.
 *
 * Clamped at both ends rather than wrapping: the player loops by advancing its
 * own scene counter, and a timecode that wrapped would claim the film had
 * restarted while the rail still showed the last chapter.
 */
export function pixelSceneAt(ms: number): { index: number; progress: number } {
  if (!Number.isFinite(ms) || ms <= 0) return { index: 0, progress: 0 };
  if (ms >= PIXEL_TOTAL_MS) {
    return { index: PIXEL_SCENES.length - 1, progress: 1 };
  }
  let rest = ms;
  for (let index = 0; index < PIXEL_SCENES.length; index += 1) {
    const scene = PIXEL_SCENES[index] ?? { ms: 5000 };
    if (rest < scene.ms) return { index, progress: rest / scene.ms };
    rest -= scene.ms;
  }
  return { index: PIXEL_SCENES.length - 1, progress: 1 };
}

/** mm:ss, the shape a player's readout has. */
export function pixelClock(ms: number): string {
  const safe = Number.isFinite(ms) && ms > 0 ? ms : 0;
  const total = Math.floor(safe / 1000);
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(
    total % 60,
  ).padStart(2, "0")}`;
}
