import type { AuditResult, Severity, Verdict } from "./types.js";
import { getAudit, listAudits } from "./store.js";

export interface FindingHistoryPoint {
  auditId: string;
  finishedAt: string;
  verdict: Verdict | null;
}

export interface FindingHistoryRow {
  id: string;
  title: string;
  framework: string;
  severity: Severity;
  points: FindingHistoryPoint[];
}

export interface FindingHistoryResponse {
  auditId: string;
  target: string;
  audits: {
    id: string;
    finishedAt: string;
    score: number;
    verdict: AuditResult["scorecard"]["verdict"];
  }[];
  findings: FindingHistoryRow[];
}

const SEVERITY_ORDER: Record<Severity, number> = {
  critical: 0,
  high: 1,
  medium: 2,
  low: 3,
  info: 4,
};

function bindingFindings(audit: AuditResult) {
  return audit.frameworks
    .filter((framework) => framework.binding)
    .flatMap((framework) => framework.findings);
}

/**
 * One finding's movement across every stored audit of the same site.
 *
 * Recomputed from the stored records rather than carried as state: a finding
 * that was fixed and later came back is visible only if the intermediate
 * audit is compared too, and the sealed records are the authority on that.
 */
export function findingHistoryFor(
  audit: AuditResult,
  limit = 12,
): FindingHistoryResponse {
  const peers = listAudits()
    .filter(
      (row) =>
        row.canonicalUrl === audit.canonicalUrl &&
        row.finishedAt <= audit.finishedAt,
    )
    .sort((a, b) =>
      a.finishedAt < b.finishedAt ? -1 : a.finishedAt > b.finishedAt ? 1 : 0,
    )
    .slice(-limit);

  const ids = new Set(peers.map((row) => row.id));
  const entries: AuditResult[] = [];
  for (const row of peers) {
    const record = row.id === audit.id ? audit : getAudit(row.id);
    if (record) entries.push(record);
  }
  if (!ids.has(audit.id)) {
    entries.push(audit);
    entries.sort((a, b) =>
      a.finishedAt < b.finishedAt ? -1 : a.finishedAt > b.finishedAt ? 1 : 0,
    );
  }
  const audits = entries.map((record) => ({
    id: record.id,
    finishedAt: record.finishedAt,
    score: record.scorecard.overall,
    verdict: record.scorecard.verdict,
  }));

  const byFinding = new Map<
    string,
    {
      id: string;
      title: string;
      framework: string;
      severity: Severity;
      verdicts: Map<string, Verdict>;
    }
  >();

  for (const record of entries) {
    for (const finding of bindingFindings(record)) {
      let row = byFinding.get(finding.id);
      if (!row) {
        row = {
          id: finding.id,
          title: finding.title,
          framework: finding.framework,
          severity: finding.severity,
          verdicts: new Map(),
        };
        byFinding.set(finding.id, row);
      }
      row.verdicts.set(record.id, finding.verdict);
      if (SEVERITY_ORDER[finding.severity] < SEVERITY_ORDER[row.severity]) {
        row.severity = finding.severity;
      }
    }
  }

  const findings: FindingHistoryRow[] = [...byFinding.values()]
    .map((row) => ({
      id: row.id,
      title: row.title,
      framework: row.framework,
      severity: row.severity,
      points: entries.map((record) => ({
        auditId: record.id,
        finishedAt: record.finishedAt,
        verdict: row.verdicts.get(record.id) ?? null,
      })),
    }))
    .sort(
      (a, b) =>
        SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity] ||
        a.id.localeCompare(b.id),
    );

  return {
    auditId: audit.id,
    target: audit.target,
    audits,
    findings,
  };
}
