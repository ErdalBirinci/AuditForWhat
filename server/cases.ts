import { listAudits, type AuditSummary } from "./store.js";

/**
 * The sales page's case studies, taken from the engine's own records.
 *
 * A testimonial is a sentence somebody wrote. What this engine actually has is
 * fifty-odd sealed dossiers, each one a real site measured on a real day — and
 * the only claim that can be made from them without inventing anything is a
 * fact about those measurements. So a card is either an improvement, when the
 * same host was audited twice and the second score is higher, or a snapshot of
 * one dossier's outcome.
 *
 * Nothing identifying leaves this module: no id, no target, no URL. What is
 * published is the score, the verdict, how many instruments bound the site, the
 * hosting region and the month — enough for a reader to judge the work, not
 * enough to point at a customer. A "case study" that names its subject without
 * consent is not a case study, it is a leak.
 */
export interface CaseCard {
  kind: "improvement" | "snapshot";
  /** The later — or only — score. */
  score: number;
  /** Present on an improvement: the earlier score of the same host. */
  previous: number | null;
  verdict: AuditSummary["verdict"];
  /** How many frameworks bound the site, which is what makes the work large. */
  binding: number;
  region: string;
  /** `YYYY-MM`: the month, never the exact day or the audit id. */
  month: string;
}

function hostOf(target: string): string {
  try {
    return new URL(/^https?:\/\//i.test(target) ? target : `https://${target}`)
      .hostname;
  } catch {
    return target.trim().toLowerCase();
  }
}

function card(
  audit: AuditSummary,
  kind: CaseCard["kind"],
  previous: number | null,
): CaseCard {
  return {
    kind,
    score: Math.round(audit.score),
    previous,
    verdict: audit.verdict,
    binding: audit.bindingFrameworks,
    region: audit.hostingRegion || "unknown",
    month: audit.finishedAt.slice(0, 7),
  };
}

/**
 * Up to `limit` cards, improvements first.
 *
 * An improvement is the strongest thing this page can show and the rarest: it
 * needs the same host audited twice with a better result the second time. When
 * there are none, the snapshots still say something true — what a real dossier
 * scored — so the section is never empty on a store that has records.
 */
export function caseStudies(summaries: AuditSummary[], limit = 3): CaseCard[] {
  const byHost = new Map<string, AuditSummary[]>();
  for (const audit of summaries) {
    const host = hostOf(audit.target);
    if (!host) continue;
    const rows = byHost.get(host) ?? [];
    rows.push(audit);
    byHost.set(host, rows);
  }

  const improvements: CaseCard[] = [];
  for (const rows of byHost.values()) {
    if (rows.length < 2) continue;
    const ordered = [...rows].sort((a, b) =>
      a.finishedAt.localeCompare(b.finishedAt),
    );
    const first = ordered[0];
    const last = ordered[ordered.length - 1];
    if (!first || !last) continue;
    if (last.score <= first.score) continue;
    improvements.push(card(last, "improvement", Math.round(first.score)));
  }
  improvements.sort((a, b) => b.score - b.previous! - (a.score - a.previous!));

  if (improvements.length >= limit) return improvements.slice(0, limit);

  // Snapshots fill the rest: the most recent distinct hosts, so the cards are
  // not three views of one site audited three times.
  const taken = new Set(improvements.map((entry) => entry.score + entry.month));
  const snapshots: CaseCard[] = [];
  const seen = new Set<string>();
  for (const audit of [...summaries].sort((a, b) =>
    b.finishedAt.localeCompare(a.finishedAt),
  )) {
    const host = hostOf(audit.target);
    if (!host || seen.has(host)) continue;
    seen.add(host);
    const entry = card(audit, "snapshot", null);
    if (taken.has(entry.score + entry.month)) continue;
    snapshots.push(entry);
    if (improvements.length + snapshots.length >= limit) break;
  }

  return [...improvements, ...snapshots].slice(0, limit);
}

/** Read from the live store. Kept apart from the pure function so the rule can
 *  be tested against fabricated records without touching the operator's data. */
export function liveCaseStudies(limit = 3): CaseCard[] {
  return caseStudies(listAudits(), limit);
}
