/**
 * Live credentials in the public source.
 *
 * A page that ships `sk_live_…` has published the key that can move money, and
 * a crawl is the only part of a compliance audit that can see it: the operator's
 * own repository may be private, but the bundle the browser downloads is not.
 * The check belongs in the record for the same reason a missing privacy notice
 * does — it is a fact about what the site serves, not about what the site says.
 *
 * Three rules shape this module, and each one is a decision rather than a style:
 *
 *   1. **The secret never leaves this function.** A finding stores a masked form
 *      (first four and last four characters) and a context window with the match
 *      removed. An audit record is downloadable, sealed and usually forwarded;
 *      putting the key in it would turn the auditor into the leak.
 *   2. **Only patterns with a fixed shape.** Every detector here is anchored on
 *      a vendor prefix or a header, because a generic "token-looking string"
 *      matcher produces a page of false positives and teaches the reader to
 *      ignore the section.
 *   3. **A match is a match, not a breach.** A Google API key restricted to a
 *      referrer is meant to be visible. Each hit carries its own confidence and
 *      the note that says what makes it dangerous, so the dossier can rank a
 *      live Stripe secret above a browser key without pretending they are the
 *      same finding.
 *
 * What this cannot see, and says it cannot see: a key fetched by client-side
 * script after load, one behind a login, or one in a build artefact the crawl
 * never requested. Absence of a match is absence of a match on the pages read.
 */
import type {
  LeakedKeyHit,
  SecretConfidence,
  SecretKind,
  SecretScan,
} from "../types.js";

export type { LeakedKeyHit, SecretConfidence, SecretKind, SecretScan };

interface Detector {
  kind: SecretKind;
  confidence: SecretConfidence;
  pattern: RegExp;
  /** Shown in the dossier beside the hit, so "why is this bad" is answered. */
  why: string;
}

/**
 * The detector table.
 *
 * Order matters only for overlap: Stripe's `sk_live_` prefix is longer than the
 * generic `sk-`, so it is matched first and the generic one never sees it.
 */
export const DETECTORS: readonly Detector[] = [
  {
    kind: "stripe-live",
    confidence: "critical",
    // A publishable key (`pk_live_`) is public by design and deliberately absent.
    pattern: /\b(?:sk|rk)_live_[0-9A-Za-z]{16,}\b/g,
    why: "A live Stripe secret key can create charges, issue refunds and read customer payment data.",
  },
  {
    kind: "aws-access-key",
    confidence: "critical",
    pattern: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g,
    why: "An AWS access key id pairs with a secret and can reach whatever its IAM policy allows.",
  },
  {
    kind: "private-key",
    confidence: "critical",
    pattern: /-----BEGIN (?:RSA |EC |OPENSSH |PGP )?PRIVATE KEY-----/g,
    why: "Private key material in a served file lets anyone decrypt traffic or sign as the site.",
  },
  {
    kind: "github-token",
    confidence: "critical",
    pattern:
      /\b(?:ghp|gho|ghu|ghs|ghr)_[0-9A-Za-z]{30,}\b|\bgithub_pat_[0-9A-Za-z_]{22,}\b/g,
    why: "A GitHub token carries the repository access of whoever issued it.",
  },
  {
    kind: "slack-token",
    confidence: "high",
    pattern: /\bxox[baprs]-[0-9A-Za-z-]{10,}\b/g,
    why: "A Slack token reads and posts to the workspace it belongs to.",
  },
  {
    kind: "sendgrid-key",
    confidence: "high",
    pattern: /\bSG\.[0-9A-Za-z_-]{16,}\.[0-9A-Za-z_-]{16,}\b/g,
    why: "A SendGrid key sends mail as the domain, which is enough to phish its customers.",
  },
  {
    kind: "openai-key",
    confidence: "high",
    pattern: /\bsk-(?:proj-)?[0-9A-Za-z_-]{32,}\b/g,
    why: "A model provider key spends the owner's credit and can be used to exfiltrate prompts.",
  },
  {
    kind: "google-api-key",
    confidence: "medium",
    pattern: /\bAIza[0-9A-Za-z_-]{35}\b/g,
    why: "A Google API key is often public on purpose; it is a finding only when the key is unrestricted, which the crawl cannot see.",
  },
];

const CONTEXT = 32;
const MAX_HITS = 40;

/** `sk_live_…4f2a`, or a short prefix when the value is shorter than 10. */
export function maskSecret(value: string): string {
  const clean = value.trim();
  if (clean.length <= 10) return "…";
  const head = clean.slice(0, 4);
  const tail = clean.slice(-4);
  return `${head}…${tail}`;
}

function contextAround(body: string, index: number, length: number): string {
  const from = Math.max(0, index - CONTEXT);
  const to = Math.min(body.length, index + length + CONTEXT);
  const before = body.slice(from, index).replace(/\s+/g, " ").trim();
  const after = body
    .slice(index + length, to)
    .replace(/\s+/g, " ")
    .trim();
  return `${before} ⟦redacted⟧ ${after}`
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 160);
}

/**
 * Search the pages the crawl already holds.
 *
 * Pure and synchronous: the orchestrator passes the bodies it fetched, and the
 * same bytes always produce the same hits, so the finding is reproducible from
 * the record.
 */
export function scanForSecrets(
  pages: readonly { url: string; body: string }[],
): SecretScan {
  let scannedBytes = 0;
  let scannedPages = 0;
  const hits: LeakedKeyHit[] = [];
  const seen = new Set<string>();

  for (const page of pages) {
    if (typeof page.body !== "string" || page.body === "") continue;
    scannedPages++;
    scannedBytes += Buffer.byteLength(page.body, "utf8");
    for (const detector of DETECTORS) {
      detector.pattern.lastIndex = 0;
      let match: RegExpExecArray | null;
      while ((match = detector.pattern.exec(page.body)) !== null) {
        const masked = maskSecret(match[0]);
        const key = `${page.url}|${detector.kind}|${masked}`;
        if (seen.has(key)) continue;
        seen.add(key);
        hits.push({
          page: page.url,
          kind: detector.kind,
          masked,
          context: contextAround(page.body, match.index, match[0].length),
          confidence: detector.confidence,
        });
        if (hits.length >= MAX_HITS)
          return { scannedPages, scannedBytes, hits };
      }
    }
  }

  return { scannedPages, scannedBytes, hits };
}

/** The sentence a dossier prints for one hit, with no usable value in it. */
export function describeHit(hit: LeakedKeyHit): string {
  return `${hit.kind}: ${hit.masked} on ${hit.page}`;
}
