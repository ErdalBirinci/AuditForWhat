import type {
  ConsentObservation,
  SecurityHeadersReport,
  Tracker,
} from "../../server/types.js";

/**
 * What changed on the site between two audits of the same target.
 *
 * `compareAudits` answers the question a client asks after a fix — which
 * controls moved — and it answers it from findings. That is the wrong unit for
 * the other question, which is what the site itself started doing: a tracker
 * that appeared, a header that was dropped, a banner whose reject control was
 * relabelled. Findings can stay identical through a change like that (a new
 * pixel from a vendor already failing the same control) and a regression can
 * therefore ship under a green report.
 *
 * So this reads the observations rather than the verdicts, and it is shared
 * with the server because the same answer is used three ways: on screen, in the
 * dossier, and in the notification a site owner gets after a scheduled re-run.
 * The inputs are narrowed to the fields it reads, so a caller can diff a full
 * record or a fixture without building both.
 */

export type DriftArea =
  "score" | "tracker" | "cookie" | "header" | "consent" | "accessibility";

export type DriftKind = "added" | "removed" | "changed";

export interface DriftEntry {
  area: DriftArea;
  kind: DriftKind;
  /** What changed, in the engine's own vocabulary (a tracker name, a header). */
  subject: string;
  before: string | null;
  after: string | null;
}

/**
 * How many moved observations a surface lists before it prints a count instead.
 *
 * One number, because two surfaces read this diff: the report on screen and the
 * dossier on paper. They used to cap at 14 and 10 respectively, so the same
 * week was summarised two ways and a reader comparing the screen with the
 * export saw the paper drop four lines. Ten is the count that fits a page
 * without turning the block into a wall of rows, and the screen — which scrolls
 * — was the surface free to change.
 */
export const DRIFT_LISTED = 10;

/** The part of an audit this reads. A full record satisfies it structurally. */
export interface DriftSnapshot {
  scorecard: { overall: number; verdict: string };
  trackers: Pick<Tracker, "name" | "category">[];
  cookies: { name: string; firstParty: boolean }[];
  headers: Pick<
    SecurityHeadersReport,
    "csp" | "hsts" | "xFrameOptions" | "referrerPolicy" | "xContentTypeOptions"
  >;
  consent: Pick<
    ConsentObservation,
    | "bannerDetected"
    | "bannerLibrary"
    | "acceptAllLabel"
    | "rejectAllLabel"
    | "rejectParity"
    | "gpcSupported"
    | "timing"
  >;
  accessibility: {
    axe?: { ran: boolean; violations: { rule: string }[] } | null;
    score?: number;
  };
}

/** Header names in the order a reader would scan them. */
const HEADERS: {
  key: keyof DriftSnapshot["headers"];
  label: string;
}[] = [
  { key: "csp", label: "Content-Security-Policy" },
  { key: "hsts", label: "Strict-Transport-Security" },
  { key: "xFrameOptions", label: "X-Frame-Options" },
  { key: "referrerPolicy", label: "Referrer-Policy" },
  { key: "xContentTypeOptions", label: "X-Content-Type-Options" },
];

/**
 * The differences worth telling someone about.
 *
 * Ordered by what a reader acts on first: the score, then what the site newly
 * loads, then what it stopped loading, then its posture. A change that moved in
 * the safe direction is reported as plainly as one that moved the other way —
 * the same list has to serve the notification and the dossier, and a list that
 * only carries bad news cannot show a fix landed.
 */
export function diffObservations(
  previous: DriftSnapshot,
  current: DriftSnapshot,
): DriftEntry[] {
  const changes: DriftEntry[] = [];

  if (previous.scorecard.overall !== current.scorecard.overall) {
    changes.push({
      area: "score",
      kind: "changed",
      subject: "overall",
      before: String(previous.scorecard.overall),
      after: String(current.scorecard.overall),
    });
  }
  if (previous.scorecard.verdict !== current.scorecard.verdict) {
    changes.push({
      area: "score",
      kind: "changed",
      subject: "verdict",
      before: previous.scorecard.verdict,
      after: current.scorecard.verdict,
    });
  }

  // Trackers by name, because the name is what the vendor knowledge base
  // resolved and what a reader recognises. A vendor that merely changed how
  // often it is called is not news; one that appeared is.
  /* Arrays, not records guaranteed by the type: the baseline may be a record
     written by an engine that did not collect these lists yet, and a comparison
     that throws tells the operator nothing about the week it was asked about. */
  const previousTrackers = previous.trackers ?? [];
  const currentTrackers = current.trackers ?? [];
  const beforeTrackers = new Set(previousTrackers.map((t) => t.name));
  const afterTrackers = new Set(currentTrackers.map((t) => t.name));
  for (const tracker of currentTrackers) {
    if (beforeTrackers.has(tracker.name)) continue;
    changes.push({
      area: "tracker",
      kind: "added",
      subject: tracker.name,
      before: null,
      after: tracker.category,
    });
  }
  for (const tracker of previousTrackers) {
    if (afterTrackers.has(tracker.name)) continue;
    changes.push({
      area: "tracker",
      kind: "removed",
      subject: tracker.name,
      before: tracker.category,
      after: null,
    });
  }

  const previousCookies = previous.cookies ?? [];
  const currentCookies = current.cookies ?? [];
  const beforeCookies = new Set(previousCookies.map((c) => c.name));
  const afterCookies = new Set(currentCookies.map((c) => c.name));
  for (const cookie of currentCookies) {
    if (beforeCookies.has(cookie.name)) continue;
    changes.push({
      area: "cookie",
      kind: "added",
      subject: cookie.name,
      before: null,
      after: cookie.firstParty ? "first-party" : "third-party",
    });
  }
  for (const cookie of previousCookies) {
    if (afterCookies.has(cookie.name)) continue;
    changes.push({
      area: "cookie",
      kind: "removed",
      subject: cookie.name,
      before: cookie.firstParty ? "first-party" : "third-party",
      after: null,
    });
  }

  for (const header of HEADERS) {
    const was = previous.headers[header.key].present;
    const is = current.headers[header.key].present;
    if (was === is) continue;
    changes.push({
      area: "header",
      kind: was ? "removed" : "added",
      subject: header.label,
      before: was ? "present" : "absent",
      after: is ? "present" : "absent",
    });
  }

  // The banner, as a reader meets it. Each of these is a separate promise, so
  // each is a separate row rather than one "consent changed".
  const banner: {
    subject: string;
    before: string | null;
    after: string | null;
  }[] = [
    {
      subject: "banner",
      before: previous.consent.bannerDetected
        ? (previous.consent.bannerLibrary ?? "custom")
        : null,
      after: current.consent.bannerDetected
        ? (current.consent.bannerLibrary ?? "custom")
        : null,
    },
    {
      subject: "accept label",
      before: previous.consent.acceptAllLabel,
      after: current.consent.acceptAllLabel,
    },
    {
      subject: "reject label",
      before: previous.consent.rejectAllLabel,
      after: current.consent.rejectAllLabel,
    },
    {
      subject: "reject parity",
      before: previous.consent.rejectParity ? "equal" : "secondary",
      after: current.consent.rejectParity ? "equal" : "secondary",
    },
  ];
  for (const row of banner) {
    if (row.before === row.after) continue;
    changes.push({ area: "consent", kind: "changed", ...row });
  }

  // The signal reading, when both runs measured it: this is the one consent
  // fact that no interface shows, and a site that started honouring GPC (or
  // stopped) has changed what every one of its visitors gets.
  const gpcBefore = previous.consent.timing?.gpc?.honored;
  const gpcAfter = current.consent.timing?.gpc?.honored;
  if (
    typeof gpcBefore === "boolean" &&
    typeof gpcAfter === "boolean" &&
    gpcBefore !== gpcAfter
  ) {
    changes.push({
      area: "consent",
      kind: "changed",
      subject: "Sec-GPC",
      before: gpcBefore ? "honoured" : "ignored",
      after: gpcAfter ? "honoured" : "ignored",
    });
  }

  // Accessibility by rule, not by count: "one fewer violation" hides a fix and
  // a regression arriving together, which is the common case after a redesign.
  const axeBefore = previous.accessibility.axe;
  const axeAfter = current.accessibility.axe;
  if (axeBefore?.ran && axeAfter?.ran) {
    const beforeRules = new Set(axeBefore.violations.map((v) => v.rule));
    const afterRules = new Set(axeAfter.violations.map((v) => v.rule));
    for (const rule of afterRules) {
      if (beforeRules.has(rule)) continue;
      changes.push({
        area: "accessibility",
        kind: "added",
        subject: rule,
        before: null,
        after: "violation",
      });
    }
    for (const rule of beforeRules) {
      if (afterRules.has(rule)) continue;
      changes.push({
        area: "accessibility",
        kind: "removed",
        subject: rule,
        before: "violation",
        after: null,
      });
    }
  }

  return changes;
}

/**
 * The changes that mean the site got worse, for a caller that has to decide
 * whether to speak up.
 *
 * Direction is read per area rather than per kind: a tracker that appeared or a
 * header that disappeared is a regression, while a score that rose is not. The
 * distinction lives here rather than in the notifier so the rule is stated once
 * and can be tested.
 */
export function regressions(entries: DriftEntry[]): DriftEntry[] {
  return entries.filter((entry) => {
    if (entry.area === "score") {
      if (entry.subject === "verdict") return false;
      const before = Number(entry.before);
      const after = Number(entry.after);
      return (
        Number.isFinite(before) && Number.isFinite(after) && after < before
      );
    }
    if (entry.area === "tracker" || entry.area === "accessibility") {
      return entry.kind === "added";
    }
    if (entry.area === "header") return entry.kind === "removed";
    if (entry.area === "cookie") return entry.kind === "added";
    if (entry.area === "consent") {
      if (entry.subject === "reject parity") return entry.after === "secondary";
      if (entry.subject === "Sec-GPC") return entry.after === "ignored";
      // A banner appearing is not a regression; one that disappeared is: the
      // site stopped asking.
      if (entry.subject === "banner") return entry.after === null;
      return false;
    }
    return false;
  });
}
