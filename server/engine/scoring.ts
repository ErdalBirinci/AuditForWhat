import type {
  AttestationResult,
  AttestedScore,
  AuditResult,
  CertificateFact,
  ControlDef,
  DossierSection,
  FrameworkAssessment,
  FrameworkId,
  Finding,
  Scorecard,
  Severity,
  Verdict,
} from "../types.js";
import { FRAMEWORKS, controlsFor } from "./frameworks.js";
import { certificatePosture } from "./transport.js";
import type { EvalMap } from "./evaluators.js";

const SEVERITY_WEIGHT: Record<Severity, number> = {
  critical: 10,
  high: 6,
  medium: 3,
  low: 1.5,
  info: 0.5,
};
const VERDICT_VALUE: Record<Verdict, number> = {
  pass: 1,
  warn: 0.5,
  fail: 0,
  unknown: 0.5,
  na: -1,
};

/**
 * The certificate row a reader can act on.
 *
 * The dossier already printed the infrastructure; what it did not say was how
 * long the certificate has left. "Valid to" is a date the reader has to compare
 * against today, and a row they have to compute themselves is a row that does
 * not raise the finding.
 */
function certificateSummary(cert: CertificateFact | null): string {
  if (!cert) return "not read";
  const posture = certificatePosture(cert);
  const until = cert.validTo ?? "expiry unreadable";
  if (posture.state === "expiring")
    return `${posture.daysRemaining} day(s) remaining, expires ${until}`;
  if (posture.state === "expired")
    return `expired ${Math.abs(posture.daysRemaining ?? 0)} day(s) ago (${until})`;
  if (posture.state === "unknown") return `expires ${until}`;
  return `valid, ${posture.daysRemaining} day(s) remaining (${until})`;
}

function controlVerdict(
  control: ControlDef,
  evals: EvalMap,
): { verdict: Verdict; finding: Finding } {
  const result = evals[control.id];
  const verdict: Verdict = result?.verdict ?? "unknown";
  return {
    verdict,
    finding: {
      id: control.id,
      framework: control.framework,
      article: control.article,
      title: control.title,
      verdict,
      severity: control.severity,
      confidence: result?.confidence ?? "low",
      evidence: result?.evidence ?? [
        "No automatic evaluation was produced for this control.",
      ],
      detail:
        result?.detail ??
        "This control was not evaluated by the automatic engine.",
      remediation:
        result?.remediation ??
        "Evaluate manually and record the method, sample and result in the audit trail.",
      ...(control.manualOnly ? { manualOnly: true } : {}),
    },
  };
}

/**
 * Assemble a framework assessment.
 *
 * `manualOnly` and `unknown` controls are excluded from the denominator rather
 * than scored as failures. Reporting a document obligation the auditor could
 * not test as a breach would be a fabricated finding, and a score inflated by
 * counting untestable controls as passes would be just as misleading.
 */
export function assessFramework(
  id: FrameworkId,
  evals: EvalMap,
  binding: boolean,
  applicability: string,
): FrameworkAssessment {
  const def = FRAMEWORKS[id];
  const controls = controlsFor(id);
  const findings: Finding[] = [];
  let weight = 0;
  let earned = 0;
  let needsManualReview = 0;

  for (const control of controls) {
    const { verdict, finding } = controlVerdict(control, evals);
    findings.push(finding);
    if (finding.manualOnly || verdict === "unknown") {
      needsManualReview++;
      continue;
    }
    if (verdict === "na") continue;
    const w = SEVERITY_WEIGHT[control.severity];
    weight += w;
    earned += w * VERDICT_VALUE[verdict];
  }

  const score = weight > 0 ? Math.round((earned / weight) * 100) : 100;
  const failures = findings.filter((f) => f.verdict === "fail");
  const warnings = findings.filter((f) => f.verdict === "warn");

  let verdict: Verdict = "pass";
  if (!binding) verdict = "na";
  else if (
    failures.some((f) => f.severity === "critical" || f.severity === "high")
  )
    verdict = "fail";
  else if (failures.length > 0) verdict = "fail";
  else if (warnings.length > 0 || needsManualReview > 0) verdict = "warn";

  return {
    id,
    name: def.name,
    short: def.short,
    citation: def.citation,
    family: def.family,
    regulator: def.regulator,
    maxPenalty: def.maxPenalty,
    binding,
    applicability,
    score,
    verdict,
    findings,
    needsManualReview,
  };
}

export function buildScorecard(assessments: FrameworkAssessment[]): Scorecard {
  const binding = assessments.filter((a) => a.binding);
  let weight = 0;
  let earned = 0;
  for (const a of binding) {
    const controlWeights = a.findings
      .filter(
        (f) => f.verdict !== "unknown" && f.verdict !== "na" && !f.manualOnly,
      )
      .reduce((sum, f) => sum + SEVERITY_WEIGHT[f.severity], 0);
    weight += controlWeights;
    earned += controlWeights * (a.score / 100);
  }

  const families = [
    "EU",
    "DE",
    "US",
    "UK",
    "BR",
    "APAC",
    "CA",
    "CH",
    "AU",
    "ZA",
    "CN",
    "TR",
    "MEA",
    "LATAM",
  ] as const;
  const byFamily = families
    .map((family) => {
      const inFamily = binding.filter((a) => a.family === family);
      return {
        family,
        score: inFamily.length
          ? Math.round(
              inFamily.reduce((s, a) => s + a.score, 0) / inFamily.length,
            )
          : 0,
        binding: inFamily.length,
      };
    })
    .filter((f) => f.binding > 0);

  const blocking = binding
    .flatMap((a) => a.findings)
    .filter(
      (f) =>
        f.verdict === "fail" &&
        (f.severity === "critical" || f.severity === "high"),
    );
  const manual = binding.reduce((sum, a) => sum + a.needsManualReview, 0);

  const overall = weight > 0 ? Math.round((earned / weight) * 100) : 0;
  const verdict: Verdict =
    blocking.length > 0
      ? "fail"
      : overall >= 80 && manual === 0
        ? "pass"
        : overall >= 60
          ? "warn"
          : "fail";

  return {
    overall,
    verdict,
    byFamily,
    blockingFindings: blocking.length,
    manualReview: manual,
  };
}

/**
 * The same arithmetic, with attested controls counted in.
 *
 * `buildScorecard` cannot include a manual control, because a control nobody
 * tested is not a pass and scoring it as one would invent a finding in the
 * other direction. Once a person has tested it, the verdict exists, and leaving
 * it out then understates the record: an organisation that proved its Art. 30
 * register is in place is scored as though it had not.
 *
 * The result is a second number, never a replacement. `overall` stays what the
 * machine measured; this one is that plus what a person proved, and the two are
 * reported side by side so a reader can see which is which.
 */
export function attestedScore(
  assessments: FrameworkAssessment[],
  overrides: ReadonlyMap<string, AttestationResult>,
): AttestedScore {
  const binding = assessments.filter((a) => a.binding);
  let weight = 0;
  let earned = 0;
  let manualReview = 0;
  const byFramework: AttestedScore["byFramework"] = [];

  for (const assessment of binding) {
    let frameworkWeight = 0;
    let frameworkEarned = 0;
    for (const finding of assessment.findings) {
      const attested = overrides.get(finding.id);
      const verdict: Verdict = attested ?? finding.verdict;
      if (verdict === "na") continue;
      if (!attested && (finding.manualOnly || finding.verdict === "unknown")) {
        manualReview++;
        continue;
      }
      const w = SEVERITY_WEIGHT[finding.severity];
      frameworkWeight += w;
      frameworkEarned += w * VERDICT_VALUE[verdict];
    }
    weight += frameworkWeight;
    earned += frameworkEarned;
    byFramework.push({
      id: assessment.id,
      before: assessment.score,
      after:
        frameworkWeight > 0
          ? Math.round((frameworkEarned / frameworkWeight) * 100)
          : assessment.score,
    });
  }

  const blocking = binding
    .flatMap((a) => a.findings)
    .filter(
      (f) =>
        (overrides.get(f.id) ?? f.verdict) === "fail" &&
        (f.severity === "critical" || f.severity === "high"),
    ).length;

  const overall = weight > 0 ? Math.round((earned / weight) * 100) : 0;
  const verdict: Verdict =
    blocking > 0
      ? "fail"
      : overall >= 80 && manualReview === 0
        ? "pass"
        : overall >= 60
          ? "warn"
          : "fail";

  return {
    overall,
    verdict,
    attested: overrides.size,
    manualReview,
    byFramework,
  };
}

export function buildDossier(
  result: Omit<AuditResult, "dossier">,
): DossierSection[] {
  const sections: DossierSection[] = [];
  const binding = result.frameworks.filter((f) => f.binding);
  const excluded = result.frameworks.filter((f) => !f.binding);

  const browserPages = result.crawl.pages.filter(
    (p) => p.transport === "browser",
  );
  const cleared = result.crawl.pages.filter((p) => p.challengeCleared);
  sections.push({
    heading: "Scope and method",
    body: [
      `Target: ${result.canonicalUrl}`,
      `Audit identifier: ${result.id}`,
      `Conducted: ${result.startedAt} to ${result.finishedAt} (${Math.round(result.durationMs / 1000)}s).`,
      `Pages inspected: ${result.crawl.fetched} of ${result.crawl.requested} requested, to a maximum depth of two links from the landing page.`,
      `Transport: ${browserPages.length ? `${browserPages.length} page(s) rendered in a browser, so their DOM is the post-script document and third-party injection was observed rather than inferred.` : "HTTP fetch only, so the DOM analysed is the served markup and behaviour that appears after scripts run was not observed."}${cleared.length ? ` ${cleared.length} page(s) cleared an edge challenge on first load.` : ""}`,
      `Assessment engine: local heuristic rule engine, ${result.engine.latencyMs}ms.`,
      ...result.limitations.map((l) => `Limitation: ${l}`),
    ],
  });

  if (result.secrets) {
    const scan = result.secrets;
    sections.push({
      heading: "Credentials in the public source",
      body: [
        `${scan.scannedPages} page(s) searched for live credential material, ${scan.scannedBytes} bytes in total.`,
        scan.hits.length
          ? `${scan.hits.length} match(es) found. The values below are masked: the full credential is not stored in this record, and the page that served it is the place to revoke it.`
          : "No live credential pattern matched the served HTML.",
        "The search covers the bytes the crawl received and nothing else. A key that a script fetches after load, one held behind a login, or one in an artefact the crawl never requested is outside it, so a clean result here is not a statement that the site holds no secrets.",
      ],
      ...(scan.hits.length
        ? {
            table: {
              columns: ["Page", "Kind", "Value (masked)", "Confidence"],
              rows: scan.hits.map((hit) => [
                hit.page,
                hit.kind,
                hit.masked,
                hit.confidence,
              ]),
            },
          }
        : {}),
    });
  }

  sections.push({
    heading: "Sovereign territoriality determination",
    body: [
      result.territoriality.principle,
      ...result.territoriality.reasoning,
      result.territoriality.binding.length
        ? `Treated as binding law: ${result.territoriality.binding.map((id) => FRAMEWORKS[id].short).join(", ")}.`
        : "No framework was treated as binding on the evidence available.",
      excluded.length
        ? `Excluded from the binding set: ${excluded.map((f) => f.short).join(", ")}.`
        : "No framework was excluded.",
    ],
  });

  sections.push({
    heading: "Infrastructure and hosting jurisdiction",
    table: {
      columns: ["Attribute", "Value"],
      rows: [
        ["Hostname", result.infrastructure.hostname],
        ["Resolved address", result.infrastructure.primaryIp ?? "none"],
        ["Autonomous system", result.infrastructure.asn ?? "unknown"],
        ["Operator", result.infrastructure.organization ?? "unknown"],
        [
          "Country",
          `${result.infrastructure.country ?? "unknown"} (${result.infrastructure.countryCode ?? "--"})`,
        ],
        ["Hosting region", result.territoriality.hostingRegion],
        ["Confidence", result.infrastructure.confidence],
        ["Resolver", result.infrastructure.resolverSource],
        [
          "TLS",
          result.infrastructure.tls.https ? "HTTPS in use" : "No TLS detected",
        ],
        [
          "HSTS preloaded",
          result.infrastructure.tls.hstsPreloadListed === null
            ? "not checked"
            : result.infrastructure.tls.hstsPreloadListed
              ? "yes"
              : "no",
        ],
        [
          "Certificate",
          certificateSummary(result.deepInspection?.certificate ?? null),
        ],
        ["SPF", result.infrastructure.mailPolicy.spf ?? "not found"],
        ["DMARC", result.infrastructure.mailPolicy.dmarc ?? "not found"],
        ["MTA-STS", result.infrastructure.mailPolicy.mtasts ?? "not found"],
      ],
    },
    body: result.infrastructure.notes.map((n) => `Note: ${n}`),
  });

  const coverage = result.crawl.coverage;
  if (coverage) {
    const unread = coverage.discovered - coverage.sampled;
    sections.push({
      heading: "Sampling and coverage",
      body: [
        `${coverage.sampled} of ${coverage.discovered} candidate URL(s) were read, across ${coverage.templates.length} template(s).`,
        unread > 0
          ? `${unread} candidate URL(s) were not read: a finding on this record is evidence about the pages it names, not a claim about every page the site publishes.`
          : "Every candidate URL the crawl discovered was read.",
        coverage.thin.length > 0
          ? `Templates read once: ${coverage.thin.slice(0, 8).join(", ")}${coverage.thin.length > 8 ? ` and ${coverage.thin.length - 8} more` : ""}. One sample cannot show whether a defect belongs to the template or to that page.`
          : "No template was read only once.",
      ],
      table: {
        columns: ["Template", "Sampled", "Depth", "Example"],
        rows: coverage.templates
          .slice(0, 20)
          .map((template) => [
            template.pattern,
            String(template.sampled),
            template.depths.join(", "),
            template.example,
          ]),
      },
    });
  }

  sections.push({
    heading: "Tracking and international transfers",
    body: [
      `${result.trackers.length} distinct third-party resource(s) identified across ${result.crawl.fetched} page(s).`,
      `${result.trackers.filter((t) => t.transfersOutsideEu).length} vendor(s) are established outside the Union and require a Chapter V transfer tool.`,
      `${result.cookies.length} cookie(s) observed in response headers.`,
    ],
    table: {
      columns: ["Vendor", "Host", "Category", "Establishment", "Transfer risk"],
      rows: result.trackers
        .slice(0, 30)
        .map((t) => [
          t.name,
          t.domain,
          t.category,
          t.countryHint ?? "unknown",
          t.transfersOutsideEu ? "yes" : "no",
        ]),
    },
  });

  for (const framework of binding) {
    const fails = framework.findings.filter((f) => f.verdict === "fail");
    const warns = framework.findings.filter((f) => f.verdict === "warn");
    const passes = framework.findings.filter((f) => f.verdict === "pass");
    sections.push({
      heading: `${framework.name} (${framework.citation})`,
      body: [
        `Applicability: ${framework.applicability}`,
        `Regulator: ${framework.regulator}. Maximum exposure: ${framework.maxPenalty}.`,
        `Score ${framework.score}/100 across ${passes.length} pass, ${warns.length} warning and ${fails.length} failing control(s). ${framework.needsManualReview} control(s) require manual verification.`,
        ...fails.map(
          (f) =>
            `FAIL [${f.severity}] ${f.id} ${f.article} - ${f.title}. ${f.detail}`,
        ),
        ...warns.map(
          (f) =>
            `WARN [${f.severity}] ${f.id} ${f.article} - ${f.title}. ${f.detail}`,
        ),
      ],
      table: {
        columns: ["Control", "Article", "Finding", "Severity", "Status"],
        rows: framework.findings.map((f) => [
          f.id,
          f.article,
          f.title,
          f.severity,
          f.verdict,
        ]),
      },
    });
  }

  if (excluded.length) {
    sections.push({
      heading: "Frameworks outside the binding set",
      body: excluded.flatMap((f) => [
        `${f.name} (${f.citation}). ${f.applicability}`,
      ]),
    });
  }

  const priority = binding
    .flatMap((f) => f.findings)
    .filter((f) => f.verdict === "fail" || f.verdict === "warn")
    .sort((a, b) => SEVERITY_WEIGHT[b.severity] - SEVERITY_WEIGHT[a.severity])
    .slice(0, 12);

  sections.push({
    heading: "Remediation plan, in order of exposure",
    body: priority.length
      ? priority.map(
          (f, i) =>
            `${i + 1}. [${f.severity}] ${f.id} - ${f.title}. ${f.remediation}`,
        )
      : [
          "No failing or warning control was detected within the binding frameworks.",
        ],
  });

  sections.push({
    heading: "Evidence integrity",
    body: [
      `${result.ledger.length} evidence entries were recorded during the audit.`,
      `Chain root: ${result.seal.root}`,
      `Seal: ${result.seal.signatureAlgorithm} over the chain root under key ${result.seal.keyId}, produced at ${result.seal.sealedAt}.`,
      result.seal.verificationInstructions,
    ],
  });

  if (result.sectorReview) {
    const review = result.sectorReview;
    sections.push({
      heading: `Sector review — ${review.sectorLabel}`,
      body: [
        review.basis,
        `Annexes this dossier has to carry for the sector: ${review.annexes.join("; ")}.`,
        ...review.checks.map(
          (check) =>
            `${check.status.toUpperCase()} ${check.instrument} — ${check.requirement}. ${
              check.evidence.length
                ? check.evidence.join("; ")
                : "No matching disclosure in the pages this audit read."
            } ${check.note}`,
        ),
      ],
      table: {
        columns: [
          "Instrument",
          "What the site must show",
          "Status",
          "Evidence",
        ],
        rows: review.checks.map((check) => [
          check.instrument,
          check.requirement,
          check.status,
          check.evidence[0] ?? "—",
        ]),
      },
    });
  }

  return sections;
}
