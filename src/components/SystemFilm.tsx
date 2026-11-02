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
 * show the machine that makes it. This is that machine as a film: nine scenes,
 * each a picture of one step of an audit, on screen long enough to read one
 * sentence about it.
 *
 * It is not a video file. A <video> here would cost a megabyte before the
 * sentence beside it could be read, would need a poster frame, captions and a
 * second copy for the light theme — and the thing being explained is a shape
 * (an address resolving into a server, a banner being refused, a hash chaining
 * to the next one), which DOM and SVG draw more sharply than footage does. The
 * whole film is one component, no bytes over the network, and it degrades to
 * still pictures when motion is unwelcome.
 *
 * Every figure it prints is the recorded example.com dossier's own: the IPv6
 * address and ASN the resolver returned, the four security headers the site
 * does not send, the seven instruments its hosting makes binding against the
 * twenty-eight it does not, the overall 47 with its two family scores, the nine
 * ledger entries and the chain root they hash to. A film that invented its own
 * numbers would be the one place on the page a reader could not check against
 * the report the page already cites.
 *
 * Three rules it keeps:
 *
 * 1. It plays only while it is on screen. A film that has run to the end while
 *    the reader was further up the page is a poster, not a demonstration.
 * 2. Pausing is real. The clock lives in a ref and the progress bar is written
 *    straight to the element, so a paused film resumes where it stopped rather
 *    than restarting its sentence — and a running one does not cost a React
 *    render per frame.
 * 3. It is a storyboard without motion. Every element's base style is its
 *    finished state and the keyframes only describe the arrival, so a reader
 *    who asked for reduced motion gets nine readable frames instead of a stack
 *    of invisible elements waiting on an animation that will never run.
 */

/** One scene's dwell time: long enough for its sentence to be read. */
const SCENES = [
  { ms: 5400 }, // the target
  { ms: 5800 }, // the walk
  { ms: 5600 }, // the render
  { ms: 6200 }, // the consent
  { ms: 5600 }, // the headers
  { ms: 6000 }, // the binding
  { ms: 5800 }, // the score
  { ms: 5400 }, // the dossier
  { ms: 5800 }, // the seal
] as const;

const TOTAL_MS = SCENES.reduce((sum, scene) => sum + scene.ms, 0);

/** The record every scene is about. Values are the stored audit's, not props. */
const TARGET = "example.com";
const IPV6 = "2606:4700:10::ac42:93f3";
const HOST = "AS13335 · CLOUDFLARE · US";
const CITY = "Dyersburg, Tennessee";
const SCORE = 47;
const BINDING = 7;
const EXCLUDED = TOTAL_FRAMEWORKS - BINDING;
const ENTRIES = 9;
const ROOT_HASH = "137d9743";
const HEADER_SCORE = 12;

/** mm:ss for the timecode. */
function clock(ms: number): string {
  const total = Math.floor(ms / 1000);
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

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
  /* Whole seconds for the timecode: read once a second, not once a frame. */
  const [elapsed, setElapsed] = useState(0);
  const frame = useRef<HTMLDivElement | null>(null);
  const fill = useRef<HTMLSpanElement | null>(null);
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

  /* The timecode, at 1 Hz. It reads the same `spent` the bar does, so the two
     cannot disagree about how far into the scene the film is. A chapter jump
     sets it too, or a paused film would keep claiming 00:00 while it sits on
     the sixth frame. */
  useEffect(() => {
    const before = SCENES.slice(0, index).reduce(
      (sum, scene) => sum + scene.ms,
      0,
    );
    setElapsed(before + spent.current);
    if (!running) return;
    const id = window.setInterval(
      () => setElapsed(before + spent.current),
      1000,
    );
    return () => window.clearInterval(id);
  }, [running, index]);

  /* A jump resets the clock with the index, or the next scene would inherit a
     finished one's progress and advance almost immediately. */
  const jump = (next: number) => {
    spent.current = 0;
    if (fill.current) fill.current.style.transform = "scaleX(0)";
    setIndex(next);
    setElapsed(SCENES.slice(0, next).reduce((sum, entry) => sum + entry.ms, 0));
  };

  return (
    <div className="pl-film" ref={frame}>
      <div className="pl-film-stage">
        <div className="pl-film-glow" aria-hidden="true" />
        <div className="pl-film-bars" aria-hidden="true" />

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
            <span className="pl-film-time" aria-hidden="true">
              {clock(elapsed)} / {clock(TOTAL_MS)}
            </span>
            <button
              type="button"
              className="pl-film-btn"
              onClick={() => setPlaying((current) => !current)}
              aria-label={t(
                playing ? "landing.film.pause" : "landing.film.play",
              )}
            >
              {playing ? (
                <Pause size={13} aria-hidden="true" />
              ) : (
                <Play size={13} aria-hidden="true" />
              )}
              <span>
                {t(playing ? "landing.film.pause" : "landing.film.play")}
              </span>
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
            long. It is the progress bar and the table of contents at once, so a
            reader who wants the seal does not have to wait fifty seconds. */}
        <div className="pl-film-track">
          {SCENES.map((entry, at) => {
            const state =
              at < index ? " is-done" : at === index ? " is-now" : "";
            return (
              <button
                key={at}
                type="button"
                className={`pl-film-seg${state}`}
                style={{ "--grow": entry.ms } as CSSProperties}
                onClick={() => jump(at)}
                aria-label={`${t("landing.film.chapter")} ${at + 1}: ${t(`landing.film.scene.${at}.title`)}`}
                aria-current={at === index ? "true" : undefined}
                title={`${at + 1}. ${t(`landing.film.scene.${at}.title`)}`}
              >
                {/* The clock writes this one's transform directly, so it is the
                    only fill whose style is left to the DOM. Handing the
                    finished ones an explicit transform is what clears the stale
                    value the clock left on them when they were current —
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

/* ── Shared parts ────────────────────────────────────────────────────────── */

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="pl-film-row">
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

function Chip({
  children,
  tone,
  delay,
}: {
  children: ReactNode;
  tone?: "on" | "off" | "warn";
  delay?: number;
}) {
  return (
    <b
      className={`pl-film-chip${tone ? ` is-${tone}` : ""}`}
      style={{ "--d": `${delay ?? 0}ms` } as CSSProperties}
    >
      {children}
    </b>
  );
}

/* ── 01 · The target ─────────────────────────────────────────────────────── */

/** The address resolving, before a single measurement is taken. */
function TargetScene() {
  const hops = ["stub", "recursive", ".com", "authority"];
  return (
    <div className="pl-film-card pl-film-console">
      <p className="pl-film-line">
        <span className="pl-film-prompt">›</span>
        <span className="pl-film-typed">audit {TARGET}</span>
        <i className="pl-film-caret" />
      </p>
      <ol className="pl-film-hops">
        {hops.map((hop, at) => (
          <li
            key={hop}
            className="pl-film-hop"
            style={{ "--d": `${250 + at * 230}ms` } as CSSProperties}
          >
            {hop}
          </li>
        ))}
      </ol>
      <dl className="pl-film-rows">
        <Row label="AAAA">{IPV6}</Row>
        <Row label="ASN">{HOST}</Row>
        <Row label="CITY">{CITY}</Row>
      </dl>
    </div>
  );
}

/* ── 02 · The walk ───────────────────────────────────────────────────────── */

/** The crawl: one page served, and the six things the walk looks for on it. */
function WalkScene() {
  const finds = ["href", "form", "script", "robots", "sitemap", "sub"];
  return (
    <div className="pl-film-card pl-film-walk">
      <div className="pl-film-page-row">
        <span className="pl-film-url">https://{TARGET}/</span>
        <span className="pl-film-tag is-ok">200</span>
        <span className="pl-film-tag">577 B</span>
        <span className="pl-film-tag">38 ms</span>
      </div>
      <div className="pl-film-finds">
        {finds.map((find, at) => (
          <span
            key={find}
            className="pl-film-find"
            style={{ "--d": `${500 + at * 170}ms` } as CSSProperties}
          >
            <i />
            {find}
          </span>
        ))}
      </div>
      <div className="pl-film-scanline" />
    </div>
  );
}

/* ── 03 · The render ─────────────────────────────────────────────────────── */

/** A real browser: DOM built, scripts run, requests made, frames captured. */
function RenderScene() {
  const requests = [
    { label: "document", width: 82, start: 0 },
    { label: "css", width: 38, start: 14 },
    { label: "font", width: 26, start: 26 },
    { label: "script", width: 54, start: 30 },
    { label: "img", width: 20, start: 46 },
    { label: "beacon", width: 12, start: 62 },
  ];
  return (
    <div className="pl-film-card pl-film-browser">
      <div className="pl-film-chrome">
        <i />
        <i />
        <i />
        <span>{TARGET}</span>
      </div>
      <div className="pl-film-render">
        <div className="pl-film-page">
          <span className="pl-film-bar" style={{ width: "62%" }} />
          <span className="pl-film-bar" style={{ width: "88%" }} />
          <span className="pl-film-bar" style={{ width: "44%" }} />
        </div>
        <div className="pl-film-waterfall">
          {requests.map((request, at) => (
            <span
              key={request.label}
              className="pl-film-request"
              style={
                {
                  "--w": `${request.width}%`,
                  "--start": `${request.start}%`,
                  "--d": `${300 + at * 150}ms`,
                } as CSSProperties
              }
            >
              <i />
            </span>
          ))}
        </div>
      </div>
      <div className="pl-film-render-chips">
        <Chip delay={400}>DOM</Chip>
        <Chip delay={560}>JS</Chip>
        <Chip delay={720}>storage</Chip>
        <Chip delay={880} tone="warn">
          cookie jar
        </Chip>
      </div>
      <div className="pl-film-flash" />
    </div>
  );
}

/* ── 04 · The consent ────────────────────────────────────────────────────── */

/** The banner opened, refused, and the trackers that were never allowed. */
function ConsentScene() {
  return (
    <div className="pl-film-card pl-film-consent">
      <div className="pl-film-consent-head">
        <span>We value your privacy</span>
        <span className="pl-film-toggle is-on" />
      </div>
      <div className="pl-film-consent-body">
        <span className="pl-film-bar" style={{ width: "70%" }} />
        <span className="pl-film-bar" style={{ width: "52%" }} />
      </div>
      <div className="pl-film-banner-btns">
        <b>Accept</b>
        <b className="is-primary">Reject</b>
      </div>
      <span className="pl-film-cursor" />
      <div className="pl-film-after">
        <span className="pl-film-trackers">
          {[0, 1, 2, 3, 4, 5].map((dot) => (
            <i
              key={dot}
              style={{ "--d": `${1400 + dot * 70}ms` } as CSSProperties}
            />
          ))}
        </span>
        <span className="pl-film-count">
          <i className="is-before">6</i>
          <i className="is-after">0</i>
        </span>
        <span className="pl-film-after-label">
          trackers after &ldquo;reject&rdquo;
        </span>
      </div>
    </div>
  );
}

/* ── 05 · The headers ────────────────────────────────────────────────────── */

/** Four headers the site does not send, and the score that costs it. */
function HeadersScene() {
  const rows = [
    { name: "Strict-Transport-Security", ok: false },
    { name: "Content-Security-Policy", ok: false },
    { name: "X-Content-Type-Options", ok: false },
    { name: "Referrer-Policy", ok: false },
    { name: "Permissions-Policy", ok: false },
    { name: "HTTPS · TLS", ok: true },
  ];
  return (
    <div className="pl-film-card pl-film-headers">
      <div className="pl-film-head-row is-head">
        <span>response header</span>
        <span>{HEADER_SCORE} / 100</span>
      </div>
      {rows.map((row, at) => (
        <div
          key={row.name}
          className={`pl-film-head-row${row.ok ? " is-ok" : ""}`}
          style={{ "--d": `${220 + at * 120}ms` } as CSSProperties}
        >
          <span>{row.name}</span>
          <span>{row.ok ? "✓" : "✕"}</span>
        </div>
      ))}
    </div>
  );
}

/* ── 06 · The binding ────────────────────────────────────────────────────── */

/** What the hosting makes binding, and what it therefore rules out. */
function BindScene() {
  const binding = [
    "GDPR",
    "CCPA",
    "ADA III",
    "FTC §5",
    "State laws",
    "VPPA",
    "CIPA",
  ];
  const excluded = ["ePrivacy", "EAA", "DSA", "AI Act", "NIS 2", "DDG §5"];
  return (
    <div className="pl-film-bind">
      <div className="pl-film-host">
        <span className="pl-film-flag">US</span>
        <span>AS13335 · CLOUDFLARE</span>
      </div>
      <span className="pl-film-wire" />
      <div className="pl-film-groups">
        <div className="pl-film-group">
          <p className="pl-film-group-head">
            binding <b>{BINDING}</b>
          </p>
          <span className="pl-film-chips">
            {binding.map((code, at) => (
              <Chip key={code} tone="on" delay={at * 90}>
                {code}
              </Chip>
            ))}
          </span>
        </div>
        <div className="pl-film-group is-off">
          <p className="pl-film-group-head">
            excluded <b>{EXCLUDED}</b>
          </p>
          <span className="pl-film-chips">
            {excluded.map((code, at) => (
              <Chip key={code} tone="off" delay={350 + at * 90}>
                {code}
              </Chip>
            ))}
          </span>
        </div>
      </div>
    </div>
  );
}

/* ── 07 · The score ──────────────────────────────────────────────────────── */

/** The overall score, and the two families it is measured across. */
function ScoreScene() {
  const families = [
    { name: "EU", score: 50 },
    { name: "US", score: 69 },
  ];
  return (
    <div className="pl-film-card pl-film-score">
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
        <em>non-conforming</em>
      </div>
      <div className="pl-film-families">
        {families.map((family, at) => (
          <div
            key={family.name}
            className="pl-film-family"
            style={
              {
                "--w": `${family.score}%`,
                "--d": `${300 + at * 220}ms`,
              } as CSSProperties
            }
          >
            <span>{family.name}</span>
            <i>
              <b />
            </i>
            <em>{family.score}</em>
          </div>
        ))}
        <div className="pl-film-counts">
          <Chip tone="warn" delay={800}>
            5 blocking
          </Chip>
          <Chip delay={920}>13 manual review</Chip>
        </div>
      </div>
    </div>
  );
}

/* ── 08 · The dossier ────────────────────────────────────────────────────── */

/** The sheets assembling into the document, with its own contents. */
function DossierScene() {
  const contents = [
    "Scope and method",
    "Territoriality",
    "Infrastructure",
    "Tracking and transfers",
    "Evidence integrity",
  ];
  return (
    <div className="pl-film-dossier">
      <div className="pl-film-stack">
        <div className="pl-film-sheet is-third" />
        <div className="pl-film-sheet is-second" />
        <div className="pl-film-sheet is-first">
          <span className="pl-film-sheet-head">dossier · {TARGET}</span>
          <b>{SCORE}</b>
          <span className="pl-film-sheet-foot">{ENTRIES} entries · sealed</span>
        </div>
      </div>
      <ul className="pl-film-toc">
        {contents.map((line, at) => (
          <li
            key={line}
            style={{ "--d": `${400 + at * 150}ms` } as CSSProperties}
          >
            <span>{line}</span>
            <i />
          </li>
        ))}
      </ul>
    </div>
  );
}

/* ── 09 · The seal ───────────────────────────────────────────────────────── */

/** Every entry chained to the one before it, and the root they hash to. */
function SealScene() {
  const links = ["af87a6", "8b1c4e", "c07d92", ROOT_HASH];
  return (
    <div className="pl-film-seal">
      <div className="pl-film-chain">
        {links.map((head, at) => (
          <div
            key={head}
            className={`pl-film-link${at === links.length - 1 ? " is-root" : ""}`}
            style={{ "--d": `${180 + at * 200}ms` } as CSSProperties}
          >
            <span>{head}…</span>
          </div>
        ))}
      </div>
      <div className="pl-film-seal-foot">
        <span className="pl-film-stamp">
          <ShieldCheck size={13} aria-hidden="true" />
          HMAC-SHA-256
        </span>
        <Chip delay={1100}>{ENTRIES} entries</Chip>
        <Chip tone="on" delay={1250}>
          signature verified
        </Chip>
      </div>
    </div>
  );
}

const scenes: readonly ReactNode[] = [
  <TargetScene key="target" />,
  <WalkScene key="walk" />,
  <RenderScene key="render" />,
  <ConsentScene key="consent" />,
  <HeadersScene key="headers" />,
  <BindScene key="bind" />,
  <ScoreScene key="score" />,
  <DossierScene key="dossier" />,
  <SealScene key="seal" />,
];
