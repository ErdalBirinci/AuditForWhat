import { useCallback, useEffect, useRef, useState } from "react";
import { Pause, Play, RotateCcw } from "lucide-react";
import type { T } from "../i18n";
import {
  PIXEL_HEIGHT,
  PIXEL_SCENES,
  PIXEL_TOTAL_MS,
  PIXEL_WIDTH,
  pixelClock,
  pixelSceneStart,
} from "../shared/pixelTrailer";
import { drawPixelFrame } from "../lib/pixelScenes";

/**
 * The trailer, played back.
 *
 * A real `<video>` was the other option and the wrong one: a ten-scene trailer
 * is a megabyte before the first sentence is readable, it needs a poster, a
 * second encode for the light theme, and captions that are a separate track
 * from the copy the rest of the page already carries. What is being explained
 * is a shape — a host resolving, a banner refused, entries chaining — and the
 * canvas draws those more sharply at 320×180 than footage of them would.
 *
 * Three rules, the same ones the diagram film above keeps:
 *
 * 1. It plays only while it is on screen. A trailer that finished while the
 *    reader was still at the headline is a poster, not a demonstration.
 * 2. Pausing is real. The clock lives in a ref and the canvas is repainted from
 *    it, so resuming continues the scene instead of restarting its sentence —
 *    and a running film does not cost a React render per frame.
 * 3. Reduced motion is obeyed. The film opens paused on its first frame and the
 *    reader advances it a chapter at a time; nothing is hidden behind motion
 *    they asked not to receive.
 */
export function PixelTrailer({ t }: { t: T }) {
  const [playing, setPlaying] = useState(
    () =>
      !(
        typeof window !== "undefined" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches
      ),
  );
  const [index, setIndex] = useState(0);
  const [visible, setVisible] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const spent = useRef(0);

  const running = playing && visible;

  const paint = useCallback((scene: number, progress: number) => {
    const ctx = canvas.current?.getContext("2d");
    if (!ctx) return;
    drawPixelFrame(ctx, scene, progress, performance.now());
  }, []);

  /* Off-screen is paused, not merely hidden: a browser tab in the background
     still paints this page's animations, and a trailer is not worth the
     battery. */
  useEffect(() => {
    const node = canvas.current;
    if (!node || typeof IntersectionObserver === "undefined") {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => setVisible(entries.some((entry) => entry.isIntersecting)),
      { threshold: 0.3 },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  /* The clock: one animation frame per tick, drawing the scene and advancing
     when its time is up. The effect restarts on a chapter change, so a jump
     begins at zero without a second timer to keep in sync with this one. */
  useEffect(() => {
    if (!running) return;
    const scene = PIXEL_SCENES[index] ?? { ms: 5000 };
    const started = performance.now() - spent.current;
    let handle = 0;

    const tick = (now: number) => {
      const gone = now - started;
      spent.current = gone;
      paint(index, Math.min(1, gone / scene.ms));
      if (gone >= scene.ms) {
        spent.current = 0;
        setIndex((current) => (current + 1) % PIXEL_SCENES.length);
        return;
      }
      handle = requestAnimationFrame(tick);
    };

    handle = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(handle);
  }, [running, index, paint]);

  /* A paused film still has to show something: the frame it stopped on, or the
     first one before it has ever been played. */
  useEffect(() => {
    if (running) return;
    const scene = PIXEL_SCENES[index] ?? { ms: 5000 };
    paint(index, Math.min(1, spent.current / scene.ms));
  }, [running, index, paint]);

  /* The timecode, at 1 Hz. It reads the same `spent` the picture does, so the
     two cannot disagree about where the film is. */
  useEffect(() => {
    const before = pixelSceneStart(index);
    setElapsed(before + spent.current);
    if (!running) return;
    const id = window.setInterval(
      () => setElapsed(before + spent.current),
      1000,
    );
    return () => window.clearInterval(id);
  }, [running, index]);

  const jump = (next: number) => {
    spent.current = 0;
    setIndex(next);
    setElapsed(pixelSceneStart(next));
  };

  return (
    <div className="pl-pixel">
      <div className="pl-pixel-stage">
        <canvas
          ref={canvas}
          width={PIXEL_WIDTH}
          height={PIXEL_HEIGHT}
          className="pl-pixel-canvas"
          role="img"
          aria-label={t("landing.pixel.label")}
        />
        <div className="pl-pixel-scan" aria-hidden="true" />
      </div>

      <div className="pl-pixel-caption">
        <h3>{t(`landing.pixel.scene.${index}.title`)}</h3>
        <p>{t(`landing.pixel.scene.${index}.note`)}</p>
      </div>

      <div className="pl-pixel-controls">
        <span className="pl-pixel-time" aria-hidden="true">
          {pixelClock(elapsed)} / {pixelClock(PIXEL_TOTAL_MS)}
        </span>
        <button
          type="button"
          className="pl-pixel-btn"
          onClick={() => setPlaying((current) => !current)}
          aria-label={t(playing ? "landing.pixel.pause" : "landing.pixel.play")}
        >
          {playing ? (
            <Pause size={13} aria-hidden="true" />
          ) : (
            <Play size={13} aria-hidden="true" />
          )}
          <span>
            {t(playing ? "landing.pixel.pause" : "landing.pixel.play")}
          </span>
        </button>
        <button
          type="button"
          className="pl-pixel-btn pl-pixel-btn-icon"
          onClick={() => {
            jump(0);
            setPlaying(true);
          }}
          aria-label={t("landing.pixel.restart")}
          title={t("landing.pixel.restart")}
        >
          <RotateCcw size={13} aria-hidden="true" />
        </button>
      </div>

      {/* One segment per scene, as wide as the scene is long: a progress bar
          and a chapter list in the same strip, so a reader who wants the seal
          does not have to wait for it. */}
      <div className="pl-pixel-track">
        {PIXEL_SCENES.map((scene, at) => {
          const state = at < index ? " is-done" : at === index ? " is-now" : "";
          return (
            <button
              key={at}
              type="button"
              className={`pl-pixel-seg${state}`}
              style={{ "--grow": scene.ms } as React.CSSProperties}
              onClick={() => jump(at)}
              aria-label={`${t("landing.pixel.chapter")} ${at + 1}: ${t(
                `landing.pixel.scene.${at}.title`,
              )}`}
              aria-current={at === index ? "true" : undefined}
              title={`${at + 1}. ${t(`landing.pixel.scene.${at}.title`)}`}
            />
          );
        })}
      </div>
    </div>
  );
}
