import fs from "node:fs";
import { runAudit } from "./server/engine/orchestrator.js";

const url = process.argv[2] ?? "https://erdalbirinci.github.io/codeforwhat/";
const out = process.argv[3] ?? "../audit-final.json";

const result = await runAudit({ url, emit: () => undefined });
fs.writeFileSync(out, JSON.stringify(result, null, 2));

const binding = result.frameworks.filter((f) => f.binding);
console.log(
  `SCORE ${result.scorecard.overall} verdict=${result.scorecard.verdict} blocking=${result.scorecard.blockingFindings} manual=${result.scorecard.manualReview}`,
);
console.log(`crawl ${result.crawl.fetched}/${result.crawl.requested} pages`);
console.log(
  `a11y ${result.accessibility.score} consent ${result.consent.score} notice ${result.transparency.privacyPolicyUrl}`,
);
console.log(
  `disclosures ${(result.transparency.noticeDisclosures || []).filter((d) => d.present).length}/${(result.transparency.noticeDisclosures || []).length}`,
);
for (const f of binding) {
  const bad = f.findings.filter(
    (x) => x.verdict !== "pass" && x.verdict !== "na" && !x.manualOnly,
  );
  if (bad.length === 0) continue;
  console.log(`\n${f.id} ${f.score}`);
  for (const x of bad)
    console.log(`  [${x.severity}/${x.verdict}] ${x.id} — ${x.detail}`);
}
