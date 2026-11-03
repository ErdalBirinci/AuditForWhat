import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { Pause, Play, RotateCcw } from "lucide-react";
import type { T } from "../i18n";
import { TOTAL_CONTROLS, TOTAL_FRAMEWORKS } from "../landingCounts";
import "../studio.css";

/**
 * The product, as one modern film.
 *
 * The two films above it are drawings: the pixel trailer is a bitmap at 320×180
 * and the diagram film is a console. This one is the closing argument, and it
 * is about breadth rather than mechanism — every part of the system, the
 * numbers it runs on, and the artefacts a customer ends up holding. A reader
 * who scrolled this far has decided whether they believe the page; this is the
 * last place to show them the whole shape at once.
 *
 * Twelve chapters, because the product has twelve things worth naming and a
 * thirteenth would be a list. It is DOM and SVG rather than a video file for
 * the same reason as the films above: a megabyte of H.264 would arrive long
 * after the sentence beside it could be read, and would need a second encode
 * for the light theme. What it explains is structure, and structure draws more
 * sharply than footage of it.
 *
 * The numbers in it are the engine's own: 78 instruments joined to 388
 * controls, both imported from the modules the tests lock, and the example
 * record's 7 binding / 71 excluded / 47 score, so a figure here cannot drift
 * from the figure in the report the page already cites.
 *
 * Three rules, the same as the films above:
 *
 * 1. It plays only while it is on screen.
 * 2. Pausing is real: the clock lives in a ref, the bar is written straight to
 *    the element, and a paused film resumes mid-chapter instead of restarting.
 * 3. Reduced motion gets twelve readable frames: every element's base style is
 *    its finished state and the keyframes only describe the arrival.
 */

/** One chapter's dwell time: long enough for its sentence to be read. */
const SCENES = [
  { ms: 5400 }, // 00 identity
  { ms: 5400 }, // 01 crawl
  { ms: 5400 }, // 02 render
  { ms: 5600 }, // 03 refuse
  { ms: 5400 }, // 04 headers
  { ms: 5800 }, // 05 instruments
  { ms: 5600 }, // 06 controls
  { ms: 5400 }, // 07 evidence
  { ms: 5600 }, // 08 two scores
  { ms: 5600 }, // 09 dossier
  { ms: 5600 }, // 10 seal
  { ms: 5600 }, // 11 watch
] as const;

const TOTAL_MS = SCENES.reduce((sum, scene) => sum + scene.ms, 0);

/* The example record's own figures — the same ones the films above print. */
const BINDING = 7;
const EXCLUDED = TOTAL_FRAMEWORKS - BINDING;
const SCORE = 47;
const ROOT = "137d9743";

function clock(ms: number): string {
  const total = Math.floor(ms / 1000);
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

export function StudioFilm({ t }: { t: T }) {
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
  const stage = useRef<HTMLDivElement | null>(null);
  const fill = useRef<HTMLSpanElement | null>(null);
  const spent = useRef(0);

  useEffect(() => {
    const node = stage.current;
    if (!node || typeof IntersectionObserver === "undefined") {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => setVisible(entries.some((entry) => entry.isIntersecting)),
      { threshold: 0.25 },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const running = playing && visible;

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

  const jump = (next: number) => {
    spent.current = 0;
    if (fill.current) fill.current.style.transform = "scaleX(0)";
    setIndex(next);
    setElapsed(SCENES.slice(0, next).reduce((sum, entry) => sum + entry.ms, 0));
  };

  const beats = BEATS[index] ?? BEATS[0];

  return (
    <div className="pl-st" ref={stage}>
      <div className="pl-st-stage">
        <div className="pl-st-bg" aria-hidden="true" />
        <div className="pl-st-grid" aria-hidden="true" />

        <div className="pl-st-visual" aria-hidden="true">
          <div className="pl-st-frame" key={index}>
            {beats}
          </div>
        </div>

        <div className="pl-st-readout">
          <p className="pl-st-step" aria-hidden="true">
            <span>{String(index + 1).padStart(2, "0")}</span>
            {String(SCENES.length).padStart(2, "0")}
          </p>
          <div className="pl-st-caption">
            <h3>{t(`landing.studio.scene.${index}.title`)}</h3>
            <p>
              {t(`landing.studio.scene.${index}.note`)
                .replace("{count}", String(TOTAL_FRAMEWORKS))
                .replace("{controls}", String(TOTAL_CONTROLS))}
            </p>
          </div>

          <div className="pl-st-controls">
            <span className="pl-st-time" aria-hidden="true">
              {clock(elapsed)} / {clock(TOTAL_MS)}
            </span>
            <button
              type="button"
              className="pl-st-btn"
              onClick={() => setPlaying((current) => !current)}
              aria-label={t(
                playing ? "landing.studio.pause" : "landing.studio.play",
              )}
            >
              {playing ? (
                <Pause size={13} aria-hidden="true" />
              ) : (
                <Play size={13} aria-hidden="true" />
              )}
              <span>
                {t(playing ? "landing.studio.pause" : "landing.studio.play")}
              </span>
            </button>
            <button
              type="button"
              className="pl-st-btn pl-st-btn-icon"
              onClick={() => {
                jump(0);
                setPlaying(true);
              }}
              aria-label={t("landing.studio.restart")}
              title={t("landing.studio.restart")}
            >
              <RotateCcw size={13} aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="pl-st-rail">
          {SCENES.map((entry, at) => (
            <button
              key={at}
              type="button"
              className={`pl-st-seg${at < index ? " is-done" : at === index ? " is-now" : ""}`}
              style={{ "--grow": entry.ms } as CSSProperties}
              onClick={() => jump(at)}
              aria-label={`${t("landing.studio.chapter")} ${at + 1}: ${t(`landing.studio.scene.${at}.title`)}`}
              aria-current={at === index ? "true" : undefined}
              title={`${at + 1}. ${t(`landing.studio.scene.${at}.title`)}`}
            >
              <span
                ref={at === index ? fill : undefined}
                className="pl-st-seg-fill"
                style={
                  at === index
                    ? undefined
                    : { transform: `scaleX(${at < index ? 1 : 0})` }
                }
              />
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ── Shared parts ────────────────────────────────────────────────────────── */

function Line({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="pl-st-line">
      <span>{label}</span>
      <b>{children}</b>
    </div>
  );
}

function Tag({
  children,
  tone,
  delay,
}: {
  children: ReactNode;
  tone?: "on" | "off" | "warn";
  delay?: number;
}) {
  return (
    <span
      className={`pl-st-tag${tone ? ` is-${tone}` : ""}`}
      style={{ "--d": `${delay ?? 0}ms` } as CSSProperties}
    >
      {children}
    </span>
  );
}

/* ── 00 · Identity ───────────────────────────────────────────────────────── */

function BeatIdentity() {
  return (
    <div className="pl-st-panel pl-st-wide">
      <div className="pl-st-orbit">
        <span />
        <span />
        <span />
      </div>
      <div className="pl-st-idcard">
        <p className="pl-st-url">example.com</p>
        <div className="pl-st-rows">
          <Line label="AAAA">2606:4700:10::ac42:93f3</Line>
          <Line label="ASN">AS13335 · CLOUDFLARE</Line>
          <Line label="COUNTRY">US · TENNESSEE</Line>
        </div>
      </div>
      <div className="pl-st-chips">
        <Tag tone="on" delay={260}>
          hosting decides law
        </Tag>
        <Tag delay={420}>no account needed</Tag>
      </div>
    </div>
  );
}

/* ── 01 · Crawl ──────────────────────────────────────────────────────────── */

function BeatCrawl() {
  const finds = [
    "href",
    "form",
    "script",
    "robots",
    "sitemap",
    "subdomain",
    "iframe",
    "pixel",
  ];
  return (
    <div className="pl-st-panel pl-st-wide">
      <div className="pl-st-crawl">
        <div className="pl-st-node is-root">/</div>
        {finds.map((find, at) => (
          <span
            key={find}
            className="pl-st-node"
            style={{ "--d": `${200 + at * 120}ms` } as CSSProperties}
          >
            {find}
          </span>
        ))}
      </div>
      <div className="pl-st-rows pl-st-rows-row">
        <Line label="200">38 ms</Line>
        <Line label="BODY">577 B</Line>
        <Line label="PAGES">1 + 6 linked</Line>
      </div>
    </div>
  );
}

/* ── 02 · Render ─────────────────────────────────────────────────────────── */

function BeatRender() {
  const bars = [
    { w: 78, s: 0 },
    { w: 44, s: 12 },
    { w: 30, s: 22 },
    { w: 58, s: 30 },
    { w: 22, s: 48 },
    { w: 14, s: 62 },
  ];
  return (
    <div className="pl-st-panel pl-st-wide">
      <div className="pl-st-browser">
        <div className="pl-st-chrome">
          <i />
          <i />
          <i />
          <span>https://example.com/</span>
        </div>
        <div className="pl-st-body">
          <div className="pl-st-skeleton">
            <span style={{ width: "64%" }} />
            <span style={{ width: "88%" }} />
            <span style={{ width: "42%" }} />
          </div>
          <div className="pl-st-water">
            {bars.map((bar, at) => (
              <span
                key={at}
                style={
                  {
                    "--w": `${bar.w}%`,
                    "--s": `${bar.s}%`,
                    "--d": `${240 + at * 150}ms`,
                  } as CSSProperties
                }
              />
            ))}
          </div>
        </div>
      </div>
      <div className="pl-st-chips">
        <Tag tone="on" delay={300}>
          DOM built
        </Tag>
        <Tag tone="on" delay={440}>
          JS run
        </Tag>
        <Tag delay={580}>cookie jar read</Tag>
        <Tag tone="warn" delay={720}>
          frame kept
        </Tag>
      </div>
    </div>
  );
}

/* ── 03 · Refuse ─────────────────────────────────────────────────────────── */

function BeatRefuse() {
  return (
    <div className="pl-st-panel pl-st-wide">
      <div className="pl-st-banner">
        <p>We value your privacy</p>
        <div>
          <span className="pl-st-accept">Accept all</span>
          <span className="pl-st-refuse">Reject</span>
        </div>
      </div>
      <div className="pl-st-leak">
        {["ga.js", "fbq", "hotjar", "ads", "pixel", "beacon", "_ga", "IDE"].map(
          (item, at) => (
            <span
              key={item}
              style={{ "--d": `${300 + at * 130}ms` } as CSSProperties}
            >
              {item}
            </span>
          ),
        )}
      </div>
      <div className="pl-st-chips">
        <Tag tone="off" delay={700}>
          refused first
        </Tag>
        <Tag tone="warn" delay={860}>
          survives the refusal
        </Tag>
      </div>
    </div>
  );
}

/* ── 04 · Headers ────────────────────────────────────────────────────────── */

function BeatHeaders() {
  const headers = [
    { name: "strict-transport-security", sent: false },
    { name: "content-security-policy", sent: false },
    { name: "x-content-type-options", sent: false },
    { name: "referrer-policy", sent: false },
    { name: "content-type", sent: true },
  ];
  return (
    <div className="pl-st-panel pl-st-wide">
      <div className="pl-st-headers">
        {headers.map((header, at) => (
          <div
            key={header.name}
            className={`pl-st-header${header.sent ? " is-sent" : ""}`}
            style={{ "--d": `${160 + at * 150}ms` } as CSSProperties}
          >
            <span>{header.name}</span>
            <b>{header.sent ? "✓" : "—"}</b>
          </div>
        ))}
      </div>
      <div className="pl-st-chips">
        <Tag tone="warn" delay={880}>
          read as sent
        </Tag>
        <Tag delay={1000}>not a style opinion</Tag>
      </div>
    </div>
  );
}

/* ── 05 · Instruments ────────────────────────────────────────────────────── */

function BeatInstruments() {
  const cells = Array.from({ length: TOTAL_FRAMEWORKS }, (_, at) => at);
  return (
    <div className="pl-st-panel pl-st-wide">
      <div className="pl-st-counts">
        <div>
          <b>{TOTAL_FRAMEWORKS}</b>
          <span>instruments</span>
        </div>
        <div>
          <b>{BINDING}</b>
          <span>bind this host</span>
        </div>
        <div>
          <b>{EXCLUDED}</b>
          <span>excluded, with a trigger</span>
        </div>
      </div>
      <div className="pl-st-cells">
        {cells.map((cell) => (
          <span
            key={cell}
            className={cell < BINDING ? "is-on" : ""}
            style={{ "--d": `${cell * 9}ms` } as CSSProperties}
          />
        ))}
      </div>
    </div>
  );
}

/* ── 06 · Controls ───────────────────────────────────────────────────────── */

function BeatControls() {
  const articles = [
    "Art. 6",
    "§ 25",
    "Art. 5(1)(a)",
    "15 U.S.C. § 45",
    "§ 25 TDDDG",
    "Art. 32",
    "Rule 5",
    "s. 7",
  ];
  return (
    <div className="pl-st-panel pl-st-wide">
      <div className="pl-st-counts">
        <div>
          <b>{TOTAL_CONTROLS}</b>
          <span>controls</span>
        </div>
        <div>
          <b>{TOTAL_FRAMEWORKS}</b>
          <span>instruments</span>
        </div>
      </div>
      <div className="pl-st-articles">
        {articles.map((article, at) => (
          <span
            key={article}
            style={{ "--d": `${180 + at * 130}ms` } as CSSProperties}
          >
            {article}
          </span>
        ))}
      </div>
      <div className="pl-st-chips">
        <Tag tone="on" delay={900}>
          each with an article
        </Tag>
        <Tag delay={1040}>each with a severity</Tag>
      </div>
    </div>
  );
}

/* ── 07 · Evidence ───────────────────────────────────────────────────────── */

function BeatEvidence() {
  const items = [
    { kind: "header", hash: "9f2c…a41d" },
    { kind: "dom", hash: "b7e1…0c93" },
    { kind: "shot", hash: "4d18…7fa2" },
    { kind: "banner", hash: "e52a…19b8" },
  ];
  return (
    <div className="pl-st-panel pl-st-wide">
      <div className="pl-st-evidence">
        {items.map((item, at) => (
          <div
            key={item.kind}
            className="pl-st-card"
            style={{ "--d": `${160 + at * 170}ms` } as CSSProperties}
          >
            <span>{item.kind}</span>
            <b>{item.hash}</b>
          </div>
        ))}
      </div>
      <div className="pl-st-chips">
        <Tag tone="on" delay={860}>
          sha-256 of what was seen
        </Tag>
        <Tag delay={1000}>kept with the finding</Tag>
      </div>
    </div>
  );
}

/* ── 08 · Two scores ─────────────────────────────────────────────────────── */

function BeatScores() {
  return (
    <div className="pl-st-panel pl-st-wide">
      <div className="pl-st-gauges">
        <div className="pl-st-gauge">
          <div
            className="pl-st-ring"
            style={{ "--p": SCORE } as CSSProperties}
          />
          <b>{SCORE}</b>
          <span>engine</span>
        </div>
        <div className="pl-st-gauge">
          <div
            className="pl-st-ring is-manual"
            style={{ "--p": 62 } as CSSProperties}
          />
          <b>62</b>
          <span>reviewer</span>
        </div>
      </div>
      <div className="pl-st-chips">
        <Tag tone="warn" delay={500}>
          never averaged
        </Tag>
        <Tag delay={660}>verdict from the engine</Tag>
        <Tag delay={820}>exposure from both</Tag>
      </div>
    </div>
  );
}

/* ── 09 · Dossier ────────────────────────────────────────────────────────── */

function BeatDossier() {
  const contents = [
    "scope",
    "territoriality",
    "infrastructure",
    "transfers",
    "findings",
    "remediation",
    "limitations",
  ];
  return (
    <div className="pl-st-panel pl-st-wide">
      <div className="pl-st-doc">
        <div className="pl-st-doc-head">
          <b>Dossier</b>
          <span>PDF · sealed</span>
        </div>
        <ol>
          {contents.map((item, at) => (
            <li
              key={item}
              style={{ "--d": `${180 + at * 120}ms` } as CSSProperties}
            >
              {item}
            </li>
          ))}
        </ol>
      </div>
      <div className="pl-st-chips">
        <Tag tone="on" delay={960}>
          every claim sourced
        </Tag>
      </div>
    </div>
  );
}

/* ── 10 · Seal ───────────────────────────────────────────────────────────── */

function BeatSeal() {
  return (
    <div className="pl-st-panel pl-st-wide">
      <div className="pl-st-chain">
        {["01", "02", "03", "04", "05", "06", "07", "08", "09"].map(
          (block, at) => (
            <span
              key={block}
              style={{ "--d": `${120 + at * 130}ms` } as CSSProperties}
            >
              {block}
            </span>
          ),
        )}
      </div>
      <div className="pl-st-rows pl-st-rows-row">
        <Line label="HMAC">SHA-256</Line>
        <Line label="ROOT">{ROOT}</Line>
      </div>
      <div className="pl-st-chips">
        <Tag tone="on" delay={1240}>
          edit after sealing fails
        </Tag>
        <Tag delay={1380}>verify page, public</Tag>
      </div>
    </div>
  );
}

/* ── 11 · Watch ──────────────────────────────────────────────────────────── */

function BeatWatch() {
  return (
    <div className="pl-st-panel pl-st-wide">
      <div className="pl-st-calendar">
        {Array.from({ length: 28 }, (_, day) => (
          <span
            key={day}
            className={day % 9 === 0 ? "is-change" : ""}
            style={{ "--d": `${day * 26}ms` } as CSSProperties}
          />
        ))}
      </div>
      <div className="pl-st-diff">
        <span className="is-add">+2 trackers</span>
        <span className="is-fix">−1 missing header</span>
        <span>score 47 → 44</span>
      </div>
      <div className="pl-st-chips">
        <Tag tone="on" delay={820}>
          re-audit on a schedule
        </Tag>
        <Tag delay={960}>share link, read-only</Tag>
      </div>
    </div>
  );
}

const BEATS = [
  <BeatIdentity />,
  <BeatCrawl />,
  <BeatRender />,
  <BeatRefuse />,
  <BeatHeaders />,
  <BeatInstruments />,
  <BeatControls />,
  <BeatEvidence />,
  <BeatScores />,
  <BeatDossier />,
  <BeatSeal />,
  <BeatWatch />,
] as const;
