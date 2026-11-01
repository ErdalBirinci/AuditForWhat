import {
  appendFileSync,
  existsSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
} from "node:fs";
import { join } from "node:path";
import { config } from "./config.js";
import { validEmail } from "../src/shared/url.js";

/**
 * Addresses left by the free check.
 *
 * The check used to answer a visitor and forget them, which made it the most
 * expensive thing on the site: a stranger told the engine their domain, got a
 * real finding, and left no way to be written to. The one-page report attaches a
 * destination to that answer — and this file is the destination.
 *
 * Deliberately a log rather than a database. One line per request, appended,
 * rotated once at 2 MB, and read back only by the operator's console. There is
 * no index, no update path and no join, because the only question ever asked of
 * it is "who asked, for which site, and when".
 */
export interface Lead {
  at: string;
  email: string;
  host: string;
  url: string;
  locale: string;
  /** How many of the precheck's checks the site passed, out of how many. */
  passed: number;
  total: number;
}

const MAX_BYTES = 2_000_000;

function file(): string {
  return join(config.dataDir, "leads.jsonl");
}

/**
 * Append one lead. Returns false rather than throwing: a request that produced
 * a PDF has already succeeded, and a read-only data directory must cost the
 * operator a list entry, not the visitor their report.
 */
export function recordLead(lead: Lead): boolean {
  if (!validEmail(lead.email)) return false;
  try {
    const path = file();
    if (existsSync(path) && statSync(path).size > MAX_BYTES) {
      renameSync(path, `${path}.1`);
    }
    appendFileSync(path, `${JSON.stringify(lead)}\n`);
    return true;
  } catch {
    return false;
  }
}

/** Newest first, bounded. Malformed lines are skipped: one truncated write at
 *  the end of a rotated file must not hide the ninety-nine good entries. */
export function listLeads(limit = 50): Lead[] {
  const out: Lead[] = [];
  let body: string;
  try {
    body = readFileSync(file(), "utf8");
  } catch {
    return out;
  }
  const lines = body.split("\n");
  for (
    let index = lines.length - 1;
    index >= 0 && out.length < limit;
    index -= 1
  ) {
    const line = lines[index]?.trim();
    if (!line) continue;
    try {
      const row = JSON.parse(line) as Partial<Lead>;
      if (
        typeof row.at === "string" &&
        typeof row.email === "string" &&
        typeof row.host === "string"
      ) {
        out.push({
          at: row.at,
          email: row.email,
          host: row.host,
          url: typeof row.url === "string" ? row.url : `https://${row.host}`,
          locale: typeof row.locale === "string" ? row.locale : "en",
          passed: typeof row.passed === "number" ? row.passed : 0,
          total: typeof row.total === "number" ? row.total : 0,
        });
      }
    } catch {
      continue;
    }
  }
  return out;
}

/**
 * Remove every collected address, including the rotated file.
 *
 * Used by the store wipe. The one-page report promises what happens to the
 * address it collects, and an erasure that left those lines on disk would be a
 * wipe of the audits only — with the client's name still in a log beside them.
 */
export function clearLeads(): number {
  let removed = 0;
  for (const path of [file(), `${file()}.1`]) {
    try {
      removed += readFileSync(path, "utf8")
        .split("\n")
        .filter((line) => line.trim().startsWith("{")).length;
      rmSync(path, { force: true });
    } catch {
      // Nothing at that path.
    }
  }
  return removed;
}

/** How many addresses the free check has collected, for the console's header. */
export function countLeads(): number {
  try {
    return readFileSync(file(), "utf8")
      .split("\n")
      .filter((line) => line.trim().startsWith("{")).length;
  } catch {
    return 0;
  }
}
