import type { CertificateFact, Infrastructure } from "../types.js";

/**
 * The mail and certificate records, read rather than listed.
 *
 * The engine already fetched SPF, DMARC and MTA-STS, and one TLS handshake
 * already returned the served certificate. Until now the report printed the
 * records and stopped, which is the difference between "a policy exists" and
 * "a policy is enforced": `v=DMARC1; p=none` is a published DMARC record that
 * instructs receiving mail servers to do nothing, and `v=spf1 +all` authorises
 * every sender in the world. Both read as present in a presence check, and both
 * are the finding.
 */

/** How many days before expiry a certificate becomes a renewal finding. */
export const CERTIFICATE_WARNING_DAYS = 30;

export interface MailPolicyReading {
  spf: {
    record: string | null;
    present: boolean;
    /** The all-qualifier, which is what SPF actually authorises. */
    all: "fail" | "softfail" | "neutral" | "pass" | null;
    /** True when the record authorises every sender (`+all` / `?all`). */
    allowsAll: boolean;
  };
  dmarc: {
    record: string | null;
    present: boolean;
    /** The domain policy; `none` records failures and requests nothing else. */
    policy: "none" | "quarantine" | "reject" | null;
    /** The subdomain policy, which can be weaker than the domain policy. */
    subdomainPolicy: "none" | "quarantine" | "reject" | null;
    /** Whether aggregate reports are requested, i.e. whether anyone is watching. */
    reports: boolean;
  };
  /**
   * Whether the mail policy asks anyone to reject anything.
   *
   * Both halves have to hold: DMARC is the verdict and SPF is the record it
   * reads, and an enforcing DMARC policy over an SPF record that ends `+all`
   * still passes every forged sender.
   */
  enforced: boolean;
}

function readPolicyValue(
  value: string | null,
): "none" | "quarantine" | "reject" | null {
  if (!value) return null;
  const normalised = value.trim().toLowerCase();
  if (normalised === "none" || normalised === "quarantine") return normalised;
  if (normalised === "reject") return "reject";
  return null;
}

function tag(record: string, name: string): string | null {
  for (const part of record.split(";")) {
    const at = part.indexOf("=");
    if (at < 0) continue;
    if (part.slice(0, at).trim().toLowerCase() === name)
      return part.slice(at + 1).trim();
  }
  return null;
}

export function readMailPolicy(
  mailPolicy: Infrastructure["mailPolicy"],
): MailPolicyReading {
  const spfRecord = mailPolicy.spf;
  const dmarcRecord = mailPolicy.dmarc;

  // The qualifier before the final mechanism decides what a non-match means.
  // Reading the last occurrence rather than the first is deliberate: recursive
  // includes put their own `all` earlier in the record, and only the terminal
  // one governs the domain.
  let all: MailPolicyReading["spf"]["all"] = null;
  if (spfRecord) {
    const matches = [...spfRecord.matchAll(/([+\-~?])all\b/gi)];
    const last = matches.at(-1);
    if (last) {
      const qualifier = last[1];
      all =
        qualifier === "-"
          ? "fail"
          : qualifier === "~"
            ? "softfail"
            : qualifier === "?"
              ? "neutral"
              : "pass";
    }
  }

  const policy = readPolicyValue(dmarcRecord ? tag(dmarcRecord, "p") : null);
  const subdomainPolicy = readPolicyValue(
    dmarcRecord ? tag(dmarcRecord, "sp") : null,
  );

  const dmarcEnforces = policy === "quarantine" || policy === "reject";
  const spfConstrains =
    Boolean(spfRecord) && all !== "pass" && all !== "neutral";

  return {
    spf: {
      record: spfRecord,
      present: Boolean(spfRecord),
      all,
      allowsAll: all === "pass" || all === "neutral",
    },
    dmarc: {
      record: dmarcRecord,
      present: Boolean(dmarcRecord),
      policy,
      subdomainPolicy,
      reports: Boolean(dmarcRecord && tag(dmarcRecord, "rua")),
    },
    enforced: dmarcEnforces && spfConstrains,
  };
}

export interface CertificatePosture {
  state: "missing" | "unknown" | "expired" | "expiring" | "valid";
  daysRemaining: number | null;
  warningDays: number;
}

/**
 * How much life the served certificate has left.
 *
 * `missing` and `unknown` are kept apart on purpose: no certificate at all is a
 * different finding from one whose expiry could not be parsed, and collapsing
 * them would let an unreadable certificate read as a clean one.
 */
export function certificatePosture(
  certificate: CertificateFact | null,
): CertificatePosture {
  const warningDays = CERTIFICATE_WARNING_DAYS;
  if (!certificate)
    return { state: "missing", daysRemaining: null, warningDays };
  const days = certificate.daysRemaining;
  if (days === null || !Number.isFinite(days))
    return { state: "unknown", daysRemaining: null, warningDays };
  if (days < 0) return { state: "expired", daysRemaining: days, warningDays };
  if (days <= warningDays)
    return { state: "expiring", daysRemaining: days, warningDays };
  return { state: "valid", daysRemaining: days, warningDays };
}
