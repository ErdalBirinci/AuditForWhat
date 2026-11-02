/**
 * Run one audit against the local server and wait for it to finish.
 *
 * Used to refresh the frozen sample: the demo needs a record carrying every
 * field the current report reads, and the honest source of such a record is
 * the engine itself, not a hand-edited fixture.
 *
 *   node --import tsx scripts/run-audit.ts https://example.com
 */
const url = process.argv[2] ?? "https://example.com";
const API = process.env.API ?? "http://127.0.0.1:5181";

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
      if (event.type === "phase")
        process.stdout.write(`  [${event.phase.status}] ${event.phase.id}\n`);
      if (event.type === "done") result = event.result;
      if (event.type === "failed") failed = event.message;
    }
  }
}

if (failed) {
  console.error(`audit failed: ${failed}`);
  process.exit(1);
}
if (!result) {
  console.error("stream ended without a done frame");
  process.exit(1);
}
console.log(
  `done: ${result.id} score=${result.scorecard.overall} verdict=${result.scorecard.verdict}`,
);
console.log(
  `noticeDisclosures=${Array.isArray(result.transparency.noticeDisclosures)} serviceSurface=${result.serviceSurface !== undefined} frameworks=${result.frameworks.length}`,
);
