import { config } from "./config.js";
import type { A11yObservation, AuditResult } from "./types.js";

/**
 * The two accessibility documents a customer is asked to publish.
 *
 * Every audit already says what the markup and a rendered axe-core pass found.
 * That is evidence, not a deliverable: what a procurement questionnaire asks for
 * is a VPAT-style Accessibility Conformance Report, and what the European
 * Accessibility Act and the public-sector model statement ask for is an
 * accessibility statement a visitor can read. Both are generated from the same
 * measurement, which is the point — a statement written by hand drifts from the
 * site within one release.
 *
 * The hard part is not formatting, it is not overclaiming. An automated crawl
 * can establish that an image has no alt text and a control has no label; it
 * cannot establish that a keyboard journey works, that a screen reader reports
 * the right name, or that anything after a click behaves. So:
 *
 *   - a criterion with a measured failure is "Does Not Support", with the
 *     evidence that produced it;
 *   - a criterion whose automated checks passed is "Partially Supports" and
 *     says which part was checked, because a clean marker set is not a
 *     conformance claim;
 *   - a criterion nothing measured is "Not Evaluated", named as such rather
 *     than omitted, because an omitted row reads as a pass.
 *
 * The statement's status follows the same rule, and the two fields that cannot
 * come from a measurement at all — a feedback address and an enforcement route
 * — are reported as missing rather than invented.
 */

export type ConformanceLevel = "A" | "AA";

export type ConformanceVerdict =
  | "supports"
  | "partial"
  | "does-not-support"
  | "not-applicable"
  | "not-evaluated";

export interface Criterion {
  id: string;
  name: string;
  level: ConformanceLevel;
}

/**
 * WCAG 2.2, levels A and AA.
 *
 * 4.1.1 (Parsing) is absent on purpose: WCAG 2.2 removed it as obsolete, and a
 * report that still lists it invites a reader to ask why a requirement that no
 * longer exists was marked as failing.
 */
export const WCAG_22: Criterion[] = [
  { id: "1.1.1", name: "Non-text Content", level: "A" },
  { id: "1.2.1", name: "Audio-only and Video-only (Prerecorded)", level: "A" },
  { id: "1.2.2", name: "Captions (Prerecorded)", level: "A" },
  {
    id: "1.2.3",
    name: "Audio Description or Media Alternative (Prerecorded)",
    level: "A",
  },
  { id: "1.3.1", name: "Info and Relationships", level: "A" },
  { id: "1.3.2", name: "Meaningful Sequence", level: "A" },
  { id: "1.3.3", name: "Sensory Characteristics", level: "A" },
  { id: "1.4.1", name: "Use of Color", level: "A" },
  { id: "1.4.2", name: "Audio Control", level: "A" },
  { id: "2.1.1", name: "Keyboard", level: "A" },
  { id: "2.1.2", name: "No Keyboard Trap", level: "A" },
  { id: "2.1.4", name: "Character Key Shortcuts", level: "A" },
  { id: "2.2.1", name: "Timing Adjustable", level: "A" },
  { id: "2.2.2", name: "Pause, Stop, Hide", level: "A" },
  { id: "2.3.1", name: "Three Flashes or Below Threshold", level: "A" },
  { id: "2.4.1", name: "Bypass Blocks", level: "A" },
  { id: "2.4.2", name: "Page Titled", level: "A" },
  { id: "2.4.3", name: "Focus Order", level: "A" },
  { id: "2.4.4", name: "Link Purpose (In Context)", level: "A" },
  { id: "2.5.1", name: "Pointer Gestures", level: "A" },
  { id: "2.5.2", name: "Pointer Cancellation", level: "A" },
  { id: "2.5.3", name: "Label in Name", level: "A" },
  { id: "2.5.4", name: "Motion Actuation", level: "A" },
  { id: "3.1.1", name: "Language of Page", level: "A" },
  { id: "3.2.1", name: "On Focus", level: "A" },
  { id: "3.2.2", name: "On Input", level: "A" },
  { id: "3.2.6", name: "Consistent Help", level: "A" },
  { id: "3.3.1", name: "Error Identification", level: "A" },
  { id: "3.3.2", name: "Labels or Instructions", level: "A" },
  { id: "3.3.7", name: "Redundant Entry", level: "A" },
  { id: "4.1.2", name: "Name, Role, Value", level: "A" },
  { id: "1.2.4", name: "Captions (Live)", level: "AA" },
  { id: "1.2.5", name: "Audio Description (Prerecorded)", level: "AA" },
  { id: "1.3.4", name: "Orientation", level: "AA" },
  { id: "1.3.5", name: "Identify Input Purpose", level: "AA" },
  { id: "1.4.3", name: "Contrast (Minimum)", level: "AA" },
  { id: "1.4.4", name: "Resize Text", level: "AA" },
  { id: "1.4.5", name: "Images of Text", level: "AA" },
  { id: "1.4.10", name: "Reflow", level: "AA" },
  { id: "1.4.11", name: "Non-text Contrast", level: "AA" },
  { id: "1.4.12", name: "Text Spacing", level: "AA" },
  { id: "1.4.13", name: "Content on Hover or Focus", level: "AA" },
  { id: "2.4.5", name: "Multiple Ways", level: "AA" },
  { id: "2.4.6", name: "Headings and Labels", level: "AA" },
  { id: "2.4.7", name: "Focus Visible", level: "AA" },
  { id: "2.4.11", name: "Focus Not Obscured (Minimum)", level: "AA" },
  { id: "2.5.7", name: "Dragging Movements", level: "AA" },
  { id: "2.5.8", name: "Target Size (Minimum)", level: "AA" },
  { id: "3.1.2", name: "Language of Parts", level: "AA" },
  { id: "3.2.3", name: "Consistent Navigation", level: "AA" },
  { id: "3.2.4", name: "Consistent Identification", level: "AA" },
  { id: "3.3.3", name: "Error Suggestion", level: "AA" },
  {
    id: "3.3.4",
    name: "Error Prevention (Legal, Financial, Data)",
    level: "AA",
  },
  { id: "3.3.8", name: "Accessible Authentication (Minimum)", level: "AA" },
  { id: "4.1.3", name: "Status Messages", level: "AA" },
];

export interface Evidence {
  /** `pass` and `fail` are measurements; `unmeasured` explains an absence. */
  outcome: "pass" | "fail" | "unmeasured";
  remark: string;
}

export interface AcrRow extends Criterion {
  verdict: ConformanceVerdict;
  remarks: string[];
}

export interface AcrDocument {
  product: string;
  url: string;
  auditId: string;
  evaluatedAt: string;
  standard: string;
  rows: AcrRow[];
  counts: Record<ConformanceVerdict, number>;
  methods: string[];
  limitations: string[];
  /** Fields the operator has to supply before the documents can be published. */
  warnings: string[];
}

type Markers = A11yObservation["markers"];

/**
 * What the static markers can say about a criterion.
 *
 * Each check reports only its own scope: "three of forty images have no alt
 * text" is a measurement of 1.1.1, not a finding about the whole criterion, and
 * the wording keeps that difference visible in the remarks column.
 */
const MARKER_CHECKS: {
  criterion: string;
  read: (markers: Markers) => Evidence | null;
}[] = [
  {
    criterion: "1.1.1",
    read: (m) =>
      m.imagesTotal === 0
        ? {
            outcome: "unmeasured",
            remark:
              "The crawled pages carry no images, so the check had nothing to read.",
          }
        : m.imagesWithoutAlt > 0
          ? {
              outcome: "fail",
              remark: `${m.imagesWithoutAlt} of ${m.imagesTotal} images have no alternative text in the served markup.`,
            }
          : {
              outcome: "pass",
              remark: `All ${m.imagesTotal} images carry an alt attribute. Decorative-versus-informative was not judged.`,
            },
  },
  {
    criterion: "1.2.2",
    read: (m) =>
      m.videosWithoutCaptions > 0
        ? {
            outcome: "fail",
            remark: `${m.videosWithoutCaptions} video element(s) carry no caption track.`,
          }
        : null,
  },
  {
    criterion: "1.3.1",
    read: (m) => {
      const problems: string[] = [];
      if (m.headingsSkips > 0)
        problems.push(
          `${m.headingsSkips} heading-level skip(s) in the outline`,
        );
      if (m.tablesWithoutHeaderScope > 0)
        problems.push(
          `${m.tablesWithoutHeaderScope} table(s) without header scope`,
        );
      if (problems.length > 0)
        return {
          outcome: "fail",
          remark: `The markup breaks the structure it declares: ${problems.join(", ")}.`,
        };
      return {
        outcome: "pass",
        remark:
          "Heading order is sequential and data tables declare header scope.",
      };
    },
  },
  {
    criterion: "1.3.5",
    read: (m) =>
      m.formControls === 0
        ? null
        : {
            outcome: m.autocompleteAttributes > 0 ? "pass" : "fail",
            remark:
              m.autocompleteAttributes > 0
                ? `${m.autocompleteAttributes} of ${m.formControls} form controls declare an autocomplete purpose.`
                : `None of the ${m.formControls} form controls declares an autocomplete purpose.`,
          },
  },
  {
    criterion: "1.4.4",
    read: (m) =>
      m.zoomDisabled
        ? {
            outcome: "fail",
            remark:
              "The viewport meta tag disables zoom, so text cannot be enlarged without a screen magnifier.",
          }
        : {
            outcome: "pass",
            remark: "The viewport meta tag does not block zooming.",
          },
  },
  {
    criterion: "2.4.1",
    read: (m) => ({
      outcome: m.hasSkipLink ? "pass" : "fail",
      remark: m.hasSkipLink
        ? "A skip link to the main content is present."
        : "No skip link is present; keyboard users must tab through the navigation on every page.",
    }),
  },
  {
    criterion: "2.4.2",
    read: (m) => ({
      outcome: m.hasTitle ? "pass" : "fail",
      remark: m.hasTitle
        ? `The document is titled "${m.titleValue ?? ""}".`
        : "The document has no title element.",
    }),
  },
  {
    criterion: "2.4.3",
    read: (m) =>
      m.positiveTabindex > 0
        ? {
            outcome: "fail",
            remark: `${m.positiveTabindex} element(s) use a positive tabindex, which overrides document order.`,
          }
        : { outcome: "pass", remark: "No element uses a positive tabindex." },
  },
  {
    criterion: "2.4.4",
    read: (m) =>
      m.ambiguousLinkText > 0
        ? {
            outcome: "fail",
            remark: `${m.ambiguousLinkText} link(s) use text that does not describe their destination out of context.`,
          }
        : {
            outcome: "pass",
            remark:
              'No link was found with only ambiguous text such as "click here".',
          },
  },
  {
    criterion: "2.4.7",
    read: (m) =>
      m.focusOutlineRemoved
        ? {
            outcome: "fail",
            remark:
              "The stylesheet removes the focus outline without replacing it, so focus cannot be seen.",
          }
        : {
            outcome: "pass",
            remark: "The served CSS does not remove the focus indicator.",
          },
  },
  {
    criterion: "2.5.8",
    read: (m) =>
      m.targetSizeRisky > 0
        ? {
            outcome: "fail",
            remark: `${m.targetSizeRisky} interactive target(s) are small enough to fall under 24 by 24 CSS pixels without spacing.`,
          }
        : {
            outcome: "pass",
            remark:
              "No interactive target was measured under the 24 pixel minimum.",
          },
  },
  {
    criterion: "3.1.1",
    read: (m) => ({
      outcome: m.hasLang ? "pass" : "fail",
      remark: m.hasLang
        ? `The html element declares lang="${m.langValue ?? ""}".`
        : "The html element declares no language.",
    }),
  },
  {
    criterion: "3.3.1",
    read: (m) =>
      m.errorIdentification > 0
        ? {
            outcome: "pass",
            remark: "Error messages identify the field they refer to.",
          }
        : null,
  },
  {
    criterion: "3.3.2",
    read: (m) =>
      m.formControls === 0
        ? null
        : m.unlabelledControls > 0
          ? {
              outcome: "fail",
              remark: `${m.unlabelledControls} of ${m.formControls} form controls have no associated label.`,
            }
          : {
              outcome: "pass",
              remark: `All ${m.formControls} form controls have a label or an accessible name.`,
            },
  },
  {
    criterion: "4.1.2",
    read: (m) => {
      const problems: string[] = [];
      if (m.unlabelledControls > 0)
        problems.push(
          `${m.unlabelledControls} form control(s) without an accessible name`,
        );
      if (m.iframesTotal > 0 && m.iframeTitles < m.iframesTotal)
        problems.push(
          `${m.iframesTotal - m.iframeTitles} iframe(s) without a title`,
        );
      if (problems.length > 0)
        return {
          outcome: "fail",
          remark: `Elements expose no accessible name: ${problems.join(", ")}.`,
        };
      return {
        outcome: "pass",
        remark: "Form controls and iframes expose an accessible name.",
      };
    },
  },
];

/** Everything measured about one criterion, from the markers and from axe. */
function evidenceFor(criterion: Criterion, audit: AuditResult): Evidence[] {
  const markers = audit.accessibility.markers;
  const evidence: Evidence[] = [];
  for (const check of MARKER_CHECKS) {
    if (check.criterion !== criterion.id) continue;
    const reading = check.read(markers);
    if (reading) evidence.push(reading);
  }

  const axe = audit.accessibility.axe;
  if (axe?.ran) {
    const violations = axe.violations.filter(
      (violation) => violation.criterion === criterion.id,
    );
    for (const violation of violations) {
      evidence.push({
        outcome: "fail",
        remark: `axe-core rule ${violation.rule} (${violation.impact ?? "unrated"}) failed on ${violation.nodes} element(s)${violation.target ? `, first at ${violation.target}` : ""}.`,
      });
    }
    if (violations.length === 0 && evidence.length === 0) {
      // The difference between "axe tested it and found nothing" and "axe has
      // no rule for it" is the difference between a partial pass and an
      // untested criterion, and only the recorded rule list can tell them
      // apart. An older record without that list is reported as unmeasured
      // rather than assumed clean.
      if (!axe.evaluated) {
        evidence.push({
          outcome: "unmeasured",
          remark:
            "This audit was filed before the scan recorded which rules it applied, so whether axe-core tested this criterion cannot be recovered. Verify it manually.",
        });
      } else if (axe.evaluated.includes(criterion.id)) {
        evidence.push({
          outcome: "pass",
          remark:
            "axe-core applied its rules for this criterion to the landing page and reported no violation.",
        });
      } else {
        evidence.push({
          outcome: "unmeasured",
          remark:
            "axe-core has no automated rule for this criterion, so nothing was measured. It needs manual testing.",
        });
      }
    }
  } else if (evidence.length === 0) {
    evidence.push({
      outcome: "unmeasured",
      remark: `No rendered accessibility scan was available (${axe?.reason ?? "no browser"}).`,
    });
  }

  return evidence;
}

function verdictOf(evidence: Evidence[]): ConformanceVerdict {
  if (evidence.some((item) => item.outcome === "fail"))
    return "does-not-support";
  if (evidence.some((item) => item.outcome === "pass")) return "partial";
  return "not-evaluated";
}

/**
 * Who signs this document, resolved per audit.
 *
 * The record wins: it names the party that owns the audited service, which is
 * the party a reader is looking for. `A11Y_ORGANISATION` is what a single-site
 * operator fills in once for its own audits, and remains the fallback for a
 * record that names nobody — old records, and scheduled runs whose target has no
 * earlier record to inherit from.
 */
export function providerOf(audit: AuditResult): {
  name: string | null;
  contactEmail: string | null;
} {
  return {
    name: audit.provider?.name || config.accessibility.organisation || null,
    contactEmail:
      audit.provider?.contactEmail || config.accessibility.contactEmail || null,
  };
}

function statementWarnings(audit: AuditResult): string[] {
  const warnings: string[] = [];
  if (!providerOf(audit).name)
    warnings.push(
      "This audit names no provider and A11Y_ORGANISATION is empty. The statement names no provider, which makes it unpublishable as written.",
    );
  if (!providerOf(audit).contactEmail)
    warnings.push(
      "This audit carries no provider contact and A11Y_CONTACT_EMAIL is empty. The feedback section is left as a placeholder; a statement without a contact route does not meet the requirement it describes.",
    );
  if (!config.accessibility.enforcementBody)
    warnings.push(
      "A11Y_ENFORCEMENT_BODY is empty. The enforcement section names the national body the reader can complain to, and it is jurisdiction-specific.",
    );
  return warnings;
}

export function buildAcr(audit: AuditResult): AcrDocument {
  const rows: AcrRow[] = WCAG_22.map((criterion) => {
    const evidence = evidenceFor(criterion, audit);
    return {
      ...criterion,
      verdict: verdictOf(evidence),
      remarks: evidence.map((item) => item.remark),
    };
  });

  const counts: Record<ConformanceVerdict, number> = {
    supports: 0,
    partial: 0,
    "does-not-support": 0,
    "not-applicable": 0,
    "not-evaluated": 0,
  };
  for (const row of rows) counts[row.verdict] += 1;

  const axe = audit.accessibility.axe;
  const methods = [
    `Automated crawl of ${audit.crawl.pages.length} page(s) of ${audit.canonicalUrl}, reading served markup, response headers and rendered output.`,
    axe?.ran
      ? "axe-core 4.x executed against the rendered landing page in a real browser; only rules tagged for WCAG A/AA were counted as conformance results."
      : `No rendered accessibility scan was run (${axe?.reason ?? "no browser on the host"}), so every criterion below rests on static markup readings only.`,
    "Static marker checks for alt text, labels, landmarks, heading order, table headers, zoom, focus indicator, target size and autocomplete purpose.",
    "No assistive-technology testing, no user testing and no keyboard-only walkthrough were performed. Those are named as manual work rather than reported as passes.",
  ];

  return {
    product: audit.canonicalUrl,
    url: audit.canonicalUrl,
    auditId: audit.id,
    evaluatedAt: audit.finishedAt.slice(0, 10),
    standard:
      "WCAG 2.2 Levels A and AA, as reported in the VPAT 2.5 (WCAG edition) table format, and EN 301 549 clause 9 where the EAA applies.",
    rows,
    counts,
    methods,
    limitations: audit.limitations ?? [],
    warnings: statementWarnings(audit),
  };
}

/**
 * The provenance line, when the engine files a document about somebody else's
 * site.
 *
 * A statement signed by a customer and produced by this engine is a document
 * two parties are responsible for, and the reader is entitled to see both: the
 * conformance claim belongs to the provider, the measurement behind it to the
 * auditor. When they are the same organisation there is nothing to say.
 */
function filedOnBehalf(audit: AuditResult): string {
  const operator = config.accessibility.organisation;
  const provider = audit.provider?.name;
  if (!operator || !provider || operator === provider) return "";
  return `It was generated by ${operator} on behalf of ${provider}, from an audit of the site that ${operator} ran. `;
}

export interface StatementDocument {
  title: string;
  provider: string;
  service: string;
  date: string;
  reviewDue: string;
  /** The conformance claim this statement is willing to make, in one line. */
  status: string;
  complianceParagraphs: string[];
  methodParagraphs: string[];
  nonAccessible: {
    criterion: string;
    name: string;
    level: ConformanceLevel;
    remarks: string[];
  }[];
  feedback: string[];
  enforcement: string[];
  coverage: string;
  warnings: string[];
  acr: AcrDocument;
}

export function buildStatement(audit: AuditResult): StatementDocument {
  const acr = buildAcr(audit);
  const failing = acr.rows.filter((row) => row.verdict === "does-not-support");
  const evaluated = acr.rows.filter((row) => row.verdict !== "not-evaluated");
  const resolved = providerOf(audit);
  const organisation =
    resolved.name || `${audit.canonicalUrl} (provider not configured)`;
  const finished = audit.finishedAt.slice(0, 10);
  const reviewDue = new Date(Date.parse(audit.finishedAt) + 365 * 86_400_000)
    .toISOString()
    .slice(0, 10);

  const status =
    failing.length === 0
      ? "Partially compliant: no failure was measured in the checks that ran, and the checks that did not run are named below."
      : `Partially compliant: ${failing.length} success criterion(s) were measured as not supported.`;

  return {
    title: `Accessibility statement — ${organisation}`,
    provider: organisation,
    service: audit.canonicalUrl,
    date: finished,
    reviewDue,
    status,
    complianceParagraphs: [
      `${organisation} is committed to making its website usable by the widest possible audience, regardless of ability or technology.`,
      `This website is ${status.charAt(0).toLowerCase()}${status.slice(1)}`,
      failing.length === 0
        ? `${evaluated.length} of the ${acr.rows.length} WCAG 2.2 A/AA success criteria were evaluated and none of them was measured as failing. The remaining ${acr.rows.length - evaluated.length} were not evaluated by an automated audit and are listed as manual verification work, not as passes.`
        : `${failing.length} of the ${acr.rows.length} WCAG 2.2 A/AA success criteria were measured as not supported; a further ${acr.rows.length - evaluated.length} were not evaluated by an automated audit.`,
    ],
    methodParagraphs: acr.methods,
    nonAccessible: failing.map((row) => ({
      criterion: row.id,
      name: row.name,
      level: row.level,
      remarks: row.remarks,
    })),
    feedback: resolved.contactEmail
      ? [
          `If you meet a barrier on this website, write to ${resolved.contactEmail} and describe the page and the task.`,
          "Reports are answered within five working days, and a barrier that blocks a task is treated as urgent regardless of its criterion.",
        ]
      : [
          "TO BE COMPLETED: no feedback address is configured for this statement. Add A11Y_CONTACT_EMAIL to the operator's environment and regenerate the document.",
        ],
    enforcement: config.accessibility.enforcementBody
      ? [config.accessibility.enforcementBody]
      : [
          "TO BE COMPLETED: name the national body a reader can complain to. This is jurisdiction-specific, so it is not generated.",
        ],
    coverage: `${filedOnBehalf(audit)}This statement was prepared from audit ${audit.id} on ${finished}, using the engine's own measurement of the site. A new audit supersedes it; the document names its own date so a reader can see when it was last true.`,
    warnings: acr.warnings,
    acr,
  };
}

const VERDICT_LABEL: Record<ConformanceVerdict, string> = {
  supports: "Supports",
  partial: "Partially Supports",
  "does-not-support": "Does Not Support",
  "not-applicable": "Not Applicable",
  "not-evaluated": "Not Evaluated",
};

export function acrMarkdown(audit: AuditResult): string {
  const acr = buildAcr(audit);
  const lines: string[] = [];
  lines.push(`# Accessibility Conformance Report`);
  lines.push("");
  lines.push(`**Name of product** ${acr.product}`);
  lines.push("");
  lines.push(`**Report date** ${acr.evaluatedAt}  `);
  lines.push(`**Audit** ${acr.auditId}  `);
  lines.push(`**Standard** ${acr.standard}`);
  lines.push("");
  lines.push("## Evaluation methods used");
  lines.push("");
  for (const method of acr.methods) lines.push(`- ${method}`);
  lines.push("");
  lines.push("## Table 1 and 2 — Success criteria, Levels A and AA");
  lines.push("");
  lines.push("| Criterion | Level | Conformance | Remarks and explanations |");
  lines.push("| --- | --- | --- | --- |");
  for (const row of acr.rows) {
    lines.push(
      `| ${row.id} ${row.name} | ${row.level} | ${VERDICT_LABEL[row.verdict]} | ${row.remarks.join(" ").replace(/\|/g, "\\|")} |`,
    );
  }
  lines.push("");
  lines.push(
    `**Totals** ${acr.counts["does-not-support"]} does not support, ${acr.counts.partial} partially supports, ${acr.counts["not-evaluated"]} not evaluated.`,
  );
  lines.push("");
  lines.push("## Table 3 — Success criteria, Level AAA");
  lines.push("");
  lines.push("Not evaluated. Level AAA is not claimed for this service.");
  lines.push("");
  if (acr.warnings.length > 0) {
    lines.push("## Before this report is published");
    lines.push("");
    for (const warning of acr.warnings) lines.push(`- ${warning}`);
    lines.push("");
  }
  return `${lines.join("\n")}\n`;
}

export function statementMarkdown(audit: AuditResult): string {
  const doc = buildStatement(audit);
  const lines: string[] = [];
  lines.push(`# ${doc.title}`);
  lines.push("");
  lines.push(`**Provider** ${doc.provider}  `);
  lines.push(`**Service** ${doc.service}  `);
  lines.push(`**Statement date** ${doc.date}  `);
  lines.push(`**Next review** ${doc.reviewDue}`);
  lines.push("");
  lines.push("## Compliance status");
  lines.push("");
  for (const paragraph of doc.complianceParagraphs) {
    lines.push(paragraph);
    lines.push("");
  }
  lines.push("## Non-accessible content");
  lines.push("");
  if (doc.nonAccessible.length === 0) {
    lines.push(
      "No conformance failure was measured in the checks that ran. The criteria that were not evaluated are listed in the accompanying Accessibility Conformance Report and remain manual verification work.",
    );
  } else {
    lines.push(
      "The content below is known not to meet the standard. It is listed rather than excused, and it is the list the remediation plan works from.",
    );
    lines.push("");
    for (const item of doc.nonAccessible) {
      lines.push(
        `- **${item.criterion} ${item.name}** (Level ${item.level}) — ${item.remarks.join(" ")}`,
      );
    }
  }
  lines.push("");
  lines.push("## How this statement was prepared");
  lines.push("");
  for (const paragraph of doc.methodParagraphs) lines.push(`- ${paragraph}`);
  lines.push("");
  lines.push(doc.coverage);
  lines.push("");
  lines.push("## Feedback and contact");
  lines.push("");
  for (const paragraph of doc.feedback) {
    lines.push(paragraph);
    lines.push("");
  }
  lines.push("## Enforcement procedure");
  lines.push("");
  for (const paragraph of doc.enforcement) lines.push(paragraph);
  lines.push("");
  if (doc.warnings.length > 0) {
    lines.push("## Before this statement is published");
    lines.push("");
    for (const warning of doc.warnings) lines.push(`- ${warning}`);
    lines.push("");
  }
  return `${lines.join("\n")}\n`;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * A printable HTML document.
 *
 * HTML rather than a PDF generated on the server, because the operator already
 * has a browser and both documents are meant to be published on the web as well
 * as printed: one file serves the page and the print-to-PDF of it. The stylesheet
 * is inline and minimal — no fonts, no scripts — so the file opens anywhere,
 * including inside a procurement portal that strips external requests.
 */
function htmlDocument(title: string, body: string): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<style>
  :root { color-scheme: light; }
  body { margin: 0 auto; max-width: 60rem; padding: 2.5rem 1.5rem 4rem; font: 15px/1.6 -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; color: #16181d; }
  h1 { font-size: 1.6rem; letter-spacing: -0.02em; margin: 0 0 1.5rem; }
  h2 { font-size: 1.1rem; margin: 2.2rem 0 0.6rem; border-bottom: 1px solid #dfe3ea; padding-bottom: 0.35rem; }
  dl { display: grid; grid-template-columns: max-content 1fr; gap: 0.35rem 1.5rem; margin: 0 0 1.5rem; }
  dt { color: #5a6270; font-size: 0.85rem; text-transform: uppercase; letter-spacing: 0.04em; }
  dd { margin: 0; }
  table { width: 100%; border-collapse: collapse; margin: 1rem 0; font-size: 0.86rem; }
  th, td { text-align: left; vertical-align: top; padding: 0.45rem 0.6rem; border-bottom: 1px solid #e6e9ef; }
  th { background: #f6f7f9; font-size: 0.75rem; text-transform: uppercase; letter-spacing: 0.04em; color: #4a515d; }
  ul { padding-left: 1.2rem; }
  li { margin: 0.3rem 0; }
  .verdict-fail { color: #a3160f; font-weight: 600; }
  .verdict-partial { color: #8a5a00; }
  .verdict-none { color: #5a6270; }
  .warn { background: #fff8e6; border: 1px solid #f0d59a; border-radius: 6px; padding: 0.9rem 1.1rem; margin: 1.5rem 0; }
  .warn h2 { border: 0; margin: 0 0 0.5rem; font-size: 0.95rem; }
  footer { margin-top: 3rem; color: #5a6270; font-size: 0.8rem; }
  @media print { body { padding: 0; max-width: none; } h2 { break-after: avoid; } tr { break-inside: avoid; } @page { margin: 18mm; } }
</style>
</head>
<body>
${body}
<footer>Generated by Codeforwhat Sovereign Auditor from audit records; a measurement, not a legal opinion.</footer>
</body>
</html>
`;
}

function verdictClass(verdict: ConformanceVerdict): string {
  if (verdict === "does-not-support") return "verdict-fail";
  if (verdict === "partial") return "verdict-partial";
  return "verdict-none";
}

export function acrHtml(audit: AuditResult): string {
  const acr = buildAcr(audit);
  const rows = acr.rows
    .map(
      (row) => `<tr>
  <td>${escapeHtml(row.id)} ${escapeHtml(row.name)}</td>
  <td>${row.level}</td>
  <td class="${verdictClass(row.verdict)}">${VERDICT_LABEL[row.verdict]}</td>
  <td>${row.remarks.map((remark) => escapeHtml(remark)).join(" ")}</td>
</tr>`,
    )
    .join("\n");

  const warnings =
    acr.warnings.length === 0
      ? ""
      : `<section class="warn"><h2>Before this report is published</h2><ul>${acr.warnings
          .map((warning) => `<li>${escapeHtml(warning)}</li>`)
          .join("")}</ul></section>`;

  return htmlDocument(
    `Accessibility Conformance Report — ${acr.product}`,
    `<h1>Accessibility Conformance Report</h1>
<dl>
  <dt>Product</dt><dd>${escapeHtml(acr.product)}</dd>
  <dt>Report date</dt><dd>${escapeHtml(acr.evaluatedAt)}</dd>
  <dt>Audit</dt><dd>${escapeHtml(acr.auditId)}</dd>
  <dt>Standard</dt><dd>${escapeHtml(acr.standard)}</dd>
</dl>
<h2>Evaluation methods used</h2>
<ul>${acr.methods.map((method) => `<li>${escapeHtml(method)}</li>`).join("")}</ul>
<h2>Success criteria — Levels A and AA</h2>
<table>
<thead><tr><th>Criterion</th><th>Level</th><th>Conformance</th><th>Remarks and explanations</th></tr></thead>
<tbody>
${rows}
</tbody>
</table>
<p><strong>Totals</strong> ${acr.counts["does-not-support"]} does not support, ${acr.counts.partial} partially supports, ${acr.counts["not-evaluated"]} not evaluated.</p>
<h2>Level AAA</h2>
<p>Not evaluated. Level AAA is not claimed for this service.</p>
${warnings}`,
  );
}

/**
 * The feedback section, with the address as a real link and out of reach of
 * the proxy's email rewriting.
 *
 * Cloudflare's email obfuscation is on by default for proxied HTML: it rewrites
 * a plain address into a `cdn-cgi/l/email-protection` link. On a document that
 * leaves the host — a file the operator saves and sends to a customer — that
 * link is a dead end, and the one contact route an accessibility statement must
 * offer arrives as "[email protected]". This was observed on the live tunnel,
 * not imagined: the bytes the engine sent were correct and the bytes the
 * browser saved were not.
 *
 * `email_off` is Cloudflare's documented opt-out and is an HTML comment to
 * everything else, so the address survives the trip and the `mailto:` scheme
 * does the linking itself.
 */
function feedbackHtml(paragraphs: string[], email: string): string {
  return paragraphs
    .map((paragraph) => {
      const at = email ? paragraph.indexOf(email) : -1;
      if (at < 0)
        return `<p><!--email_off-->${escapeHtml(paragraph)}<!--/email_off--></p>`;
      const before = paragraph.slice(0, at);
      const after = paragraph.slice(at + email.length);
      return `<p><!--email_off-->${escapeHtml(before)}<a href="mailto:${escapeHtml(
        email,
      )}">${escapeHtml(email)}</a>${escapeHtml(after)}<!--/email_off--></p>`;
    })
    .join("");
}

export function statementHtml(audit: AuditResult): string {
  const doc = buildStatement(audit);
  const nonAccessible =
    doc.nonAccessible.length === 0
      ? `<p>No conformance failure was measured in the checks that ran. The criteria that were not evaluated are listed in the accompanying Accessibility Conformance Report and remain manual verification work.</p>`
      : `<p>The content below is known not to meet the standard. It is listed rather than excused, and it is the list the remediation plan works from.</p>
<ul>${doc.nonAccessible
          .map(
            (item) =>
              `<li><strong>${escapeHtml(item.criterion)} ${escapeHtml(item.name)}</strong> (Level ${item.level}) — ${item.remarks.map((remark) => escapeHtml(remark)).join(" ")}</li>`,
          )
          .join("")}</ul>`;

  const warnings =
    doc.warnings.length === 0
      ? ""
      : `<section class="warn"><h2>Before this statement is published</h2><ul>${doc.warnings
          .map((warning) => `<li>${escapeHtml(warning)}</li>`)
          .join("")}</ul></section>`;

  return htmlDocument(
    doc.title,
    `<h1>${escapeHtml(doc.title)}</h1>
<dl>
  <dt>Provider</dt><dd>${escapeHtml(doc.provider)}</dd>
  <dt>Service</dt><dd>${escapeHtml(doc.service)}</dd>
  <dt>Statement date</dt><dd>${escapeHtml(doc.date)}</dd>
  <dt>Next review</dt><dd>${escapeHtml(doc.reviewDue)}</dd>
</dl>
<h2>Compliance status</h2>
${doc.complianceParagraphs.map((paragraph) => `<p>${escapeHtml(paragraph)}</p>`).join("")}
<h2>Non-accessible content</h2>
${nonAccessible}
<h2>How this statement was prepared</h2>
<ul>${doc.methodParagraphs.map((paragraph) => `<li>${escapeHtml(paragraph)}</li>`).join("")}</ul>
<p>${escapeHtml(doc.coverage)}</p>
<h2>Feedback and contact</h2>
${feedbackHtml(doc.feedback, providerOf(audit).contactEmail ?? "")}
<h2>Enforcement procedure</h2>
${doc.enforcement.map((paragraph) => `<p>${escapeHtml(paragraph)}</p>`).join("")}
${warnings}`,
  );
}

/** The documents a caller can ask for, and how each one is titled on disk. */
export const ACCESSIBILITY_DOCS = {
  vpat: {
    filename: "accessibility-conformance-report",
    title: "Accessibility Conformance Report",
    markdown: acrMarkdown,
    html: acrHtml,
  },
  statement: {
    filename: "accessibility-statement",
    title: "Accessibility statement",
    markdown: statementMarkdown,
    html: statementHtml,
  },
} as const;

export type AccessibilityDocId = keyof typeof ACCESSIBILITY_DOCS;
