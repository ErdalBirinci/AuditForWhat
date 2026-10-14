// Ad-hoc smoke test for the audit engine. Not part of the shipped product.
const target = process.argv[2] ?? "https://example.com";
const started = Date.now();

const phases = {};
let pages = 0;
let requests = 0;

const response = await fetch("http://127.0.0.1:5181/api/audits", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ url: target, operator: "smoke-test" }),
});

if (!response.ok) {
  console.error("HTTP", response.status, await response.text());
  process.exit(1);
}

const reader = response.body.getReader();
const decoder = new TextDecoder();
let buffer = "";
let result = null;
const timeline = [];

for (;;) {
  const { done, value } = await reader.read();
  if (done) break;
  buffer += decoder.decode(value, { stream: true });
  const frames = buffer.split("\n\n");
  buffer = frames.pop() ?? "";
  for (const frame of frames) {
    for (const line of frame.split("\n")) {
      if (!line.startsWith("data:")) continue;
      let event;
      try { event = JSON.parse(line.slice(5)); } catch { continue; }
      if (event.type === "phase") {
        phases[event.phase.id] = event.phase;
        const done = Object.values(phases).filter((p) => p.status === "done").length;
        process.stdout.write(`\r[${done}/10] ${event.phase.id}: ${event.phase.status}        `);
      }
      if (event.type === "timeline") { requests++; timeline.push(event.entry); }
      if (event.type === "page") pages++;
      if (event.type === "log") console.log(`\n  log[${event.level}] ${event.message}`);
      if (event.type === "failed") console.error(`\n  FAILED: ${event.message}`);
      if (event.type === "done") result = event.result;
    }
  }
}

console.log(`\n\n=== ${target} — ${((Date.now() - started) / 1000).toFixed(1)}s ===`);
if (!result) { console.error("no result"); process.exit(1); }

const r = result;
console.log(`overall            ${r.scorecard.overall}/100  verdict=${r.scorecard.verdict}`);
console.log(`hosting            ${r.infrastructure.country} (${r.infrastructure.countryCode}) region=${r.territoriality.hostingRegion} asn=${r.infrastructure.asn} conf=${r.infrastructure.confidence}`);
console.log(`resolver           ${r.infrastructure.resolverSource}`);
console.log(`binding            ${r.territoriality.binding.join(", ")}`);
console.log(`excluded           ${r.territoriality.excluded.map((e) => e.id).join(", ")}`);
console.log(`crawl              ${r.crawl.fetched}/${r.crawl.requested} pages, robots=${r.crawl.robots.fetched}, waf=${r.crawl.waf}`);
console.log(`requests/timeline  ${requests}, page events ${pages}`);
if (timeline.length) {
  const slowest = [...timeline].sort((a, b) => b.ms - a.ms).slice(0, 8);
  console.log("slowest requests");
  for (const e of slowest) console.log(`  ${String(e.ms).padStart(6)}ms ${String(e.status ?? "ERR").padEnd(4)} ${e.outcome.padEnd(8)} ${e.url.slice(0, 90)}${e.detail ? `  [${e.detail.slice(0, 60)}]` : ""}`);
}
console.log(`trackers           ${r.trackers.length} (${r.trackers.slice(0, 5).map((t) => t.name).join(", ")})`);
console.log(`cookies            ${r.cookies.length}`);
console.log(`headers score      ${r.headers.score}, hsts=${r.headers.hsts.present}, csp=${r.headers.csp.present}, security.txt=${r.headers.securityTxt.foundAt ?? "none"} valid=${r.headers.securityTxt.valid}`);
console.log(`consent            banner=${r.consent.bannerDetected} lib=${r.consent.bannerLibrary} accept="${r.consent.acceptAllLabel}" reject="${r.consent.rejectAllLabel}" parity=${r.consent.rejectParity}`);
console.log(`a11y score         ${r.accessibility.score}`);
console.log(`dark patterns      ${r.darkPatterns.score}`);
console.log(`aiAct surfaces     ${r.aiAct.aiSurfaces.length}, disclosure=${r.aiAct.disclosurePresent}`);
console.log(`impressum          detected=${r.impressum.detected} name=${r.impressum.hasCompanyName} addr=${r.impressum.hasPostalAddress}`);
console.log(`ledger             ${r.ledger.length} entries, root=${r.seal.root.slice(0, 24)}...`);
console.log(`seal               keyId=${r.seal.keyId}`);
console.log(`engine             ${r.engine.primary} ${r.engine.note.slice(0, 70)} (${r.engine.latencyMs}ms)`);
console.log(`dossier sections   ${r.dossier.length}`);

console.log("\n--- framework scores ---");
for (const f of r.frameworks) {
  const fails = f.findings.filter((x) => x.verdict === "fail").length;
  const warns = f.findings.filter((x) => x.verdict === "warn").length;
  const unk = f.findings.filter((x) => x.verdict === "unknown").length;
  console.log(
    `  ${f.id.padEnd(9)} binding=${String(f.binding).padEnd(5)} score=${String(f.score).padEnd(4)} ${f.verdict.padEnd(8)} fail=${fails} warn=${warns} manual=${unk}`,
  );
}

console.log("\n--- top failing controls ---");
for (const f of r.frameworks.filter((x) => x.binding).flatMap((x) => x.findings).filter((x) => x.verdict === "fail").slice(0, 10)) {
  console.log(`  [${f.severity.padEnd(8)}] ${f.id.padEnd(16)} ${f.article.padEnd(28)} ${f.title}`);
}

console.log("\n--- territoriality reasoning ---");
for (const line of r.territoriality.reasoning.slice(0, 4)) console.log(`  ${line.slice(0, 200)}`);

console.log("\n--- intelligence summary ---");
console.log("  " + (r.engine.intelligence?.summary ?? "none").slice(0, 700));
console.log("\n--- priority actions ---");
for (const a of r.engine.intelligence?.priorityActions.slice(0, 5) ?? []) {
  console.log(`  ${a.framework.padEnd(10)} ${a.action.slice(0, 130)}`);
}
