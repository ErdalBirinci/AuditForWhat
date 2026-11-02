import { useEffect, useId, useState } from "react";
import type { SparkPoint } from "../lib/sparkline";

/**
 * Chart primitives.
 *
 * Hand-built SVG rather than a charting library, for three reasons: the bundle
 * has to stay small enough to load on a slow connection, the palette is shared
 * with the rest of the report and should come from the same tokens, and a
 * library would bring its own radius, spacing and tooltip opinions into a
 * design that already has them.
 *
 * The constraint that outranks aesthetics here is that this product audits
 * other people's accessibility. Every chart below therefore carries its own
 * text alternative: an `aria-label` stating the numbers in words, plus a
 * visible legend that repeats them. Nothing is communicated by colour or
 * geometry alone, and no chart animates under `prefers-reduced-motion`.
 */

export type Tone = "pass" | "warn" | "fail" | "neutral";

const GRADIENT: Record<Tone, [string, string]> = {
  pass: ["#00a76a", "#34d399"],
  warn: ["#b76e00", "#f5a524"],
  fail: ["#d93a26", "#ff7a63"],
  neutral: ["#8e8e93", "#c7c7cc"],
};

const SOLID: Record<Tone, string> = {
  pass: "#00a76a",
  warn: "#b76e00",
  fail: "#d93a26",
  neutral: "#8e8e93",
};

/**
 * The tone palette, for legends drawn outside the charts — a shared legend
 * above a grid of charts repeats the same swatches once per group instead of
 * once per chart, and it needs the exact fills the charts themselves use.
 */
export const TONE_FILL: Record<Tone, string> = SOLID;

/** Grows an SVG value from zero once the chart is on screen. */
function useRevealed(): boolean {
  const [revealed, setRevealed] = useState(false);
  useEffect(() => {
    const id = requestAnimationFrame(() => setRevealed(true));
    return () => cancelAnimationFrame(id);
  }, []);
  return revealed;
}

/**
 * A circular score gauge, in the manner of a battery or activity ring: the
 * number is the graphic, not a decoration beside it. The arc is the only
 * motion on the page and it runs once.
 */
export function Ring({
  value,
  max = 100,
  size = 176,
  stroke = 13,
  tone,
  valueText,
  caption,
  label,
}: {
  value: number;
  max?: number;
  size?: number;
  stroke?: number;
  tone: Tone;
  valueText: string;
  caption?: string;
  label: string;
}) {
  const gid = useId();
  const revealed = useRevealed();
  const r = (size - stroke) / 2;
  const circumference = 2 * Math.PI * r;
  const clamped = Math.max(0, Math.min(max, value));
  const progress = clamped / max;
  const offset = revealed ? circumference * (1 - progress) : circumference;
  const [from, to] = GRADIENT[tone];

  return (
    <div
      className="flex flex-col items-center"
      role="img"
      aria-label={`${label}: ${valueText} / ${max}`}
    >
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        aria-hidden
        focusable="false"
      >
        <defs>
          <linearGradient id={gid} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor={from} />
            <stop offset="100%" stopColor={to} />
          </linearGradient>
        </defs>
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="var(--color-line-soft)"
          strokeWidth={stroke}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={`url(#${gid})`}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
          style={{
            transition: "stroke-dashoffset 900ms cubic-bezier(.2,.8,.2,1)",
          }}
        />
        <text
          x="50%"
          y="50%"
          textAnchor="middle"
          dominantBaseline="central"
          className="tabular fill-ink"
          style={{
            fontSize: size * 0.3,
            fontWeight: 700,
            letterSpacing: "-0.03em",
          }}
        >
          {valueText}
        </text>
      </svg>
      {caption && (
        <p className="mt-1 text-center text-[12.5px] text-ink-2">{caption}</p>
      )}
    </div>
  );
}

/**
 * Ranked horizontal bars. Used where the ordering carries the meaning — which
 * instrument is weakest, which vendor is loudest — and where a pie would have
 * been the wrong shape for the data.
 */
export function BarList({
  items,
  max,
  format = (v) => String(v),
  showZero = true,
}: {
  items: { label: string; value: number; tone?: Tone; note?: string }[];
  max?: number;
  format?: (value: number) => string;
  showZero?: boolean;
}) {
  const shown = showZero ? items : items.filter((i) => i.value > 0);
  const ceiling = max ?? Math.max(1, ...items.map((i) => i.value));
  const summary = shown.map((i) => `${i.label} ${format(i.value)}`).join("; ");

  if (shown.length === 0) return null;

  return (
    <ul
      className="space-y-2.5"
      role="list"
      aria-label={`Bar chart: ${summary}`}
    >
      {shown.map((item) => {
        const tone = item.tone ?? "neutral";
        const pct = (item.value / ceiling) * 100;
        return (
          <li
            key={item.label}
            className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3"
          >
            <span className="truncate text-[13px] text-ink">{item.label}</span>
            <span className="tabular text-[13px] font-medium text-ink">
              {format(item.value)}
            </span>
            <span className="col-span-2 block h-[7px] overflow-hidden rounded-full bg-surface-3">
              <span
                className="block h-full rounded-full"
                style={{
                  width: `${Math.max(pct, item.value > 0 ? 3 : 0)}%`,
                  background: SOLID[tone],
                  transition: "width 700ms cubic-bezier(.2,.8,.2,1)",
                }}
              />
            </span>
            {item.note && (
              <span className="col-span-2 text-[11.5px] text-ink-3">
                {item.note}
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/**
 * One proportional bar with a legend beneath it.
 *
 * This is the shape for composition: of all findings, how many are passing. A
 * stacked bar answers that in one glance and, unlike a pie, keeps the
 * absolute length comparable across two charts on the same screen.
 */
export function SplitBar({
  segments,
  caption,
  height = 10,
  showLegend = true,
}: {
  segments: { label: string; value: number; tone: Tone }[];
  caption: string;
  height?: number;
  /** Off where one legend already speaks for a whole grid of these bars. */
  showLegend?: boolean;
}) {
  const total = segments.reduce((sum, s) => sum + s.value, 0);
  const summary = segments.map((s) => `${s.label} ${s.value}`).join(", ");

  return (
    <div>
      <div
        className="flex overflow-hidden rounded-full bg-surface-3"
        style={{ height }}
        role="img"
        aria-label={`${caption}: ${summary}${total ? ` (total ${total})` : ""}`}
      >
        {total === 0 ? (
          <span className="block w-full bg-surface-3" />
        ) : (
          segments
            .filter((s) => s.value > 0)
            .map((s) => (
              <span
                key={s.label}
                className="h-full"
                style={{
                  width: `${(s.value / total) * 100}%`,
                  background: SOLID[s.tone],
                  transition: "width 700ms cubic-bezier(.2,.8,.2,1)",
                }}
              />
            ))
        )}
      </div>
      {showLegend && (
        <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5" role="list">
          {segments.map((s) => (
            <li
              key={s.label}
              className="flex items-center gap-1.5 text-[12.5px] text-ink-2"
            >
              <span
                className="size-2.5 shrink-0 rounded-[3px]"
                style={{ background: SOLID[s.tone] }}
                aria-hidden
              />
              <span className="text-ink">{s.value}</span> {s.label}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/* -------------------------------------------------------------- donut */

/**
 * A composition ring: how one total divides, read at once.
 *
 * The shape is chosen for composition, not comparison — five severity bands
 * that add up to the open workload. Ranked values keep `BarList`, because a
 * reader comparing two bars can see the difference and a reader comparing
 * two arcs cannot.
 *
 * As everywhere here, the counts are printed in the legend, so the picture
 * is reinforcement rather than the carrier: someone who cannot separate the
 * five fills reads the same numbers in the same order beside the ring.
 */
export function Donut({
  segments,
  caption,
  centerValue,
  size = 132,
  stroke = 21,
  format = (v) => String(v),
}: {
  segments: { label: string; value: number; fill: string }[];
  caption: string;
  /** The number in the middle — the total the segments divide. */
  centerValue: number;
  size?: number;
  stroke?: number;
  format?: (value: number) => string;
}) {
  const total = segments.reduce((sum, s) => sum + s.value, 0);
  const r = (size - stroke) / 2;
  const circumference = 2 * Math.PI * r;
  const summary = segments
    .map((s) => `${s.label} ${format(s.value)}`)
    .join(", ");

  // Each arc is a dash on a shared circle, advanced by a negative offset; a
  // two-unit gap keeps neighbouring bands from reading as one continuous run.
  const GAP = 2;
  let cursor = 0;
  const arcs = segments
    .filter((s) => s.value > 0)
    .map((segment) => {
      const length = (segment.value / total) * circumference;
      const arc = {
        key: segment.label,
        dash: Math.max(0.5, length - GAP),
        offset: -cursor,
        fill: segment.fill,
      };
      cursor += length;
      return arc;
    });

  return (
    <div className="flex flex-col items-center">
      <div
        className="relative"
        style={{ width: size, height: size }}
        role="img"
        aria-label={`${caption}: ${summary}${total ? ` (total ${format(total)})` : ""}`}
      >
        <svg
          width={size}
          height={size}
          viewBox={`0 0 ${size} ${size}`}
          aria-hidden
          focusable="false"
        >
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke="var(--color-line-soft)"
            strokeWidth={stroke}
          />
          {arcs.map((arc) => (
            <circle
              key={arc.key}
              cx={size / 2}
              cy={size / 2}
              r={r}
              fill="none"
              stroke={arc.fill}
              strokeWidth={stroke}
              strokeDasharray={`${arc.dash} ${circumference - arc.dash}`}
              strokeDashoffset={arc.offset}
              transform={`rotate(-90 ${size / 2} ${size / 2})`}
            />
          ))}
        </svg>
        <span className="tabular absolute inset-0 flex items-center justify-center text-[27px] font-semibold tracking-[-0.03em] text-ink">
          {format(centerValue)}
        </span>
      </div>
      <ul className="mt-4 w-full space-y-1.5" role="list">
        {segments.map((s) => (
          <li
            key={s.label}
            className="flex items-center gap-2 text-[12.5px] text-ink-2"
          >
            <span
              className="size-2.5 shrink-0 rounded-[3px]"
              style={{ background: s.fill }}
              aria-hidden
            />
            <span className="tabular w-7 text-right font-medium text-ink">
              {format(s.value)}
            </span>
            <span>{s.label}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/* -------------------------------------------------------------- crawl map */

export interface CrawlNode {
  url: string;
  depth: number;
  status: number;
  ms: number;
  bytes: number;
  transport: "http" | "browser";
  challengeCleared: boolean;
}

function statusTone(status: number): Tone {
  if (status >= 200 && status < 300) return "pass";
  if (status >= 300 && status < 400) return "warn";
  if (status >= 400) return "fail";
  return "neutral"; // a status of 0 means no response was read at all
}

/** Columns are a fixed width, so a long path would push its label out of the
 *  diagram. Truncating keeps both ends: the branch it sits under, and the
 *  leaf name that identifies it. */
const MAX_LABEL = 24;

function shortPath(url: string): string {
  let path: string;
  try {
    const parsed = new URL(url);
    path = parsed.pathname.replace(/\/+$/, "") || "/";
  } catch {
    path = url;
  }
  if (path.length <= MAX_LABEL) return path;
  return `${path.slice(0, MAX_LABEL - 12)}…${path.slice(-11)}`;
}

const normalise = (url: string) => url.replace(/\/+$/, "");

/**
 * Which crawled page most likely led to this one.
 *
 * The crawler records each page's depth but no link edges, so parentage is
 * inferred from the longest crawled-URL prefix. That is an approximation and
 * the legend says so: a page linked from the site footer will be drawn as a
 * child of the URL it nests under, because URL structure — not the link
 * graph — is what the evidence contains.
 */
function inferParent(page: CrawlNode, pages: CrawlNode[]): CrawlNode | null {
  const here = normalise(page.url);
  let best: CrawlNode | null = null;
  let bestLength = -1;
  for (const candidate of pages) {
    if (candidate.url === page.url) continue;
    const prefix = normalise(candidate.url);
    if (prefix.length <= bestLength) continue;
    if (prefix.length >= here.length) continue;
    if (!here.startsWith(prefix)) continue;
    best = candidate;
    bestLength = prefix.length;
  }
  return best;
}

/**
 * The crawl as a dendrogram: one column per depth, one node per page.
 *
 * A list of nine URLs tells the reader that some pages were read. It does not
 * tell them where the crawl stopped, which pages needed a real browser, or
 * that a whole branch was never reached — all of which fall out of a shape.
 */
export function CrawlMap({
  pages,
  caption,
}: {
  pages: CrawlNode[];
  caption: string;
}) {
  const ROW = 26;
  const COL = 172;
  const PAD = 14;
  const R = 5.5;

  const depths = [...new Set(pages.map((p) => p.depth))].sort((a, b) => a - b);
  const parents = new Map(pages.map((p) => [p.url, inferParent(p, pages)]));

  // Order each column so children sit beside their parent, which keeps the
  // edges straight instead of crossing the whole diagram.
  const columns = new Map<number, CrawlNode[]>();
  const order = new Map<string, number>();
  for (const depth of depths) {
    const column = pages.filter((p) => p.depth === depth);
    column.sort((a, b) => {
      const ya = parents.get(a.url)
        ? (order.get(parents.get(a.url)?.url ?? "") ?? 0)
        : -1;
      const yb = parents.get(b.url)
        ? (order.get(parents.get(b.url)?.url ?? "") ?? 0)
        : -1;
      return ya - yb || a.url.localeCompare(b.url);
    });
    column.forEach((p, index) => order.set(p.url, index));
    columns.set(depth, column);
  }

  const maxRows = Math.max(
    1,
    ...depths.map((d) => columns.get(d)?.length ?? 0),
  );
  const width = PAD * 2 + Math.max(0, depths.length - 1) * COL + 200;
  const height = PAD * 2 + maxRows * ROW;

  const position = new Map<string, { x: number; y: number }>();
  for (const [index, depth] of depths.entries()) {
    const column = columns.get(depth) ?? [];
    const top = PAD + ((maxRows - column.length) * ROW) / 2;
    column.forEach((page, row) =>
      position.set(page.url, {
        x: PAD + index * COL,
        y: top + row * ROW + ROW / 2,
      }),
    );
  }

  const edges = pages.flatMap((page) => {
    const parent = parents.get(page.url);
    const from = parent && position.get(parent.url);
    const to = position.get(page.url);
    if (!from || !to) return [];
    const x1 = from.x + R;
    const x2 = to.x - R;
    const mid = x1 + (x2 - x1) / 2;
    return [`M ${x1} ${from.y} H ${mid} V ${to.y} H ${x2}`];
  });

  const byTone = (tone: Tone) =>
    pages.filter((p) => statusTone(p.status) === tone).length;
  const browserRead = pages.filter(
    (p) => p.transport === "browser" || p.challengeCleared,
  ).length;
  const slowest = pages.reduce<CrawlNode | null>(
    (best, p) => (best && best.ms >= p.ms ? best : p),
    null,
  );
  const summary =
    `${pages.length} pages across ${depths.length} depth level(s): ` +
    `${byTone("pass")} returned 2xx, ${byTone("warn")} redirected, ${byTone("fail")} failed. ` +
    `${browserRead} were read in a real browser.` +
    (slowest ? ` Slowest: ${shortPath(slowest.url)} at ${slowest.ms}ms.` : "");

  return (
    <div>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        width="100%"
        role="img"
        aria-label={`${caption}. ${summary}`}
        className="overflow-visible"
      >
        {edges.map((d) => (
          <path
            key={d}
            d={d}
            fill="none"
            stroke="var(--color-line)"
            strokeWidth={1}
          />
        ))}
        {pages.map((page) => {
          const at = position.get(page.url);
          if (!at) return null;
          const needsBrowser =
            page.transport === "browser" || page.challengeCleared;
          return (
            <g key={page.url}>
              {needsBrowser && (
                <circle
                  cx={at.x}
                  cy={at.y}
                  r={R + 3}
                  fill="none"
                  stroke="var(--color-ink-3)"
                  strokeWidth={1}
                  strokeDasharray="2 2"
                />
              )}
              <circle
                cx={at.x}
                cy={at.y}
                r={R}
                fill={SOLID[statusTone(page.status)]}
              >
                <title>{`${page.url} — ${page.status}, ${page.ms}ms, ${page.bytes} bytes${needsBrowser ? ", read in a real browser" : ""}`}</title>
              </circle>
              <text
                x={at.x + R + 7}
                y={at.y}
                dominantBaseline="central"
                className="fill-ink-2"
                style={{ fontSize: 10.5 }}
              >
                {shortPath(page.url)}
              </text>
            </g>
          );
        })}
      </svg>
      <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5" role="list">
        {(
          [
            ["pass", "2xx"],
            ["warn", "3xx redirect"],
            ["fail", "failed"],
          ] as const
        ).map(([tone, label]) => (
          <li
            key={tone}
            className="flex items-center gap-1.5 text-[12px] text-ink-2"
          >
            <span
              className="size-2.5 shrink-0 rounded-full"
              style={{ background: SOLID[tone] }}
              aria-hidden
            />
            <span className="tabular">{byTone(tone)}</span> {label}
          </li>
        ))}
        <li className="flex items-center gap-1.5 text-[12px] text-ink-2">
          <span
            className="size-2.5 shrink-0 rounded-full border border-dashed border-ink-3"
            aria-hidden
          />
          <span className="tabular">{browserRead}</span> read in a real browser
        </li>
      </ul>
    </div>
  );
}

/* -------------------------------------------------------------- waterfall */

export interface WaterfallEntry {
  at: number;
  label: string;
  method: string;
  status: number | null;
  ms: number;
  bytes: number;
  outcome: string;
}

function outcomeTone(outcome: string): Tone {
  if (outcome === "ok") return "pass";
  if (outcome === "redirect" || outcome === "timeout") return "warn";
  return "fail";
}

/**
 * Where the audit's seconds went, as a request waterfall.
 *
 * Bars are positioned by when they started and sized by how long they took,
 * which is the only view that shows whether a slow audit is one slow page or
 * a long tail of them — the question that decides whether a re-run will help.
 */
export function Waterfall({
  entries,
  caption,
  maxRows = 26,
}: {
  entries: WaterfallEntry[];
  caption: string;
  maxRows?: number;
}) {
  if (entries.length === 0) return null;

  const start = Math.min(...entries.map((e) => e.at));
  const end = Math.max(...entries.map((e) => e.at + e.ms), start + 1);
  const span = end - start;

  const slowest = entries.reduce((a, b) => (a.ms >= b.ms ? a : b));
  const counts = entries.reduce<Record<string, number>>((acc, e) => {
    acc[e.outcome] = (acc[e.outcome] ?? 0) + 1;
    return acc;
  }, {});
  const summary =
    `${entries.length} requests over ${(span / 1000).toFixed(1)} seconds. ` +
    Object.entries(counts)
      .map(([outcome, count]) => `${count} ${outcome}`)
      .join(", ") +
    `. Slowest: ${slowest.label} at ${slowest.ms}ms.`;

  const shown = entries.slice(0, maxRows);
  const hidden = entries.length - shown.length;

  return (
    <div>
      <div className="mb-2 flex items-baseline justify-between text-[11.5px] text-ink-3">
        <span className="tabular">0s</span>
        <span className="tabular">{(span / 1000).toFixed(1)}s</span>
      </div>
      <ul
        className="space-y-1"
        role="list"
        aria-label={`${caption}. ${summary}`}
      >
        {shown.map((entry, index) => {
          const left = ((entry.at - start) / span) * 100;
          const width = Math.max(0.6, (entry.ms / span) * 100);
          return (
            <li
              key={`${entry.at}-${index}`}
              className="grid grid-cols-[minmax(0,1fr)_128px_54px] items-center gap-x-2.5"
            >
              <span
                className="truncate text-[12px] text-ink-2"
                title={entry.label}
              >
                <span className="tabular mr-1.5 text-[10.5px] text-ink-3">
                  {entry.method}
                </span>
                {entry.label}
              </span>
              <span className="relative block h-[9px] overflow-hidden rounded-full bg-surface-3">
                <span
                  className="absolute top-0 h-full rounded-full"
                  style={{
                    left: `${left}%`,
                    width: `${width}%`,
                    background: SOLID[outcomeTone(entry.outcome)],
                    transition: "width 700ms cubic-bezier(.2,.8,.2,1)",
                  }}
                  title={`${entry.ms}ms`}
                />
              </span>
              <span className="tabular text-right text-[11.5px] text-ink-3">
                {entry.status ?? "—"}
              </span>
            </li>
          );
        })}
      </ul>
      {hidden > 0 && (
        <p className="mt-2 text-[11.5px] text-ink-3">
          + {hidden} more request(s), not drawn
        </p>
      )}
    </div>
  );
}

/* ------------------------------------------------------------- phase costs */

/**
 * The audit's own phases as one proportional bar.
 *
 * Separate bars per phase would invite comparison of values that are already
 * comparable by length; one bar shows what share of the wait each phase owns,
 * which is the actual complaint when an audit feels slow.
 */
export function PhaseBar({
  segments,
  caption,
  format = (ms) => `${(ms / 1000).toFixed(1)}s`,
  height = 12,
}: {
  segments: { label: string; ms: number; tone?: Tone }[];
  caption: string;
  format?: (ms: number) => string;
  height?: number;
}) {
  const total = segments.reduce((sum, s) => sum + s.ms, 0);
  const summary = segments.map((s) => `${s.label} ${format(s.ms)}`).join(", ");
  if (total <= 0) return null;

  return (
    <div>
      <div
        className="flex overflow-hidden rounded-full bg-surface-3"
        style={{ height }}
        role="img"
        aria-label={`${caption}: ${summary} (total ${format(total)})`}
      >
        {segments
          .filter((s) => s.ms > 0)
          .map((s, index) => (
            <span
              key={s.label}
              className="h-full"
              title={`${s.label} — ${format(s.ms)}`}
              style={{
                width: `${(s.ms / total) * 100}%`,
                // Phases have no pass or fail meaning, so they never take the
                // verdict palette. Untoned segments alternate two neutral
                // values instead: enough rhythm to see where one ends and the
                // next begins, without implying a judgement the data does not
                // carry.
                background: s.tone
                  ? SOLID[s.tone]
                  : index % 2
                    ? "#c7c7cc"
                    : SOLID.neutral,
                transition: "width 700ms cubic-bezier(.2,.8,.2,1)",
              }}
            />
          ))}
      </div>
      <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5" role="list">
        {segments.map((s, index) => (
          <li
            key={s.label}
            className="flex items-center gap-1.5 text-[12px] text-ink-2"
          >
            <span
              className="size-2.5 shrink-0 rounded-[3px]"
              style={{
                background: s.tone
                  ? SOLID[s.tone]
                  : index % 2
                    ? "#c7c7cc"
                    : SOLID.neutral,
              }}
              aria-hidden
            />
            <span className="text-ink">{format(s.ms)}</span> {s.label}
          </li>
        ))}
      </ul>
    </div>
  );
}

/* ------------------------------------------------------------- sparklines */

/**
 * A short score history. Deliberately un-filled and un-scaled to a zero
 * baseline: the point of a sparkline is the shape of recent movement, and
 * anchoring it at zero would flatten every plausible compliance score into a
 * near-horizontal line.
 *
 * One column may stand for a reading whose record was deleted. That column keeps
 * its width on the axis but takes no place on the line, which steps from the
 * audit before it straight to the audit after it — so the gap a removal left has
 * a width here instead of closing up into an unremarkable short history. It is
 * drawn as an open ring rather than a filled dot for the same reason the trail
 * says "removed": the number is a real reading, and the record behind it is not
 * there to open, so the mark must not look like the ones that are.
 */
export function Sparkline({
  points,
  label,
  height = 52,
}: {
  points: SparkPoint[];
  label: string;
  height?: number;
}) {
  if (points.length === 0) return null;

  const W = 240;
  const H = height;
  const pad = 7;
  const values = points.map((p) => p.value);
  const low = Math.min(...values);
  const high = Math.max(...values);
  // A flat history is a real answer, so the band never collapses to a divide.
  const band = high - low || 10;
  const x = (i: number) =>
    points.length === 1
      ? W / 2
      : pad + (i / (points.length - 1)) * (W - pad * 2);
  const y = (v: number) => H - pad - ((v - low) / band) * (H - pad * 2);

  const slots = points.map((point, index) => ({ point, index }));
  const kept = slots.filter(({ point }) => point.kind !== "removed");

  /* The text alternative names every column, including the ones the line skips:
     a reader who cannot see the ring still has to learn that a reading existed
     at that score and that its record is gone. */
  const summary = slots
    .map(({ point }) =>
      point.kind === "removed"
        ? (point.title ?? `${point.label} ${point.value}`)
        : `${point.label} ${point.value}`,
    )
    .join(", ");

  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      width="100%"
      height={height}
      role="img"
      aria-label={`${label}: ${summary}`}
    >
      {kept.length > 1 && (
        <polyline
          points={kept
            .map(({ point, index }) => `${x(index)},${y(point.value)}`)
            .join(" ")}
          fill="none"
          stroke="var(--color-accent)"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
      {/* Drawn in axis order rather than in two passes, so a screen reader that
          walks the titles meets the columns in the same order the eye does. */}
      {slots.map(({ point, index }) =>
        point.kind === "removed" ? (
          <g key={`gap-${point.label}-${index}`}>
            {/* The column itself, hinted down to the baseline: the ring says
                what the reading was, the tick says where it sat on the axis. */}
            <line
              x1={x(index)}
              y1={y(point.value) + 6}
              x2={x(index)}
              y2={H - pad}
              stroke="var(--color-ink-3)"
              strokeOpacity={0.55}
              strokeWidth={1.4}
              strokeDasharray="2 2.5"
            />
            <circle
              cx={x(index)}
              cy={y(point.value)}
              r={4.2}
              fill="var(--color-surface)"
              stroke="var(--color-unknown)"
              strokeWidth={1.7}
            >
              <title>{point.title ?? `${point.label}: ${point.value}`}</title>
            </circle>
          </g>
        ) : (
          <circle
            key={`${point.label}-${index}`}
            cx={x(index)}
            cy={y(point.value)}
            r={index === points.length - 1 ? 3.5 : 2.5}
            fill="var(--color-accent)"
          >
            <title>{`${point.label}: ${point.value}`}</title>
          </circle>
        ),
      )}
    </svg>
  );
}

/** The signed change between two scores, in the size of the number itself. */
export function Delta({ from, to }: { from: number; to: number }) {
  const delta = to - from;
  const tone: Tone = delta > 0 ? "pass" : delta < 0 ? "fail" : "neutral";
  const sign = delta > 0 ? "+" : "";

  /* The verdict hues as text, not the chart fills behind them. `SOLID` is
     sized for a filled swatch: at 3.12:1 and 3.26:1 the green and the grey
     clear SC 1.4.11 as graphics and fail SC 1.4.3 the moment they are set
     as glyphs. This value is a number someone reads, so it takes the
     ink-weighted token instead — the same four the rest of the report uses
     for prose. */
  const ink: Record<Tone, string> = {
    pass: "var(--color-pass)",
    warn: "var(--color-warn)",
    fail: "var(--color-fail)",
    neutral: "var(--color-unknown)",
  };

  return (
    <span
      className="tabular text-[13px] font-semibold"
      style={{ color: ink[tone] }}
    >
      {sign}
      {delta}
    </span>
  );
}
