import { auditQueue } from "./queue.js";
import { storeStats } from "./store.js";
import { listSchedules } from "./schedules.js";
import { runCounters, statusStats } from "./auditStatus.js";

/**
 * Prometheus text exposition for the engine.
 *
 * Counts only: queue depth, store size, schedule count, run outcomes and
 * process memory. No target, no audit id and no customer field ever reaches a
 * metrics scrape, which is why the route can be read by a monitoring system
 * without handing it the operator token.
 */
export function renderMetrics(options: { demoResults: number }): string {
  const queue = auditQueue.snapshot;
  const store = storeStats();
  const runs = statusStats();
  const counters = runCounters();
  const memory = process.memoryUsage();
  const lines: string[] = [];

  const metric = (
    name: string,
    help: string,
    type: "counter" | "gauge",
    value: number,
  ) => {
    lines.push(`# HELP ${name} ${help}`);
    lines.push(`# TYPE ${name} ${type}`);
    lines.push(`${name} ${value}`);
  };

  metric(
    "auditforwhat_audits_started_total",
    "Audits started since this process booted.",
    "counter",
    counters.started,
  );
  metric(
    "auditforwhat_audits_done_total",
    "Audits finished successfully since this process booted.",
    "counter",
    counters.done,
  );
  metric(
    "auditforwhat_audits_failed_total",
    "Audits that failed since this process booted.",
    "counter",
    counters.failed,
  );
  metric(
    "auditforwhat_audits_cancelled_total",
    "Audits cancelled by the caller since this process booted.",
    "counter",
    counters.cancelled,
  );
  metric(
    "auditforwhat_audits_interrupted_total",
    "Audits marked interrupted after a restart.",
    "counter",
    counters.interrupted,
  );
  metric(
    "auditforwhat_audits_running",
    "Audit status rows currently marked running.",
    "gauge",
    runs.running,
  );
  metric(
    "auditforwhat_queue_running",
    "Audits holding a queue slot.",
    "gauge",
    queue.running,
  );
  metric(
    "auditforwhat_queue_queued",
    "Audits waiting for a queue slot.",
    "gauge",
    queue.queued,
  );
  metric(
    "auditforwhat_queue_concurrency",
    "Configured audit concurrency.",
    "gauge",
    queue.concurrency,
  );
  metric(
    "auditforwhat_store_audits",
    "Audit records held by the store.",
    "gauge",
    store.audits,
  );
  metric(
    "auditforwhat_schedules",
    "Scheduled re-audits armed.",
    "gauge",
    listSchedules().length,
  );
  metric(
    "auditforwhat_demo_results",
    "Finished demo records still readable.",
    "gauge",
    options.demoResults,
  );
  metric(
    "auditforwhat_uptime_seconds",
    "Process uptime in seconds.",
    "gauge",
    Math.round(process.uptime()),
  );
  metric(
    "auditforwhat_memory_rss_bytes",
    "Resident set size in bytes.",
    "gauge",
    memory.rss,
  );
  metric(
    "auditforwhat_memory_heap_used_bytes",
    "V8 heap used in bytes.",
    "gauge",
    memory.heapUsed,
  );

  return `${lines.join("\n")}\n`;
}
