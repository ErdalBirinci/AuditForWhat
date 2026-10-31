import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { Pause, Play, RotateCcw, ShieldCheck } from "lucide-react";
import type { T } from "../i18n";
import { TOTAL_FRAMEWORKS } from "../landingCounts";

/**
 * The system, played back.
 *
 * A visitor is asked to buy a document they cannot see yet, so the page has to
 * show the machine that makes it. This is that machine as a film: six scenes,
 * each a picture of one step of an audit, on screen long enough to read one
 * sentence about it.
 *
 * It is not a video file. A <video> here would cost a megabyte before the
 * sentence beside it could be read, would need a poster frame, captions, and a
 * second copy for the light theme — and the thing being explained is a shape
 * (an address resolving into a server, a banner being opened, a hash chaining
 * to the next one), which DOM and SVG draw more sharply than footage does. The
 * whole film is one component, no bytes over the network, and it degrades to
 * still pictures when motion is unwelcome.
 *
 * Two rules it keeps:
 *
 * 1. It plays only while it is on screen. A film that has run to the end while
 *    the reader was further up the page is a poster, not a demonstration.
 * 2. Pausing is real. The clock lives in a ref and the progress bar is written
 *    straight to the element, so a paused film resumes where it stopped rather
 *    than restarting its sentence — and stepping through a scene does not cost
 *    a React render per frame.
 *
 * The numbers it prints are the ones the page prints everywhere else: the
 * recorded example.com dossier's score, its sealed entry count, and the
 * engine's own instrument total. A film that invented its own figures would be
 * the one place on the page a reader could not check.
 */

/** One scene's dwell time: long enough for its sentence to be read. */
const SCENES = [
  { ms: 4600 }, // the target
  { ms: 5200 }, // the walk
  { ms: 5600 }, // the measurement
  { ms: 5200 }, // the binding
  { ms: 4600 }, // the dossier
  { ms: 5000 }, // the seal
] as const;

/** The address every scene is about, and the record the page already cites. */
const TARGET = "example.com";
const IP = "93.184.216.34";
const HOST = "AS24940 · HETZNER · DE";
const SCORE = 47;
const ENTRIES = 9;
const SEAL = "b69f…3a";

export function SystemFilm({ t }: { t: T }) {
  /* Reduced motion is a request, not a hint: the film opens paused at its
     first scene and the reader advances it a chapter at a time. */
  const [playing, setPlaying] = useState(
    () =>
      !(
        typeof window !== "undefined" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches
      ),
  );
  const [index, setIndex] = useState(0);
  const [visible, setVisible] = useState(false);
  const frame = useRef<HTMLDivElement | null>(null);
  const fill = useRef<HTMLSpanElement | null>(null);
  /* Milliseconds spent on the current scene. Kept out of state on purpose: the
     bar is rewritten every frame, and a state update per frame would re-render
     the film — and its surroundings — sixty times a second. */
  const spent = useRef(0);

  useEffect(() => {
    const node = frame.current;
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

  const running = playing && visible;

  /* The clock. One animation frame per tick, writing the bar's transform and
     advancing the scene when its time is up; the effect restarts on a chapter
     change, so a jump begins at zero without a second timer to keep in sync. */
  useEffect(() => {
    if (!running) return;
    const scene = SCENES[index] ?? SCENES[0];
    const started = performance.now() - spent.current;
    let handle = 0;

    const tick = (now: number) => {
      const gone = now - started;
      spent.current = gone;
      if (fill.current) {
        fill.current.style.transform = `scaleX(${Math.min(1, gone / scene.ms)})`;
      }
      if (gone >= scene.ms) {
        spent.current = 0;
        setIndex((current) => (current + 1) % SCENES.length);
        return;
      }
      handle = requestAnimationFrame(tick);
    };

    handle = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(handle);
  }, [running, index]);

  /* A jump resets the clock with the index, or the next scene would inherit a
     finished one's progress and advance almost immediately. */
  const jump = (next: number) => {
    spent.current = 0;
    if (fill.current) fill.current.style.transform = "scaleX(0)";
    setIndex(next);
  };

  return (
    <div className="pl-film" ref={frame}>
      <div className="pl-film-stage">
        <div className="pl-film-glow" aria-hidden="true" />

        {/* The picture. Decorative as a whole: every claim inside it is also a
            sentence in the caption below, which is the part read aloud. */}
        <div className="pl-film-visual" aria-hidden="true">
          <div className="pl-film-scene" key={index}>
            {scenes[index]}
          </div>
        </div>

        <div className="pl-film-readout">
          <p className="pl-film-step" aria-hidden="true">
            <span>{String(index + 1).padStart(2, "0")}</span>
            {String(SCENES.length).padStart(2, "0")}
          </p>
          <div className="pl-film-caption">
            <h3>{t(`landing.film.scene.${index}.title`)}</h3>
            <p>{t(`landing.film.scene.${index}.note`)}</p>
          </div>

          <div className="pl-film-controls">
            <button
              type="button"
              className="pl-film-btn"
              onClick={() => setPlaying((current) => !current)}
              aria-label={t(playing ? "landing.film.pause" : "landing.film.play")}
            >
              {playing ? (
                <Pause size={13} aria-hidden="true" />
              ) : (
                <Play size={13} aria-hidden="true" />
              )}
              <span>{t(playing ? "landing.film.pause" : "landing.film.play")}</span>
            </button>
            <button
              type="button"
              className="pl-film-btn pl-film-btn-icon"
              onClick={() => {
                jump(0);
                setPlaying(true);
              }}
              aria-label={t("landing.film.restart")}
              title={t("landing.film.restart")}
            >
              <RotateCcw size={13} aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* The chapter rail: one segment per scene, as wide as the scene is
            long. It is the timeline and the table of contents at once — a
            reader who wants the sealing scene skips to it instead of waiting
            twenty-five seconds. */}
        <div className="pl-film-track">
          {SCENES.map((scene, at) => {
            const state = at < index ? " is-done" : at === index ? " is-now" : "";
            return (
              <button
                key={at}
                type="button"
                className={`pl-film-seg${state}`}
                style={{ "--grow": scene.ms } as CSSProperties}
                onClick={() => jump(at)}
                aria-label={`${t("landing.film.chapter")} ${at + 1}: ${t(`landing.film.scene.${at}.title`)}`}
                aria-current={at === index ? "true" : undefined}
              >
                {/* The clock writes this one's transform directly, so it is the
                    only fill whose style is left to the DOM. Handing the
                    finished ones an explicit transform is what clears the
                    stale value the clock left on them when they were current —
                    otherwise a rail walked backwards shows full bars ahead of
                    the playhead. */}
                <span
                  ref={at === index ? fill : undefined}
                  className="pl-film-seg-fill"
                  style={
                    at === index
                      ? undefined
                      : { transform: `scaleX(${at < index ? 1 : 0})` }
                  }
                />
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/* ── The six scenes ──────────────────────────────────────────────────────── */

/** What the engine learned about the target before it measured anything. */
function TargetScene() {
  return (
    <div className="pl-film-card pl-film-console">
      <p className="pl-film-line">
        <span className="pl-film-prompt">›</span>
        <span className="pl-film-typed">audit {TARGET}</span>
        <i className="pl-film-caret" />
      </p>
      <dl className="pl-film-rows">
        <Row label="DNS">{IP}</Row>
        <Row label="HOST">{HOST}</Row>
        <Row label="BINDS">
          <span className="pl-film-chips">
            {["GDPR", "ePrivacy", "EAA", "DSA"].map((code) => (
              <b key={code}>{code}</b>
            ))}
          </span>
        </Row>
      </dl>
    </div>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="pl-film-row">
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

/** The crawl: one address widening into the pages it actually serves. */
function WalkScene() {
  /* Drawn as a real graph rather than a list, because the claim is that the
     walk follows the site's own shape: one address, the pages it links to, and
     the second hop those pages open. */
  const nodes = [
    { x: 46, y: 78 },
    { x: 140, y: 26 },
    { x: 140, y: 78 },
    { x: 140, y: 130 },
    { x: 236, y: 44 },
    { x: 236, y: 106 },
    { x: 300, y: 78 },
  ] as const;
  const edges = [
    [0, 1],
    [0, 2],
    [0, 3],
    [1, 4],
    [2, 4],
    [3, 5],
    [5, 6],
    [4, 6],
  ] as const;
  return (
    <svg className="pl-film-graph" viewBox="0 0 330 156" role="presentation">
      {edges.map(([from, to], at) => {
        const a = nodes[from];
        const b = nodes[to];
        return (
          <line
            key={at}
            className="pl-film-edge"
            x1={a.x}
            y1={a.y}
            x2={b.x}
            y2={b.y}
            style={{ "--d": `${0.35 + at * 0.16}s` } as CSSProperties}
          />
        );
      })}
      {nodes.map((node, at) => (
        <g
          key={at}
          className={`pl-film-node${at === 0 ? " is-root" : ""}`}
          style={{ "--d": `${0.1 + at * 0.15}s` } as CSSProperties}
        >
          <circle cx={node.x} cy={node.y} r={at === 0 ? 9 : 5} />
          {at === 0 ? (
            <circle className="pl-film-ring" cx={node.x} cy={node.y} r="16" />
          ) : null}
        </g>
      ))}
      <text
        className="pl-film-graph-label"
        x="46"
        y="151"
        textAnchor="middle"
      >
        {TARGET}
      </text>
    </svg>
  );
}

/** The measurement: a page, and the banner that opens over it. */
function MeasureScene() {
  return (
    <div className="pl-film-card pl-film-browser">
      <div className="pl-film-chrome">
        <i />
        <i />
        <i />
        <span>{TARGET}</span>
      </div>
      <div className="pl-film-page">
        <span className="pl-film-bar" style={{ width: "62%" }} />
        <span className="pl-film-bar" style={{ width: "88%" }} />
        <span className="pl-film-bar" style={{ width: "44%" }} />
        <span className="pl-film-slot">
          <span className="pl-film-bar" style={{ width: "72%" }} />
          <span className="pl-film-bar" style={{ width: "58%" }} />
        </span>
      </div>
      <div className="pl-film-banner">
        <span>We value your privacy</span>
        <span className="pl-film-banner-btns">
          <b>Reject</b>
          <b className="is-primary">Accept</b>
        </span>
      </div>
      <div className="pl-film-scan" />
    </div>
  );
}

/** The finding, and the instruments that bound it. */
function BindScene() {
  const rows = [
    { sev: "high", id: "CR-04", note: "Art. 6(1)(a)" },
    { sev: "high", id: "CR-11", note: "ePrivacy 5(3)" },
    { sev: "mid", id: "AX-02", note: "EAA · WCAG 2.2" },
  ];
  return (
    <div className="pl-film-card pl-film-bind">
      <div className="pl-film-dial">
        <svg viewBox="0 0 64 64" role="presentation">
          <circle className="pl-film-dial-track" cx="32" cy="32" r="26" />
          <circle
            className="pl-film-dial-arc"
            cx="32"
            cy="32"
            r="26"
            style={{ "--score": SCORE } as CSSProperties}
          />
        </svg>
        <span>
          <b>{SCORE}</b>
          <small>/ 100</small>
        </span>
        <em>{TOTAL_FRAMEWORKS} instruments</em>
      </div>
      <ul className="pl-film-findings">
        {rows.map((row, at) => (
          <li
            key={row.id}
            className={`pl-film-finding is-${row.sev}`}
            style={{ "--d": `${0.35 + at * 0.28}s` } as CSSProperties}
          >
            <i />
            <b>{row.id}</b>
            <span>{row.note}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The dossier: three sheets settling into one document. */
function DossierScene() {
  return (
    <div className="pl-film-stack">
      <div className="pl-film-sheet is-third" />
      <div className="pl-film-sheet is-second" />
      <div className="pl-film-sheet is-first">
        <span className="pl-film-sheet-head">dossier · {TARGET}</span>
        <b>{SCORE}</b>
        <span className="pl-film-sheet-foot">
          {ENTRIES} entries · sealed
        </span>
      </div>
    </div>
  );
}

/** The seal: each entry chained to the hash before it. */
function SealScene() {
  return (
    <div className="pl-film-chain">
      {["a41c", "7d02", "c58e", SEAL.slice(0, 4)].map((head, at) => (
        <div
          key={head}
          className="pl-film-link"
          style={{ "--d": `${0.2 + at * 0.22}s` } as CSSProperties}
        >
          <span>{head}…</span>
        </div>
      ))}
      <div className="pl-film-stamp">
        <ShieldCheck size={13} aria-hidden="true" />
        HMAC-SHA-256
      </div>
    </div>
  );
}

const scenes: readonly ReactNode[] = [
  <TargetScene key="t" />,
  <WalkScene key="w" />,
  <MeasureScene key="m" />,
  <BindScene key="b" />,
  <DossierScene key="d" />,
  <SealScene key="s" />,
];
