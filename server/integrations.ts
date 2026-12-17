import { Resend } from "resend";
import { config } from "./config.js";
import type { AuditResult, Finding } from "./types.js";
import { validEmail } from "../src/shared/url.js";

/**
 * Hand one audit's summary to the tools a team already uses.
 *
 * Slack and email send the short summary directly. Jira, Linear and Asana get
 * a CSV of the open findings that imports into each tracker's own CSV importer
 * — no vendor token is stored on this engine, and the operator keeps control
 * of where the rows land.
 */

export type IntegrationChannel =
  "slack" | "email" | "jira" | "linear" | "asana";

export const INTEGRATION_CHANNELS: readonly IntegrationChannel[] = [
  "slack",
  "email",
  "jira",
  "linear",
  "asana",
];

export function isIntegrationChannel(
  value: unknown,
): value is IntegrationChannel {
  return (
    typeof value === "string" &&
    (INTEGRATION_CHANNELS as readonly string[]).includes(value)
  );
}

function hostOf(target: string): string {
  try {
    return new URL(target).hostname;
  } catch {
    return target;
  }
}

function openFindings(audit: AuditResult): Finding[] {
  const order: Record<string, number> = {
    critical: 0,
    high: 1,
    medium: 2,
    low: 3,
    info: 4,
  };
  return audit.frameworks
    .filter((framework) => framework.binding)
    .flatMap((framework) => framework.findings)
    .filter(
      (finding) => finding.verdict === "fail" || finding.verdict === "warn",
    )
    .sort(
      (a, b) =>
        (order[a.severity] ?? 9) - (order[b.severity] ?? 9) ||
        (a.verdict === "fail" ? 0 : 1) - (b.verdict === "fail" ? 0 : 1),
    );
}

export function integrationSummary(audit: AuditResult): string {
  const host = hostOf(audit.target);
  const open = openFindings(audit);
  const blocking = open.filter((finding) => finding.verdict === "fail").length;
  const lines = [
    `Todiste audit summary — ${host}`,
    `Score: ${audit.scorecard.overall}/100 (${audit.scorecard.verdict})`,
    `Open findings: ${open.length}, blocking: ${blocking}`,
    `Audit: ${audit.id}`,
    `Finished: ${audit.finishedAt}`,
    "",
  ];
  if (open.length === 0) {
    lines.push("No open finding in the binding frameworks.");
  } else {
    lines.push("Top open findings:");
    for (const finding of open.slice(0, 8)) {
      lines.push(
        `- [${finding.severity}] ${finding.id} ${finding.title} (${finding.article})`,
      );
    }
    if (open.length > 8) lines.push(`- +${open.length - 8} more`);
  }
  lines.push(
    "",
    "This is an automated summary, not a legal opinion. The dossier holds the evidence behind each finding.",
  );
  return lines.join("\n");
}

function csvCell(value: string): string {
  const clean = value.replace(/\r?\n/g, " ").trim();
  return /[",]/.test(clean) ? `"${clean.replace(/"/g, '""')}"` : clean;
}

function csvRow(cells: string[]): string {
  return cells.map(csvCell).join(",");
}

function priorityFor(finding: Finding): string {
  if (finding.severity === "critical" || finding.severity === "high") {
    return "High";
  }
  if (finding.severity === "medium") return "Medium";
  return "Low";
}

export function issueExport(
  audit: AuditResult,
  tracker: "jira" | "linear" | "asana",
): { filename: string; contentType: string; content: string } {
  const host = hostOf(audit.target);
  const open = openFindings(audit);
  const slug = host.replace(/[^a-z0-9.-]+/gi, "-");
  let header: string[];
  let rows: string[][];
  if (tracker === "jira") {
    header = ["Summary", "Description", "Issue Type", "Priority", "Labels"];
    rows = open.map((finding) => [
      `${finding.id} ${finding.title}`,
      `${finding.detail || finding.remediation}\n\nAudit: ${audit.id}\nArticle: ${finding.article}\nEvidence: ${finding.evidence.slice(0, 3).join(" | ")}`,
      "Task",
      priorityFor(finding),
      `compliance,${finding.framework},${finding.severity}`,
    ]);
  } else if (tracker === "linear") {
    header = ["Title", "Description", "Priority", "Labels"];
    rows = open.map((finding) => [
      `${finding.id} ${finding.title}`,
      `${finding.detail || finding.remediation}\n\nAudit: ${audit.id}\nArticle: ${finding.article}`,
      priorityFor(finding),
      `compliance,${finding.framework},${finding.severity}`,
    ]);
  } else {
    header = ["Name", "Notes", "Priority", "Tags"];
    rows = open.map((finding) => [
      `${finding.id} ${finding.title}`,
      `${finding.detail || finding.remediation}\n\nAudit: ${audit.id}\nArticle: ${finding.article}`,
      priorityFor(finding),
      `compliance,${finding.framework},${finding.severity}`,
    ]);
  }
  return {
    filename: `todiste-${slug}-${tracker}.csv`,
    contentType: "text/csv; charset=utf-8",
    content: `${[header, ...rows].map(csvRow).join("\r\n")}\r\n`,
  };
}

export async function sendSlackSummary(
  audit: AuditResult,
): Promise<{ sent: boolean; reason: string | null }> {
  const endpoint = config.alerts.webhook;
  if (!endpoint) {
    return { sent: false, reason: "ALERT_WEBHOOK_URL is not configured." };
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), config.alerts.timeoutMs);
  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        text: integrationSummary(audit),
        target: audit.canonicalUrl,
        auditId: audit.id,
        score: audit.scorecard.overall,
      }),
      signal: controller.signal,
    });
    if (!response.ok) {
      return {
        sent: false,
        reason: `The webhook answered ${response.status}.`,
      };
    }
    return { sent: true, reason: null };
  } catch {
    return { sent: false, reason: "The webhook could not be reached." };
  } finally {
    clearTimeout(timer);
  }
}

export async function sendEmailSummary(
  audit: AuditResult,
  destination: string,
): Promise<{ sent: boolean; reason: string | null }> {
  const to = destination.trim();
  if (!validEmail(to)) {
    return { sent: false, reason: "Enter a valid email address." };
  }
  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (!apiKey) {
    return { sent: false, reason: "RESEND_API_KEY is not configured." };
  }
  try {
    const outcome = await new Resend(apiKey).emails.send({
      from: process.env.ORDER_FROM?.trim() || "onboarding@resend.dev",
      to,
      subject: `Audit summary — ${hostOf(audit.target)} — ${audit.scorecard.overall}/100`,
      text: integrationSummary(audit),
    });
    if (outcome.error) {
      return { sent: false, reason: "The mail service rejected the message." };
    }
    return { sent: true, reason: null };
  } catch {
    return { sent: false, reason: "The mail could not be sent." };
  }
}
