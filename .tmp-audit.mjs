import fs from "node:fs";

const url = process.argv[2] ?? "https://erdalbirinci.github.io/codeforwhat/";
const API = process.env.API ?? "http://127.0.0.1:5181";
const out = process.argv[3] ?? "../audit-own.json";

for (let i = 0; i < 120; i++) {
  try {
    const h = await fetch(`${API}/api/health`, { signal: AbortSignal.timeout(2000) });
    if (h.ok) break;
  } catch {
    /* not up yet */
  }
  await new Promise((r) => setTimeout(r, 1000));
}

const res = await fetch(`${API}/api/audits`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ url }),
});
if (!res.ok || !res.body) {
  console.error(`audit refused: ${res.status} ${await res.text()}`);
  process.exit(1);
}

const decoder = new TextDecoder();
let buffer = "";
let result = null;
let failed = null;
for await (const chunk of res.body) {
  buffer += decoder.decode(chunk, { stream: true });
  let split;
  while ((split = buffer.indexOf("\n\n")) !== -1) {
    const frame = buffer.slice(0, split);
    buffer = buffer.slice(split + 2);
    for (const line of frame.split("\n")) {
      if (!line.startsWith("data: ")) continue;
      const event = JSON.parse(line.slice(6));
      if (event.type === "phase") process.stdout.write(`  [${event.phase.status}] ${event.phase.id}\n`);
      if (event.type === "done") result = event.result;
      if (event.type === "failed") failed = event.message;
    }
  }
}

if (failed || !result) {
  console.error(`audit failed: ${failed ?? "no done frame"}`);
  process.exit(1);
}

fs.writeFileSync(out, JSON.stringify(result, null, 2));

const binding = result.frameworks.filter((f) => f.binding);
const rows = [];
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

console.log(`\nSCORE ${result.scorecard.overall} verdict=${result.scorecard.verdict} blocking=${result.scorecard.blockingFindings} manual=${result.scorecard.manualReview}`);
console.log(`frameworks: ${result.frameworks.length} total, ${binding.length} binding`);
for (const fw of binding) console.log(`  ${fw.id.padEnd(10)} score=${String(fw.score).padStart(3)} ${fw.verdict}  fails=${fw.findings.filter((f) => f.verdict === "fail").length} warns=${fw.findings.filter((f) => f.verdict === "warn").length} manual=${fw.needsManualReview}`);
console.log(`\nNON-PASS CONTROLS (${rows.length}):`);
for (const r of rows) console.log(`- [${r.severity}/${r.verdict}] ${r.id} ${r.article} — ${r.title}\n    ${r.detail}\n    fix: ${r.remediation}`);
