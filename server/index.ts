import { buildApp } from "./routes.js";
import { startScheduler } from "./schedules.js";
import { config } from "./config.js";
import { closeBrowser, findBrowser } from "./util/browser.js";

const app = buildApp();
const stopScheduler = startScheduler();

app.listen(config.port, config.host, () => {
  const browserPath = config.crawl.browser ? findBrowser() : null;
  process.stdout.write(
    [
      "",
      "  Codeforwhat Sovereign Auditor",
      `  API      http://${config.host}:${config.port}/api/health`,
      `  Data     ${config.dataDir}`,
      `  Engine   local heuristic rule engine, no remote dependency`,
      `  Browser  ${browserPath ? `${browserPath} (clears managed challenges, renders the post-script DOM)` : "not found - fetch transport only, coverage is static"}`,
      `  Crawl    ${config.crawl.maxPages} pages, depth ${config.crawl.maxDepth}, ${config.crawl.concurrency} in parallel`,
      `  Schedule armed runs checked every minute`,
      "",
    ].join("\n"),
  );
});

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    process.stdout.write(`\nShutting down (${signal}).\n`);
    stopScheduler();
    void closeBrowser().finally(() => process.exit(0));
    // Do not hang on a browser that will not close.
    setTimeout(() => process.exit(0), 3000).unref();
  });
}
