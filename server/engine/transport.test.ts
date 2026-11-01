import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  CERTIFICATE_WARNING_DAYS,
  certificatePosture,
  readMailPolicy,
} from "./transport.js";
import type { CertificateFact } from "../types.js";

/*
 * Presence is not enforcement.
 *
 * Every case here is a record that a presence check would report as published
 * and that a reader would be right to think protects them, until the qualifier
 * or the policy tag is read. `p=none` is the DMARC record most sites actually
 * publish; `+all` is the SPF record a misconfigured mail host leaves behind.
 * Both are findings, and the arithmetic that classifies them is the part of the
 * audit that can be checked without the internet.
 */
const mail = (spf: string | null, dmarc: string | null) =>
  readMailPolicy({ spf, dmarc, mtasts: null });

describe("readMailPolicy", () => {
  it("treats a reject policy over a hard SPF fail as enforced", () => {
    const reading = mail(
      "v=spf1 include:_spf.example -all",
      "v=DMARC1; p=reject; rua=mailto:d@example.eu",
    );
    assert.equal(reading.spf.all, "fail");
    assert.equal(reading.dmarc.policy, "reject");
    assert.equal(reading.dmarc.reports, true);
    assert.equal(reading.enforced, true);
  });

  it("calls a published p=none record unenforced", () => {
    const reading = mail("v=spf1 -all", "v=DMARC1; p=none;");
    assert.equal(reading.dmarc.present, true);
    assert.equal(reading.dmarc.policy, "none");
    assert.equal(reading.enforced, false);
  });

  it("reads the terminal qualifier, not a nested one", () => {
    const reading = mail(
      "v=spf1 include:_spf.example -all ~all",
      "v=DMARC1; p=reject",
    );
    assert.equal(reading.spf.all, "softfail");
  });

  it("calls a +all or ?all record an authorisation of every sender", () => {
    assert.equal(mail("v=spf1 +all", "v=DMARC1; p=reject").spf.allowsAll, true);
    assert.equal(mail("v=spf1 ?all", "v=DMARC1; p=reject").spf.allowsAll, true);
    assert.equal(mail("v=spf1 +all", "v=DMARC1; p=reject").enforced, false);
  });

  it("keeps quarantine apart from reject", () => {
    const reading = mail("v=spf1 -all", "v=DMARC1; p=quarantine; sp=reject");
    assert.equal(reading.dmarc.policy, "quarantine");
    assert.equal(reading.dmarc.subdomainPolicy, "reject");
    assert.equal(reading.enforced, true);
  });

  it("reports absent records as absent rather than unenforced", () => {
    const reading = mail(null, null);
    assert.equal(reading.spf.present, false);
    assert.equal(reading.spf.all, null);
    assert.equal(reading.dmarc.present, false);
    assert.equal(reading.dmarc.policy, null);
    assert.equal(reading.enforced, false);
  });

  it("does not invent a policy from a malformed record", () => {
    const reading = mail("v=spf1 -all", "v=DMARC1; p=");
    assert.equal(reading.dmarc.present, true);
    assert.equal(reading.dmarc.policy, null);
    assert.equal(reading.enforced, false);
  });
});

const cert = (daysRemaining: number | null): CertificateFact => ({
  issuer: "Example CA",
  subject: "example.eu",
  validFrom: "2026-01-01",
  validTo: "2026-12-31",
  daysRemaining,
  protocol: "TLSv1.3",
  cipher: "TLS_AES_256_GCM_SHA384",
  altNames: 2,
  selfSigned: false,
});

describe("certificatePosture", () => {
  it("calls a certificate inside the renewal window expiring", () => {
    assert.deepEqual(certificatePosture(cert(CERTIFICATE_WARNING_DAYS)), {
      state: "expiring",
      daysRemaining: 30,
      warningDays: 30,
    });
    assert.equal(certificatePosture(cert(3)).state, "expiring");
  });

  it("calls a certificate with months left valid", () => {
    assert.equal(certificatePosture(cert(31)).state, "valid");
    assert.equal(certificatePosture(cert(200)).state, "valid");
  });

  it("calls a past expiry an expired certificate, with the size of the gap", () => {
    const posture = certificatePosture(cert(-12));
    assert.equal(posture.state, "expired");
    assert.equal(posture.daysRemaining, -12);
  });

  it("keeps a missing certificate apart from an unreadable expiry", () => {
    assert.equal(certificatePosture(null).state, "missing");
    assert.equal(certificatePosture(cert(null)).state, "unknown");
  });
});
