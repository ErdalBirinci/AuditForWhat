import { getAudit, listAudits } from "./store.js";
import { readTriage } from "./triage.js";

export interface PortfolioSite {
  target: string;
  host: string;
  latestAuditId: string;
  finishedAt: string;
  score: number;
  verdict: string;
  trend: number[];
  openCritical: number;
  openHigh: number;
  overdue: number;
  dueSoon: number;
  nextDueDate: string | null;
}

export interface PortfolioSummary {
  generatedAt: string;
  sites: PortfolioSite[];
  totals: {
    sites: number;
    averageScore: number | null;
    openCritical: number;
    openHigh: number;
    overdue: number;
    dueSoon: number;
  };
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
}

function dayOf(value: string | null): string | null {
  return value ? value.slice(0, 10) : null;
}

/**
 * What an operator needs across every watched site: score, trend, unresolved
 * criticals and the nearest triage deadline. The Trends screen keeps its row
 * per target; this is the summary line above those rows.
 */
export function portfolioSummary(now = new Date()): PortfolioSummary {
  const summaries = listAudits();
  const byTarget = new Map<string, typeof summaries>();
  for (const row of summaries) {
    const list = byTarget.get(row.canonicalUrl);
    if (list) list.push(row);
    else byTarget.set(row.canonicalUrl, [row]);
  }
  const today = now.toISOString().slice(0, 10);
  const soon = new Date(now.getTime() + 7 * 86_400_000)
    .toISOString()
    .slice(0, 10);

  const sites: PortfolioSite[] = [];
  for (const [target, rows] of byTarget) {
    const ordered = [...rows].sort((a, b) =>
      a.finishedAt < b.finishedAt ? -1 : a.finishedAt > b.finishedAt ? 1 : 0,
    );
    const latest = ordered[ordered.length - 1];
    if (!latest) continue;
    const audit = getAudit(latest.id);
    const triage = new Map(
      readTriage(latest.id).map((entry) => [entry.findingId, entry]),
    );
    let openCritical = 0;
    let openHigh = 0;
    if (audit) {
      const seen = new Set<string>();
      for (const framework of audit.frameworks) {
        if (!framework.binding) continue;
        for (const finding of framework.findings) {
          if (seen.has(finding.id)) continue;
          seen.add(finding.id);
          const state = triage.get(finding.id)?.state ?? "open";
          if (finding.verdict !== "fail" && finding.verdict !== "warn") {
            continue;
          }
          if (state === "fixed" || state === "false-positive") continue;
          if (finding.severity === "critical") openCritical += 1;
          if (finding.severity === "high") openHigh += 1;
        }
      }
    }
    let overdue = 0;
    let dueSoon = 0;
    let nextDueDate: string | null = null;
    for (const entry of triage.values()) {
      if (entry.state !== "accepted" && entry.state !== "fixed") continue;
      const due = dayOf(entry.dueDate);
      if (!due) continue;
      if (entry.state === "accepted" && due < today) {
        overdue += 1;
        if (!nextDueDate || due < nextDueDate) nextDueDate = due;
      } else if (entry.state === "accepted" && due >= today && due <= soon) {
        dueSoon += 1;
        if (!nextDueDate || due < nextDueDate) nextDueDate = due;
      }
    }
    sites.push({
      target,
      host: hostOf(target),
      latestAuditId: latest.id,
      finishedAt: latest.finishedAt,
      score: latest.score,
      verdict: latest.verdict,
      trend: ordered.slice(-12).map((row) => row.score),
      openCritical,
      openHigh,
      overdue,
      dueSoon,
      nextDueDate,
    });
  }

  sites.sort((a, b) => {
    if (a.overdue !== b.overdue) return b.overdue - a.overdue;
    if (a.openCritical !== b.openCritical) {
      return b.openCritical - a.openCritical;
    }
    return a.finishedAt < b.finishedAt
      ? 1
      : a.finishedAt > b.finishedAt
        ? -1
        : 0;
  });

  const scores = sites.map((site) => site.score);
  return {
    generatedAt: now.toISOString(),
    sites,
    totals: {
      sites: sites.length,
      averageScore: scores.length
        ? Math.round(
            scores.reduce((sum, score) => sum + score, 0) / scores.length,
          )
        : null,
      openCritical: sites.reduce((sum, site) => sum + site.openCritical, 0),
      openHigh: sites.reduce((sum, site) => sum + site.openHigh, 0),
      overdue: sites.reduce((sum, site) => sum + site.overdue, 0),
      dueSoon: sites.reduce((sum, site) => sum + site.dueSoon, 0),
    },
  };
}
