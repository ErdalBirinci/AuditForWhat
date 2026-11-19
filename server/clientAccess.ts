import { createHash, timingSafeEqual } from "node:crypto";
import type { Request } from "express";
import { clientTokens } from "./config.js";

/**
 * Who a read-only client token belongs to.
 *
 * The operator token can crawl, delete and mail; a client should be able to
 * open their own dossier and nothing else. This is the second, narrower
 * credential: it names one client id, it is admitted only on `/api/client/*`,
 * and every handler filters by the id rather than trusting an id in the URL.
 *
 * The comparison is over SHA-256 digests so `timingSafeEqual` receives two
 * buffers of equal length whatever was sent, and every configured token is
 * compared without an early exit — the response time must not say which one
 * matched, or whether any did.
 */

function digest(value: string): Buffer {
  return createHash("sha256").update(value, "utf8").digest();
}

export function clientIdFor(req: Request): string | null {
  const raw = String(req.headers.authorization ?? "").trim();
  const presented = /^bearer\s+/i.test(raw)
    ? raw.replace(/^bearer\s+/i, "").trim()
    : "";
  if (!presented) return null;
  const presentedDigest = digest(presented);
  let matched: string | null = null;
  for (const entry of clientTokens()) {
    if (timingSafeEqual(presentedDigest, digest(entry.token))) {
      matched = entry.clientId;
    }
  }
  return matched;
}

/** True when this deployment has at least one client token configured. */
export function clientTokensConfigured(): boolean {
  return clientTokens().length > 0;
}
