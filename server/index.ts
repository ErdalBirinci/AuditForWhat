import { setDefaultResultOrder } from "node:dns";
import { buildApp } from "./routes.js";
import { startBackupSchedule } from "./backupSchedule.js";
import { startScheduler } from "./schedules.js";
import { config } from "./config.js";
import { closeBrowser, findBrowser } from "./util/browser.js";
import { assertSafeBind, tokenConfigured } from "./auth.js";
import { auditQueue } from "./queue.js";
import { recoverInterrupted } from "./auditStatus.js";

// Prefer IPv4 when a host publishes both A and AAAA records. A container with
// an IPv6 default route but no working IPv6 egress otherwise spends seconds
// on each new connection waiting for an IPv6 handshake before the IPv4 one
// wins, which reads on the audit timeline as a slow page or a timeout.
setDefaultResultOrder("ipv4first");

/**
 * Refuse to become a public unauthenticated service by accident.
 *
 * Checked before anything starts, because the alternative — binding anyway and
 * printing a warning — is a deployment that is wide open with the warning
 * scrolled off the top of the log.
 */
try {
  assertSafeBind(config.host);
} catch (error) {
  process.stderr.write(`\n  ${(error as Error).message}\n\n`);
  process.exit(1);
}

const interrupted = recoverInterrupted();
const app = buildApp();
const stopScheduler = startScheduler();
const stopBackup = startBackupSchedule();

app.listen(config.port, config.host, () => {
  const browserPath = config.crawl.browser ? findBrowser() : null;
  process.stdout.write(
    [
      "",
      "  AuditForWhat",
      `  API      http://${config.host}:${config.port}/api/health`,
      `  Data     ${config.dataDir}`,
      `  Engine   local heuristic rule engine, no remote dependency`,
      `  Auth     ${tokenConfigured() ? "operator token required (SA_API_TOKEN)" : "open - loopback only, no token configured"}`,
      `  Queue    ${auditQueue.snapshot.concurrency} audit(s) at a time, ${config.queue.maxQueued} waiting`,
      `  Store    ${config.store.maxAudits} audits kept, ${config.store.cacheSize} resident`,
      `  Browser  ${browserPath ? `${browserPath} (clears managed challenges, renders the post-script DOM)` : "not found - fetch transport only, coverage is static"}`,
      `  Crawl    ${config.crawl.maxPages} pages, depth ${config.crawl.maxDepth}, ${config.crawl.concurrency} in parallel`,
      `  Schedule armed runs checked every minute`,
      ...(interrupted > 0
        ? [`  Recovery ${interrupted} unfinished audit(s) marked interrupted`]
        : []),
      `  Backup   ${process.env.BACKUP_INTERVAL_HOURS === "0" ? "disabled" : `every ${process.env.BACKUP_INTERVAL_HOURS ?? "24"}h into ${config.dataDir}/backups`}`,
      "",
    ].join("\n"),
  );
});

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    process.stdout.write(`\nShutting down (${signal}).\n`);
    stopScheduler();
    stopBackup?.();
    void closeBrowser().finally(() => process.exit(0));
    // Do not hang on a browser that will not close.
    setTimeout(() => process.exit(0), 3000).unref();
  });
}
