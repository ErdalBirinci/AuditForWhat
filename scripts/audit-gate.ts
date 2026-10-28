/**
 * Audit a URL in CI and fail the build when the site got worse.
 *
 * The point of a compliance audit inside a pull request is not the score. A
 * score threshold alone is a number somebody adjusts until the build goes
 * green, and it cannot tell "this PR added a tracker" from "this PR was built on
 * a bad day". So the gate asks two questions and either can fail it:
 *
 *   1. is the site above the floor at all (`--min-score`, default 60)?
 *   2. did this run introduce anything the baseline did not have
 *      (`--baseline`, the previous run's JSON), and did any binding control of
 *      at least `--fail-on` severity fail?
 *
 * The second question is the useful one. A regression is a fact about this
 * change, and it is checkable even when the pipeline has never seen the site
 * before — it only needs the JSON from the last green run, which is what
 * `--write-baseline` produces.
 *
 * Everything is written to files and to `$GITHUB_STEP_SUMMARY` rather than
 * printed in colour: the person who reads a failed check is usually reading it
 * in a browser tab, a week later, wanting to know which control failed.
 *
 *   node --import tsx scripts/audit-gate.ts https://example.com \
 *     --min-score 70 --fail-on critical --baseline .audit/baseline.json \
 *     --write-baseline .audit/baseline.json --markdown audit.md
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { runAudit } from "../server/engine/orchestrator.js";
import {
  diffObservations,
  regressions,
  type DriftEntry,
} from "../src/shared/drift.js";
import type { AuditResult, Finding, Severity } from "../server/types.js";

const ORDER: Severity[] = ["critical", "high", "medium", "low", "info"];
const RANK = new Map(ORDER.map((severity, index) => [severity, index]));

interface Args {
  url: string;
  minScore: number;
  failOn: Severity | "none";
  baseline: string | null;
  writeBaseline: string | null;
  json: string | null;
  markdown: string | null;
}

function parseArgs(argv: string[]): Args {
  const args: Args = {
    url: "",
    minScore: 60,
    failOn: "critical",
    baseline: null,
    writeBaseline: null,
    json: null,
    markdown: null,
  };
  if (argv.includes("--help") || argv.includes("-h")) {
    console.log(
      "usage: audit-gate.ts <url> [--min-score N] [--fail-on critical|high|medium|low|info|none] [--baseline file] [--write-baseline file] [--json file] [--markdown file]",
    );
    process.exit(0);
  }
  const positional: string[] = [];
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i] as string;
    const next = () => {
      const value = argv[i + 1];
      if (value === undefined) throw new Error(`${arg} needs a value`);
      i += 1;
      return value;
    };
    switch (arg) {
      case "--min-score":
        args.minScore = Number(next());
        break;
      case "--fail-on": {
        const value = next();
        if (value !== "none" && !RANK.has(value as Severity))
          throw new Error(
            `--fail-on must be one of ${ORDER.join(", ")} or none, not ${value}`,
          );
        args.failOn = value as Severity | "none";
        break;
      }
      case "--baseline":
        args.baseline = next();
        break;
      case "--write-baseline":
        args.writeBaseline = next();
        break;
      case "--json":
        args.json = next();
        break;
      case "--markdown":
        args.markdown = next();
        break;
      default:
        if (arg.startsWith("--")) throw new Error(`unknown flag ${arg}`);
        positional.push(arg);
    }
  }
  args.url = positional[0] ?? "";
  if (!args.url) throw new Error("a URL is required: audit-gate.ts <url>");
  if (!Number.isFinite(args.minScore))
    throw new Error("--min-score must be a number");
  return args;
}

/** Binding findings that are outstanding, worst first. */
function outstanding(audit: AuditResult): Finding[] {
  return audit.frameworks
    .filter((framework) => framework.binding)
    .flatMap((framework) => framework.findings)
    .filter(
      (finding) => finding.verdict === "fail" || finding.verdict === "warn",
    )
    .sort((a, b) => (RANK.get(a.severity) ?? 9) - (RANK.get(b.severity) ?? 9));
}

function countBySeverity(findings: Finding[]): Record<Severity, number> {
  const counts: Record<Severity, number> = {
    critical: 0,
    high: 0,
    medium: 0,
    low: 0,
    info: 0,
  };
  for (const finding of findings) counts[finding.severity] += 1;
  return counts;
}

/**
 * The gate's verdict as data, so a test can assert the decision without
 * spawning a crawl.
 *
 * Kept separate from the audit for that reason: every rule here is a judgement
 * call somebody will want to change, and a judgement call that is only reachable
 * by running a real crawl against a real site never gets a test.
 */
export interface GateDecision {
  passed: boolean;
  reasons: string[];
  score: number;
  verdict: string;
}

export function decide(
  audit: AuditResult,
  args: {
    minScore: number;
    failOn: Severity | "none";
    regressions?: DriftEntry[];
  },
): GateDecision {
  const reasons: string[] = [];
  const findings = outstanding(audit);

  if (audit.scorecard.overall < args.minScore) {
    reasons.push(
      `score ${audit.scorecard.overall} is below the floor of ${args.minScore}`,
    );
  }

  if (args.failOn !== "none") {
    const threshold = RANK.get(args.failOn) ?? 9;
    const blocking = findings.filter(
      (finding) => (RANK.get(finding.severity) ?? 9) <= threshold,
    );
    if (blocking.length > 0) {
      reasons.push(
        `${blocking.length} outstanding control(s) at ${args.failOn} or above: ${blocking
          .slice(0, 5)
          .map((finding) => `${finding.id} (${finding.severity})`)
          .join(", ")}`,
      );
    }
  }

  if (args.regressions && args.regressions.length > 0) {
    reasons.push(
      `${args.regressions.length} regression(s) since the baseline: ${args.regressions
        .slice(0, 5)
        .map((entry) => `${entry.area} ${entry.subject}`)
        .join(", ")}`,
    );
  }

  return {
    passed: reasons.length === 0,
    reasons,
    score: audit.scorecard.overall,
    verdict: audit.scorecard.verdict,
  };
}

function markdown(
  audit: AuditResult,
  decision: GateDecision,
  args: Args,
  drift: { changes: DriftEntry[]; worse: DriftEntry[] } | null,
): string {
  const findings = outstanding(audit);
  const counts = countBySeverity(findings);
  const lines: string[] = [];
  lines.push(`## Audit gate: ${decision.passed ? "passed" : "failed"}`);
  lines.push("");
  lines.push(`**Target** ${audit.canonicalUrl}`);
  lines.push("");
  lines.push("| | |");
  lines.push("| --- | --- |");
  lines.push(
    `| Score | ${audit.scorecard.overall} (${audit.scorecard.verdict}) |`,
  );
  lines.push(`| Floor | ${args.minScore} |`);
  lines.push(`| Fail on | ${args.failOn} |`);
  lines.push(
    `| Outstanding | ${counts.critical} critical, ${counts.high} high, ${counts.medium} medium, ${counts.low} low |`,
  );
  lines.push(`| Rule set | ${audit.engine.rules?.version ?? "unrecorded"} |`);
  lines.push("");

  if (decision.reasons.length > 0) {
    lines.push("### Why this failed");
    lines.push("");
    for (const reason of decision.reasons) lines.push(`- ${reason}`);
    lines.push("");
  }

  if (findings.length > 0) {
    lines.push("### Outstanding controls");
    lines.push("");
    lines.push("| Severity | Control | Framework | Verdict |");
    lines.push("| --- | --- | --- | --- |");
    for (const finding of findings.slice(0, 15)) {
      lines.push(
        `| ${finding.severity} | ${finding.id} — ${finding.title} | ${finding.framework} | ${finding.verdict} |`,
      );
    }
    if (findings.length > 15)
      lines.push(`| | + ${findings.length - 15} more | | |`);
    lines.push("");
  }

  if (drift) {
    lines.push("### Since the baseline");
    lines.push("");
    if (drift.changes.length === 0) {
      lines.push("Nothing the engine observes changed.");
    } else {
      for (const change of drift.changes.slice(0, 20)) {
        const worse = drift.worse.some(
          (entry) =>
            entry.area === change.area &&
            entry.subject === change.subject &&
            entry.kind === change.kind,
        );
        lines.push(
          `- ${worse ? "**regression**" : "change"} — ${change.area} ${change.subject}: ${change.before ?? "—"} → ${change.after ?? "—"}`,
        );
      }
    }
    lines.push("");
  }

  return lines.join("\n");
}

function write(path: string, contents: string): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, contents);
}

async function main(): Promise<number> {
  let args: Args;
  try {
    args = parseArgs(process.argv.slice(2));
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    return 2;
  }

  let audit: AuditResult;
  try {
    audit = await runAudit({
      url: args.url,
      emit(event) {
        // Progress on stderr: stdout carries the summary, and a caller piping
        // it into `tee` should not find phase chatter in the middle of a table.
        if (event.type === "phase" && event.phase.status !== "pending")
          console.error(`  [${event.phase.status}] ${event.phase.id}`);
        if (event.type === "log") console.error(`  ${event.message}`);
      },
    });
  } catch (error) {
    console.error(
      `the audit could not be run: ${error instanceof Error ? error.message : String(error)}`,
    );
    return 2;
  }

  let baseline: AuditResult | null = null;
  if (args.baseline) {
    try {
      baseline = JSON.parse(readFileSync(args.baseline, "utf8")) as AuditResult;
    } catch {
      // A missing baseline is the first run, not a failure. Saying so is the
      // difference between "no regressions" and "nothing to compare against".
      console.error(
        `no readable baseline at ${args.baseline}; running without one`,
      );
    }
  }

  const changes = baseline ? diffObservations(baseline, audit) : [];
  const worse = regressions(changes);
  const decision = decide(audit, {
    minScore: args.minScore,
    failOn: args.failOn,
    regressions: baseline ? worse : undefined,
  });

  const report = markdown(
    audit,
    decision,
    args,
    baseline ? { changes, worse } : null,
  );
  console.log(report);
  if (args.markdown) write(args.markdown, `${report}\n`);
  if (args.json) write(args.json, JSON.stringify(audit, null, 2));

  // The run summary is what a reviewer sees on the checks page. Appended, not
  // overwritten: other steps may already have written theirs.
  const summaryPath = process.env.GITHUB_STEP_SUMMARY;
  if (summaryPath) {
    try {
      writeFileSync(summaryPath, `${report}\n`, { flag: "a" });
    } catch (error) {
      console.error(
        `could not append to GITHUB_STEP_SUMMARY: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  // An optional output file for the caller's own workflow, so a later step can
  // comment on the pull request without re-reading the audit JSON.
  const outPath = process.env.GITHUB_OUTPUT;
  if (outPath) {
    try {
      const lines = [
        `score=${audit.scorecard.overall}`,
        `verdict=${audit.scorecard.verdict}`,
        `passed=${decision.passed}`,
        `regressions=${worse.length}`,
        `report=${args.markdown ?? ""}`,
      ];
      writeFileSync(outPath, `${lines.join("\n")}\n`, { flag: "a" });
    } catch {
      // GITHUB_OUTPUT is optional; a failure to write it must not fail a gate
      // whose decision is already known.
    }
  }

  if (args.writeBaseline && decision.passed) {
    write(args.writeBaseline, JSON.stringify(audit, null, 2));
    console.error(`baseline written to ${args.writeBaseline}`);
  }

  if (!decision.passed) {
    for (const reason of decision.reasons)
      console.error(`::error::audit gate: ${reason}`);
    return 1;
  }
  return 0;
}

// Importable for tests: only run when executed directly.
const invokedDirectly =
  process.argv[1]?.endsWith("audit-gate.ts") ||
  process.argv[1]?.endsWith("audit-gate.js");
if (invokedDirectly) {
  process.exitCode = await main();
}
