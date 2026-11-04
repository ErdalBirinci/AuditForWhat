/**
 * Run the engine in-process against our own site and dump the record.
 * In-process because the local service is token-gated and the point here is
 * measurement, not an authenticated HTTP round trip.
 */
import fs from "node:fs";
import { runAudit } from "./server/engine/orchestrator.js";

const url = process.argv[2] ?? "https://erdalbirinci.github.io/codeforwhat/";
const out = process.argv[3] ?? "../audit-own.json";

const result = await runAudit({
  url,
  emit: (event) => {
    if (event.type === "phase")
      process.stdout.write(`  [${event.phase.status}] ${event.phase.id} ${event.phase.note ?? ""}\n`);
    if (event.type === "failed") console.error(`  failed: ${event.message}`);
  },
});

fs.writeFileSync(out, JSON.stringify(result, null, 2));

const binding = result.frameworks.filter((f) => f.binding);
const rows: Array<Record<string, unknown>> = [];
for (const fw of binding) {
  for (const f of fw.findings) {
    if (f.verdict === "pass" || f.verdict === "na") continue;
    if (f.manualOnly || f.verdict === "unknown") continue;
    rows.push({
      id: f.id,
      fw: fw.id,
      article: f.article,
      title: f.title,
      verdict: f.verdict,
      severity: f.severity,
      detail: f.detail,
      remediation: f.remediation,
      evidence: f.evidence,
    });
  }
}

console.log(
  `\nSCORE ${result.scorecard.overall} verdict=${result.scorecard.verdict} blocking=${result.scorecard.blockingFindings} manual=${result.scorecard.manualReview}`,
);
console.log(`frameworks: ${result.frameworks.length} total, ${binding.length} binding`);
for (const fw of binding)
  console.log(
    `  ${fw.id.padEnd(10)} score=${String(fw.score).padStart(3)} ${fw.verdict}  fails=${fw.findings.filter((f) => f.verdict === "fail").length} warns=${fw.findings.filter((f) => f.verdict === "warn").length} manual=${fw.needsManualReview}`,
  );
console.log(`\nNON-PASS CONTROLS (${rows.length}):`);
for (const r of rows)
  console.log(
    `- [${r.severity}/${r.verdict}] ${r.id} ${r.article} — ${r.title}\n    ${r.detail}\n    fix: ${r.remediation}`,
  );
