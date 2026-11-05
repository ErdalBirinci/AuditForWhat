import type { FrameworkId, Severity, Verdict } from "./types";

export type Locale = "en" | "tr" | "de" | "fr";

export const LOCALES: { id: Locale; label: string; native: string }[] = [
  { id: "en", label: "English", native: "English" },
  { id: "tr", label: "Turkish", native: "Türkçe" },
  { id: "de", label: "German", native: "Deutsch" },
  { id: "fr", label: "French", native: "Français" },
];

type Dict = Record<string, string>;

const en: Dict = {
  "app.name": "Sovereign Auditor",
  "app.tagline":
    "Regulatory compliance and web telemetry for teams that have to prove it.",
  "app.description":
    "Crawls a public target, resolves where it is actually hosted, and assesses it against the instruments that bind it - GDPR, ePrivacy, EAA, DSA, EU AI Act, NIS 2, DDG § 5, CCPA, UK GDPR, LGPD, the APAC baseline, the Cyber Resilience Act, PIPEDA, POPIA, PIPL, COPPA and more.",

  "field.target": "Target",
  "field.target.hint": "A host such as example.eu, or a full https:// address.",
  "field.region": "Jurisdiction to assess against",
  "field.region.hint":
    "Pick where your business is established. The report then applies only the instruments that bind you, instead of every framework the engine knows.",
  "sector.review.title": "Sector review",
  "sector.review.intro":
    'What the crawl could see of the duties {sector} adds to the general ones. "Not found" means the pages read did not carry it, not that the site never does.',
  "sector.review.found": "found",
  "sector.review.missing": "not found",
  "sector.review.review": "needs a person",
  "field.sector": "What sector is the business in?",
  "field.sector.auto": "Not stated — general duties only",
  "field.sector.hint":
    "The sector decides which annexes the report carries. Optional here: an audit without it still runs, and the report says the sector was not stated.",
  "field.region.auto": "Automatic — from where the site is hosted",
  "field.operator": "Auditor",
  "field.operator.hint": "Recorded on the evidence seal. Optional.",
  "field.provider": "Provider",
  "field.provider.hint":
    "The organisation the accessibility documents are filed by. Empty files them under the engine's own name.",
  "field.providerContact": "Provider contact",
  "field.providerContact.hint":
    "Where a reader reports a barrier on the provider's site. Empty uses the auditor's address.",
  "field.placeholder": "https://example.eu",
  "action.audit": "Run audit",
  "action.running": "Auditing",
  "action.newAudit": "New audit",
  "action.cancel": "Stop",
  "action.exportPdf": "Export dossier (PDF)",
  "order.language.title": "Ordered in {language}",
  "order.language.body":
    "This dossier was bought in {language}, so the PDF export and the delivery below are printed in it. The console stays in your own language.",
  "order.language.bodyOwn":
    "This dossier was bought in {language}; this copy is printed in the console's language instead.",
  "order.language.override": "Use this console's language",
  "order.language.restore": "Print in the ordered language again",
  "action.exporting": "Preparing PDF...",
  "action.exportFailed": "The PDF could not be exported:",
  "action.exportJson": "Export JSON",
  "action.exportCsv": "Export CSV",
  "action.verify": "Verify evidence chain",
  "action.regenerate": "Regenerate",
  "action.copy": "Copy",
  "action.copied": "Copied",
  "action.generating": "Generating",

  "delivery.email": "Customer email",
  "delivery.hint": "The dossier is attached to the mail as a PDF.",
  "delivery.send": "Send dossier",
  "delivery.sending": "Sending...",
  "delivery.sent": "Sent to",
  "delivery.failed": "The dossier was not sent:",

  "hud.title": "Diagnostic head-up display",
  "hud.requestLog": "Request timeline",
  "hud.engine": "Engine",
  "hud.noRequests": "No requests issued yet.",
  "hud.pages": "pages",
  "hud.blocks": "requests",
  "hud.elapsed": "elapsed",

  "masthead.auditId": "Audit ID",
  "masthead.finished": "Completed",
  "masthead.duration": "Duration",
  "masthead.issuedBy": "Issued by",

  "pdf.letterhead": "Sovereign Auditor - regulatory compliance dossier",
  "pdf.benchmark": "Median of the last {count} dossiers: {median}/100",
  "pdf.preparedBy": "Prepared by {provider}",
  "pdf.footer.brand": "{brand} - {id} - page {page} of {pages}",
  "pdf.findings": "findings",
  "pdf.blocking": "Blocking findings",
  "pdf.noBlocking":
    "No failing control was detected within the binding frameworks on the evidence collected.",
  "pdf.applicability": "Applicability",
  "pdf.regulator": "Regulator",
  "pdf.maxExposure": "Maximum exposure",
  "pdf.manualReview": "Manual review",
  "pdf.controls": "control(s)",
  "pdf.notFound": "not found",
  "pdf.detected": "detected",
  "pdf.noPreconsent": "none detected",
  "pdf.signature": "Signature",
  "pdf.unknown": "unknown",
  "pdf.custom": "custom",
  "pdf.requests": "requests",
  "pdf.conducted": "Conducted",
  "pdf.declaredRegion": "Declared jurisdiction",
  "pdf.hosting": "Hosting",
  "pdf.engine": "Assessment engine",
  "pdf.engineValue": "Local heuristic rule engine",
  "pdf.bindingInstruments": "Binding instruments",
  "pdf.transportBrowser": "browser",
  "pdf.transportHttp": "fetch",
  "pdf.disallows": "disallow rule(s)",
  "pdf.trackersIntro":
    "{n} distinct third-party resource(s) were referenced by the crawled pages. {m} vendor(s) are established outside the Union and require a Chapter V transfer tool.",
  "pdf.footer": "Codeforwhat Sovereign Auditor - {id} - page {page} of {pages}",

  /* The dossier's own vocabulary. These strings are longer than the screen's
     because paper has no tooltip, no hover and no expand: a section has to
     explain itself where it stands, in one sentence, or the reader guesses. */
  "dossier.contents": "Contents",
  "dossier.contentsNote":
    "Page numbers refer to this file; every section is also a bookmark in the PDF outline.",
  "dossier.readingKey": "Reading key",
  "dossier.keyPass": "control met",
  "dossier.keyWarn": "partly met",
  "dossier.keyFail": "not met",
  "dossier.keyManual": "requires a human reviewer",
  "dossier.summary": "Executive summary",
  "dossier.summaryLead":
    "{host} scores {score} out of 100 ({verdict}). {open} of {total} controls are open, {blocking} of them blocking, across {binding} binding instruments.",
  "dossier.priorities": "What to fix first",
  "dossier.topFindings": "Worst findings first",
  "dossier.scope": "Scope and coverage",
  "dossier.page": "page",
  "dossier.openControls": "open controls",
  "dossier.coverage": "{pct}% of the pages found were read",
  "dossier.pagesRequested": "Pages requested",
  "dossier.pagesRead": "Pages read",
  "dossier.pagesDiscovered": "Candidate pages found",
  "dossier.pagesSkipped":
    "{n} page(s) were left unread: the crawl stops at the operator's page budget, not at the end of the site.",
  "dossier.pagesTable": "Pages read, in crawl order",
  "dossier.colPage": "Page",
  "dossier.colStatus": "Status",
  "dossier.colTransport": "Read via",
  "dossier.colSize": "Size",
  "dossier.colTime": "Time",
  "dossier.colDepth": "Depth",
  "pdf.captureCites": "Controls this capture is evidence for",
  "pdf.captureScope":
    "No open control names this page in its evidence; the capture stands as proof that the page rendered as shown.",
  "pdf.captureConsent":
    "Captured by the consent probe on a first, untouched visit, before any interaction - the state the pre-consent controls were measured on.",
  "pdf.captureReject":
    "Captured by the consent probe after the decline control was pressed and the page reloaded: what a visitor who refused is left with on the next visit.",
  "pdf.captureRejectControl": 'Decline control pressed: "{label}".',
  "pdf.captureRejectApplied":
    "The interface was on screen before the refusal and is gone after it: the decline was applied, not merely recorded.",
  "pdf.captureRejectStillThere":
    "A consent control was still on screen after the refusal: the decline was recorded and not applied.",
  "pdf.captureRejectUnseen":
    "No consent control was painted inside the captured viewport in either state, so this picture shows the page rather than the banner's removal; the measurement is the request record.",
  "pdf.captureIdentical":
    "Identical to the capture above: the page rendered the same way on the visit that followed.",
  "pdf.captureA11y":
    "Captured by the accessibility scan: the rendered document the automated WCAG checks were run against.",
  "pdf.captureTransport":
    "Captured by the crawl's browser transport, on the page as the site served it.",
  "pdf.captureMissing":
    "{n} of {m} capture(s) taken by this audit are not printed here: they could not be read back from the host that holds them, or were not a readable image.",
  "pdf.captureNoneBrowser":
    "No page was captured: this run had no browser on the host, so every page was read as the HTML the server sent and nothing was rendered.",
  "pdf.captureNoneHeld":
    "This audit holds no capture. One is written only for pages read through a browser, and only while the operator's store is kept, so the empty space here is a fact about the store rather than about the pages.",
  "dossier.cookies": "Cookie inventory",
  "dossier.cookiesLead":
    "{n} cookies were observed being issued, {third} of them by third parties. Names, lifetime and flags are as the server and the markup declared them.",
  "dossier.noCookies":
    "No cookie was observed being issued on the pages read. That is a statement about this crawl, not a certification for the whole site.",
  "dossier.colName": "Name",
  "dossier.colParty": "Party",
  "dossier.colPurpose": "Purpose hint",
  "dossier.colLifetime": "Lifetime",
  "dossier.colFlags": "Flags",
  "dossier.firstParty": "first-party",
  "dossier.thirdParty": "third-party",
  "dossier.session": "session",
  "dossier.days": "{n} d",
  "dossier.darkPatterns": "Dark patterns",
  "dossier.darkPatternsLead":
    "Nine recognised pressure patterns, scored {score} out of 100 where 100 is the most manipulative. Only what the crawler could see in the markup is counted; copy that needs translation judgement is not.",
  "dossier.impressum": "Imprint, § 5 DDG",
  "dossier.impressumLead":
    "Provider identification required of services offered in Germany, checked against the page the site itself links to.",
  "dossier.impressumUrl": "Imprint page",
  "dossier.impressum.company": "Company name",
  "dossier.impressum.address": "Postal address",
  "dossier.impressum.phone": "Telephone",
  "dossier.impressum.email": "Email",
  "dossier.impressum.register": "Commercial register",
  "dossier.impressum.vat": "VAT identifier",
  "dossier.impressum.representation": "Authorised representative",
  "dossier.timingLead":
    "Measured from the phase timestamps of the run itself, not estimated.",
  "dossier.verify": "Verify this dossier",
  "dossier.verifyLead":
    "The seal can be checked without trusting this document: open the address or scan the code. The endpoint recomputes the chain and compares the root hash.",
  "dossier.verifyLink": "Verification address",
  "dossier.qrCaption": "Scan to verify",
  "dossier.method": "Method and reproducibility",
  "dossier.methodLead":
    "What a reader needs in order to reproduce these numbers, or to contest them.",
  "dossier.methodVersion": "Dossier version",
  "dossier.methodEngine": "Assessment engine",
  "dossier.methodPages": "Pages read / requested",
  "dossier.methodDepth": "Crawl depth reached",
  "dossier.methodTransport": "Transports used",
  "dossier.methodLedger": "Ledger entries",
  "dossier.methodRules": "Rule set (version · controls)",
  "dossier.methodRoot": "Evidence root",
  "dossier.notMeasured": "Not measured",
  "dossier.notMeasuredLead":
    "Stated plainly: a report that claims more coverage than it has is worse than a short one.",
  "dossier.manualOnly":
    "{n} controls could not be decided by machine and are left open for a human reviewer.",
  "dossier.formsNotSubmitted":
    "No form was submitted and no input was typed: what happens after a submission is outside this audit.",
  "dossier.authenticated":
    "Authenticated areas were not entered; only the public surface is described.",
  "dossier.staticRead":
    "{n} page(s) were read without executing JavaScript, so script-injected telemetry on those pages is not visible here.",
  "dossier.truncated": "Showing {n} of {m}.",
  "dossier.pattern.confirmshaming": "Confirmshaming",
  "dossier.pattern.forcedAction": "Forced action",
  "dossier.pattern.visualInterference": "Visual interference",
  "dossier.pattern.disguisedAds": "Disguised ads",
  "dossier.pattern.preselection": "Preselection",
  "dossier.pattern.roachMotel": "Hard to cancel",
  "dossier.pattern.urgentLanguage": "False urgency",
  "dossier.pattern.misleadingHierarchy": "Misleading hierarchy",
  "dossier.pattern.hiddenInformation": "Hidden information",

  "phase.resolve": "DNS resolution and jurisdiction",
  "phase.robots": "Crawler policy",
  "phase.headers": "HTTP response headers",
  "phase.crawl": "DOM crawling",
  "phase.scripts": "Script and tracker tracing",
  "phase.consent": "Consent and form validation",
  "phase.accessibility": "WCAG 2.1 AA markers",
  "phase.inspection": "Deep inspection",
  "phase.regulatory": "Regulatory mapping",
  "phase.intelligence": "Intelligence layer",
  "phase.seal": "Cryptographic sealing",
  "phase.pending": "Queued",
  "phase.running": "Running",
  "phase.done": "Complete",
  "phase.skipped": "Skipped",
  "phase.failed": "Failed",

  "score.overall": "Overall",
  "score.binding": "binding instruments",
  "score.manual": "controls need manual verification",
  "score.blocking": "blocking findings",
  "score.outOf": "out of 100",
  "overview.title": "At a glance",
  "overview.description":
    "The measurements behind the score, before the prose about them.",
  "overview.byVerdict": "Findings by verdict",
  "overview.bySeverity": "Unresolved by severity",
  "overview.coverage": "Pages read",
  "outcome.ok": "Read",
  "overview.viaBrowser": "Read in a browser",
  "overview.notRead": "Not read",

  "verdict.pass": "Conforming",
  "verdict.warn": "Attention required",
  "verdict.fail": "Non-conforming",
  "verdict.unknown": "Not determinable",
  "verdict.na": "Out of scope",

  "severity.critical": "Critical",
  "severity.high": "High",
  "severity.medium": "Medium",
  "severity.low": "Low",
  "severity.info": "Informational",

  "section.territoriality": "Sovereign territoriality",
  "section.crawl": "Crawl",
  "section.timing": "Where the time went",
  "crawl.note":
    "Pages the crawler reached, laid out by depth. Parentage is inferred from URL structure — the crawler records depth, not link edges.",
  "crawl.requested": "Pages requested",
  "crawl.fetched": "Pages read",
  "crawl.robots": "robots.txt",
  "crawl.robotsRespected": "Present and respected",
  "crawl.robotsIgnored": "Present, but the crawl continued past its rules",
  "crawl.robotsAbsent": "Not served",
  "crawl.waf": "Edge protection",
  "crawl.blocked": "Crawl blocked",
  "timing.note":
    "How long the audit took, and what it was doing for most of that time.",
  "timing.phases": "Audit phases",
  "timing.waterfall": "Request waterfall",
  "compare.title": "Against the previous audit",
  "compare.baseline": "Baseline",
  "compare.score": "Score",
  "compare.history": "Score history",
  "compare.resolved": "Resolved",
  "compare.introduced": "Newly outstanding",
  "compare.changed": "Changed",
  "compare.persisting": "Still outstanding",
  "compare.noChange": "No control changed between the two audits.",
  "compare.ruleDrift":
    "These two reports were decided by different rule tables, so part of the movement below belongs to the engine rather than to the site. Rule set",
  "compare.controlsChanged": "control(s) changed",
  "drift.title": "What the site changed",
  "drift.description":
    "Read from the observations rather than from the control scores: a tracker that appeared, a header that was dropped, a banner whose decline control was relabelled.",
  "drift.none": "No observation changed between these two audits.",
  "drift.more": "{n} further change(s) not listed",
  "drift.area.score": "Score",
  "drift.area.tracker": "Tracker",
  "drift.area.cookie": "Cookie",
  "drift.area.header": "Header",
  "drift.area.consent": "Consent",
  "drift.area.accessibility": "Accessibility",
  "drift.added": "added",
  "drift.removed": "removed",
  "drift.changed": "changed",
  "a11yDocs.title": "Accessibility documents",
  "a11yDocs.filedBy": "Filed by {name}.",
  "a11yDocs.filedByDefault":
    "Filed by the engine's own organisation — this record names no provider.",
  "action.deleteRecord": "Delete this record",
  "delete.confirm":
    "Delete this audit? The record, its captures and its seal are removed from the engine and cannot be restored.",
  "delete.action": "Delete permanently",
  "delete.cancel": "Keep it",
  "delete.working": "Deleting…",
  "deleted.title": "Deleted records",
  "deleted.description":
    "What this engine has removed, newest first. The record, its captures and its seal are gone; this list is the only account of what went.",
  "deleted.empty": "Nothing has been deleted on this engine.",
  "deleted.unavailable":
    "The deletion trail could not be read. That is not the same as an empty trail.",
  "deleted.target": "Target",
  "deleted.score": "Score",
  "deleted.taken": "Audited",
  "deleted.when": "Deleted",
  "store.title": "Store",
  "store.description":
    "Emptying the store removes every audit, its captures and its seal. The deletion trail keeps one line per record; the audits themselves cannot be restored.",
  "store.backup": "Download a backup ({n} records)",
  "store.backupWorking": "Preparing the file…",
  "store.backupSaved": "Saved {file}.",
  "store.clear": "Clear the store ({n} records)",
  "store.confirm":
    "Delete all {n} records? Every audit, its captures and its seal are removed from the engine and cannot be restored.",
  "store.action": "Delete all {n} records",
  "store.cancel": "Keep them",
  "store.working": "Clearing…",
  "store.cleared": "{n} records removed. The trail below lists each of them.",
  "store.empty": "The store is empty; there is nothing to clear.",
  "store.restore": "Restore a backup",
  "store.restoreWorking": "Restoring…",
  "store.restoreHint":
    "Each record is verified against its own seal before it is stored; anything that does not verify is skipped.",
  "store.restored": "Restored {imported} · skipped {skipped}",
  "store.restoreUncheckable":
    "{n} records were sealed under a key this engine does not hold. Their chains verified, but their signatures cannot be checked here.",
  /* Agreed with the count, like `captures.unseen`: `<key>` is the plural and
     `<key>.one` the singular. "1 images restored" is the sentence a template
     leaves behind, and this line is the only account of what came back. */
  "store.restoreCaptures": "{n} images restored",
  "store.restoreCaptures.one": "{n} image restored",
  "store.restoreCapturesRefused": "{n} images were not restored:",
  "store.restoreCapturesRefused.one": "{n} image was not restored:",
  "a11yDocs.description":
    "Generated from this audit's own measurements rather than written by hand: a VPAT-style conformance report and a publishable accessibility statement.",
  "a11yDocs.vpat": "Accessibility Conformance Report (VPAT)",
  "a11yDocs.vpatHint":
    "Every WCAG 2.2 A/AA criterion with the verdict this audit measured, the evidence behind it, and an explicit Not Evaluated where nothing was measured. Prints to PDF from the browser.",
  "a11yDocs.statement": "Accessibility statement",
  "a11yDocs.statementHint":
    "The publishable statement: compliance status, non-accessible content, how it was prepared, feedback and enforcement. Names every field the operator still has to fill.",
  "a11yDocs.working": "Preparing…",
  "a11yDocs.error": "The document could not be generated.",
  "theme.label": "Appearance",
  "theme.system": "System",
  "theme.light": "Light",
  "theme.dark": "Dark",
  "rail.contents": "On this page",
  "action.exportSaved": "The file was generated.",
  "action.savedTo": "Saved to",
  "action.downloadFallback": "If the download did not start, take it here.",
  "score.byInstrument": "Score by instrument",
  "matrix.caption": "Non-conforming findings by instrument and severity",
  "matrix.instrument": "Instrument",
  "matrix.page": "Page",
  "matrix.score": "Score",
  "matrix.failures": "Failed checks",
  "matrix.total": "Total",
  "matrix.legend": "Darker cells hold more findings. A dot means none.",
  "section.captures": "Rendered captures",
  "captures.note":
    "What the browser actually painted, taken during the crawl. Only pages read through a real browser produce one.",
  "captures.alt": "Rendered page capture",
  "captures.provenance": "Taken {when} · {size} CSS px · sha256 {hash}",
  "captures.undated": "time not recorded",
  "captures.unmeasured": "viewport not measured",
  "captures.redacted":
    "Personal data blurred before the shot ({count} mark(s))",
  /* A sentence that counts something has two forms, not one with brackets:
     `<key>` is the plural and `<key>.one` the singular, because English,
     German and French inflect and Turkish does not. Written out here rather
     than assembled at the call site, so the agreement lives with the language
     it belongs to and a translator sees both sentences side by side. */
  "captures.unseen":
    "Not blurred: the text of {count} frames could not be read",
  "captures.unseen.one":
    "Not blurred: the text of {count} frame could not be read",
  "section.infrastructure": "Hosting infrastructure",
  "section.frameworks": "Instruments assessed",
  "section.findings": "Findings",
  "section.trackers": "Third-party telemetry",
  "section.notice": "Notice contents, Art. 13 and 14",
  "notice.explainer":
    "Each item below is one disclosure GDPR Art. 13 (or 14, where data was not obtained from the data subject) requires in the privacy notice. The audit read the notice itself and matched each item; where a match was found, the sentence is shown so it can be checked.",
  "notice.article": "Article",
  "notice.requirement": "Required disclosure",
  "notice.found": "Found",
  "notice.caption":
    "Privacy notice completeness against the GDPR Art. 13 and 14 disclosure checklist",
  "notice.notFetched":
    "No privacy notice page was reachable, so the Art. 13 checklist could not be checked. This is not a statement that the notice is incomplete; it is that none was read.",

  "section.serviceSurface": "Machine-facing surface",
  "surface.explainer":
    "The paths a specification says a service publishes, read with unauthenticated GET requests against the audited origin. This is what a visitor's browser never asks for, so the crawl above it cannot see it: a site can have a flawless notice and an open redirect on its authorization endpoint at the same time. An authorization server that requires a valid client ID still answers with its own error handling, and that is evidence.",
  "surface.reachable": "Well-known paths published",
  "surface.securityTxt": "security.txt (RFC 9116)",
  "surface.securityTxtExpired": "Published, but expired",
  "surface.oidc": "OIDC discovery document",
  "surface.pkce": "PKCE S256 advertised",
  "surface.pkceMissing": "Not advertised",
  "surface.redirectUri": "redirect_uri validation",
  "surface.redirectRejected": "Refused an unregistered redirect_uri",
  "surface.redirectAccepted": "Accepted a redirect_uri it had not registered",
  "surface.errorLeak": "Error responses leaking implementation detail",
  "surface.discovery": "Discovery document",
  "surface.riskyGrants": "Grant types that are a finding in their own right",
  "surface.leakDetail": "Paths whose response carried implementation detail",
  "surface.unavailable": "The machine-facing surface was not measured:",
  "surface.notMeasured":
    "This record predates the machine-facing surface check, so no reading is claimed. That is an absence of evidence, not evidence of absence.",
  "section.inspection": "Deep inspection",
  "inspection.explainer":
    "What the notice promised, what the forms ask for, and what the transport would protect — the layer where a published claim is held against the measurement that supports or contradicts it.",
  "inspection.notMeasured":
    "This record predates the deep-inspection layer, so no reading is claimed. That is an absence of evidence, not evidence of absence.",
  "inspection.claims": "Notice claims against measured behaviour",
  "inspection.noClaims":
    "No assessable claim was found in the notice pages the crawl read. Either no notice was reached, or it does not make a statement this audit can test.",
  "inspection.claim": "Claim in the notice",
  "inspection.measured": "Measured",
  "inspection.status": "Status",
  "inspection.contradicted": "Contradicted",
  "inspection.consistent": "Consistent",
  "inspection.unclear": "Not determinable",
  "inspection.cookieTable": "Declared cookie table against observed cookies",
  "inspection.cookieTableMissing":
    "No cookie table could be read on the notice pages, so declared names could not be compared with what the responses set. Prose descriptions are not parsed into an inventory.",
  "inspection.cookieTableUnmeasured":
    "This record predates the cookie-table comparison, so no reading is claimed. That is an absence of evidence, not evidence of absence.",
  "inspection.cookieClean":
    "Every cookie the responses set appears in the published table, with a lifetime and purpose the table already describes.",
  "inspection.cookie": "Cookie",
  "inspection.cookieDeclared": "declared",
  "inspection.cookieObserved": "observed",
  "inspection.cookieFinding": "Finding",
  "inspection.cookieUndeclared": "undeclared",
  "inspection.cookieDuration": "lifetime",
  "inspection.cookiePurpose": "purpose",
  "inspection.cookieUnverified": "unverified",
  "inspection.categoryParity": "Notice categories against the banner's keys",
  "inspection.category": "Category",
  "inspection.categorySides": "Notice / banner",
  "inspection.categoryDeclared": "declared categories",
  "inspection.categoryOffered": "banner keys",
  "inspection.categoryNotOffered": "no key offered",
  "inspection.categoryUnusedKey": "key not described",
  "inspection.categoryObserved": "observed, no key",
  "inspection.categoryClean":
    "Every category the notice's table declares has a key in the banner, and the banner asks about no purpose the table leaves out.",
  "inspection.categoryUnmeasured":
    "This record predates the category comparison, so no reading is claimed. That is an absence of evidence, not evidence of absence.",
  "inspection.categorySourceRendered":
    "The keys were read from the rendered banner.",
  "inspection.categorySourceMarkup":
    "The keys were read from the served markup.",
  "inspection.transport": "Transport and policy posture",
  "inspection.cspGrade": "CSP grade",
  "inspection.cspNone": "No policy served",
  "inspection.defects": "weakness(es)",
  "inspection.integrity": "Subresource integrity",
  "inspection.scripts": "scripts with SRI",
  "inspection.stylesheets": "stylesheets with SRI",
  "inspection.integrityValue":
    "{stylesWithSri} of {styles} cross-origin stylesheets carry an integrity hash.",
  "inspection.unprotectedHosts": "Hosts serving scripts without SRI:",
  "inspection.certificate": "Served certificate",
  "inspection.certValidTo": "Valid until",
  "inspection.certProtocol": "TLS version",
  "inspection.certMissing": "Not read",
  "inspection.action": "Action",
  "inspection.daysShort": "days remaining",
  "inspection.mixedContent": "Plain-HTTP subresources on an HTTPS page:",
  "inspection.none": "None",
  "inspection.forms": "Forms and where the answers would go",
  "inspection.noForms":
    "No form was found in the pages read, so nothing on the public surface asks for typed data.",
  "inspection.form": "Form",
  "inspection.fields": "Fields",
  "inspection.sensitive": "Sensitive classes",
  "inspection.notes": "Notes",
  "inspection.thirdPartyAction": "Submits to a third-party origin",
  "inspection.consentControl": "Consent control present",
  "section.consent": "Consent posture",
  "section.accessibility": "Accessibility markers",
  "section.evidence": "Evidence ledger",
  "section.recordIntegrity": "Record integrity",
  "recordIntegrity.note":
    "Every picture a restore tries to file into this dossier is checked against the digest the sealed record declares. Whatever is refused is written down here, with the dossier and for as long as it exists.",
  "recordIntegrity.one": "1 attempt to file a picture was refused.",
  "recordIntegrity.many": "{n} attempts to file a picture were refused.",
  "recordIntegrity.outsideSeal":
    "These entries sit beside the sealed record, not inside it: the seal covers the audit, and appending to it would change the hash that makes it checkable.",
  "section.deletionHistory": "Deletion history",
  "deletionHistory.note":
    "Earlier dossiers of this site that this engine removed. Their findings and captures went with them; the dates below are the only account of what they were.",
  "deletionHistory.one": "1 earlier dossier of this site was removed.",
  "deletionHistory.many": "{n} earlier dossiers of this site were removed.",
  "deletionHistory.outsideSeal":
    "The trail is kept beside the sealed record, not inside it: an entry appended to the file would change the hash the seal covers. What the seal vouches for and what became of earlier dossiers are two different statements, and this is the second one.",
  "section.remediation": "Remediation suite",
  "section.intelligence": "Analysis",
  "section.limitations": "What this audit cannot see",
  "section.history": "Recent audits in this session",

  "territoriality.hosting": "Hosted in",
  "territoriality.confidence": "Confidence",
  "territoriality.declaredLabel": "Declared jurisdiction",
  "territoriality.declared":
    "The operator declared {region} as the jurisdiction to report against. The binding set follows that declaration; the hosting location ({hosting}) is recorded as a fact about infrastructure, not as the establishment.",
  "territoriality.binding": "Treated as binding",
  "territoriality.excluded": "Excluded, with reasons",
  "territoriality.principle": "Principle applied",
  "territoriality.note":
    "An instrument is treated as binding where the service is established in, or subject to the jurisdiction of, the enacting authority. Instruments outside that circle are reported as cross-references, each with the note on its own extraterritorial trigger - because excluding a framework nobody tested is itself a defect in the audit.",

  "infra.ip": "Address",
  "infra.asn": "Autonomous system",
  "infra.operator": "Operator",
  "infra.country": "Country",
  "infra.region": "Region",
  "infra.resolver": "Resolver",
  "infra.nameservers": "Nameservers",
  "infra.mail": "Mail authentication",
  "infra.tls": "Transport",
  "infra.reverse": "Reverse DNS",

  "headers.title": "Security headers",
  "headers.hsts": "HSTS",
  "headers.csp": "Content-Security-Policy",
  "headers.xfo": "X-Frame-Options",
  "headers.referrer": "Referrer-Policy",
  "headers.xcto": "X-Content-Type-Options",
  "headers.permissions": "Permissions-Policy",
  "headers.cookies": "Cookies issued",
  "headers.securityTxt": "security.txt (RFC 9116)",
  "headers.absent": "absent",
  "headers.present": "present",
  "headers.valid": "valid",
  "common.yes": "Yes",
  "common.no": "No",
  "common.none": "None",
  "common.more": "+{n} more",
  "accessibility.explainer":
    "Computed from the markers a static read can actually see: language, title, alt text, labels, zoom, focus and whether a statement exists. Read against every page fetched and reduced to one set, so a defect on any single page counts against the service. It is not a conformance claim.",

  "accessibility.pageBreakdown": "Per-page readings",

  "accessibility.pageBreakdownNote":
    "Each row is one page's own marker set. Weights are renormalised so no page is marked down for missing a site-wide disclosure it cannot itself carry, which is why these numbers read below the site score rather than against it.",

  "accessibility.zoomOk": "Zoom permitted",
  "accessibility.zoomBlocked": "Zoom blocked by viewport meta",
  "accessibility.focusOk": "Focus indicator intact",
  "accessibility.focusSuppressed": "Focus indicator suppressed",

  "consent.banner": "Consent interface",
  "consent.library": "Platform",
  "consent.accept": "Accept control",
  "consent.reject": "Reject control",
  "consent.rejectProbe": "Declined, re-measured",
  "consent.rejectHonoured":
    "Declined — no non-essential third-party request ran",
  "consent.rejectIgnored":
    "Declined — {count} non-essential third-party request(s) still ran",
  "consent.rejectNotExercised": "The decline pass found no clickable control",
  "consent.rejectNotRun": "The decline pass did not run",
  "a11y.axe.title": "Measured in a browser (axe-core)",
  "a11y.axe.rule": "Rule",
  "a11y.axe.criterion": "WCAG",
  "a11y.axe.impact": "Impact",
  "a11y.axe.nodes": "Elements",
  "a11y.axe.target": "First failing target",
  "a11y.axe.none":
    "No violations — the rendered page passed every automated WCAG 2.2 AA check axe-core runs.",
  "a11y.axe.notRun": "The automated scan did not run on this audit",
  "share.loading": "Opening the link…",
  "share.missing.title": "This link is not valid",
  "share.missing.body":
    "It may have been revoked, or it was created on another host. A share link only ever opens on the auditor that created it.",
  "share.expired.title": "This link has expired",
  "share.expired.body":
    "Share links have a fixed lifetime, so a dossier cannot stay readable on a forwarded mail forever. Ask the person who sent it for a new one.",
  "share.action": "Share read-only link",
  "share.created":
    "Anyone with this link can read the dossier — no account, no key. Revoke it any time.",
  "share.copy": "Copy",
  "share.copied": "Copied",
  "share.revoke": "Revoke",
  "share.unavailable":
    "Sharing needs the self-hosted auditor — this static host keeps no records to share.",
  "verify.title": "Is this dossier the sealed one?",
  "verify.body":
    "Enter the audit id printed in the dossier and the ledger chain is recomputed from its entries — the same check the evidence section describes, run against the record on this host.",
  "verify.label": "Audit id",
  "verify.placeholder": "audit_…",
  "verify.button": "Verify",
  "verify.checking": "Checking…",
  "verify.valid": "Valid — the chain matches the seal",
  "verify.invalid": "Invalid — the chain does not match",
  "verify.target": "Target",
  "verify.finished": "Finished",
  "verify.score": "Score",
  "verify.chain": "Ledger",
  "verify.entries": "entries",
  "verify.rootLabel": "Annex root from the dossier (optional)",
  "verify.rootPlaceholder": "a1b2c3d4e5f6a7b8…",
  "verify.rootHint":
    "The root printed beside the manual annex. The first characters are enough; the page compares them with the one this record holds.",
  "verify.rootMatches":
    "Matches — the root on the paper is this record's annex",
  "verify.rootDiffers":
    "Does not match — the annex on the paper is not this record's",
  "verify.annex": "Manual annex",
  "verify.annexNone": "none filed",
  "verify.annexSeal": "Annex seal",
  "verify.annexIntact": "Intact — the entries match the annex root",
  "verify.annexBroken": "Broken — the entries do not match the annex root",
  "verify.annexRoot": "Annex root",
  "verify.annexBrokenNote":
    "The record above verifies, but the manual outcomes filed beside it do not match their own seal. Somebody changed or removed an attestation after it was filed, so an annex printed in a PDF is not the annex this record holds.",
  "verify.missing":
    "No audit with that id on this host. A verify page answers only for records it can reach — on a static host, that means the self-hosted auditor is not in front of it.",
  "consent.parity": "Reject parity",
  "consent.granular": "Granular purposes",
  "consent.withdrawal": "Withdrawal route",
  "consent.policy": "Cookie information",
  "consent.preconsent": "Pre-consent storage",
  "consent.suspicious": "Observed patterns",

  "consent.timingHeading": "Pre-consent timing, measured",
  "consent.timingNote":
    "The page was loaded twice in an isolated browser context: once untouched, and once again after the banner was dismissed. Requests in the first list fired with no consent interaction at all.",
  "consent.timingBefore": "Non-essential requests before any interaction",
  "consent.timingAfter": "Requests released only after consent",
  "consent.timingNone": "None",
  "consent.timingUnmeasured":
    "The pre-consent timing probe did not run, so the timing of these cookies is unverified rather than found compliant.",
  "consent.none": "No consent interface detected.",

  "leak.heading": "Pre-consent leakage",
  "leak.note":
    "Three measurements of the same question: did the site do anything before it had permission? Each was taken in an isolated browser with no prior state.",
  "leak.before": "Before any interaction",
  "leak.afterReject": "After a refusal",
  "leak.gpc": "With Sec-GPC: 1 set",
  "leak.none": "Nothing non-essential",
  "leak.requests": "{n} request(s)",
  "leak.cookies": "{n} cookie(s)",
  "leak.gpcHonored": "Nothing non-essential followed the signal",
  "leak.gpcIgnored":
    "The signal was ignored although the notice promises to honour it: {n} request(s) and {m} cookie(s).",
  "leak.gpcUnpromised":
    "The signal is not honoured here, and the notice makes no promise to honour it: {n} request(s) and {m} cookie(s).",
  "leak.unmeasured": "Not measured in this record.",

  "trackers.vendors": "vendors",
  "trackers.transfers": "Transfer surfaces",
  "trackers.establishment": "Establishment",
  "trackers.purpose": "Purpose",
  "trackers.category": "Category",
  "trackers.requests": "Requests",
  "trackers.empty":
    "No third-party resource was referenced by the crawled pages.",

  "trackers.seenLive": "seen live",
  "trackers.runtimeExplainer":
    "Marked seen live where the browser's request log held it, and left unmarked where only the markup declared it. A script that injects a pixel runs after a static read has finished, so an unmarked vendor is one the audit could not have watched.",

  "findings.all": "All",
  "findings.manual": "Manual",
  "findings.article": "Article",
  "findings.evidence": "Evidence",
  "findings.remediation": "Remediation",
  "findings.spamOmitted":
    "{n} unparsable lines — kept in the record, omitted here.",
  "findings.manualOnly": "Manual verification required",
  "findings.byVerdict": "Filter by verdict",
  "findings.bySeverity": "Filter by severity",
  "findings.empty": "No finding in this category.",
  "section.attestation": "Manual attestation",
  "attestation.note":
    "Twenty-three controls cannot be decided from outside, so the engine reports them as unevaluated and drops them from its denominator. Recording what a person actually tested restores them without ever changing the sealed record.",
  "attestation.pdfLead":
    "The annex is kept beside the sealed record, on its own chain: the entries below were filed by a person after the crawl, so they are printed as a second score rather than added to the one the engine signed.",
  "attestation.pdfAttestedNote":
    "The sealed score plus the {n} control(s) a person attested. The two numbers are never merged.",
  "attestation.pdfCheck": "Check this annex at the same address as the record:",
  "attestation.pdfSeal": "Annex root",
  "attestation.pdfUnsigned": "No annex seal",
  "attestation.pdfEvidence": "{n} evidence file(s) held with the annex.",
  "pdf.continued": "(continued)",
  "pdf.tableContinued": "Continued from the previous page",
  "attestation.pdfUnreadable":
    "The engine could not be asked for the manual annex when this dossier was printed, so the annex is not part of this copy. The measured score above is unaffected; the verify address below reports the annex as the engine holds it.",
  "attestation.measured": "Measured by the engine",
  "attestation.measuredNote":
    "The sealed record's score. Nothing typed below moves this number.",
  "attestation.withAttestations": "With manual evidence",
  "attestation.attested": "Attested",
  "attestation.pending": "{n} control(s) still await a person",
  "attestation.intact": "Annex seal intact",
  "attestation.broken": "Annex seal does not match its entries",
  "attestation.counts": "{n} of {total} recorded",
  "attestation.result": "Outcome",
  "attestation.method": "Method (how it was tested)",
  "attestation.sample": "Sample (what was tested)",
  "attestation.who": "Tested by",
  "attestation.noteField": "Note",
  "attestation.required":
    "Method, sample and name are required: an outcome without them cannot be repeated.",
  "attestation.add": "Attest",
  "attestation.edit": "Edit",
  "attestation.save": "Record attestation",
  "attestation.remove": "Remove",
  "attestation.failed": "The attestation was not recorded.",
  "attestation.empty": "No control in this audit needs a manual outcome.",
  "attestation.unavailable":
    "Attestations are kept on the engine, so this build has nowhere to record one. Run the audit against a live engine to file a manual outcome.",
  "triage.label": "Decision",
  "triage.open": "Open",
  "triage.accepted": "Accepted",
  "triage.fixed": "Fixed",
  "triage.dismissed": "Not a defect",
  "triage.reason": "Reason (kept with the decision)",
  "triage.owner": "Owner",
  "triage.due": "Due by",
  "triage.save": "Record decision",
  "triage.cancel": "Cancel",
  "triage.failed":
    "The decision was not recorded. Check the engine and try again.",

  "landing.faq.heading": "What people ask before paying",
  "landing.faq.body":
    "Six answers, including the ones a sales page usually avoids.",
  "landing.faq.0.q": "What if the audit finds nothing?",
  "landing.faq.0.a":
    "You still get the dossier: what was measured, the headers your server sent, the cookies it set, the instruments that apply and the observation behind each finding. A clean result is dated evidence you can show, which is what an auditor or a client asks for.",
  "landing.faq.1.q": "Is this a legal opinion?",
  "landing.faq.1.a":
    "No — it is evidence. Every finding names the instrument, the observation it rests on and the remediation; a qualified reviewer confirms or rejects it. The dossier states what it cannot see, because a tool that overstates its coverage is worse than one that admits the gap.",
  "landing.faq.2.q": "Does the audit change anything on my site?",
  "landing.faq.2.a":
    "No. It sends a bounded number of GET requests, respects robots.txt beyond the landing page, submits no form and types nothing. Pages that refuse a plain fetch are re-read in a local browser, the way a visitor's browser reads them, and screenshots are taken of the pages that were fetched.",
  "landing.faq.3.q": "Where is my data kept, and for how long?",
  "landing.faq.3.a":
    "The dossier lives on the operator's own engine, not in a third-party analytics service, and is mailed to the address you give. Payment data stays with the payment provider. Ask for deletion and the record and its screenshots are removed, with the deletion written to a log.",
  "landing.faq.4.q": "Can I get an invoice with my company and VAT number?",
  "landing.faq.4.a":
    "Yes. Both fields are on the order form, optional, and they travel with the payment so the invoice carries them. The price of 29,99 € already includes VAT.",
  "landing.faq.5.q": "What if the dossier never arrives?",
  "landing.faq.5.a":
    "Write to erdalbirinci@gmail.com. If the target could not be reached or the file did not arrive, the audit is re-run or the payment refunded — and a dossier that is late is not a dossier that was delivered.",

  "precheck.kicker": "Free check",
  "precheck.heading": "See what your pages already say, before paying",
  "precheck.body":
    "The same engine that writes the dossier reads one page and reports three things it can prove from that single response. It is a fragment of the audit and is stated as one: no crawl, no consent probe, no ledger. The full run adds all three.",
  "precheck.label": "Website",
  "precheck.button": "Run the free check",
  "precheck.running": "Reading…",
  "precheck.error": "That does not look like a website address.",
  "precheck.unavailable":
    "The check could not reach the engine just now. The order form still works, and an audit ordered here runs on the operator's own engine.",
  "precheck.limit":
    "One request per run, a few per minute per visitor. No account, no email, nothing stored.",
  "precheck.self": "Run it on this page",
  "precheck.result.heading": "Measured on {host}",
  "precheck.result.cta": "See a full dossier",
  "precheck.pass": "present",
  "precheck.fail": "missing",
  "precheck.check.csp": "Content-Security-Policy",
  "precheck.check.hsts": "Strict-Transport-Security",
  "precheck.check.cookies": "Cookies set before consent",
  "precheck.check.consent": "Consent gate",
  "precheck.check.privacy": "Privacy notice link",
  "precheck.check.framing": "Clickjacking protection",
  "precheck.report.label": "Email for the one-page report",
  "precheck.report.button": "Send me the one-page PDF",
  "precheck.report.busy": "Drawing the page…",
  "precheck.report.error":
    "That address was not accepted, so no report was sent.",
  "precheck.report.note":
    "One page: the facts above, what they do not prove, and nothing else done with the address.",

  "pricing.kicker": "Prices",
  "pricing.heading": "One audit, or a site that stays watched",
  "pricing.body":
    "The engine is the same in all three. The plans differ in how often it runs, how many sites it covers and whose name the document carries.",
  "pricing.once": "one-off, VAT included",
  "pricing.monthly": "per month, VAT included",
  "pricing.choose": "Choose",
  "pricing.chosen": "Chosen",
  "pricing.selected": "In the order form: {plan}",
  "pricing.note":
    "A monitoring plan re-audits the same site and sends the change report. Cancel in the billing portal at any time.",
  "plan.single.name": "Single audit",
  "plan.single.body":
    "One crawl of up to 25 pages, the sealed dossier, and the PDF within 24 hours.",
  "plan.monitoring.name": "Monitoring",
  "plan.monitoring.body":
    "The same audit every month, with the difference against last month's record.",
  "plan.agency.name": "Agency",
  "plan.agency.body":
    "Ten sites, monitored monthly, on your letterhead instead of ours.",

  "cases.kicker": "From the records",
  "cases.heading": "Dossiers this engine actually produced",
  "cases.body":
    "Scores, verdicts and how many instruments bound each site. Targets and audit ids are never published.",
  "cases.improved": "{from} → {to} after the fixes",
  "cases.snapshot": "Measured in {month}",
  "cases.binding": "{count} instruments bound the site",
  "cases.empty": "No dossiers have been published yet.",

  "commerce.heading": "Sales",
  "commerce.body":
    "Subscriptions arrive from Stripe; addresses arrive from the free check. Both live with the engine so this console can answer without a second dashboard.",
  "commerce.subscriptions": "Monitoring plans",
  "commerce.leads": "Free-check addresses",
  "commerce.empty.subscriptions": "No subscription has arrived yet.",
  "commerce.empty.leads": "Nobody has asked for a free report yet.",
  "commerce.cancel": "Mark cancelled here",
  "commerce.cancelNote":
    "This corrects the list. It does not stop billing — that happens in Stripe.",
  "commerce.status.active": "active",
  "commerce.status.canceled": "cancelled",
  "commerce.status.past_due": "payment failed",
  "commerce.status.paused": "paused",
  "commerce.sites": "{count} sites",
  "commerce.checked": "{passed}/{total} checks passed",
  "share.expires": "This link stops working on {date}.",

  "stats.heading": "What the last dossiers scored",
  "stats.body":
    "Produced by this engine, sealed and stored. No testimonials, no logos — the records are the proof.",
  "stats.median": "Median {score} across {count} dossiers.",

  "legal.aria": "Legal and verification",
  "legal.accessibility": "Accessibility",
  "legal.imprint": "Imprint",
  "legal.terms": "Terms",
  "legal.privacy": "Privacy",
  "legal.withdrawal": "Withdrawal",
  "legal.verify": "Verify a dossier",

  "landing.pay.language": "Report language",
  "landing.pay.language.hint":
    "The dossier, its findings and the cover letter arrive in this language.",
  "landing.pay.company": "Company (optional)",
  "landing.pay.vat": "VAT ID (optional)",

  "landing.finding.afterLabel": "After the fix",
  "landing.finding.afterTitle": "The same row, once the notice is complete",
  "landing.finding.afterBody":
    "The missing Art. 13 items are named in the privacy notice, the observation that found them stays in the ledger, and the next audit records the change against it instead of declaring the matter closed.",

  "evidence.entries": "entries",
  "evidence.chainEntries": "Chain entries",
  "evidence.root": "Chain root",
  "evidence.seal": "Seal",
  "evidence.key": "Key identifier",
  "evidence.sealedAt": "Sealed at",
  "evidence.ledgerVersion": "Seal version",
  "evidence.recordDigest": "Record digest",
  "evidence.cover": "Record covered",
  "evidence.covered": "Yes. The seal signs this record's fields.",
  "evidence.altered": "No. The record changed after it was sealed.",
  "evidence.notCovered": "No. A version-1 seal signs the chain only.",
  "evidence.notInSeal": "Not in this seal",
  "evidence.verifiedRecord": "Chain and record verified",
  "evidence.alteredBadge": "Record altered",
  "evidence.notCoveredBadge": "Chain verified, record not covered",
  "evidence.alteredNote":
    "The chain recomputes from the entries and the root matches, but the record's own fields no longer hash to the digest the seal signs. Something was edited after sealing, and the evidence must not be relied on until the original is restored.",
  "evidence.notCoveredNote":
    "The chain verifies, but this seal predates record binding: it signs the hash chain and not the record's own fields, so an edited field would go unnoticed here. Re-seal the dossier (`npm run ledger:migrate`) to bind them, and read this as chain intact, record unproven, until then.",
  "evidence.verified":
    "Chain verified. Every hash recomputes from its predecessor.",
  "evidence.broken": "Chain broken",
  "evidence.verifyRunning": "Verifying",
  "evidence.assessment": "Assessment",
  "evidence.confidence": "Confidence",

  "remediation.privacyPolicy": "Privacy notice",
  "remediation.cookieBanner": "ePrivacy consent gate",
  "remediation.securityTxt": "security.txt",
  "remediation.accessibilityStatement": "Accessibility statement",
  "remediation.aiDisclosure": "AI Act disclosure badge",
  "aiact.badgeTitle": "EU AI Act",
  "aiact.badgeArticle": "Article 50 · transparency obligations for AI systems",
  "aiact.disclosurePresent": "Disclosure present",
  "aiact.disclosureAbsent": "Disclosure absent",
  "aiact.surfaces": "AI surface(s) detected",
  "remediation.personalised": "Personalised from the audit",
  "remediation.generic": "Generic template - run an audit to personalise",
  "remediation.notices": "Before you publish",
  "remediation.languageNote":
    "Generated documents are drafted in English. They are legal templates whose wording is deliberately fixed, and translating them is a legal act that belongs with counsel rather than with a template generator.",

  "engine.summary": "Summary",
  "engine.note":
    "Written by the local rule engine from the engine's own observations. No remote model is involved, so the analysis is reproducible from the evidence chain alone.",
  "engine.jurisdiction": "Jurisdiction reasoning",
  "engine.priority": "Priority actions",
  "engine.residual": "Residual risk",

  "error.invalid": "Enter a host or an https:// address.",
  "error.network":
    "The audit service did not answer. Check that it is running on port 5181.",
  "error.static":
    "This copy has no audit service behind it, so an audit cannot be started here.",
  "static.notice":
    "This deployment is a preview with no audit service attached, so a new target cannot be crawled.",
  "static.open": "Open the sample audit",
  "empty.title": "No audit yet",
  "empty.body":
    "Enter a public target above. The audit issues a bounded number of requests, respects robots.txt beyond the landing page, and sends no payload: no form is submitted and nothing is typed. Pages a plain fetch is refused are re-read in a local browser, the way a visitor's own browser would read them.",
  disclaimer:
    "An automated audit is evidence, not a legal opinion. Every finding carries the observation it rests on so a qualified reviewer can confirm or reject it.",

  /* ── Landing ── The sales page at the base path. It was English-only while
     the auditor already spoke four languages, which put the one page a
     prospective customer sees before the product into a language they may not
     read — then handed them a tool that speaks theirs. */
  "app.language": "Language",
  "landing.live.demo": "Live demo",
  "landing.order.heading": "Order an audit",

  "landing.hero.title": "Find out what a regulator would find on your website.",
  "landing.hero.lede":
    "Give us a URL. The next day a PDF arrives: where your site is actually served from, which privacy and accessibility laws that hosting makes apply to it, every third party it contacts, and a hash-chained ledger proving the findings were not edited afterwards.",
  "landing.hero.cta": "Start your audit",
  "landing.nav.how": "How it works",
  "landing.nav.instruments": "Instruments",
  "landing.nav.evidence": "Evidence",

  "landing.proof.0.value": "24 hours",
  "landing.proof.0.label": "From payment to PDF in your inbox.",
  "landing.proof.1.label": "One price, all taxes included.",
  "landing.proof.2.label": "Frameworks, each gated on your own hosting.",

  "landing.pay.region": "Where is your business established?",
  "landing.pay.region.hint":
    "The dossier is written against this jurisdiction's instruments.",
  "landing.pay.sector": "What sector is your business in?",
  "landing.pay.sector.hint":
    "The dossier applies the instruments that bind this sector.",
  "landing.pay.sector.placeholder": "Choose a sector",
  "landing.pay.sector.error": "Choose the sector your business is in.",
  "landing.pay.gate.sector": "Choose your sector before paying.",
  "landing.pay.site": "Website address",
  "landing.pay.email": "Email for the report",
  "landing.pay.error.site":
    "Enter a web address, for example example.com or https://example.com.",
  "landing.pay.error.email": "Enter the address the report should go to.",
  "landing.pay.note": "All taxes included. Delivery within 24 hours.",
  "landing.chip.0": "Deterministic scoring",
  "landing.chip.1": "Hash-chained ledger",
  "landing.chip.2": "{count} instruments",
  "landing.chip.3": "PDF · JSON · CSV",
  "landing.pay.domain":
    "The report address must be on the site's own domain: {domain}.",
  "landing.pay.verify": "Verification code",
  "landing.pay.verify.hint":
    "Send a code to the report address, then type what arrives here.",
  "landing.pay.verify.send": "Send code",
  "landing.pay.verify.again": "Send again",
  "landing.pay.verify.sending": "Sending…",
  "landing.pay.verify.placeholder": "6-digit code",
  "landing.pay.verify.sent":
    "A code is on its way to {email}. It expires in 15 minutes.",
  "landing.pay.verify.wrong":
    "That code is not the one we sent, or it has expired.",
  "landing.pay.verify.unavailable": "The code could not be sent right now.",
  "landing.pay.consent": "I approve that this website is analysed.",
  "landing.pay.consent.error": "Tick the approval box before ordering.",
  "landing.pay.marketing": "Tell me about later audits, news and discounts.",
  "landing.pay.marketing.hint":
    "Optional. Used only to write to you, and every message says how to stop.",
  "landing.pay.gate.domain":
    "The report address has to match the site's domain.",
  "landing.pay.gate.code": "Confirm the code we sent before paying.",
  "landing.pay.gate.consent": "Tick the approval box before paying.",
  "landing.pay.terms": "I accept the terms of service and the privacy notice.",
  "landing.pay.terms.error": "Accept the terms before ordering.",
  "landing.pay.withdrawal":
    "I agree that the audit starts immediately and that my right of withdrawal ends once it has been fully performed (§ 356(5) BGB).",
  "landing.pay.withdrawal.error":
    "Tick the withdrawal box before ordering: the audit starts at once.",
  "landing.pay.binding":
    "By pressing the button you place a binding order and must pay {price}.",
  "landing.pay.gate.terms": "Accept the terms and the immediate start to pay.",
  "landing.pay.button": "Order with obligation to pay — {price}",
  "landing.pay.busy": "Opening secure checkout…",
  "landing.pay.status":
    "The audit reads your public pages only. Nothing is submitted, typed or signed into, and no account is created.",
  "landing.pay.unreachable": "The payment service could not be reached.",
  "landing.pay.answered": "The payment service answered {status}.",
  "landing.pay.still.order": "You can still order by",
  "landing.pay.still.email": "email",

  "landing.confirm.title": "Payment received.",
  "landing.confirm.body":
    "Your order is in. The audit runs against your public pages and the PDF reaches the address you gave within 24 hours. Nothing further is required from you.",
  "landing.confirm.missing":
    "If it has not arrived, check the spam folder first and then write to",
  "landing.confirm.quote": ", quoting the address you ordered with.",
  "landing.confirm.again": "Order another audit",

  "landing.pixel.kicker": "Pixel trailer",
  "landing.pixel.heading": "The whole audit, in pixels",
  "landing.pixel.body":
    "Ten scenes at 320 pixels wide: the address, the crawl, the browser, the refusal, the headers, the instruments that bind, the score, the dossier, the seal, and the watch that keeps it current. Every figure in it is the sample record's own.",
  "landing.pixel.label":
    "Pixel-art animation of one audit, from the address to the sealed dossier",
  "landing.pixel.play": "Play",
  "landing.pixel.pause": "Pause",
  "landing.pixel.restart": "Replay",
  "landing.pixel.chapter": "Scene",
  "landing.pixel.scene.0.title": "Address",
  "landing.pixel.scene.0.note":
    "The hostname is resolved before a page is fetched: the address, the network it sits on, and the country whose law follows from it.",
  "landing.pixel.scene.1.title": "Crawl",
  "landing.pixel.scene.1.note":
    "Up to twenty-five pages, three levels deep, robots honoured, one template per cluster so a catalogue cannot spend the whole budget.",
  "landing.pixel.scene.2.title": "Render",
  "landing.pixel.scene.2.note":
    "A real browser builds the page, runs its scripts and makes its requests; a frame is kept, because a picture settles what text cannot.",
  "landing.pixel.scene.3.title": "Refuse",
  "landing.pixel.scene.3.note":
    "The banner is declined first. Whatever loads anyway is the finding: a tracker that survives a refusal never waited for permission.",
  "landing.pixel.scene.4.title": "Headers",
  "landing.pixel.scene.4.note":
    "HSTS, CSP, nosniff, Referrer-Policy and Permissions-Policy are read as sent. Each missing one is a control with a consequence, not a style note.",
  "landing.pixel.scene.5.title": "Binding",
  "landing.pixel.scene.5.note":
    "Hosting decides the law: seven instruments bind this host, seventy-one are ruled out, and every exclusion carries its trigger.",
  "landing.pixel.scene.6.title": "Score",
  "landing.pixel.scene.6.note":
    "Findings become one score and a verdict, with the two family scores it was measured across and the ones a person still has to read.",
  "landing.pixel.scene.7.title": "Dossier",
  "landing.pixel.scene.7.note":
    "The record is written up as a document with its own contents: scope, hosting, tracking, the evidence, and the remediation.",
  "landing.pixel.scene.8.title": "Seal",
  "landing.pixel.scene.8.note":
    "Nine ledger entries, each chained to the one before and signed with HMAC-SHA-256, so a dossier edited afterwards cannot verify.",
  "landing.pixel.scene.9.title": "Watch",
  "landing.pixel.scene.9.note":
    "A monthly re-run catches what changed, a webhook says so, and a token hands one dossier to one reader: read-only, revocable, expiring.",

  "landing.film.kicker": "The whole system",
  "landing.film.heading": "One audit, end to end",
  "landing.film.body":
    "Nine frames, one pass: the address resolves to a host, its pages are opened in a real browser, the consent banner is refused to see what survives, the headers are read as sent, the hosting decides which instruments bind, and the result is scored, written and sealed.",
  "landing.film.play": "Play",
  "landing.film.pause": "Pause",
  "landing.film.restart": "Replay",
  "landing.film.chapter": "Chapter",
  "landing.studio.kicker": "The whole system, in one film",
  "landing.studio.heading": "Everything the dossier is built from",
  "landing.studio.body":
    "Twelve chapters: the host and the law it brings, the crawl, the browser, the refused banner, the headers, {count} instruments and {controls} controls, the evidence, the two scores, the dossier, the seal, and the watch that keeps it current.",
  "landing.studio.play": "Play",
  "landing.studio.pause": "Pause",
  "landing.studio.restart": "Replay",
  "landing.studio.chapter": "Scene",
  "landing.studio.scene.0.title": "Identity",
  "landing.studio.scene.0.note":
    "A hostname becomes an address, a network and a country; the country decides which instruments bind before anything is measured.",
  "landing.studio.scene.1.title": "Crawl",
  "landing.studio.scene.1.note":
    "The page and what it points at: links, forms, scripts, a robots policy, a sitemap, subdomains — each with a status, a weight and a time.",
  "landing.studio.scene.2.title": "Render",
  "landing.studio.scene.2.note":
    "The page is opened in a real browser, not parsed as text: DOM built, scripts run, storage and cookies read, one frame kept as evidence.",
  "landing.studio.scene.3.title": "Refuse",
  "landing.studio.scene.3.note":
    "Consent is refused before it is accepted. Whatever still loads is the finding, and every tracker that survives a refusal is named.",
  "landing.studio.scene.4.title": "Headers",
  "landing.studio.scene.4.note":
    "HSTS, CSP, nosniff and Referrer-Policy are read as they were sent. A missing header is a control, not a preference.",
  "landing.studio.scene.5.title": "Bind",
  "landing.studio.scene.5.note":
    "{count} instruments in one table. Seven bind this host, seventy-one are excluded, and every exclusion carries the trigger that ruled it out.",
  "landing.studio.scene.6.title": "Controls",
  "landing.studio.scene.6.note":
    "{controls} controls, each tied to an article and a severity, scored by section and by family so a weak area cannot hide in an average.",
  "landing.studio.scene.7.title": "Evidence",
  "landing.studio.scene.7.note":
    "Every claim keeps its capture: the header line, the DOM snapshot, the screenshot, the refused banner — hashed so it can be checked later.",
  "landing.studio.scene.8.title": "Two scores",
  "landing.studio.scene.8.note":
    "The engine scores the crawl; a reviewer scores what only a person can read. The two are reported side by side and never averaged.",
  "landing.studio.scene.9.title": "Dossier",
  "landing.studio.scene.9.note":
    "A PDF with its own contents: scope, territoriality, infrastructure, transfers, findings, remediation and limitations.",
  "landing.studio.scene.10.title": "Seal",
  "landing.studio.scene.10.note":
    "Every ledger entry is sealed with HMAC-SHA-256 and chained to the one before it, so a dossier edited afterwards cannot verify.",
  "landing.studio.scene.11.title": "Watch",
  "landing.studio.scene.11.note":
    "The audit is re-run on a schedule and diffed against the last one; changes arrive as a read-only share link.",
  "landing.film.scene.0.title": "Resolve",
  "landing.film.scene.0.note":
    "Before anything is measured the hostname is resolved: the address, the network it belongs to and the country that follows from it are what decide which law applies.",
  "landing.film.scene.1.title": "Walk",
  "landing.film.scene.1.note":
    "The landing page is read first, then what it points at — links, forms, scripts, a robots policy, a sitemap, subdomains — with the status, the weight and the time of each.",
  "landing.film.scene.2.title": "Render",
  "landing.film.scene.2.note":
    "Pages are opened in a real browser rather than parsed as text: the DOM is built, scripts run, requests are made, and a frame is kept as evidence.",
  "landing.film.scene.3.title": "Consent",
  "landing.film.scene.3.note":
    "The banner is opened and “reject” is pressed first. What loads anyway is the finding: a tracker that survives a refusal was never waiting for permission.",
  "landing.film.scene.4.title": "Headers",
  "landing.film.scene.4.note":
    "The response headers are read as they were sent. Missing HSTS, CSP, nosniff and Referrer-Policy is not a style opinion — each one is a control with a consequence.",
  "landing.film.scene.5.title": "Bind",
  "landing.film.scene.5.note":
    "Only the instruments the hosting makes binding are scored — seven here — and the seventy-one that are not are excluded with the reason written down.",
  "landing.film.scene.6.title": "Score",
  "landing.film.scene.6.note":
    "Every finding carries a control, an article and a severity; the sections score, the families score, and the verdict and the exposure follow from them.",
  "landing.film.scene.7.title": "Write",
  "landing.film.scene.7.note":
    "The dossier is written as a document with its own contents: scope, territoriality, infrastructure, transfers, and the evidence behind each claim.",
  "landing.film.scene.8.title": "Seal",
  "landing.film.scene.8.note":
    "Every ledger entry is sealed with HMAC-SHA-256 and chained to the one before it, so a dossier altered afterwards cannot verify.",

  "landing.steps.heading": "How it works",
  "landing.examines.heading": "What it examines",
  "landing.limits.heading": "What this audit cannot see",

  "landing.examines.body":
    "{count} frameworks, applied only where the target’s own hosting makes them binding. A service hosted in Germany is measured against the EU instruments and excludes CCPA — with the exclusion’s trigger written down, because a framework nobody tested cannot be reported as inapplicable.",
  "landing.shots.heading": "Inside the dossier",
  "landing.shots.body":
    "Three screens from a real audit of example.com, captured with the engine as it stands today — the same dossier the PDF is built from.",
  "landing.shots.0.caption":
    "The opening screen: the verdict, the score, and the instruments your hosting makes binding.",
  "landing.shots.0.alt":
    "The dossier’s first screen: an overall score, a Non-conforming verdict, and score bars for each instrument.",
  "landing.shots.1.caption":
    "Sovereign territoriality: what binds, what is reported as a cross-reference, and the reasoning behind each decision.",
  "landing.shots.1.alt":
    "The territoriality section: hosted in the United States, seven instruments treated as binding, each with its reasoning.",
  "landing.shots.2.caption":
    "Findings carry the control id, the article, the severity and the verdict — filterable, and each one traceable down to its observation.",
  "landing.shots.2.alt":
    "The findings section: a severity matrix per instrument, verdict filters, and rows such as GDPR-A13 Non-conforming.",
  "landing.shots.3.caption":
    "The same dossier as PDF: eleven pages in print layout — the exact document the customer receives by email.",
  "landing.shots.3.alt":
    "The first page of the PDF dossier: letterhead, the 47 out of 100 verdict, score bars by instrument and the territoriality section.",
  "landing.lightbox.expand": "Open full size",
  "landing.lightbox.close": "Close",
  "tool.title": "Which laws bind your site?",
  "tool.body":
    "Answer two questions and the engine's own territoriality data does the rest — the same instruments a real audit would measure, matched to your signals.",
  "tool.hosting": "Where is it hosted?",
  "tool.served": "Where do you offer it?",
  "tool.binding": "Binding instruments",
  "tool.excluded": "Reported as cross-reference",
  "tool.disclaimer":
    "A pre-assessment from establishment and audience signals. Thresholds like CCPA's revenue test and LGPD's offer rule are verified by evidence in a real audit.",
  "tool.cta": "Run the real audit",
  "region.EU": "European Union",
  "region.US": "United States",
  "region.UK": "United Kingdom",
  "region.DE": "Germany",
  "region.TR": "Türkiye",
  "region.BR": "Brazil",
  "region.CA": "Canada",
  "region.CH": "Switzerland",
  "region.AU": "Australia",
  "region.ZA": "South Africa",
  "region.CN": "China",
  "region.APAC": "Asia-Pacific",
  "region.MEA": "Middle East & Africa",
  "region.LATAM": "Latin America",
  "landing.limits.body":
    "Stated here and in every dossier, because a tool that overstates its coverage is worse than one that states its limits.",
  "landing.limits.evidence":
    "An automated audit is evidence, not a legal opinion.",
  "landing.limits.claim":
    "Every automated claim in the report carries the observation it rests on, so a qualified reviewer can confirm or reject it.",
  "landing.limits.read": "Read a finished one — a full audit of example.com",

  "landing.juris.foot":
    "Solid lines bind. Dashed, struck lines are excluded — with the trigger written down, never assumed away.",
  "landing.juris.exclusion": "exclusion: hosted outside CCPA thresholds",

  "landing.anat.heading": "What the engine actually does to your site",
  "landing.anat.body":
    "After the order, the site is walked like a real visitor for about four minutes: response headers are read, page sources are scanned, third-party requests are mapped, texts are read. The picture below shows what that walk leaves behind.",
  "landing.anat.missing": "missing",
  "landing.anat.cookies": "3 cookies · 2 third-party",
  "landing.anat.accept": "Accept all",
  "landing.anat.reject": "Reject",
  "landing.anat.tag.0": "HSTS MISSING",
  "landing.anat.tag.1": "CSP PRESENT",
  "landing.anat.tag.2": "7 TRACKERS",
  "landing.anat.tag.3": "NOTICE 5/8",
  "landing.anat.tag.4": "NO REJECT",
  "landing.anat.lead.0": "Headers",
  "landing.anat.lead.1": "Response body",
  "landing.anat.lead.2": "Request graph",
  "landing.anat.lead.3": "Text",
  "landing.anat.lead.4": "Components",
  "landing.anat.detail.0": "12 headers read; HSTS absent",
  "landing.anat.detail.1": "CSP matches the guidelines",
  "landing.anat.detail.2": "7 trackers, 3 transfer outside the EU",
  "landing.anat.detail.3": "Privacy notice covers 5 of the 8 required items",
  "landing.anat.detail.4": "Cookie consent: a single unequal 'accept all'",
  "landing.finding.heading": "What one finding looks like",
  "landing.finding.body":
    "Every line of the report carries the same record: which article it stands on, what was seen, what to do, and where it was seen. One finding, exactly as the report prints it:",
  "landing.finding.article": "Article 30 · Records",
  "landing.finding.severity": "HIGH",
  "landing.finding.verdict": "NON-CONFORMING",
  "landing.finding.title": "Records of processing not published",
  "landing.finding.detail":
    "The record listing the purposes, categories and recipients of processing was not found on any of the 57 pages crawled or at the known document paths. It is among the first things a regulator asks for.",
  "landing.finding.remedLabel": "Remediation",
  "landing.finding.remed":
    "Compile the records and publish them; write assignments and retention periods line by line.",
  "landing.finding.ev.0":
    "GET /privacy — 200 · no mention of processing records",
  "landing.finding.ev.1": "GET /.well-known/records.json — 404",
  "landing.finding.ev.2": "sitemap.xml · 57 pages · none a records page",
  "landing.finding.noteLead.0": "Identity + article",
  "landing.finding.noteLead.1": "Observation",
  "landing.finding.noteLead.2": "Remediation",
  "landing.finding.noteLead.3": "Evidence",
  "landing.finding.note.0":
    "which article the finding stands on, callable by number",
  "landing.finding.note.1":
    "the sentence the engine saw; a sceptic can go to the source",
  "landing.finding.note.2": "what to do, in one line, ready for an audit",
  "landing.finding.note.3":
    "which address, which status — every claim is traceable",
  "landing.chain.heading": "The evidence chain — how the seal verifies",
  "landing.chain.body":
    "Every observation is bound to the previous step by a hash; findings are written on top of that chain; closing the report seals a single root hash. Rows cannot be inserted without breaking the chain — which is why a report cannot be altered after delivery.",
  "landing.chain.k.0": "Observation",
  "landing.chain.k.1": "Finding",
  "landing.chain.k.2": "Report",
  "landing.chain.k.3": "Seal",
  "landing.chain.findings": "82 findings",
  "landing.chain.timestamped": "timestamped",
  "landing.chain.ledgerStep": "STEP",
  "landing.chain.ledgerBond": "BOND",
  "landing.chain.foot":
    "You can compare the root yourself: the command in the report's Evidence section recomputes the same root.",

  "landing.deliver.kicker": "DELIVERY",
  "landing.deliver.heading": "One report. Five remediation plans.",
  "landing.deliver.body":
    "Every finding ships with the document that helps you fix it — generated from your own audit, not a generic checklist.",
  "landing.deliver.badge": "PDF · DOSSIER",
  "landing.deliver.score": "example.com — overall {score}",
  "landing.deliver.ledger": "Evidence, hash-chained · ledger verified",
  "landing.deliver.find.0": "trackers fired before consent (ePrivacy)",
  "landing.deliver.find.1":
    "no lawful-basis statement in the notice (GDPR Art. 13)",
  "landing.deliver.find.2": "2 of 12 images missing alt text (EAA)",
  "landing.deliver.find.3": "security.txt published and reachable",
  "landing.deliver.doc.0": "Article 30 record template",
  "landing.deliver.doc.1": "DPIA scaffold",
  "landing.deliver.doc.2": "Chapter V transfer assessment",
  "landing.deliver.doc.3": "NIS 2 measures checklist",
  "landing.deliver.doc.4": "Prioritised remediation plan",
  "landing.deliver.tl.0": "pay",
  "landing.deliver.tl.1": "crawl",
  "landing.deliver.tl.2": "≤ 24 h",
  "landing.deliver.tl.3": "inbox",

  "landing.footer.product": "Product",
  "landing.footer.legalHeading": "Legal",
  "landing.footer.contact": "Contact",
  "landing.footer.rights": "© {year} Codeforwhat*. All rights reserved.",
  "landing.footer.status": "Evidence sealed locally",
  "landing.footer.place": "Built and operated in Berlin, Germany.",
  "landing.footer.cookies": "Cookies",
  "landing.footer.compliance": "Compliance register",
  "landing.footer.optout": "Do Not Sell or Share",
  "landing.footer.price":
    "{price} all taxes included. Delivery within 24 hours to the address you give. Questions before you order:",
  "landing.footer.note":
    "Codeforwhat. The audit reads public pages only and never submits a form, signs in, or types into a field.",

  "landing.preview.badge": "Non-conforming",
  "landing.preview.aria": "Overall score {score} out of 100",
  "landing.preview.score":
    "Overall score across the instruments your hosting makes binding.",
  "landing.preview.caption": "A real finished dossier.",
  "landing.preview.open": "Open the full report",
  "landing.preview.tabs.aria": "The dossier, in three moments",
  "landing.preview.tab.0": "Score",
  "landing.preview.tab.1": "A finding",
  "landing.preview.tab.2": "The seal",
  "landing.preview.finding.severity": "Critical",
  "landing.preview.finding.title": "Storage before any consent record existed",
  "landing.preview.finding.body":
    "Measured in a browser that received no interaction at all: two storage keys were written and seven third-party requests left the page before the banner was answered.",
  "landing.preview.finding.label": "The observation behind it",
  "landing.preview.finding.evidence":
    "storage: RabbitCookie · requests: googletagmanager.com, google-analytics.com",
  "landing.preview.finding.cite":
    "A reviewer can confirm or reject this from the line above, which is the point of printing it.",
  "landing.preview.seal.0": "Observation",
  "landing.preview.seal.1": "Finding",
  "landing.preview.seal.2": "Score",
  "landing.preview.seal.note":
    "Every entry carries the hash of the one before it. Editing a finding breaks every link after it.",
  "landing.contrast.kicker": "The difference",
  "landing.contrast.heading": "A cookie banner is not an audit.",
  "landing.contrast.body":
    'Both get called "cookie compliance". One records that a button was pressed; the other measures what the site did before anybody pressed it.',
  "landing.contrast.a.title": "A consent banner records",
  "landing.contrast.a.0": "That a button was pressed",
  "landing.contrast.a.1": "Which categories were switched on",
  "landing.contrast.a.2": "A consent entry with a timestamp",
  "landing.contrast.a.3": "A tag that was held back",
  "landing.contrast.a.foot":
    "Enough to prove consent, and silent about everything that happened before it.",
  "landing.contrast.b.title": "This audit measures",
  "landing.contrast.b.0": "Requests that left before any consent existed",
  "landing.contrast.b.1": "The notice text against the cookies actually set",
  "landing.contrast.b.2": "Headers as sent, and the page as rendered",
  "landing.contrast.b.3": "Hosting, transfers and accessibility markers",
  "landing.contrast.b.foot":
    "Each with the observation behind it, sealed into one dossier.",
  "landing.contrast.note":
    "The two are not rivals: a banner is how consent is collected, and this is how the result is checked.",

  "landing.step.0.title": "You pay.",
  "landing.step.0.body":
    "The address and your email are attached to the payment itself, so an order cannot come apart from the person it belongs to.",
  "landing.step.1.title": "The crawl runs.",
  "landing.step.1.body":
    "A bounded crawl reads the public HTML, the response headers and DNS. Where a plain fetch is refused it re-reads the page in a browser, but nothing is clicked, typed or scrolled.",
  "landing.step.2.title": "Jurisdiction is settled first.",
  "landing.step.2.body":
    "Hosting IP, ASN and operator are resolved, and every instrument is gated on that country before a single finding is graded.",
  "landing.step.3.title": "The PDF arrives.",
  "landing.step.3.body":
    "Within 24 hours, at the address you gave. Five remediation documents are generated from your own findings.",

  "landing.limit.0":
    "Anything behind a login. Anything that appears only after someone interacts — that is inferred from source, not observed.",
  "landing.limit.1":
    "Colour contrast and target size need a rendered check. Markup alone cannot compute a colour.",
  "landing.limit.2":
    "Document obligations — the Article 30 record, the DPIA, the transfer impact assessment, NIS 2 risk measures — are invisible from outside. They are reported as manual work, never as failures.",
  "landing.limit.3":
    "Territoriality rests on hosting infrastructure. It is a strong default, not a substitute for your own establishment analysis.",

  "landing.fw.0.name": "GDPR and UK GDPR",
  "landing.fw.0.note":
    "Consent, lawful basis, processor disclosure, retention and data-subject rights.",
  "landing.fw.1.name": "ePrivacy and PECR",
  "landing.fw.1.note":
    "Whether tracking technology is set before it has been consented to — the Planet49 question.",
  "landing.fw.2.name": "European Accessibility Act",
  "landing.fw.2.note":
    "EN 301 549 and WCAG 2.1 AA: semantics, names, focus order, live regions.",
  "landing.fw.3.name": "Digital Services Act",
  "landing.fw.3.note":
    "Dark patterns, recommender transparency, notice and action mechanisms.",
  "landing.fw.4.name": "EU AI Act",
  "landing.fw.4.note":
    "AI systems, chatbots and profiling — disclosure duties and prohibited practices.",
  "landing.fw.5.name": "NIS 2",
  "landing.fw.5.note":
    "Security measures and incident reporting for entities in scope.",
  "landing.fw.6.name": "German DDG § 5",
  "landing.fw.6.note":
    "Impressum obligations for services available in Germany.",
  "landing.fw.7.name": "CCPA / CPRA",
  "landing.fw.7.note":
    "California notice, opt-out and sensitive-data rules. The thresholds a page cannot reveal are stated as a limitation, never assumed away.",
  "landing.fw.8.name": "LGPD",
  "landing.fw.8.note": "Brazilian legal bases and data-subject rights.",
  "landing.fw.9.name": "APAC baseline",
  "landing.fw.9.note":
    "Singapore PDPA, Thailand PDPA, Indonesia PDP Law and Japan APPI, gated on the same hosting evidence.",
  "landing.fw.10.name": "National and consumer instruments",
  "landing.fw.10.note":
    "The Cyber Resilience Act and the Unfair Commercial Practices Directive (EU), PIPEDA (Canada), the Swiss FADP, the Australian Privacy Act and APPs, POPIA (South Africa), PIPL (China), the US state privacy acts, COPPA and the Video Privacy Protection Act - each gated on its own territorial trigger.",

  "nav.trends": "Trends",
  "trends.title": "Score trends",
  "trends.empty":
    "No audits yet. Run the first one and every target's score history appears here.",
  "trends.open": "Open report",
  "trends.runs": "audits",
  "trends.removedOne": "1 removed",
  "trends.removedMany": "{n} removed",
  "trends.removedHint":
    "Removed from the store. The score is the reading the record carried when it was deleted, so it explains a gap in this row rather than counting towards it.",
  "trends.chartRemoved": "deleted record",
  "trends.schedule": "Schedule",
  "trends.interval": "Interval",
  "trends.next": "Next run",
  "trends.last": "Last run",
  "trends.remove": "Remove schedule",
  "trends.pause": "Pause",
  "trends.resume": "Resume",
  "trends.paused": "Paused",
  "trends.failed": "Last run failed",
  "trends.interval.6h": "Every 6 hours",
  "trends.interval.24h": "Daily",
  "trends.interval.168h": "Weekly",

  // ------------------------------------------------------------- invoices
  "nav.invoices": "Invoices",
  "nav.commerce": "Sales",
  "invoice.title": "Invoices",
  "invoice.intro":
    "Fill in the company details once, then issue the invoice for an audit the customer has paid for. The PDF is produced in this browser; nothing is uploaded.",
  "invoice.seller": "Your company",
  "invoice.sellerHint":
    "Printed as the issuer on every invoice and kept in this browser.",
  "invoice.buyer": "Billed to",
  "invoice.buyerHint": "The customer who paid for the audit.",
  "invoice.details": "Invoice details",
  "invoice.items": "Line items",
  "invoice.sellerName": "Legal name",
  "invoice.sellerAddress": "Address",
  "invoice.sellerEmail": "Email",
  "invoice.sellerPhone": "Phone",
  "invoice.sellerTaxId": "Tax / VAT number",
  "invoice.sellerBank": "Bank",
  "invoice.sellerIban": "IBAN",
  "invoice.sellerWebsite": "Website",
  "invoice.buyerName": "Customer or company",
  "invoice.buyerAddress": "Address",
  "invoice.buyerEmail": "Email",
  "invoice.buyerTaxId": "Tax / VAT number",
  "invoice.number": "Invoice number",
  "invoice.issued": "Issue date",
  "invoice.due": "Due date",
  "invoice.currency": "Currency",
  "invoice.vatRate": "VAT rate (%)",
  "invoice.notes": "Notes",
  "invoice.notesHint":
    "Payment terms, purchase order reference, or anything the customer should read on the page.",
  "invoice.itemDescription": "Description",
  "invoice.itemQuantity": "Qty",
  "invoice.unitPrice": "Unit price",
  "invoice.amount": "Amount",
  "invoice.addLine": "Add line",
  "invoice.removeLine": "Remove line",
  "invoice.subtotal": "Subtotal",
  "invoice.vat": "VAT",
  "invoice.total": "Total due",
  "invoice.download": "Download invoice (PDF)",
  "invoice.preparing": "Preparing invoice...",
  "invoice.missing":
    "The invoice needs your company name, the customer's name, and at least one line with a price.",
  "invoice.persisted": "The details stay in this browser after a reload.",
  "invoice.newDraft": "New invoice",
  "invoice.saved": "Saved as {file}",
  "invoice.failed": "The invoice could not be exported:",
  "invoice.documentTitle": "Invoice",
  "invoice.billTo": "Billed to",
  "invoice.payment": "Payment details",
  "invoice.footer": "Issued from the Sovereign Auditor console",
  "invoice.taxId": "Tax ID",
  "invoice.sellerFallback": "Your company",
  "section.scope": "Scope and exclusions",
  "scope.note":
    "Instruments known to the auditor and deliberately outside the scored set. Their exclusion is stated so a reader can tell an instrument that does not apply from one that was never examined.",
  "scope.assessed": "{count} instruments scored",
  "scope.status.in-force": "in force",
  "scope.status.pending": "pending",
  "scope.status.voluntary": "voluntary",
};

const tr: Dict = {
  "app.name": "Sovereign Auditor",
  "app.tagline":
    "Kanıtla yükümlü ekipler için mevzuat uyumluluğu ve web telemetrisi.",
  "app.description":
    "Genel erişime açık bir hedefi tarar, gerçekten nerede barındırıldığını çözümleyir ve onu bağlayan mevzuata göre değerlendirir: GDPR, ePrivacy, EAA, DSA, Yapay Zeka Yasası, NIS 2, DDG § 5, CCPA, UK GDPR, LGPD, APAC temel çerçevesi, Siber Direnç Yasası, PIPEDA, POPIA, PIPL, COPPA ve daha fazlası.",

  "field.target": "Hedef",
  "field.target.hint":
    "example.eu gibi bir alan adı ya da tam bir https:// adresi.",
  "field.region": "Değerlendirilecek yetki alanı",
  "field.region.hint":
    "İşletmenizin kurulu olduğu yeri seçin. Rapor, motorun bildiği her çerçeve yerine yalnızca sizi bağlayan düzenlemeleri uygular.",
  "sector.review.title": "Sektör incelemesi",
  "sector.review.intro":
    'Tarakamanın, {sector} sektörünün genel yükümlülüklere eklediği maddelerden görebildikleri. "Bulunamadı", okunan sayfalarda olmadığı anlamına gelir; sitenin hiç sunmadığı anlamına gelmez.',
  "sector.review.found": "bulundu",
  "sector.review.missing": "bulunamadı",
  "sector.review.review": "kişi gerekiyor",
  "field.sector": "İşletme hangi sektörde?",
  "field.sector.auto": "Belirtilmedi — yalnızca genel yükümlülükler",
  "field.sector.hint":
    "Sektör, raporun hangi ekleri taşıyacağını belirler. Burada isteğe bağlı: seçilmezse denetim yine çalışır ve rapor sektörün belirtilmediğini yazar.",
  "field.region.auto": "Otomatik — sitenin barındırıldığı yerden",
  "field.operator": "Denetçi",
  "field.operator.hint": "Kanıt mührüne işlenir. İsteğe bağlı.",
  "field.provider": "Sağlayıcı",
  "field.provider.hint":
    "Erişilebilirlik belgelerinin adına düzenleneceği kuruluş. Boş bırakılırsa motorun kendi adına düzenlenir.",
  "field.providerContact": "Sağlayıcı iletişimi",
  "field.providerContact.hint":
    "Okuyucunun sağlayıcının sitesindeki bir engeli bildireceği adres. Boş bırakılırsa denetçinin adresi kullanılır.",
  "field.placeholder": "https://ornek.com.tr",
  "action.audit": "Denetimi başlat",
  "action.running": "Denetiliyor",
  "action.newAudit": "Yeni denetim",
  "action.cancel": "Durdur",
  "action.exportPdf": "Dosyayı dışa aktar (PDF)",
  "order.language.title": "Sipariş dili: {language}",
  "order.language.body":
    "Bu dosya {language} dilinde satın alındı; PDF çıktısı ve aşağıdaki gönderim bu dilde basılır. Konsol kendi dilinizde kalır.",
  "order.language.bodyOwn":
    "Bu dosya {language} dilinde satın alındı; bu kopya konsolun dilinde basılıyor.",
  "order.language.override": "Konsolun dilini kullan",
  "order.language.restore": "Yeniden sipariş dilinde bas",
  "action.exporting": "PDF hazırlanıyor...",
  "action.exportFailed": "PDF dışa aktarılamadı:",
  "action.exportJson": "JSON olarak dışa aktar",
  "action.exportCsv": "CSV olarak dışa aktar",
  "action.verify": "Kanıt zincirini doğrula",
  "action.regenerate": "Yeniden oluştur",
  "action.copy": "Kopyala",
  "action.copied": "Kopyalandı",
  "action.generating": "Oluşturuluyor",

  "delivery.email": "Müşteri e-postası",
  "delivery.hint": "Dosya, e-postaya PDF olarak eklenir.",
  "delivery.send": "Dosyayı gönder",
  "delivery.sending": "Gönderiliyor...",
  "delivery.sent": "Şu adrese gönderildi:",
  "delivery.failed": "Dosya gönderilemedi:",

  "hud.title": "Tanılama ekranı",
  "hud.requestLog": "İstek zaman çizelgesi",
  "hud.engine": "Motor",
  "hud.noRequests": "Henüz istek gönderilmedi.",
  "hud.pages": "sayfa",
  "hud.blocks": "istek",
  "hud.elapsed": "geçen süre",

  "masthead.auditId": "Denetim kimliği",
  "masthead.finished": "Tamamlandı",
  "masthead.duration": "Süre",
  "masthead.issuedBy": "Yürüten",

  "pdf.letterhead": "Sovereign Auditor - düzenleyici uyum dosyası",
  "pdf.benchmark": "Son {count} dossienin medyanı: {median}/100",
  "pdf.preparedBy": "Hazırlayan: {provider}",
  "pdf.footer.brand": "{brand} - {id} - sayfa {page} / {pages}",
  "pdf.findings": "bulgu",
  "pdf.blocking": "Engelleyici bulgular",
  "pdf.noBlocking":
    "Toplanan kanıt kapsamında bağlayıcı mevzuatta başarısız kontrol tespit edilmedi.",
  "pdf.applicability": "Uygulanabilirlik",
  "pdf.regulator": "Düzenleyici",
  "pdf.maxExposure": "Azami yaptırım",
  "pdf.manualReview": "Manuel inceleme",
  "pdf.controls": "kontrol",
  "pdf.notFound": "bulunamadı",
  "pdf.detected": "tespit edildi",
  "pdf.noPreconsent": "tespit edilmedi",
  "pdf.signature": "İmza",
  "pdf.unknown": "bilinmiyor",
  "pdf.custom": "özel",
  "pdf.requests": "istek",
  "pdf.conducted": "Yürütüldü",
  "pdf.declaredRegion": "Beyan edilen yetki alanı",
  "pdf.hosting": "Barındırma",
  "pdf.engine": "Değerlendirme motoru",
  "pdf.engineValue": "Yerel sezgisel kural motoru",
  "pdf.bindingInstruments": "Bağlayıcı mevzuat",
  "pdf.transportBrowser": "tarayıcı",
  "pdf.transportHttp": "fetch",
  "pdf.disallows": "engel kuralı",
  "pdf.trackersIntro":
    "Taranan sayfalar {n} farklı üçüncü taraf kaynağı referans verdi. {m} sağlayıcı Birliği dışında yerleşiktir ve Bölüm V aktarım aracı gerektirir.",
  "pdf.footer": "Codeforwhat Sovereign Auditor - {id} - sayfa {page} / {pages}",

  "dossier.contents": "İçindekiler",
  "dossier.contentsNote":
    "Sayfa numaraları bu dosyaya aittir; her bölüm ayrıca PDF yer imlerinde de bulunur.",
  "dossier.readingKey": "Okuma anahtarı",
  "dossier.keyPass": "kontrol karşılandı",
  "dossier.keyWarn": "kısmen karşılandı",
  "dossier.keyFail": "karşılanmadı",
  "dossier.keyManual": "insan incelemesi gerekiyor",
  "dossier.summary": "Yönetici özeti",
  "dossier.summaryLead":
    "{host} 100 üzerinden {score} puan alıyor ({verdict}). {total} kontrolün {open} tanesi açık, bunların {blocking} tanesi engelleyici; {binding} bağlayıcı mevzuat söz konusu.",
  "dossier.priorities": "Önce neyi düzeltmeli",
  "dossier.topFindings": "En ağır bulgular önce",
  "dossier.scope": "Kapsam ve erişim",
  "dossier.page": "sayfa",
  "dossier.openControls": "açık kontrol",
  "dossier.coverage": "Bulunan sayfaların %{pct} kadarı okundu",
  "dossier.pagesRequested": "İstenen sayfa",
  "dossier.pagesRead": "Okunan sayfa",
  "dossier.pagesDiscovered": "Bulunan aday sayfa",
  "dossier.pagesSkipped":
    "{n} sayfa okunmadı: tarama sitenin sonunda değil, operatörün sayfa bütçesinde durur.",
  "dossier.pagesTable": "Okunan sayfalar, tarama sırasıyla",
  "dossier.colPage": "Sayfa",
  "dossier.colStatus": "Durum",
  "dossier.colTransport": "Erişim",
  "dossier.colSize": "Boyut",
  "dossier.colTime": "Süre",
  "dossier.colDepth": "Derinlik",
  "pdf.captureCites": "Bu görüntünün kanıt olduğu kontroller",
  "pdf.captureScope":
    "Hiçbir açık kontrol kanıtında bu sayfayı adlandırmıyor; görüntü, sayfanın gösterildiği gibi çizildiğinin kanıtı olarak duruyor.",
  "pdf.captureConsent":
    "Onay denetimi tarafından, hiçbir etkileşimden önceki ilk ve dokunulmamış ziyarette alındı - onay öncesi kontrollerin ölçüldüğü durum.",
  "pdf.captureReject":
    "Onay denetimi tarafından, ret kontrolüne basılıp sayfa yeniden yüklendikten sonra alındı: reddeden bir ziyaretçinin bir sonraki ziyaretinde gördüğü hâl.",
  "pdf.captureRejectControl": 'Basılan ret kontrolü: "{label}".',
  "pdf.captureRejectApplied":
    "Arayüz retden önce ekranda vardı ve sonrasında yok: ret yalnızca kaydedilmedi, uygulandı.",
  "pdf.captureRejectStillThere":
    "Retden sonra hâlâ ekranda bir onay kontrolü vardı: ret kaydedildi ama uygulanmadı.",
  "pdf.captureRejectUnseen":
    "İki durumda da yakalanan görünür alanda onay kontrolü çizilmemiş, yani bu görüntü afişin kaldırılmasını değil sayfayı gösteriyor; ölçüm istek kaydıdır.",
  "pdf.captureIdentical":
    "Yukarıdaki yakalamayla birebir aynı: sayfa, ardından gelen ziyarette de aynı şekilde çizildi.",
  "pdf.captureA11y":
    "Erişilebilirlik taramasında alındı: otomatik WCAG denetimlerinin üzerinde çalıştığı render edilmiş belge.",
  "pdf.captureTransport":
    "Taramanın tarayıcı aktarımı tarafından, sayfanın sunucudan geldiği hâliyle alındı.",
  "pdf.captureMissing":
    "Bu denetimin aldığı {m} görüntüden {n} tanesi burada basılmadı: onları tutan sunucudan okunamadılar ya da okunabilir bir görüntü değillerdi.",
  "pdf.captureNoneBrowser":
    "Hiçbir sayfa yakalanmadı: bu çalıştırmada sunucuda tarayıcı yoktu, yani her sayfa sunucunun gönderdiği HTML olarak okundu ve hiçbiri çizilmedi.",
  "pdf.captureNoneHeld":
    "Bu denetimde kayıtlı görüntü yok. Görüntü yalnızca tarayıcıyla okunan sayfalar için ve yalnızca operatörün deposu açıkken yazılır; bu yüzden buradaki boşluk sayfalar hakkında değil, depo hakkında bir olgudur.",
  "dossier.cookies": "Çerez envanteri",
  "dossier.cookiesLead":
    "{n} çerezin verildiği gözlendi; {third} tanesi üçüncü taraflara ait. Ad, ömür ve işaretler sunucunun ve işaretlemenin bildirdiği gibidir.",
  "dossier.noCookies":
    "Okunan sayfalarda hiç çerez verilmediği gözlendi. Bu, bu tarama hakkında bir tespittir; sitenin tamamı için bir onay değildir.",
  "dossier.colName": "Ad",
  "dossier.colParty": "Taraf",
  "dossier.colPurpose": "Amaç ipucu",
  "dossier.colLifetime": "Ömür",
  "dossier.colFlags": "İşaretler",
  "dossier.firstParty": "birinci taraf",
  "dossier.thirdParty": "üçüncü taraf",
  "dossier.session": "oturum",
  "dossier.days": "{n} g",
  "dossier.darkPatterns": "Karanlık desenler",
  "dossier.darkPatternsLead":
    "Tanınan dokuz baskı deseni; 100 en manipülatif olmak üzere {score} puan. Yalnızca tarayıcının işaretlemede görebildiği desenler sayılır; çeviri yorumu gerektiren metin sayılmaz.",
  "dossier.impressum": "Künye, § 5 DDG",
  "dossier.impressumLead":
    "Almanya'da sunulan hizmetler için gereken sağlayıcı kimliği; sitenin kendi bağlantı verdiği sayfaya göre denetlendi.",
  "dossier.impressumUrl": "Künye sayfası",
  "dossier.impressum.company": "Şirket adı",
  "dossier.impressum.address": "Posta adresi",
  "dossier.impressum.phone": "Telefon",
  "dossier.impressum.email": "E-posta",
  "dossier.impressum.register": "Ticaret sicili",
  "dossier.impressum.vat": "KDV numarası",
  "dossier.impressum.representation": "Yetkili temsilci",
  "dossier.timingLead":
    "Çalışmanın kendi faz zaman damgalarından ölçüldü, tahmin edilmedi.",
  "dossier.verify": "Bu dosyayı doğrula",
  "dossier.verifyLead":
    "Mühür, bu belgeye güvenmeden kontrol edilebilir: adresi açın ya da kodu okutun. Uç nokta zinciri yeniden hesaplar ve kök özeti karşılaştırır.",
  "dossier.verifyLink": "Doğrulama adresi",
  "dossier.qrCaption": "Doğrulamak için okutun",
  "dossier.method": "Yöntem ve yeniden üretilebilirlik",
  "dossier.methodLead":
    "Bu sayıları yeniden üretmek ya da itiraz etmek için gereken bilgi.",
  "dossier.methodVersion": "Dosya sürümü",
  "dossier.methodEngine": "Değerlendirme motoru",
  "dossier.methodPages": "Okunan / istenen sayfa",
  "dossier.methodDepth": "Ulaşılan tarama derinliği",
  "dossier.methodTransport": "Kullanılan erişim yolları",
  "dossier.methodLedger": "Kütük kaydı",
  "dossier.methodRules": "Kural kümesi (sürüm · kontrol)",
  "dossier.methodRoot": "Kanıt kökü",
  "dossier.notMeasured": "Ölçülmeyenler",
  "dossier.notMeasuredLead":
    "Açıkça yazıldı: sahip olduğundan fazla kapsam iddia eden bir rapor, kısa olandan kötüdür.",
  "dossier.manualOnly":
    "{n} kontrol makineyle karara bağlanamadı ve insan incelemesine açık bırakıldı.",
  "dossier.formsNotSubmitted":
    "Hiçbir form gönderilmedi, hiçbir alana yazı yazılmadı: gönderimden sonrası bu denetimin dışındadır.",
  "dossier.authenticated":
    "Kimlik doğrulaması gereken alanlara girilmedi; yalnızca kamusal yüzey tanımlandı.",
  "dossier.staticRead":
    "{n} sayfa JavaScript çalıştırılmadan okundu; bu sayfalarda betikle enjekte edilen telemetri burada görünmez.",
  "dossier.truncated": "{m} kayıttan {n} tanesi gösteriliyor.",
  "dossier.pattern.confirmshaming": "Onay utandırma",
  "dossier.pattern.forcedAction": "Zorunlu eylem",
  "dossier.pattern.visualInterference": "Görsel müdahale",
  "dossier.pattern.disguisedAds": "Gizlenmiş reklam",
  "dossier.pattern.preselection": "Ön seçim",
  "dossier.pattern.roachMotel": "Zor bırakma",
  "dossier.pattern.urgentLanguage": "Sahte aciliyet",
  "dossier.pattern.misleadingHierarchy": "Yanıltıcı hiyerarşi",
  "dossier.pattern.hiddenInformation": "Gizlenmiş bilgi",

  "phase.resolve": "DNS çözümleme ve yargı alanı",
  "phase.robots": "Tarayıcı ilkesi",
  "phase.headers": "HTTP yanıt başlıkları",
  "phase.crawl": "DOM taraması",
  "phase.scripts": "Betik ve izleyici analizi",
  "phase.consent": "Onay ve form doğrulaması",
  "phase.accessibility": "WCAG 2.1 AA işaretçileri",
  "phase.inspection": "Derin inceleme",
  "phase.regulatory": "Mevzuat eşleştirmesi",
  "phase.intelligence": "Zeka katmanı",
  "phase.seal": "Kriptografik mühürleme",
  "phase.pending": "Sırada",
  "phase.running": "Çalışıyor",
  "phase.done": "Tamamlandı",
  "phase.skipped": "Atlandı",
  "phase.failed": "Başarısız",

  "score.overall": "Genel",
  "score.binding": "bağlayıcı mevzuat",
  "score.manual": "karma doğrulama gerektiren kontrol",
  "score.blocking": "engelleyici bulgu",
  "score.outOf": "100 üzerinden",
  "overview.title": "Bir bakışta",
  "overview.description":
    "Puanın ardındaki ölçümler, hakkında yazılan metinden önce.",
  "overview.byVerdict": "Sonuca göre dağılım",
  "overview.bySeverity": "Kapsanmayan maddeler ciddiyete göre",
  "overview.coverage": "Okunan sayfalar",
  "outcome.ok": "Okundu",
  "overview.viaBrowser": "Tarayıcıda okundu",
  "overview.notRead": "Okunmadı",

  "verdict.pass": "Uyumlu",
  "verdict.warn": "Dikkat gerekiyor",
  "verdict.fail": "Uyumsuz",
  "verdict.unknown": "Belirlenemez",
  "verdict.na": "Kapsam dışı",

  "severity.critical": "Kritik",
  "severity.high": "Yüksek",
  "severity.medium": "Orta",
  "severity.low": "Düşük",
  "severity.info": "Bilgilendirme",

  "section.territoriality": "Egemen toprak ilkesi",
  "section.crawl": "Tarama",
  "section.timing": "Zaman nereye gitti",
  "crawl.note":
    "Tarayıcının ulaştığı sayfalar, derinliğe göre yerleşir. Üst sayfa tahmini URL yapısından çıkarılır — tarayıcı derinliği kaydeder, bağlantı kenarlarını değil.",
  "crawl.requested": "İstenen sayfa",
  "crawl.fetched": "Okunan sayfa",
  "crawl.robots": "robots.txt",
  "crawl.robotsRespected": "Var ve uyuldu",
  "crawl.robotsIgnored": "Var, ancak tarama kurallarının dışında devam etti",
  "crawl.robotsAbsent": "Sunulmuyor",
  "crawl.waf": "Kenar koruması",
  "crawl.blocked": "Tarama engellendi",
  "timing.note": "Denetimin ne kadar sürdüğü ve bu sürenin çoğunda ne yaptığı.",
  "timing.phases": "Denetim fazları",
  "timing.waterfall": "İstek şelalesi",
  "compare.title": "Önceki denetimle karşılaştırma",
  "compare.baseline": "Temel satır",
  "compare.score": "Puan",
  "compare.history": "Puan geçmişi",
  "compare.resolved": "Çözülen",
  "compare.introduced": "Yeni açık",
  "compare.changed": "Değişen",
  "compare.persisting": "Hâlâ açık",
  "compare.noChange": "İki denetim arasında hiçbir kontrol değişmedi.",
  "compare.ruleDrift":
    "Bu iki rapor farklı kural tablolarıyla kararlaştırıldı; aşağıdaki değişimin bir kısmı sitenin değil motorun. Kural kümesi",
  "compare.controlsChanged": "kontrol değişti",
  "drift.title": "Sitede değişenler",
  "drift.description":
    "Kontrol puanlarından değil gözlemlerden okunur: ortaya çıkan bir izleyici, kaldırılan bir başlık, ret düğmesi yeniden adlandırılan bir onay afişi.",
  "drift.none": "İki denetim arasında hiçbir gözlem değişmedi.",
  "drift.more": "Listelenmeyen {n} değişiklik daha",
  "drift.area.score": "Puan",
  "drift.area.tracker": "İzleyici",
  "drift.area.cookie": "Çerez",
  "drift.area.header": "Başlık",
  "drift.area.consent": "Onay",
  "drift.area.accessibility": "Erişilebilirlik",
  "drift.added": "eklendi",
  "drift.removed": "kaldırıldı",
  "drift.changed": "değişti",
  "a11yDocs.title": "Erişilebilirlik belgeleri",
  "a11yDocs.filedBy": "Düzenleyen: {name}.",
  "a11yDocs.filedByDefault":
    "Motorun kendi kuruluşu adına düzenleniyor — bu kayıtta sağlayıcı belirtilmemiş.",
  "action.deleteRecord": "Bu kaydı sil",
  "delete.confirm":
    "Bu denetim silinsin mi? Kayıt, ekran görüntüleri ve mührü motordan kaldırılır ve geri alınamaz.",
  "delete.action": "Kalıcı olarak sil",
  "delete.cancel": "Vazgeç",
  "delete.working": "Siliniyor…",
  "deleted.title": "Silinen kayıtlar",
  "deleted.description":
    "Bu motorun kaldırdığı kayıtlar, en yenisi başta. Kayıt, ekran görüntüleri ve mühürü artık yok; ne gittiğinin tek kaydı bu liste.",
  "deleted.empty": "Bu motorda hiç kayıt silinmedi.",
  "deleted.unavailable":
    "Silme günlüğü okunamadı. Bu, günlüğün boş olduğu anlamına gelmez.",
  "deleted.target": "Hedef",
  "deleted.score": "Puan",
  "deleted.taken": "Denetim",
  "deleted.when": "Silinme",
  "store.title": "Mağaza",
  "store.description":
    "Mağazayı boşaltmak her denetimi, ekran görüntülerini ve mührü kaldırır. Silme günlüğü kayıt başına bir satır tutar; denetimlerin kendisi geri getirilemez.",
  "store.backup": "Yedek indir ({n} kayıt)",
  "store.backupWorking": "Dosya hazırlanıyor…",
  "store.backupSaved": "{file} kaydedildi.",
  "store.clear": "Mağazayı boşalt ({n} kayıt)",
  "store.confirm":
    "{n} kaydın tamamı silinsin mi? Her denetim, ekran görüntüleri ve mührü motordan kaldırılır ve geri alınamaz.",
  "store.action": "{n} kaydın tamamını sil",
  "store.cancel": "Vazgeç",
  "store.working": "Boşaltılıyor…",
  "store.cleared": "{n} kayıt silindi. Aşağıdaki günlük her birini listeliyor.",
  "store.empty": "Mağaza boş; boşaltılacak bir şey yok.",
  "store.restore": "Yedeği geri yükle",
  "store.restoreWorking": "Geri yükleniyor…",
  "store.restoreHint":
    "Her kayıt, saklanmadan önce kendi mührüne karşı doğrulanır; doğrulamayı geçemeyen atlanır.",
  "store.restored": "Geri yüklendi {imported} · atlandı {skipped}",
  "store.restoreUncheckable":
    "{n} kayıt bu motorun elinde olmayan bir anahtarla mühürlenmiş. Zincirleri doğrulandı ama imzaları burada denetlenemiyor.",
  // Turkish does not mark the plural after a numeral: both counts read the
  // same sentence, spelled out because a missing key renders as itself.
  "store.restoreCaptures": "{n} görüntü geri yüklendi",
  "store.restoreCaptures.one": "{n} görüntü geri yüklendi",
  "store.restoreCapturesRefused": "{n} görüntü geri yüklenemedi:",
  "store.restoreCapturesRefused.one": "{n} görüntü geri yüklenemedi:",
  "a11yDocs.description":
    "Bu denetimin kendi ölçümlerinden üretilir, elle yazılmaz: VPAT biçiminde bir uygunluk raporu ve yayınlanabilir bir erişilebilirlik beyanı.",
  "a11yDocs.vpat": "Erişilebilirlik Uygunluk Raporu (VPAT)",
  "a11yDocs.vpatHint":
    "Her WCAG 2.2 A/AA ölçütü, bu denetimin ölçtüğü sonuçla, dayandığı kanıtla ve ölçülmeyen yerlerde açıkça “Değerlendirilmedi” notuyla. Tarayıcıdan PDF'e basılabilir.",
  "a11yDocs.statement": "Erişilebilirlik beyanı",
  "a11yDocs.statementHint":
    "Yayınlanabilir beyan: uygunluk durumu, erişilemeyen içerik, nasıl hazırlandığı, geri bildirim ve yaptırım. Doldurulması gereken alanları adıyla söyler.",
  "a11yDocs.working": "Hazırlanıyor…",
  "a11yDocs.error": "Belge üretilemedi.",
  "theme.label": "Görünüm",
  "theme.system": "Sistem",
  "theme.light": "Açık",
  "theme.dark": "Koyu",
  "rail.contents": "Bu sayfada",
  "action.exportSaved": "Dosya oluşturuldu.",
  "action.savedTo": "Kaydedildi",
  "action.downloadFallback": "İndirme başlamadıysa dosyayı buradan alın.",
  "score.byInstrument": "Enstrümana göre puan",
  "matrix.caption": "Enstrümeye ve ciddiyete göre uygunsuz bulgular",
  "matrix.instrument": "Enstrüman",
  "matrix.page": "Sayfa",
  "matrix.score": "Puan",
  "matrix.failures": "Geçemeyen denetimler",
  "matrix.total": "Toplam",
  "matrix.legend":
    "Koyu hücreler daha çok bulgu içerir. Nokta, hiç bulgu demektir.",
  "section.captures": "Render edilmiş görüntüler",
  "captures.note":
    "Tarayıcının gerçekten çizdiği görüntü, tarama sırasında alındı. Yalnızca gerçek tarayıcıyla okunan sayfalar bir görüntü üretir.",
  "captures.alt": "Sayfanın render edilmiş görüntüsü",
  "captures.provenance": "Çekildi {when} · {size} CSS px · sha256 {hash}",
  "captures.undated": "saat kaydedilmedi",
  "captures.unmeasured": "görüntü alanı ölçülmedi",
  "captures.redacted":
    "Kişisel veriler çekimden önce bulanıklaştırıldı ({count} işaret)",
  "captures.unseen": "Bulanıklaştırılmadı: {count} çerçevenin metni okunamadı",
  // Turkish does not mark the plural after a numeral, so both counts read the
  // same sentence — spelled out anyway, because a missing key renders as itself.
  "captures.unseen.one":
    "Bulanıklaştırılmadı: {count} çerçevenin metni okunamadı",
  "section.infrastructure": "Barındırma altyapısı",
  "section.frameworks": "Değerlendirilen mevzuat",
  "section.findings": "Bulgular",
  "section.trackers": "Üçüncü taraf telemetrisi",
  "section.notice": "Bildirim içeriği, Madde 13 ve 14",
  "notice.explainer":
    "Aşağıdaki her madde, GDPR'nin Madde 13'inin (veri, ilgili kişiden alınmamışsa Madde 14) gizlilik bildiriminde bulunmasını zorunlu kıldığı bir açıklamadır. Denetim bildirimin kendisini okuyup her maddeyle eşleştirdi; eşleşme bulunduğunda eşleşen cümle gösterilir.",
  "notice.article": "Madde",
  "notice.requirement": "Zorunlu açıklama",
  "notice.found": "Bulundu",
  "notice.caption":
    "Gizlilik bildiriminin GDPR Madde 13 ve 14 açıklama listesine göre tamlığı",
  "notice.notFetched":
    "Erişilebilir bir gizlilik bildirimi sayfası yoktu; bu nedenle Madde 13 listesi kontrol edilemedi. Bu, bildirimin eksik olduğu anlamına gelmez; okunacak bildirim bulunmadığı anlamına gelir.",

  "section.serviceSurface": "Makineye dönük yüzey",
  "surface.explainer":
    "Bir spesifikasyonun hizmetin yayınlaması gerektirdiği yollar, denetlenen kök adresine doğru kimliksiz GET istekleriyle okunur. Ziyaretçinin tarayıcısının hiç istemediği şey budur, bu nedenle üzerindeki tarama bunu göremez: bir site kusursuz bir bildirime ve aynı zamanda yetkilendirme uç noktasındaki açık bir yönlendirmeye sahip olabilir. Geçerli bir istemci kimliği gerektiren bir yetkilendirme sunucusu yine de kendi hata işlemesiyle yanıt verir ve bu bir kanıttır.",
  "surface.reachable": "Yayınlanan well-known yolları",
  "surface.securityTxt": "security.txt (RFC 9116)",
  "surface.securityTxtExpired": "Yayınlandı, ancak süresi doldu",
  "surface.oidc": "OIDC keşif belgesi",
  "surface.pkce": "PKCE S256 duyuruldu",
  "surface.pkceMissing": "Duyurulmadı",
  "surface.redirectUri": "redirect_uri doğrulaması",
  "surface.redirectRejected": "Kayıtlı olmayan redirect_uri reddedildi",
  "surface.redirectAccepted": "Kaydetmediği bir redirect_uri kabul edildi",
  "surface.errorLeak": "Uygulama ayrıntısı sızdıran hata yanıtları",
  "surface.discovery": "Keşif belgesi",
  "surface.riskyGrants": "Bunlar tek başına bir bulgu olan izin türleri",
  "surface.leakDetail": "Yanıtında uygulama ayrıntısı taşıyan yollar",
  "surface.unavailable": "Makineye dönük yüzey ölçülmedi:",
  "surface.notMeasured":
    "Bu kayıt makineye dönük yüzey denetiminden önce oluşturuldu, bu nedenle hiçbir okuma ileri sürülmez. Bu kanıt yokluğudur, yokluk kanıtı değildir.",
  "section.inspection": "Derin inceleme",
  "inspection.explainer":
    "Bildirimin vaat ettikleri, formların istedikleri ve taşıma katmanının koruyacakları — yayımlanmış bir iddianın, onu destekleyen ya da çürüten ölçümle yan yana konduğu katman.",
  "inspection.notMeasured":
    "Bu kayıt derin inceleme katmanından önce oluşturuldu, bu nedenle hiçbir okuma ileri sürülmez. Bu kanıt yokluğudur, yokluk kanıtı değildir.",
  "inspection.claims": "Bildirim iddiaları ile ölçülen davranış",
  "inspection.noClaims":
    "Taranan bildirim sayfalarında değerlendirilebilir bir iddia bulunamadı. Ya bildirime ulaşılamadı ya da bildirim bu denetimin sınayabileceği bir ifade içermiyor.",
  "inspection.claim": "Bildirimdeki iddia",
  "inspection.measured": "Ölçülen",
  "inspection.status": "Durum",
  "inspection.contradicted": "Çelişiyor",
  "inspection.consistent": "Tutarlı",
  "inspection.unclear": "Belirlenemedi",
  "inspection.cookieTable": "Bildirilen çerez tablosu ile gözlenen çerezler",
  "inspection.cookieTableMissing":
    "Bildirim sayfalarında okunabilir bir çerez tablosu yoktu; bu nedenle bildirilen adlar yanıtların set ettikleriyle karşılaştırılamadı. Düz metin açıklamaları envantere çevrilmez.",
  "inspection.cookieTableUnmeasured":
    "Bu kayıt çerez tablosu karşılaştırmasından önce oluşturuldu, bu nedenle hiçbir okuma ileri sürülmez. Bu kanıt yokluğudur, yokluk kanıtı değildir.",
  "inspection.cookieClean":
    "Yanıtların set ettiği her çerez yayımlanan tabloda yer alıyor; ömrü ve amacı tablonun söylediğiyle uyuşuyor.",
  "inspection.cookie": "Çerez",
  "inspection.cookieDeclared": "bildirilen",
  "inspection.cookieObserved": "gözlenen",
  "inspection.cookieFinding": "Bulgu",
  "inspection.cookieUndeclared": "bildirilmemiş",
  "inspection.cookieDuration": "ömür",
  "inspection.cookiePurpose": "amaç",
  "inspection.cookieUnverified": "doğrulanmamış",
  "inspection.categoryParity": "Bildirim kategorileri ile afişin anahtarları",
  "inspection.category": "Kategori",
  "inspection.categorySides": "Bildirim / afiş",
  "inspection.categoryDeclared": "bildirilen kategori",
  "inspection.categoryOffered": "afişteki anahtar",
  "inspection.categoryNotOffered": "anahtar sunulmamış",
  "inspection.categoryUnusedKey": "açıklanmayan anahtar",
  "inspection.categoryObserved": "gözlemlendi, anahtar yok",
  "inspection.categoryClean":
    "Bildirim tablosunun belirttiği her kategorinin afişte bir anahtarı var ve afiş, tablonun söz etmediği bir amaç için onay istemiyor.",
  "inspection.categoryUnmeasured":
    "Bu kayıt kategori karşılaştırmasından önce oluşturuldu, bu nedenle hiçbir okuma ileri sürülmez. Bu, kanıt yokluğudur; yokluk kanıtı değildir.",
  "inspection.categorySourceRendered": "Anahtarlar, işlenmiş afişten okundu.",
  "inspection.categorySourceMarkup": "Anahtarlar, sunulan HTML'den okundu.",
  "inspection.transport": "Taşıma ve politika duruşu",
  "inspection.cspGrade": "CSP notu",
  "inspection.cspNone": "Politika yayınlanmıyor",
  "inspection.defects": "zayıflık",
  "inspection.integrity": "Alt kaynak bütünlüğü",
  "inspection.scripts": "SRI taşıyan betik",
  "inspection.stylesheets": "SRI taşıyan stil dosyası",
  "inspection.integrityValue":
    "{styles} çapraz kaynaklı stil dosyasının {stylesWithSri} tanesi bütünlük özeti taşıyor.",
  "inspection.unprotectedHosts": "SRI olmadan betik sunan adresler:",
  "inspection.certificate": "Sunulan sertifika",
  "inspection.certValidTo": "Geçerlilik sonu",
  "inspection.certProtocol": "TLS sürümü",
  "inspection.certMissing": "Okunamadı",
  "inspection.action": "Hedef",
  "inspection.daysShort": "gün kaldı",
  "inspection.mixedContent": "HTTPS sayfada düz HTTP alt kaynakları:",
  "inspection.none": "Yok",
  "inspection.forms": "Formlar ve yanıtların gideceği yer",
  "inspection.noForms":
    "Taranan sayfalarda form bulunamadı; yani herkese açık yüzeyde yazılı veri isteyen bir alan yok.",
  "inspection.form": "Form",
  "inspection.fields": "Alanlar",
  "inspection.sensitive": "Hassas sınıflar",
  "inspection.notes": "Notlar",
  "inspection.thirdPartyAction": "Üçüncü taraf bir kök adrese gönderiyor",
  "inspection.consentControl": "Onay denetimi var",
  "section.consent": "Onay durumu",
  "section.accessibility": "Erişilebilirlik işaretçileri",
  "section.evidence": "Kanıt defteri",
  "section.recordIntegrity": "Kayıt bütünlüğü",
  "recordIntegrity.note":
    "Bir yedekten bu dossiere işlenmeye çalışılan her görsel, mühürlü kaydın beyan ettiği özetle karşılaştırılır. Reddedilenler buraya, dossiere ve o yaşadığı sürece yazılır.",
  "recordIntegrity.one": "1 görsel işleme girişimi reddedildi.",
  "recordIntegrity.many": "{n} görsel işleme girişimi reddedildi.",
  "recordIntegrity.outsideSeal":
    "Bu satırlar mühürlü kaydın yanında durur, içinde değil: mühür denetimi kapsar ve kayda ekleme yapmak onu denetlenebilir kılan özeti bozar.",
  "section.deletionHistory": "Silme geçmişi",
  "deletionHistory.note":
    "Bu motorun bu siteden sildiği önceki dosyalar. Bulguları ve görüntüleri onlarla birlikte gitti; ne olduklarının tek kaydı aşağıdaki tarihler.",
  "deletionHistory.one": "Bu siteden 1 önceki dosya silindi.",
  "deletionHistory.many": "Bu siteden {n} önceki dosya silindi.",
  "deletionHistory.outsideSeal":
    "Bu geçmiş mühürlü dosyanın içinde değil, yanında tutulur: dosyaya sonradan eklenen bir satır mührün kapsadığı özeti değiştirirdi. Mührün kefil olduğu şey ile önceki dosyalara ne olduğu iki ayrı beyandır; bu ikincisidir.",
  "section.remediation": "İyileştirme paketi",
  "section.intelligence": "Analiz",
  "section.limitations": "Bu denetimin göremediği şeyler",
  "section.history": "Bu oturumdaki son denetimler",

  "territoriality.hosting": "Barındırma ülkesi",
  "territoriality.confidence": "Güven düzeyi",
  "territoriality.declaredLabel": "Beyan edilen yetki alanı",
  "territoriality.declared":
    "Operatör, raporun {region} yetki alanına göre yazılmasını beyan etti. Bağlayıcı küme bu beyanı izler; barındırma konumu ({hosting}) kuruluş yeri değil, altyapı bilgisi olarak kaydedilir.",
  "territoriality.binding": "Bağlayıcı kabul edilen",
  "territoriality.excluded": "Gerekçesiyle dışlanan",
  "territoriality.principle": "Uygulanan ilke",
  "territoriality.note":
    "Bir mevzuat, hizmet ilgili makamın yetki alanında bulunuyorsa bağlayıcı kabul edilir. Bu çemberin dışındaki mevzuat, kendi territoriter tetikleyicisi notuyla çapraz referans olarak raporlanır; çünkü hiç kimsenin test etmediği bir çerçeveyi dışlamak denetimin kendisinde bir eksikliktir.",

  "infra.ip": "Adres",
  "infra.asn": "Otonom sistem",
  "infra.operator": "Operatör",
  "infra.country": "Ülke",
  "infra.region": "Bölge",
  "infra.resolver": "Çözümleyici",
  "infra.nameservers": "Ad sunucuları",
  "infra.mail": "E-posta kimlik doğrulaması",
  "infra.tls": "Taşıma",
  "infra.reverse": "Ters DNS",

  "headers.title": "Güvenlik başlıkları",
  "headers.hsts": "HSTS",
  "headers.csp": "Content-Security-Policy",
  "headers.xfo": "X-Frame-Options",
  "headers.referrer": "Referrer-Policy",
  "headers.xcto": "X-Content-Type-Options",
  "headers.permissions": "Permissions-Policy",
  "headers.cookies": "Verilen çerezler",
  "headers.securityTxt": "security.txt (RFC 9116)",
  "headers.absent": "yok",
  "headers.present": "var",
  "headers.valid": "geçerli",
  "common.yes": "Evet",
  "common.no": "Hayır",
  "common.none": "Hiç",
  "common.more": "+{n} tane daha",
  "accessibility.explainer":
    "Statik okumayla gerçekten görülebilen işaretlerden hesaplanır: dil, başlık, alternatif metin, etiket, yakınlaştırma, odak ve açıklama sayfasının varlığı. Çekilen her sayfada okunup tek bir kümede birleştirilir; bu nedenle tek bir sayfadaki kusur hizmete karşı sayılır. Bir uygunluk beyanı değildir.",

  "accessibility.pageBreakdown": "Sayfa sayfa okumalar",

  "accessibility.pageBreakdownNote":
    "Her satır bir sayfanın kendi işaretçi kümesidir. Ağırlıklar yeniden ölçeklenir, böylece hiçbir sayfa kendi başına taşıyamayacağı site geneli bir açıklamanın eksikliğinden puan kaybetmez. Bu yüzden bu sayılar yukarıdaki site puanına karşı değil, altında okunur.",

  "accessibility.zoomOk": "Yakınlaştırma serbest",
  "accessibility.zoomBlocked": "Viewport meta ile engellenmiş",
  "accessibility.focusOk": "Odak göstergesi yerinde",
  "accessibility.focusSuppressed": "Odak göstergesi bastırılmış",

  "consent.banner": "Onay arayüzü",
  "consent.library": "Platform",
  "consent.accept": "Kabul denetimi",
  "consent.reject": "Reddetme denetimi",
  "consent.rejectProbe": "Reddedildi, yeniden ölçüldü",
  "consent.rejectHonoured":
    "Reddedildi — gerekli olmayan üçüncü taraf isteği çalışmadı",
  "consent.rejectIgnored":
    "Reddedildi — {count} gerekli olmayan üçüncü taraf isteği yine de çalıştı",
  "consent.rejectNotExercised":
    "Reddetme pasifi tıklanabilir bir düğme bulamadı",
  "consent.rejectNotRun": "Reddetme pasifi çalışmadı",
  "a11y.axe.title": "Tarayıcıda ölçülen (axe-core)",
  "a11y.axe.rule": "Kural",
  "a11y.axe.criterion": "WCAG",
  "a11y.axe.impact": "Etki",
  "a11y.axe.nodes": "Öğe",
  "a11y.axe.target": "İlk başarısız hedef",
  "a11y.axe.none":
    "İhlal yok — render edilen sayfa axe-core'ın çalıştırdığı her otomatik WCAG 2.2 AA denetiminden geçti.",
  "a11y.axe.notRun": "Otomatik tarama bu denetimde çalışmadı",
  "share.loading": "Bağlantı açılıyor…",
  "share.missing.title": "Bu bağlantı geçerli değil",
  "share.missing.body":
    "Kapatılmış ya da başka bir sunucuda oluşturulmuş olabilir. Bir paylaşım bağlantısı yalnızca onu oluşturan denetimde açılır.",
  "share.expired.title": "Bu bağlantının süresi doldu",
  "share.expired.body":
    "Paylaşım bağlantılarının sabit bir ömrü var; bir dossie iletilen bir e-postada sonsuza kadar okunabilir kalmasın. Gönderen kişiden yenisini isteyin.",
  "share.action": "Salt-okunur bağlantı paylaş",
  "share.created":
    "Bu bağlantıya sahip herkes dosyayı okuyabilir — hesap yok, anahtar yok. İstediğiniz zaman kapatabilirsiniz.",
  "share.copy": "Kopyala",
  "share.copied": "Kopyalandı",
  "share.revoke": "Kapat",
  "share.unavailable":
    "Paylaşım kendi kendine barındırılan denetimi gerektirir — bu statik sunucu paylaşılacak kayıt tutmaz.",
  "verify.title": "Bu dosya mühürlü olan mı?",
  "verify.body":
    "Dosyada basılı denetim kimliğini girin; ledger zinciri kendi girdilerinden yeniden hesaplanır — kanıt bölümünün anlattığı denetim, bu sunucudaki kayda karşı çalıştırılır.",
  "verify.label": "Denetim kimliği",
  "verify.placeholder": "audit_…",
  "verify.button": "Doğrula",
  "verify.checking": "Kontrol ediliyor…",
  "verify.valid": "Geçerli — zincir mühürle eşleşiyor",
  "verify.invalid": "Geçersiz — zincir eşleşmiyor",
  "verify.target": "Hedef",
  "verify.finished": "Tamamlandı",
  "verify.score": "Puan",
  "verify.chain": "Zincir",
  "verify.entries": "girdi",
  "verify.rootLabel": "Dosyadaki ek kökü (isteğe bağlı)",
  "verify.rootPlaceholder": "a1b2c3d4e5f6a7b8…",
  "verify.rootHint":
    "Elle doğrulama ekinin yanında basılan kök. İlk karakterler yeterli; sayfa bunları bu kaydın tuttuğu kökle karşılaştırır.",
  "verify.rootMatches": "Uyuşuyor — kâğıttaki kök bu kaydın eki",
  "verify.rootDiffers": "Uyuşmuyor — kâğıttaki ek bu kaydın eki değil",
  "verify.annex": "Elle doğrulama eki",
  "verify.annexNone": "kayıt yok",
  "verify.annexSeal": "Ek mührü",
  "verify.annexIntact": "Sağlam — kayıtlar ek köküyle uyuşuyor",
  "verify.annexBroken": "Bozuk — kayıtlar ek köküyle uyuşmuyor",
  "verify.annexRoot": "Ek kökü",
  "verify.annexBrokenNote":
    "Yukarıdaki kayıt doğrulanıyor, ama yanında tutulan elle doğrulamalar kendi mührüyle uyuşmuyor. Birisi bir kaydı girdikten sonra değiştirmiş ya da silmiş; yani bir PDF'te basılan ek, bu kaydın tuttuğu ek değil.",
  "verify.missing":
    "Bu sunucuda bu kimlikte bir denetim yok. Bir doğrulama sayfası yalnızca erişebildiği kayıtlara cevap verir — statik bir sunucuda bu, kendi kendine barındırılan denetimin arkasında olmadığı anlamına gelir.",
  "consent.parity": "Reddetme dengesi",
  "consent.granular": "Amaç bazlı seçim",
  "consent.withdrawal": "Geri çekme yolu",
  "consent.policy": "Çerez bilgilendirmesi",
  "consent.preconsent": "Onay öncesi depolama",
  "consent.suspicious": "Gözlemlenen örüntüler",

  "consent.timingHeading": "Ölçülen onay öncesi zamanlama",
  "consent.timingNote":
    "Sayfa yalıtılmış bir tarayıcı bağlamında iki kez yüklendi: bir kez hiç dokunulmadan, bir kez de bildirim kapatıldıktan sonra. Birinci listedeki istekler, herhangi bir onay etkileşimi olmadan gönderildi.",
  "consent.timingBefore":
    "Herhangi bir etkileşim öncesindeki zorunlu olmayan istekler",
  "consent.timingAfter": "Yalnızca onaydan sonra çalışan istekler",
  "consent.timingNone": "Hiç",
  "consent.timingUnmeasured":
    "Onay öncesi zamanlama ölçümü yapılmadı; bu nedenle çerezlerin zamanlaması doğrulanmadı, uyumlu bulunmadı.",
  "consent.none": "Onay arayüzü bulunamadı.",

  "leak.heading": "Onay öncesi sızıntı",
  "leak.note":
    "Aynı sorunun üç ölçümü: site izin almadan önce bir şey yaptı mı? Her ölçüm, geçmişi olmayan yalıtılmış bir tarayıcıda alındı.",
  "leak.before": "Herhangi bir etkileşimden önce",
  "leak.afterReject": "Ret sonrasında",
  "leak.gpc": "Sec-GPC: 1 gönderildiğinde",
  "leak.none": "Zorunlu olmayan hiçbir şey",
  "leak.requests": "{n} istek",
  "leak.cookies": "{n} çerez",
  "leak.gpcHonored": "Sinyal sonrasında zorunlu olmayan hiçbir şey çalışmadı",
  "leak.gpcIgnored":
    "Sinyal yok sayıldı, oysa bildirim buna uyacağını söylüyor: {n} istek ve {m} çerez.",
  "leak.gpcUnpromised":
    "Sinyal burada dikkate alınmıyor ve bildirim de buna uyacağını söylemiyor: {n} istek ve {m} çerez.",
  "leak.unmeasured": "Bu kayıtta ölçülmedi.",

  "trackers.vendors": "tedarikçi",
  "trackers.transfers": "Aktarım yüzeyleri",
  "trackers.establishment": "Kuruluş yeri",
  "trackers.purpose": "Amaç",
  "trackers.category": "Kategori",
  "trackers.requests": "İstek",
  "trackers.empty": "Taranan sayfalar üçüncü taraf bir kaynak referans etmedi.",

  "trackers.seenLive": "canlı görüldü",
  "trackers.runtimeExplainer":
    "Tarayıcının istek kaydında görünenlerde canlı görüldü damgası var; yalnızca işaretlemede (markup) bildirilenlerde yok. Bir komut dosyası pikseli enjeksiyonu sonradan çalıştığı için statik okuma onu göremez. Damgasız bir tedarikçi, denetimin izleyemediği tedarikçidir.",

  "findings.all": "Tümü",
  "findings.manual": "Manuel",
  "findings.article": "Madde",
  "findings.evidence": "Kanıt",
  "findings.remediation": "İyileştirme",
  "findings.spamOmitted":
    "{n} çözülemeyen satır — kayıtta duruyor, burada atlandı.",
  "findings.manualOnly": "Manuel doğrulama gerekli",
  "findings.byVerdict": "Sonuca göre filtrele",
  "findings.bySeverity": "Ciddiyete göre filtrele",
  "findings.empty": "Bu kategoride bulgu yok.",
  "section.attestation": "Elle doğrulama",
  "attestation.note":
    "Yirmi üç kontrol dışarıdan karara bağlanamıyor; motor bunları değerlendirilmemiş olarak bildirip paydadan düşürüyor. Bir kişinin gerçekte neyi test ettiğini kaydetmek, mühürlü kaydı hiç değiştirmeden bu kontrolleri geri kazandırıyor.",
  "attestation.pdfLead":
    "Ek, mühürlü kaydın yanında kendi zinciriyle tutulur: aşağıdaki kayıtlar taramadan sonra bir kişi tarafından girildi, bu yüzden motorun imzaladığı sayıya eklenmez, ikinci skor olarak basılır.",
  "attestation.pdfAttestedNote":
    "Mühürlü skor artı bir kişinin doğruladığı {n} kontrol. İki sayı hiçbir zaman birleştirilmez.",
  "attestation.pdfCheck":
    "Bu eki kaydın doğrulandığı aynı adreste kontrol edin:",
  "attestation.pdfSeal": "Ek kökü",
  "attestation.pdfUnsigned": "Ek mührü yok",
  "attestation.pdfEvidence": "Ek ile birlikte saklanan {n} kanıt dosyası.",
  "pdf.continued": "(devam)",
  "pdf.tableContinued": "Önceki sayfadan devam ediyor",
  "attestation.pdfUnreadable":
    "Bu dosya basılırken motora elle doğrulama eki sorulamadı, bu yüzden ek bu kopyada yer almıyor. Yukarıdaki ölçülen puan bundan etkilenmez; aşağıdaki doğrulama adresi eki motorun tuttuğu hâliyle bildirir.",
  "attestation.measured": "Motorun ölçtüğü",
  "attestation.measuredNote":
    "Mühürlü kaydın skoru. Aşağıya yazılan hiçbir şey bu sayıyı değiştirmez.",
  "attestation.withAttestations": "Elle kanıtla birlikte",
  "attestation.attested": "Doğrulandı",
  "attestation.pending": "{n} kontrol hâlâ bir kişiyi bekliyor",
  "attestation.intact": "Ek mührü sağlam",
  "attestation.broken": "Ek mührü kayıtlarıyla uyuşmuyor",
  "attestation.counts": "{total} kontrolden {n} tanesi kayıtlı",
  "attestation.result": "Sonuç",
  "attestation.method": "Yöntem (nasıl test edildi)",
  "attestation.sample": "Örnek (ne test edildi)",
  "attestation.who": "Test eden",
  "attestation.noteField": "Not",
  "attestation.required":
    "Yöntem, örnek ve isim zorunlu: bunlar olmadan bir sonuç tekrarlanamaz.",
  "attestation.add": "Doğrula",
  "attestation.edit": "Düzenle",
  "attestation.save": "Doğrulamayı kaydet",
  "attestation.remove": "Kaldır",
  "attestation.failed": "Doğrulama kaydedilemedi.",
  "attestation.empty": "Bu denetimde elle sonuç gerektiren kontrol yok.",
  "attestation.unavailable":
    "Doğrulamalar motorda saklanıyor; bu derlemede kaydedilecek bir yer yok. Elle sonuç kaydetmek için denetimi çalışan bir motora karşı çalıştırın.",
  "triage.label": "Karar",
  "triage.open": "Açık",
  "triage.accepted": "Kabul edildi",
  "triage.fixed": "Düzeltildi",
  "triage.dismissed": "Bulgu değil",
  "triage.reason": "Gerekçe (kararla birlikte saklanır)",
  "triage.owner": "Sorumlu",
  "triage.due": "Termin",
  "triage.save": "Kararı kaydet",
  "triage.cancel": "Vazgeç",
  "triage.failed": "Karar kaydedilemedi. Motoru kontrol edip yeniden deneyin.",

  "landing.faq.heading": "Ödemeden önce sorulanlar",
  "landing.faq.body":
    "Altı cevap; satış sayfalarının genelde kaçındığı sorular dahil.",
  "landing.faq.0.q": "Denetim hiçbir şey bulmazsa ne olur?",
  "landing.faq.0.a":
    "Dossie yine gelir: neyin ölçüldüğü, sunucunuzun gönderdiği başlıklar, kurduğu çerezler, hangi enstrümanların geçerli olduğu ve her bulgunun dayandığı gözlem. Temiz sonuç, gösterebileceğiniz tarihli bir kanıttır; bir denetçinin ya da müşterinin istediği tam olarak budur.",
  "landing.faq.1.q": "Bu bir hukuki görüş mü?",
  "landing.faq.1.a":
    "Hayır, kanıttır. Her bulgu enstrümanı, dayandığı gözlemi ve düzeltmeyi adıyla söyler; yetkin bir gözden geçiren onaylar ya da reddeder. Dossie göremediklerini de yazar, çünkü kapsamını abartan bir araç boşluğu kabul edenden kötüdür.",
  "landing.faq.2.q": "Denetim sitemde bir şeyi değiştirir mi?",
  "landing.faq.2.a":
    "Hayır. Sınırlı sayıda GET isteği gönderir, giriş sayfasının ötesinde robots.txt'e uyar, hiçbir form göndermez, hiçbir alana yazmaz. Düz bir isteği reddeden sayfalar yerel bir tarayıcıda, ziyaretçinin tarayıcısı gibi yeniden okunur ve alınan sayfaların ekran görüntüsü alınır.",
  "landing.faq.3.q": "Verim nerede ve ne kadar süre saklanıyor?",
  "landing.faq.3.a":
    "Dossie, üçüncü taraf bir analiz servisinde değil, operatörün kendi motorunda durur ve verdiğiniz adrese postalanır. Ödeme verisi ödeme sağlayıcısında kalır. Silme talep ettiğinizde kayıt ve ekran görüntüleri kaldırılır, silme işlemi de günlüğe yazılır.",
  "landing.faq.4.q": "Şirket adım ve KDV numaramla fatura alabilir miyim?",
  "landing.faq.4.a":
    "Evet. İkisi de sipariş formunda, isteğe bağlı; ödemeyle birlikte taşınır ve faturaya basılır. 29,99 € fiyatı KDV dahildir.",
  "landing.faq.5.q": "Dossie hiç gelmezse ne olur?",
  "landing.faq.5.a":
    "erdalbirinci@gmail.com adresine yazın. Hedefe ulaşılamadıysa ya da dosya gelmediyse denetim yeniden çalıştırılır veya ödeme iade edilir; geciken bir dossie teslim edilmiş sayılmaz.",

  "precheck.kicker": "Ücretsiz kontrol",
  "precheck.heading": "Ödemeden önce sayfalarınızın ne söylediğini görün",
  "precheck.body":
    "Dossie'yi yazan motorun aynısı tek bir sayfayı okur ve o tek yanıttan kanıtlayabildiği üç şeyi söyler. Bu, denetimin bir parçasıdır ve öyle anlatılır: tarama yok, onay ölçümü yok, defter yok. Tam koşu üçünü de ekler.",
  "precheck.label": "Web sitesi",
  "precheck.button": "Ücretsiz kontrolü çalıştır",
  "precheck.running": "Okunuyor…",
  "precheck.error": "Bu bir site adresine benzemiyor.",
  "precheck.unavailable":
    "Kontrol motora şu anda ulaşamadı. Sipariş formu çalışmaya devam ediyor; buradan verilen denetim operatörün kendi motorunda koşar.",
  "precheck.limit":
    "Koşu başına tek istek, ziyaretçi başına dakikada birkaç kez. Hesap yok, e-posta yok, hiçbir şey saklanmaz.",
  "precheck.self": "Bu sayfada çalıştır",
  "precheck.result.heading": "{host} üzerinde ölçüldü",
  "precheck.result.cta": "Tam bir dossie görün",
  "precheck.pass": "var",
  "precheck.fail": "eksik",
  "precheck.check.csp": "Content-Security-Policy",
  "precheck.check.hsts": "Strict-Transport-Security",
  "precheck.check.cookies": "Onaydan önce kurulan çerezler",
  "precheck.check.consent": "Onay afişi",
  "precheck.check.privacy": "Gizlilik bildirimi bağlantısı",
  "precheck.check.framing": "Clickjacking koruması",
  "precheck.report.label": "Tek sayfalık rapor için e-posta",
  "precheck.report.button": "Tek sayfalık PDF'i gönder",
  "precheck.report.busy": "Sayfa çiziliyor…",
  "precheck.report.error": "Bu adres kabul edilmedi, rapor gönderilmedi.",
  "precheck.report.note":
    "Tek sayfa: yukarıdaki olgular, bunların neyi kanıtlamadığı ve adresle başka hiçbir şey yapılmadığı.",

  "pricing.kicker": "Fiyatlar",
  "pricing.heading": "Tek denetim ya da izlenmeye devam eden bir site",
  "pricing.body":
    "Üçünde de motor aynı. Planlar yalnızca ne sıklıkta çalıştığı, kaç siteyi kapsadığı ve belgenin kimin adına çıktığı konusunda ayrılır.",
  "pricing.once": "tek seferlik, KDV dahil",
  "pricing.monthly": "aylık, KDV dahil",
  "pricing.choose": "Seç",
  "pricing.chosen": "Seçili",
  "pricing.selected": "Sipariş formunda: {plan}",
  "pricing.note":
    "İzleme planı aynı siteyi yeniden denetler ve değişiklik raporunu gönderir. Faturalama panelinden istediğiniz an iptal edebilirsiniz.",
  "plan.single.name": "Tek denetim",
  "plan.single.body":
    "25 sayfaya kadar tek tarama, mühürlü dossie ve iki saat içinde PDF.",
  "plan.monitoring.name": "İzleme",
  "plan.monitoring.body":
    "Her ay aynı denetim, geçen ayki kayıtla farkıyla birlikte.",
  "plan.agency.name": "Ajans",
  "plan.agency.body": "On site, aylık izleme, bizim değil sizin antetinizde.",

  "cases.kicker": "Kayıtlardan",
  "cases.heading": "Bu motorun gerçekten ürettiği dossieler",
  "cases.body":
    "Puanlar, kararlar ve her siteyi bağlayan düzenleme sayısı. Hedefler ve denetim kimlikleri asla yayınlanmaz.",
  "cases.improved": "Düzeltmelerden sonra {from} → {to}",
  "cases.snapshot": "{month} ayında ölçüldü",
  "cases.binding": "Siteyi {count} düzenleme bağlıyordu",
  "cases.empty": "Henüz yayınlanmış dossie yok.",

  "commerce.heading": "Satış",
  "commerce.body":
    "Abonelikler Stripe'tan, adresler ücretsiz kontrolden gelir. İkisi de motorun yanında durur ki bu konsol ikinci bir panele ihtiyaç duymasın.",
  "commerce.subscriptions": "İzleme planları",
  "commerce.leads": "Ücretsiz kontrol adresleri",
  "commerce.empty.subscriptions": "Henüz abonelik gelmedi.",
  "commerce.empty.leads": "Henüz kimse ücretsiz rapor istemedi.",
  "commerce.cancel": "Burada iptal işaretle",
  "commerce.cancelNote":
    "Bu yalnızca listeyi düzeltir. Faturalamayı durdurmaz — o Stripe'ta yapılır.",
  "commerce.status.active": "etkin",
  "commerce.status.canceled": "iptal",
  "commerce.status.past_due": "ödeme başarısız",
  "commerce.status.paused": "duraklatıldı",
  "commerce.sites": "{count} site",
  "commerce.checked": "{total} kontrolden {passed} tanesi geçti",
  "share.expires": "Bu bağlantı {date} tarihinde çalışmayı bırakır.",

  "stats.heading": "Son dossieler ne puan aldı",
  "stats.body":
    "Bu motorda üretildi, mühürlendi ve saklandı. Referans yok, logo yok; kanıt kayıtların kendisi.",
  "stats.median": "{count} dossie arasında medyan {score}.",

  "legal.aria": "Yasal bilgiler ve doğrulama",
  "legal.accessibility": "Erişilebilirlik",
  "legal.imprint": "Impressum",
  "legal.terms": "Şartlar",
  "legal.privacy": "Gizlilik",
  "legal.withdrawal": "Cayma",
  "legal.verify": "Dossie doğrula",

  "landing.pay.language": "Rapor dili",
  "landing.pay.language.hint":
    "Dosya, bulguları ve kapak yazısı bu dilde gelir. Faturanız İngilizce kalır.",
  "landing.pay.company": "Şirket (isteğe bağlı)",
  "landing.pay.vat": "KDV numarası (isteğe bağlı)",

  "landing.finding.afterLabel": "Düzeltmeden sonra",
  "landing.finding.afterTitle": "Bildirim tamamlanınca aynı satır",
  "landing.finding.afterBody":
    "Eksik Art. 13 maddeleri gizlilik bildiriminde adıyla yer alır, boşluğu bulan gözlem defterde kalır ve sonraki denetim değişikliği buna karşı ölçer; konuyu kapanmış ilan etmez.",

  "evidence.entries": "kayıt",
  "evidence.chainEntries": "Zincir kayıtları",
  "evidence.root": "Zincir kökü",
  "evidence.seal": "Mühür",
  "evidence.key": "Anahtar tanımlayıcısı",
  "evidence.sealedAt": "Mühürlenme",
  "evidence.ledgerVersion": "Mühür sürümü",
  "evidence.recordDigest": "Kayıt özeti",
  "evidence.cover": "Kaydın kapsanması",
  "evidence.covered": "Evet. Mühür bu kaydın alanlarını imzalıyor.",
  "evidence.altered": "Hayır. Kayıt mühürlendikten sonra değişti.",
  "evidence.notCovered": "Hayır. v1 mühür yalnızca zinciri imzalar.",
  "evidence.notInSeal": "Bu mühürde yok",
  "evidence.verifiedRecord": "Zincir ve kayıt doğrulandı",
  "evidence.alteredBadge": "Kayıt değiştirilmiş",
  "evidence.notCoveredBadge": "Zincir doğrulandı, kayıt kapsanmıyor",
  "evidence.alteredNote":
    "Zincir kayıtlardan yeniden hesaplanıyor ve kök eşleşiyor, ancak kaydın kendi alanları artık mührün imzaladığı özete uymuyor. Mühürlendikten sonra bir şey düzenlenmiş; aslı geri gelene kadar kanıta dayanılmamalı.",
  "evidence.notCoveredNote":
    "Zincir doğrulanıyor, ama bu mühür kayıt bağlama özelliğinden önce yazılmış: hash zincirini imzalıyor, kaydın kendi alanlarını değil; düzenlenmiş bir alan burada gözden kaçar. Dossie'yi yeniden mühürleyin (`npm run ledger:migrate`); o zamana kadar bunu zincir sağlam, kayıt kanıtsız diye okuyun.",
  "evidence.verified":
    "Zincir doğrulandı. Her karma selefinden yeniden hesaplandı.",
  "evidence.broken": "Zincir bozuk",
  "evidence.verifyRunning": "Doğrulanıyor",
  "evidence.assessment": "Değerlendirme",
  "evidence.confidence": "Güven düzeyi",

  "remediation.privacyPolicy": "Gizlilik bildirimi",
  "remediation.cookieBanner": "ePrivacy onay kapısı",
  "remediation.securityTxt": "security.txt",
  "remediation.accessibilityStatement": "Erişilebilirlik beyanı",
  "remediation.aiDisclosure": "Yapay Zeka Yasası açıklama rozeti",
  "aiact.badgeTitle": "AB Yapay Zeka Yasası",
  "aiact.badgeArticle":
    "Madde 50 · yapay zeka sistemleri için şeffaflık yükümlülükleri",
  "aiact.disclosurePresent": "Açıklama var",
  "aiact.disclosureAbsent": "Açıklama yok",
  "aiact.surfaces": "yapay zeka yüzeyi tespit edildi",
  "remediation.personalised": "Denetime göre kişiselleştirildi",
  "remediation.generic":
    "Genel şablon - kişiselleştirmek için denetim çalıştırın",
  "remediation.notices": "Yayımlamadan önce",
  "remediation.languageNote":
    "Oluşturulan belgeler İngilizce olarak hazırlanır. Bunlar ifadesi bilinçli sabit tutulmuş hukuki şablonlardır ve çevirisi bir şablon üretecinin değil, hukuk danışmanının işidir.",

  "engine.summary": "Özet",
  "engine.note":
    "Yerel kural motoru tarafından motorun kendi gözlemlerinden yazıldı. Uzak bir model kullanılmadığı için analiz, kanıt zincirinden yeniden üretilebilir.",
  "engine.jurisdiction": "Yargı alanı gerekçesi",
  "engine.priority": "Öncelikli eylemler",
  "engine.residual": "Kalan risk",

  "error.invalid": "Bir alan adı veya https:// adresi girin.",
  "error.network":
    "Denetim servisi yanıt vermedi. 5181 numaralı portta çalıştığından emin olun.",
  "error.static":
    "Bu kopyanın arkasında denetim servisi yok, bu yüzden burada denetim başlatılamaz.",
  "static.notice":
    "Bu dağıtım, denetim servisi bağlı olmayan bir önizlemedir; bu yüzden yeni bir hedef taranamaz.",
  "static.open": "Örnek denetimi aç",
  "empty.title": "Henüz denetim yok",
  "empty.body":
    "Yukarıya genel erişime açık bir hedef girin. Denetim sınırlı sayıda istek gönderir, açılış sayfasının ötesinde robots.txt kurallarına uyar ve hedefe yük göndermez: hiçbir form gönderilmez, hiçbir şey yazılmaz. Düz indirmenin reddettiği sayfalar yerel bir tarayıcıda, tıpkı bir ziyaretçinin tarayıcısının okuyacağı gibi yeniden okunur.",
  disclaimer:
    "Otomatik bir denetim kanıttır, hukuki görüş değildir. Her bulgu, üzerine dayandığı gözlemle birlikte sunulur; yetkili bir inceleyici doğrulayabilir veya reddedebilir.",
  "app.language": "Dil",
  "landing.live.demo": "Canlı demo",
  "landing.order.heading": "Denetim siparişi",

  "landing.hero.title": "Düzenleyicinin sitenizde ne bulacağını öğrenin.",
  "landing.hero.lede":
    "Bize bir URL verin. Ertesi gün bir PDF gelir: siteniz fiilen nereden sunuluyor, bu barındırma hangi gizlilik ve erişilebilirlik yasalarını dayatıyor, üçüncü taraflarla hangi temaslar kuruluyor ve bulguların sonradan değiştirilmediğini kanıtlayan, hash ile zincirlenmiş bir defter.",
  "landing.hero.cta": "Denetimini başlat",
  "landing.nav.how": "Nasıl işliyor",
  "landing.nav.instruments": "Mevzuat",
  "landing.nav.evidence": "Kanıt zinciri",

  "landing.proof.0.value": "24 saat",
  "landing.proof.0.label": "Ödemeden gelen kutunuza PDF'e kadar.",
  "landing.proof.1.label": "Tek fiyat, tüm vergiler dahil.",
  "landing.proof.2.label":
    "Çerçeveler, her biri sizin barındırmanıza göre sınırlanır.",

  "landing.pay.region": "İşletmeniz nerede kurulu?",
  "landing.pay.region.hint":
    "Dosya bu yetki alanının düzenlemelerine göre yazılır.",
  "landing.pay.sector": "İşletmeniz hangi sektörde?",
  "landing.pay.sector.hint":
    "Rapor, bu sektörü bağlayan düzenlemeleri uygular.",
  "landing.pay.sector.placeholder": "Sektör seçin",
  "landing.pay.sector.error": "İşletmenizin sektörünü seçin.",
  "landing.pay.gate.sector": "Ödemeden önce sektörünüzü seçin.",
  "landing.pay.site": "Web sitesi adresi",
  "landing.pay.email": "Raporun gideceği e-posta",
  "landing.pay.error.site":
    "Bir web adresi girin, örneğin example.com veya https://example.com.",
  "landing.pay.error.email": "Raporun gideceği adresi girin.",
  "landing.pay.note": "Tüm vergiler dahil. 24 saatte teslim.",
  "landing.chip.0": "Deterministik puanlama",
  "landing.chip.1": "Hash zincirli defter",
  "landing.chip.2": "{count} mevzuat",
  "landing.chip.3": "PDF · JSON · CSV",
  "landing.pay.domain":
    "Rapor adresi sitenin kendi alan adında olmalı: {domain}.",
  "landing.pay.verify": "Doğrulama kodu",
  "landing.pay.verify.hint":
    "Rapor adresine bir kod gönderin, gelen kodu buraya yazın.",
  "landing.pay.verify.send": "Kod gönder",
  "landing.pay.verify.again": "Yeniden gönder",
  "landing.pay.verify.sending": "Gönderiliyor…",
  "landing.pay.verify.placeholder": "6 haneli kod",
  "landing.pay.verify.sent":
    "{email} adresine bir kod yola çıktı. 15 dakika geçerli.",
  "landing.pay.verify.wrong":
    "Bu kod gönderdiğimiz kod değil ya da süresi dolmuş.",
  "landing.pay.verify.unavailable": "Kod şu anda gönderilemedi.",
  "landing.pay.consent": "Bu sitenin analiz edilmesini onaylıyorum.",
  "landing.pay.consent.error":
    "Sipariş vermeden önce onay kutusunu işaretleyin.",
  "landing.pay.marketing":
    "Sonraki denetimlerden, haberlerden ve indirimlerden haberim olsun.",
  "landing.pay.marketing.hint":
    "İsteğe bağlı. Yalnızca size yazmak için kullanılır ve her iletide nasıl çıkacağınız yazar.",
  "landing.pay.gate.domain": "Rapor adresi sitenin alan adıyla eşleşmeli.",
  "landing.pay.gate.code": "Ödemeden önce gönderdiğimiz kodu doğrulayın.",
  "landing.pay.gate.consent": "Ödemeden önce onay kutusunu işaretleyin.",
  "landing.pay.terms":
    "Hizmet şartlarını ve gizlilik bildirimini kabul ediyorum.",
  "landing.pay.terms.error": "Sipariş vermeden önce şartları kabul edin.",
  "landing.pay.withdrawal":
    "Denetimin hemen başlamasını ve tamamlandığında cayma hakkımın sona ereceğini kabul ediyorum (§ 356(5) BGB).",
  "landing.pay.withdrawal.error":
    "Sipariş öncesi cayma kutusunu işaretleyin: denetim hemen başlıyor.",
  "landing.pay.binding":
    "Düğmeye bastığınızda bağlayıcı bir sipariş vermiş olursunuz ve {price} ödemekle yükümlüsünüz.",
  "landing.pay.gate.terms":
    "Ödeme için şartları ve denetimin hemen başlamasını kabul edin.",
  "landing.pay.button": "Ödeme yükümlülüğüyle sipariş ver — {price}",
  "landing.pay.busy": "Güvenli ödeme açılıyor…",
  "landing.pay.status":
    "Denetim yalnızca genel erişimli sayfalarınızı okur. Hiçbir form gönderilmez, hiçbir alana yazı yazılmaz, sisteme giriş yapılmaz ve hesap oluşturulmaz.",
  "landing.pay.unreachable": "Ödeme hizmetine ulaşılamadı.",
  "landing.pay.answered": "Ödeme hizmeti {status} yanıtı verdi.",
  "landing.pay.still.order": "Yine de şu yolla sipariş verebilirsiniz:",
  "landing.pay.still.email": "e-posta",

  "landing.confirm.title": "Ödeme alındı.",
  "landing.confirm.body":
    "Siparişiniz elimize ulaştı. Denetim genel sayfalarınızda çalışır ve PDF, verdiğiniz adrese 24 saat içinde ulaşır. Sizden başka bir işlem beklenmiyor.",
  "landing.confirm.missing":
    "Ulaşmadıysa önce gereksiz klasörü kontrol edin, ardından şu adrese yazın",
  "landing.confirm.quote": " — sipariş verdiğiniz adresi belirterek.",
  "landing.confirm.again": "Başka bir denetim sipariş edin",

  "landing.pixel.kicker": "Piksel fragman",
  "landing.pixel.heading": "Denetimin tamamı, piksel piksel",
  "landing.pixel.body":
    "320 piksel genişliğinde on sahne: adres, tarama, tarayıcı, ret, başlıklar, bağlayıcı mevzuat, skor, dosya, mühür ve denetimi güncel tutan izleme. Filmdeki her rakam örnek kaydın kendisinden.",
  "landing.pixel.label":
    "Bir denetimin adresten mühürlü dosyaya kadar piksel animasyonu",
  "landing.pixel.play": "Oynat",
  "landing.pixel.pause": "Duraklat",
  "landing.pixel.restart": "Yeniden oynat",
  "landing.pixel.chapter": "Sahne",
  "landing.pixel.scene.0.title": "Adres",
  "landing.pixel.scene.0.note":
    "Tek bir sayfa çekilmeden alan adı çözülür: adres, bulunduğu ağ ve oradan doğan ülke hukuku.",
  "landing.pixel.scene.1.title": "Tarama",
  "landing.pixel.scene.1.note":
    "En fazla yirmi beş sayfa, üç seviye derinlik; robots'a uyulur, her şablon kümesinden bir örnek alınır ki katalog bütçeyi tüketmesin.",
  "landing.pixel.scene.2.title": "Render",
  "landing.pixel.scene.2.note":
    "Sayfayı gerçek bir tarayıcı kurar, betiklerini çalıştırır ve isteklerini yapar; bir kare saklanır, çünkü resim metnin kanıtlayamadığını kanıtlar.",
  "landing.pixel.scene.3.title": "Ret",
  "landing.pixel.scene.3.note":
    "Önce banner reddedilir. Yine de yüklenen her şey bulgudur: reddi atlatan bir izleyici hiç izin beklememiştir.",
  "landing.pixel.scene.4.title": "Başlıklar",
  "landing.pixel.scene.4.note":
    "HSTS, CSP, nosniff, Referrer-Policy ve Permissions-Policy gönderildiği gibi okunur; eksik olan her biri sonucu olan bir kontroldür.",
  "landing.pixel.scene.5.title": "Bağlayıcılık",
  "landing.pixel.scene.5.note":
    "Hukuku barındırma belirler: bu sunucuda yedi mevzuat bağlayıcı, yetmiş biri gerekçesiyle kapsam dışı.",
  "landing.pixel.scene.6.title": "Skor",
  "landing.pixel.scene.6.note":
    "Bulgular tek bir skora ve gerekçesi tartışılabilir bir hükme dönüşür; ölçüldüğü iki aile skoru da yanında yazılır.",
  "landing.pixel.scene.7.title": "Dosya",
  "landing.pixel.scene.7.note":
    "Kayıt kendi içindekileri olan bir belgeye dönüşür: kapsam, barındırma, izleme, kanıt ve düzeltme adımları.",
  "landing.pixel.scene.8.title": "Mühür",
  "landing.pixel.scene.8.note":
    "Dokuz defter kaydı birbirine zincirlenir ve HMAC-SHA-256 ile imzalanır; sonradan değiştirilen dosya doğrulanamaz.",
  "landing.pixel.scene.9.title": "İzleme",
  "landing.pixel.scene.9.note":
    "Aylık yeniden koşu değişeni yakalar, webhook haber verir ve bir jeton tek dosyayı tek okuyucuya açar: salt okunur, iptal edilebilir, süreli.",

  "landing.film.kicker": "Sistemin tamamı",
  "landing.film.heading": "Bir denetim, baştan sona",
  "landing.film.body":
    "Dokuz kare, tek geçiş: adres bir sunucuya çözülür, sayfaları gerçek bir tarayıcıda açılır, onay afişi reddedilir ve neyin hayatta kaldığına bakılır, başlıklar gönderildiği hâliyle okunur, hangi mevzuatın bağlayıcı olduğuna barındırma karar verir; sonuç puanlanır, yazılır ve mühürlenir.",
  "landing.film.play": "Oynat",
  "landing.film.pause": "Duraklat",
  "landing.film.restart": "Baştan",
  "landing.film.chapter": "Bölüm",
  "landing.studio.kicker": "Tüm sistem, tek filmde",
  "landing.studio.heading": "Dossie’nin dayandığı her şey",
  "landing.studio.body":
    "On iki bölüm: adres ve getirdiği hukuk, tarama, tarayıcı, reddedilen afiş, başlıklar, {count} mevzuat ve {controls} kontrol, kanıtlar, iki puan, dossie, mühür ve onu güncel tutan takip.",
  "landing.studio.play": "Oynat",
  "landing.studio.pause": "Duraklat",
  "landing.studio.restart": "Baştan",
  "landing.studio.chapter": "Bölüm",
  "landing.studio.scene.0.title": "Kimlik",
  "landing.studio.scene.0.note":
    "Bir alan adı önce adrese, ağa ve ülkeye dönüşür; hiçbir şey ölçülmeden önce hangi mevzuatın bağlayıcı olduğunu o ülke belirler.",
  "landing.studio.scene.1.title": "Tarama",
  "landing.studio.scene.1.note":
    "Sayfa ve işaret ettikleri: bağlantılar, formlar, betikler, robots politikası, site haritası, alt alanlar — her biri durumu, ağırlığı ve süresiyle.",
  "landing.studio.scene.2.title": "Çizim",
  "landing.studio.scene.2.note":
    "Sayfa metin olarak ayrıştırılmaz, gerçek bir tarayıcıda açılır: DOM kurulur, betikler çalışır, depolama ve çerezler okunur, bir kare kanıt olarak saklanır.",
  "landing.studio.scene.3.title": "Ret",
  "landing.studio.scene.3.note":
    "Onay, kabul edilmeden önce reddedilir. Yine de yüklenen şey bulgudur; reddi atlatan her izleyici adıyla yazılır.",
  "landing.studio.scene.4.title": "Başlıklar",
  "landing.studio.scene.4.note":
    "HSTS, CSP, nosniff ve Referrer-Policy gönderildiği gibi okunur. Eksik bir başlık tercih değil, bir kontroldür.",
  "landing.studio.scene.5.title": "Bağlama",
  "landing.studio.scene.5.note":
    "Tek tabloda {count} mevzuat. Bu barındırmada yedisi bağlayıcı, yetmiş biri dışarıda — her dışlamanın gerekçesi yazılı.",
  "landing.studio.scene.6.title": "Kontroller",
  "landing.studio.scene.6.note":
    "{controls} kontrol; her biri bir maddeye ve bir önem derecesine bağlı, bölüm ve aile bazında puanlanır — zayıf alan ortalamada saklanamaz.",
  "landing.studio.scene.7.title": "Kanıt",
  "landing.studio.scene.7.note":
    "Her iddia kanıtını saklar: başlık satırı, DOM anlık görüntüsü, ekran görüntüsü, reddedilen afiş — sonradan denetlenebilsin diye hash’lenir.",
  "landing.studio.scene.8.title": "İki puan",
  "landing.studio.scene.8.note":
    "Motor taramayı puanlar; yalnızca insanın okuyabileceğini bir gözden geçiren puanlar. İkisi yan yana raporlanır, asla ortalanmaz.",
  "landing.studio.scene.9.title": "Dossie",
  "landing.studio.scene.9.note":
    "Kendi içindekileri olan bir PDF: kapsam, ülkesellik, altyapı, aktarımlar, bulgular, iyileştirme ve sınırlar.",
  "landing.studio.scene.10.title": "Mühür",
  "landing.studio.scene.10.note":
    "Defterdeki her girdi HMAC-SHA-256 ile mühürlenir ve kendinden öncekine zincirlenir; sonradan düzenlenen dossie doğrulanamaz.",
  "landing.studio.scene.11.title": "Takip",
  "landing.studio.scene.11.note":
    "Denetim bir programa göre yeniden koşar ve öncekiyle karşılaştırılır; değişiklikler salt-okunur bir paylaşım bağlantısıyla gelir.",
  "landing.film.scene.0.title": "Çözümleme",
  "landing.film.scene.0.note":
    "Hiçbir şey ölçülmeden önce adres çözümlenir: IP, ait olduğu ağ ve oradan çıkan ülke, hangi hukukun uygulanacağını belirler.",
  "landing.film.scene.1.title": "Tarama",
  "landing.film.scene.1.note":
    "Önce açılış sayfası okunur, sonra işaret ettikleri — bağlantılar, formlar, betikler, robots politikası, site haritası, alt alanlar — her birinin durumu, ağırlığı ve süresiyle.",
  "landing.film.scene.2.title": "Çizim",
  "landing.film.scene.2.note":
    "Sayfalar metin olarak ayrıştırılmaz, gerçek bir tarayıcıda açılır: DOM kurulur, betikler çalışır, istekler çıkar ve bir kare kanıt olarak saklanır.",
  "landing.film.scene.3.title": "Onay",
  "landing.film.scene.3.note":
    "Afiş açılır ve önce “reddet”e basılır. Buna rağmen yüklenen şey bulgunun kendisidir: reddi atlatan bir izleyici hiç izin beklemiyordu.",
  "landing.film.scene.4.title": "Başlıklar",
  "landing.film.scene.4.note":
    "Yanıt başlıkları gönderildiği gibi okunur. Eksik HSTS, CSP, nosniff ve Referrer-Policy bir üslup meselesi değil; her biri sonucu olan bir kontroldür.",
  "landing.film.scene.5.title": "Bağlama",
  "landing.film.scene.5.note":
    "Yalnızca barındırmanın bağlayıcı kıldığı mevzuat puanlanır — burada yedi — bağlayıcı olmayan yetmiş bir tanesi gerekçesi yazılarak dışarıda bırakılır.",
  "landing.film.scene.6.title": "Puan",
  "landing.film.scene.6.note":
    "Her bulgu bir kontrol, bir madde ve bir önem derecesi taşır; bölümler puanlanır, aileler puanlanır, karar ve maruziyet bunlardan çıkar.",
  "landing.film.scene.7.title": "Yazım",
  "landing.film.scene.7.note":
    "Dossie kendi içindekileri olan bir belge olarak yazılır: kapsam, ülkesellik, altyapı, aktarımlar ve her iddianın arkasındaki kanıt.",
  "landing.film.scene.8.title": "Mühür",
  "landing.film.scene.8.note":
    "Defterdeki her girdi HMAC-SHA-256 ile mühürlenir ve kendinden öncekine zincirlenir; sonradan değiştirilmiş bir dossie doğrulanamaz.",

  "landing.steps.heading": "Nasıl çalışır",
  "landing.examines.heading": "Neyi inceler",
  "landing.limits.heading": "Bu denetim neyi göremez",

  "landing.examines.body":
    "{count} çerçeve; yalnızca hedefin kendi barındırması onları bağlayıcı kılıyorsa uygulanır. Almanya'da barındırılan bir hizmet AB araçlarına göre ölçülür ve CCPA dışlanır — dışlamanın gerekçesi yazıyla belirtilir; kimse test etmediği bir çerçeve uygulanamaz rapor edilemez.",
  "landing.shots.heading": "Dosyanın içinden",
  "landing.shots.body":
    "Örnek olarak example.com üzerinde gerçek bir denetimin üç ekranı — motorun bugünkü hâliyle, PDF'in de üretildiği dosyanın ta kendisi.",
  "landing.shots.0.caption":
    "Açılış ekranı: karar, puan ve barındırmanızın bağlayıcı kıldığı mevzuat.",
  "landing.shots.0.alt":
    "Dosyanın ilk ekranı: genel puan, Uygun değil kararı ve her mevzuat için puan çubukları.",
  "landing.shots.1.caption":
    "Egemen toprak ilkesi: ne bağlayıcı, ne çapraz referans olarak raporlanıyor ve her kararın gerekçesi.",
  "landing.shots.1.alt":
    "Bölgesellik bölümü: Amerika Birleşik Devletleri'nde barındırılan hizmet, bağlayıcı kabul edilen yedi mevzuat ve gerekçeleri.",
  "landing.shots.2.caption":
    "Her bulgu kontrol kimliğini, maddeyi, önceliği ve kararıyla gelir — süzülebilir, her biri kanıtına kadar izlenebilir.",
  "landing.shots.2.alt":
    "Bulgu bölümü: mevzuata göre önem matrisi, karar süzgeçleri ve GDPR-A13 Uygun değil gibi satırlar.",
  "landing.shots.3.caption":
    "Aynı dosyanın PDF hâli: on bir sayfa, baskı düzeni — müşterinin e-postayla aldığı belgenin ta kendisi.",
  "landing.shots.3.alt":
    "PDF dosyasının ilk sayfası: başlık bloğu, 100 üzerinden 47 kararı, mevzuat bazlı puan çubukları ve egemen toprak ilkesi bölümü.",
  "landing.lightbox.expand": "Tam boyut aç",
  "landing.lightbox.close": "Kapat",
  "tool.title": "Sitenize hangi mevzuat bağlayıcı?",
  "tool.body":
    "İki soruya yanıt verin; geri kalanı motorun kendi bölgesellik verisi yapar — gerçek bir denetimin ölçeceği mevzuatlar, sinyallerinize eşlenir.",
  "tool.hosting": "Nerede barındırılıyor?",
  "tool.served": "Nereye hizmet veriyorsunuz?",
  "tool.binding": "Bağlayıcı mevzuat",
  "tool.excluded": "Çapraz referans olarak raporlanan",
  "tool.disclaimer":
    "Kurulum ve kitle sinyallerinden ön değerlendirme. CCPA gelir eşiği ve LGPD teklif kuralı gibi tetikleyiciler gerçek bir denetimde kanıtla doğrulanır.",
  "tool.cta": "Gerçek denetimi çalıştır",
  "region.EU": "Avrupa Birliği",
  "region.US": "Amerika Birleşik Devletleri",
  "region.UK": "Birleşik Krallık",
  "region.DE": "Almanya",
  "region.TR": "Türkiye",
  "region.BR": "Brezilya",
  "region.CA": "Kanada",
  "region.CH": "İsviçre",
  "region.AU": "Avustralya",
  "region.ZA": "Güney Afrika",
  "region.CN": "Çin",
  "region.APAC": "Asya-Pasifik",
  "region.MEA": "Orta Doğu ve Afrika",
  "region.LATAM": "Latin Amerika",
  "landing.limits.body":
    "Hem burada hem her dosyada belirtilir: kapsamını abartan bir araç, sınırlarını açıkça söyleyen bir araçtan daha kötüdür.",
  "landing.limits.evidence":
    "Otomatik bir denetim kanıttır, hukuki görüş değildir.",
  "landing.limits.claim":
    "Rapor içindeki her otomatik iddia, dayandığı gözlemi taşır; böylece yetkin bir inceleyen onu doğrulayabilir ya da reddedebilir.",
  "landing.limits.read":
    "Tamamlanmış bir örnek okuyun — example.com denetiminin tamamı",

  "landing.juris.foot":
    "Düz çizgiler bağlar. Kesik ve üstü çizili çizgiler dışlanır — dışlamanın gerekçesi yazıyla belirtilir, asla varsayılmaz.",
  "landing.juris.exclusion": "dışlama: CCPA eşikleri dışında barındırılıyor",

  "landing.anat.heading": "Motor siteye tam olarak ne yapar",
  "landing.anat.body":
    "Siparişten sonra siteniz yaklaşık dört dakika gerçek bir ziyaretçi gibi gezilir: yanıt başlıkları okunur, sayfaların kaynakları taranır, üçüncü taraf talepler haritalanır, metinler okunur. Aşağıdaki resim, o gezintinin ne bıraktığını gösteriyor.",
  "landing.anat.missing": "yok",
  "landing.anat.cookies": "3 çerez · 2'si üçüncü taraf",
  "landing.anat.accept": "Kabul et",
  "landing.anat.reject": "Reddet",
  "landing.anat.tag.0": "HSTS YOK",
  "landing.anat.tag.1": "CSP VAR",
  "landing.anat.tag.2": "7 İZLEYİCİ",
  "landing.anat.tag.3": "BİLDİRİM 5/8",
  "landing.anat.tag.4": "REDDET YOK",
  "landing.anat.lead.0": "Başlıklar",
  "landing.anat.lead.1": "Yanıt gövdesi",
  "landing.anat.lead.2": "Talep grafiği",
  "landing.anat.lead.3": "Metin",
  "landing.anat.lead.4": "Bileşenler",
  "landing.anat.detail.0": "12 başlık okundu; HSTS eksik",
  "landing.anat.detail.1": "CSP yönergelere uygun",
  "landing.anat.detail.2": "7 izleyici, 3'ü AB dışına aktarılıyor",
  "landing.anat.detail.3":
    "Gizlilik bildirimi 8 zorunlu maddeden 5'ini kapsıyor",
  "landing.anat.detail.4": "Çerez izni: eşitliksiz tek tuş 'kabul et' düğmesi",
  "landing.finding.heading": "Bir bulgu neye benzer",
  "landing.finding.body":
    "Raporun her satırı aynı künyeyi taşır: hangi hükme dayandığı, ne görüldüğü, ne yapılacağı ve nerede görüldüğü. İşte tek bir bulgu, raporda göründüğü hâliyle:",
  "landing.finding.article": "Madde 30 · Kayıt tutma",
  "landing.finding.severity": "YÜKSEK",
  "landing.finding.verdict": "UYGUN DEĞİL",
  "landing.finding.title": "Kayıt tutma kaydı yayınlanmamış",
  "landing.finding.detail":
    "İşlemenin amaçlarını, kategorilerini ve alıcılarını listeleyen kayıt tutma kaydı taranan 57 sayfada ve bilinen belge yollarında bulunamadı. Denetimde istenecek ilk şeylerden biridir.",
  "landing.finding.remedLabel": "Çözüm",
  "landing.finding.remed":
    "Kayıtları derleyip siteye yayınlayın; atamayı ve saklama sürelerini satır satır yazın.",
  "landing.finding.ev.0":
    "GET /privacy — 200 · 'işlem kayıtları' ifadesi geçmiyor",
  "landing.finding.ev.1": "GET /.well-known/records.json — 404",
  "landing.finding.ev.2":
    "sitemap.xml · 57 sayfa · hiçbiri kayıt sayfası değil",
  "landing.finding.noteLead.0": "Kimlik + madde",
  "landing.finding.noteLead.1": "Gözlem",
  "landing.finding.noteLead.2": "Çözüm",
  "landing.finding.noteLead.3": "Kanıt",
  "landing.finding.note.0": "bulgu hangi hükme dayanır, numarasıyla çağrılır",
  "landing.finding.note.1":
    "motorun gördüğü cümle; itiraz edilirse kaynağına gidilir",
  "landing.finding.note.2": "ne yapılacağı tek satırda, denetime hazır",
  "landing.finding.note.3":
    "hangi adres, hangi durum kodu — her iddia izlenebilir",
  "landing.chain.heading": "Kanıt zinciri — mühür nasıl doğrulanır",
  "landing.chain.body":
    "Her gözlem bir hash ile bir önceki adıma bağlanır; bulgular bu zincirin üstüne yazılır; rapor kapatılırken tek bir kök hash mühürlenir. Zinciri bozmadan satır eklemek mümkün değil — bu yüzden rapor, teslim edildiği andan sonra değiştirilemez.",
  "landing.chain.k.0": "Gözlem",
  "landing.chain.k.1": "Bulgu",
  "landing.chain.k.2": "Rapor",
  "landing.chain.k.3": "Mühür",
  "landing.chain.findings": "82 bulgu",
  "landing.chain.timestamped": "zaman damgalı",
  "landing.chain.ledgerStep": "ADIM",
  "landing.chain.ledgerBond": "BAĞ",
  "landing.chain.foot":
    "Kökü kendiniz karşılaştırabilirsiniz: raporun Kanıt bölümündeki komut aynı kökü yeniden hesaplar.",

  "landing.deliver.kicker": "TESLİMAT",
  "landing.deliver.heading": "Tek rapor. Beş düzeltme planı.",
  "landing.deliver.body":
    "Her bulgu, onu düzeltmenize yardım eden belgeyle birlikte gelir — genel bir kontrol listesinden değil, sizin denetimden üretilir.",
  "landing.deliver.badge": "PDF · DOSYA",
  "landing.deliver.score": "example.com — genel {score}",
  "landing.deliver.ledger": "Kanıt, hash zincirli · defter doğrulandı",
  "landing.deliver.find.0": "izin öncesi izleyiciler çalıştı (ePrivacy)",
  "landing.deliver.find.1":
    "bildirimde hukuki dayanak ifadesi yok (GDPR Md. 13)",
  "landing.deliver.find.2": "12 görselden 2'sinde alt metin eksik (EAA)",
  "landing.deliver.find.3": "security.txt yayında ve erişilebilir",
  "landing.deliver.doc.0": "Md. 30 kayıt şablonu",
  "landing.deliver.doc.1": "DPIA iskeleti",
  "landing.deliver.doc.2": "Bölüm V veri aktarımı değerlendirmesi",
  "landing.deliver.doc.3": "NIS 2 tedbir kontrol listesi",
  "landing.deliver.doc.4": "Önceliklendirilmiş düzeltme planı",
  "landing.deliver.tl.0": "öde",
  "landing.deliver.tl.1": "tarama",
  "landing.deliver.tl.2": "≤ 24 sa",
  "landing.deliver.tl.3": "gelen kutusu",

  "landing.footer.product": "Ürün",
  "landing.footer.legalHeading": "Yasal",
  "landing.footer.contact": "İletişim",
  "landing.footer.rights": "© {year} Codeforwhat*. Tüm hakları saklıdır.",
  "landing.footer.status": "Kanıtlar yerelde mühürlenir",
  "landing.footer.place": "Berlin, Almanya'da geliştirildi ve işletiliyor.",
  "landing.footer.cookies": "Çerezler",
  "landing.footer.compliance": "Uyum sicili",
  "landing.footer.optout": "Satma veya Paylaşmayı Durdur",
  "landing.footer.price":
    "Tüm vergiler dahil {price}. Belirttiğiniz adrese 24 saatte teslim. Siparişten önce sorularınız olursa:",
  "landing.footer.note":
    "Codeforwhat. Denetim yalnızca genel sayfaları okur; hiçbir form göndermez, sisteme girmez ve hiçbir alana yazı yazmaz.",

  "landing.preview.badge": "Uyumlu değil",
  "landing.preview.aria": "Genel puan {score} / 100",
  "landing.preview.score": "Barındırmanızı bağlayan araçlara göre genel puan.",
  "landing.preview.caption": "Gerçek ve tamamlanmış bir dosya.",
  "landing.preview.open": "Tam raporu açın",
  "landing.preview.tabs.aria": "Dosya, üç anda",
  "landing.preview.tab.0": "Puan",
  "landing.preview.tab.1": "Bir bulgu",
  "landing.preview.tab.2": "Mühür",
  "landing.preview.finding.severity": "Kritik",
  "landing.preview.finding.title": "Onay kaydı yokken yazılan depolama",
  "landing.preview.finding.body":
    "Hiç etkileşim almamış bir tarayıcıda ölçüldü: afiş yanıtlanmadan önce iki depolama anahtarı yazıldı ve sayfadan yedi üçüncü taraf isteği çıktı.",
  "landing.preview.finding.label": "Arkasındaki gözlem",
  "landing.preview.finding.evidence":
    "depolama: RabbitCookie · istekler: googletagmanager.com, google-analytics.com",
  "landing.preview.finding.cite":
    "İnceleyen kişi bulguyu yukarıdaki satırdan doğrulayabilir ya da reddedebilir; o satırın basılmasının nedeni tam olarak bu.",
  "landing.preview.seal.0": "Gözlem",
  "landing.preview.seal.1": "Bulgu",
  "landing.preview.seal.2": "Puan",
  "landing.preview.seal.note":
    "Her kayıt kendinden öncekinin hash'ini taşır. Bir bulguyu değiştirmek sonrasındaki bütün bağları koparır.",
  "landing.contrast.kicker": "Fark",
  "landing.contrast.heading": "Çerez bandı bir denetim değildir.",
  "landing.contrast.body":
    'İkisine de "çerez uyumu" deniyor. Biri bir düğmeye basıldığını kaydeder; diğeri siteyi kimse basmadan önce ne yaptığını ölçer.',
  "landing.contrast.a.title": "Onay afişinin kaydettiği",
  "landing.contrast.a.0": "Bir düğmeye basıldığı",
  "landing.contrast.a.1": "Hangi kategorilerin açıldığı",
  "landing.contrast.a.2": "Zaman damgalı bir onay kaydı",
  "landing.contrast.a.3": "Geri tutulan bir etiket",
  "landing.contrast.a.foot":
    "Onayı kanıtlamaya yeter; ondan önce olan her şeye sessizdir.",
  "landing.contrast.b.title": "Bu denetimin ölçtüğü",
  "landing.contrast.b.0": "Onay yokken çıkan istekler",
  "landing.contrast.b.1": "Bildirim metni ile gerçekten yazılan çerezler",
  "landing.contrast.b.2": "Gönderilen başlıklar ve çizilen sayfa",
  "landing.contrast.b.3":
    "Barındırma, aktarımlar ve erişilebilirlik işaretleri",
  "landing.contrast.b.foot":
    "Her biri arkasındaki gözlemle birlikte tek bir dosyada mühürlenir.",
  "landing.contrast.note":
    "İkisi rakip değil: afiş onayın nasıl toplandığıdır, bu ise sonucun nasıl denetlendiğidir.",

  "landing.step.0.title": "Ödersiniz.",
  "landing.step.0.body":
    "Adres ve e-postanız ödemenin kendisine bağlıdır; böylece sipariş, sahibinden kopamaz.",
  "landing.step.1.title": "Tarama çalışır.",
  "landing.step.1.body":
    "Sınırlı sayıdaki istek genel HTML'i, yanıt başlıklarını ve DNS'i okur. Düz istek reddedildiğinde sayfa tarayıcıda yeniden okunur; ancak hiçbir şeye tıklanmaz, yazılmaz ya da kaydırılmaz.",
  "landing.step.2.title": "Öncelikle yetki alanı belirlenir.",
  "landing.step.2.body":
    "Barındırma IP'si, ASN ve operatör çözümlenir; tek bir bulgu puanlanmadan önce her araç o ülkeye göre sınırlanır.",
  "landing.step.3.title": "PDF ulaşır.",
  "landing.step.3.body":
    "Verdiğiniz adrese 24 saat içinde. Kendi bulgularınızdan beş düzeltme belgesi üretilir.",

  "landing.limit.0":
    "Girişin arkasındaki her şey. Bir kişi etkileşime geçtikten sonra beliren her şey — kaynak koddan çıkarılır, gözlemlenmez.",
  "landing.limit.1":
    "Renk kontrastı ve hedef boyutu gerçek bir çizim kontrolü ister. İşaretleme tek başına rengi hesaplayamaz.",
  "landing.limit.2":
    "Belge yükümlülükleri — 30. Madde kaydı, ETK, veri aktarım etkisi değerlendirmesi, NIS 2 risk önlemleri — dışarıdan görünmezdir. Bunlar başarısızlık olarak değil, manuel iş olarak raporlanır.",
  "landing.limit.3":
    "Yetki alanı, barındırma altyapısına dayanır. Bu güçlü bir varsayımdır; kendi tesis analizinizin yerine geçmez.",

  "landing.fw.0.name": "GDPR ve UK GDPR",
  "landing.fw.0.note":
    "Rıza, hukuki dayanak, işleyenin ifşası, saklama süresi ve veri sahibi hakları.",
  "landing.fw.1.name": "ePrivacy ve PECR",
  "landing.fw.1.note":
    "İzleme teknolojisinin rıza alınmadan önce kurulup kurulmadığı — Planet49 sorusu.",
  "landing.fw.2.name": "Avrupa Erişilebilirlik Yasası",
  "landing.fw.2.note":
    "EN 301 549 ve WCAG 2.1 AA: anlamsallık, adlar, odak sırası, canlı bölgeler.",
  "landing.fw.3.name": "Dijital Hizmetler Yasası",
  "landing.fw.3.note":
    "Karanlık kalıplar, öneri şeffaflığı, bildirim ve eylem mekanizmaları.",
  "landing.fw.4.name": "AB Yapay Zeka Yasası",
  "landing.fw.4.note":
    "YZ sistemleri, sohbet robotları ve profil oluşturma — açıklama yükümlülükleri ve yasaklı uygulamalar.",
  "landing.fw.5.name": "NIS 2",
  "landing.fw.5.note":
    "Kapsamdaki kuruluşlar için güvenlik önlemleri ve olay bildirimi.",
  "landing.fw.6.name": "Alman DDG § 5",
  "landing.fw.6.note":
    "Almanya'da sunulan hizmetler için Impressum yükümlülükleri.",
  "landing.fw.7.name": "CCPA / CPRA",
  "landing.fw.7.note":
    "California bildirimi, vazgeçme ve hassas veri kuralları. Bir sayfanın ortaya çıkaramayacağı eşikler bir sınırlama olarak belirtilir, asla varsayılmaz.",
  "landing.fw.8.name": "LGPD",
  "landing.fw.8.note": "Brezilya hukuki dayanakları ve veri sahibi hakları.",
  "landing.fw.9.name": "APAC temel çerçevesi",
  "landing.fw.9.note":
    "Singapur PDPA, Tayland PDPA, Endonezya PDP Yasası ve Japonya APPI; aynı barındırma kanıtına bağlanır.",
  "landing.fw.10.name": "Ulusal ve tüketici mevzuatı",
  "landing.fw.10.note":
    "Siber Direnç Yasası ve Haksız Ticari Uygulamalar Direktifi (AB), PIPEDA (Kanada), İsviçre FADP'si, Avustralya Gizlilik Yasası, POPIA (Güney Afrika), PIPL (Çin), ABD eyalet gizlilik yasaları, COPPA ve Video Gizlilik Yasası - her biri kendi toprak tetiğine bağlanır.",

  "nav.trends": "Eğilimler",
  "trends.title": "Skor eğilimleri",
  "trends.empty":
    "Henüz denetim yok. İlk denetimi çalıştırdığında her hedefin skor geçmişi burada görünür.",
  "trends.open": "Raporu aç",
  "trends.runs": "denetim",
  "trends.removedOne": "1 kayıt silindi",
  "trends.removedMany": "{n} kayıt silindi",
  "trends.removedHint":
    "Mağazadan silinmiş. Puan, kaydın silindiği anda taşıdığı okumadır; bu satırdaki boşluğu açıklar, satıra dahil olmaz.",
  "trends.chartRemoved": "silinmiş kayıt",
  "trends.schedule": "Zamanla",
  "trends.interval": "Aralık",
  "trends.next": "Sonraki çalışma",
  "trends.last": "Son çalışma",
  "trends.remove": "Zamanlamayı kaldır",
  "trends.pause": "Duraklat",
  "trends.resume": "Devam et",
  "trends.paused": "Duraklatıldı",
  "trends.failed": "Son çalışma başarısız",
  "trends.interval.6h": "6 saatte bir",
  "trends.interval.24h": "Günlük",
  "trends.interval.168h": "Haftalık",

  // ------------------------------------------------------------- faturalar
  "nav.invoices": "Faturalar",
  "nav.commerce": "Satış",
  "invoice.title": "Faturalar",
  "invoice.intro":
    "Şirket bilgilerinizi bir kez girin, ardından bedeli ödenmiş analiz için faturayı kesin. PDF bu tarayıcıda üretilir; hiçbir şey yüklenmez.",
  "invoice.seller": "Şirketiniz",
  "invoice.sellerHint":
    "Her faturada düzenleyen olarak basılır ve bu tarayıcıda saklanır.",
  "invoice.buyer": "Fatura edilen",
  "invoice.buyerHint": "Analiz bedelini ödeyen müşteri.",
  "invoice.details": "Fatura bilgileri",
  "invoice.items": "Kalemler",
  "invoice.sellerName": "Ticari unvan",
  "invoice.sellerAddress": "Adres",
  "invoice.sellerEmail": "E-posta",
  "invoice.sellerPhone": "Telefon",
  "invoice.sellerTaxId": "Vergi / KDV numarası",
  "invoice.sellerBank": "Banka",
  "invoice.sellerIban": "IBAN",
  "invoice.sellerWebsite": "Web sitesi",
  "invoice.buyerName": "Müşteri veya şirket",
  "invoice.buyerAddress": "Adres",
  "invoice.buyerEmail": "E-posta",
  "invoice.buyerTaxId": "Vergi / KDV numarası",
  "invoice.number": "Fatura numarası",
  "invoice.issued": "Düzenleme tarihi",
  "invoice.due": "Vade tarihi",
  "invoice.currency": "Para birimi",
  "invoice.vatRate": "KDV oranı (%)",
  "invoice.notes": "Notlar",
  "invoice.notesHint":
    "Ödeme koşulları, sipariş referansı ya da müşterinin sayfada görmesi gereken her şey.",
  "invoice.itemDescription": "Açıklama",
  "invoice.itemQuantity": "Adet",
  "invoice.unitPrice": "Birim fiyat",
  "invoice.amount": "Tutar",
  "invoice.addLine": "Kalem ekle",
  "invoice.removeLine": "Kalemi kaldır",
  "invoice.subtotal": "Ara toplam",
  "invoice.vat": "KDV",
  "invoice.total": "Ödenecek toplam",
  "invoice.download": "Faturayı indir (PDF)",
  "invoice.preparing": "Fatura hazırlanıyor...",
  "invoice.missing":
    "Fatura için şirket unvanınız, müşteri adı ve fiyatı olan en az bir kalem gerekli.",
  "invoice.persisted": "Bilgiler yenilemeden sonra da bu tarayıcıda kalır.",
  "invoice.newDraft": "Yeni fatura",
  "invoice.saved": "{file} olarak kaydedildi",
  "invoice.failed": "Fatura dışa aktarılamadı:",
  "invoice.documentTitle": "Fatura",
  "invoice.billTo": "Fatura edilen",
  "invoice.payment": "Ödeme bilgileri",
  "invoice.footer": "Sovereign Auditor konsolundan düzenlenmiştir",
  "invoice.taxId": "Vergi no",
  "invoice.sellerFallback": "Şirketiniz",
  "section.scope": "Kapsam ve kapsam dışı",
  "scope.note":
    "Denetçinin bildiği ve bilinçli olarak puanlanan kümenin dışında bıraktığı mevzuat. Kapsam dışı olduğu açıkça yazılır; böylece okuyucu, uygulanmayan bir mevzuatı hiç incelenmemiş olandan ayırabilir.",
  "scope.assessed": "{count} mevzuat puanlandı",
  "scope.status.in-force": "yürürlükte",
  "scope.status.pending": "beklemede",
  "scope.status.voluntary": "gönüllü",
};

const de: Dict = {
  "app.name": "Sovereign Auditor",
  "app.tagline":
    "Regulatorische Konformität und Web-Telemetrie für Teams, die es belegen müssen.",
  "app.description":
    "Durchsucht ein öffentliches Ziel, ermittelt den tatsächlichen Hosting-Standort und prüft es gegen die maßgeblichen Rechtsakte: DSGVO, ePrivacy, EAA, DSA, KI-Verordnung, NIS 2, DDG § 5, CCPA, UK GDPR, LGPD, die APAC-Basislinie, Cyber Resilience Act, PIPEDA, POPIA, PIPL, COPPA und mehr.",

  "field.target": "Ziel",
  "field.target.hint":
    "Ein Host wie example.de oder eine vollständige https://-Adresse.",
  "field.region": "Zugrunde zu legende Jurisdiktion",
  "field.region.hint":
    "Wählen Sie, wo Ihr Unternehmen niedergelassen ist. Der Bericht wendet dann nur die Regelungen an, die Sie binden, statt jedes dem Motor bekannten Rahmenwerks.",
  "sector.review.title": "Branchenprüfung",
  "sector.review.intro":
    'Was der Crawl von den Pflichten sehen konnte, die {sector} zu den allgemeinen hinzufügt. "Nicht gefunden" heißt: nicht auf den gelesenen Seiten — nicht, dass die Website sie nie trägt.',
  "sector.review.found": "gefunden",
  "sector.review.missing": "nicht gefunden",
  "sector.review.review": "erfordert eine Person",
  "field.sector": "In welcher Branche ist das Unternehmen tätig?",
  "field.sector.auto": "Nicht angegeben — nur allgemeine Pflichten",
  "field.sector.hint":
    "Die Branche entscheidet, welche Anhänge der Bericht enthält. Hier optional: Ohne Angabe läuft das Audit trotzdem, und der Bericht vermerkt, dass die Branche nicht genannt wurde.",
  "field.region.auto": "Automatisch — nach dem Hosting-Standort",
  "field.operator": "Prüfer",
  "field.operator.hint": "Wird im Beweismittel-Siegel festgehalten. Optional.",
  "field.provider": "Anbieter",
  "field.provider.hint":
    "Die Organisation, in deren Namen die Barrierefreiheits-Dokumente ausgestellt werden. Leer bedeutet: im Namen des Prüfsystems.",
  "field.providerContact": "Kontakt des Anbieters",
  "field.providerContact.hint":
    "Wohin eine Leserin eine Barriere auf der Seite des Anbieters meldet. Leer verwendet die Adresse des Prüfers.",
  "field.placeholder": "https://example.de",
  "action.audit": "Prüfung starten",
  "action.running": "Prüfung läuft",
  "action.newAudit": "Neue Prüfung",
  "action.cancel": "Stoppen",
  "action.exportPdf": "Dossier exportieren (PDF)",
  "order.language.title": "Bestellt in {language}",
  "order.language.body":
    "Dieses Dossier wurde in {language} gekauft; PDF-Export und Versand unten erscheinen in dieser Sprache. Die Konsole bleibt in deiner Sprache.",
  "order.language.bodyOwn":
    "Dieses Dossier wurde in {language} gekauft; diese Fassung erscheint stattdessen in der Sprache der Konsole.",
  "order.language.override": "Sprache der Konsole verwenden",
  "order.language.restore": "Wieder in der bestellten Sprache drucken",
  "action.exporting": "PDF wird erstellt...",
  "action.exportFailed": "Das PDF konnte nicht exportiert werden:",
  "action.exportJson": "JSON exportieren",
  "action.exportCsv": "CSV exportieren",
  "action.verify": "Beweiskette prüfen",
  "action.regenerate": "Neu erzeugen",
  "action.copy": "Kopieren",
  "action.copied": "Kopiert",
  "action.generating": "Wird erzeugt",

  "delivery.email": "Kunden-E-Mail",
  "delivery.hint": "Der Bericht wird der Mail als PDF angehängt.",
  "delivery.send": "Bericht senden",
  "delivery.sending": "Wird gesendet...",
  "delivery.sent": "Gesendet an",
  "delivery.failed": "Der Bericht wurde nicht gesendet:",

  "hud.title": "Diagnose-Head-up-Display",
  "hud.requestLog": "Anfragezeitachse",
  "hud.engine": "Motor",
  "hud.noRequests": "Noch keine Anfragen gesendet.",
  "hud.pages": "Seiten",
  "hud.blocks": "Anfragen",
  "hud.elapsed": "verstrichen",

  "masthead.auditId": "Prüfungs-ID",
  "masthead.finished": "Abgeschlossen",
  "masthead.duration": "Dauer",
  "masthead.issuedBy": "Durchgeführt von",

  "pdf.letterhead":
    "Sovereign Auditor - regulatorische Konformitätsdokumentation",
  "pdf.benchmark": "Median der letzten {count} Dossiers: {median}/100",
  "pdf.preparedBy": "Erstellt von {provider}",
  "pdf.footer.brand": "{brand} - {id} - Seite {page} von {pages}",
  "pdf.findings": "Feststellungen",
  "pdf.blocking": "Blockierende Feststellungen",
  "pdf.noBlocking":
    "In den verbindlichen Rahmen wurde auf der gesammelten Evidenz keine durchgefallene Kontrollstelle festgestellt.",
  "pdf.applicability": "Anwendbarkeit",
  "pdf.regulator": "Aufsichtsbehörde",
  "pdf.maxExposure": "Maximales Sanktionsrisiko",
  "pdf.manualReview": "Manuelle Prüfung",
  "pdf.controls": "Kontrollpunkt(e)",
  "pdf.notFound": "nicht gefunden",
  "pdf.detected": "festgestellt",
  "pdf.noPreconsent": "keine festgestellt",
  "pdf.signature": "Signatur",
  "pdf.unknown": "unbekannt",
  "pdf.custom": "individuell",
  "pdf.requests": "Anfragen",
  "pdf.conducted": "Durchgeführt",
  "pdf.declaredRegion": "Angegebene Jurisdiktion",
  "pdf.hosting": "Hosting",
  "pdf.engine": "Bewertungsmotor",
  "pdf.engineValue": "Lokaler heuristischer Regelmotor",
  "pdf.bindingInstruments": "Verbindliche Rechtsakte",
  "pdf.transportBrowser": "Browser",
  "pdf.transportHttp": "Fetch",
  "pdf.disallows": "Disallow-Regel(n)",
  "pdf.trackersIntro":
    "Die gecrawlten Seiten haben {n} verschiedene Drittanbieter-Ressourcen referenziert. {m} Anbieter sind außerhalb der Union etabliert und benötigen ein Kapitel-V-Transferinstrument.",
  "pdf.footer":
    "Codeforwhat Sovereign Auditor - {id} - Seite {page} von {pages}",

  "dossier.contents": "Inhalt",
  "dossier.contentsNote":
    "Seitenzahlen beziehen sich auf diese Datei; jeder Abschnitt ist zugleich ein Lesezeichen in der PDF-Gliederung.",
  "dossier.readingKey": "Lesehilfe",
  "dossier.keyPass": "Kontrolle erfüllt",
  "dossier.keyWarn": "teilweise erfüllt",
  "dossier.keyFail": "nicht erfüllt",
  "dossier.keyManual": "menschliche Prüfung erforderlich",
  "dossier.summary": "Zusammenfassung",
  "dossier.summaryLead":
    "{host} erreicht {score} von 100 Punkten ({verdict}). {open} von {total} Kontrollpunkten sind offen, davon {blocking} blockierend, über {binding} verbindliche Rechtsakte.",
  "dossier.priorities": "Was zuerst zu beheben ist",
  "dossier.topFindings": "Schwerste Feststellungen zuerst",
  "dossier.scope": "Umfang und Abdeckung",
  "dossier.page": "Seite",
  "dossier.openControls": "offene Kontrollpunkte",
  "dossier.coverage": "{pct} % der gefundenen Seiten wurden gelesen",
  "dossier.pagesRequested": "Angeforderte Seiten",
  "dossier.pagesRead": "Gelesene Seiten",
  "dossier.pagesDiscovered": "Gefundene Kandidatenseiten",
  "dossier.pagesSkipped":
    "{n} Seite(n) blieben ungelesen: der Crawl endet am Seitenbudget des Betreibers, nicht am Ende der Website.",
  "dossier.pagesTable": "Gelesene Seiten in Crawl-Reihenfolge",
  "dossier.colPage": "Seite",
  "dossier.colStatus": "Status",
  "dossier.colTransport": "Zugriff",
  "dossier.colSize": "Größe",
  "dossier.colTime": "Dauer",
  "dossier.colDepth": "Tiefe",
  "pdf.captureCites": "Kontrollpunkte, für die dieser Beleg steht",
  "pdf.captureScope":
    "Kein offener Kontrollpunkt nennt diese Seite in seinem Beleg; der Beleg zeigt, dass die Seite wie dargestellt gerendert wurde.",
  "pdf.captureConsent":
    "Vom Einwilligungs-Test beim ersten, unberührten Besuch vor jeder Interaktion erfasst - der Zustand, an dem die Vorab-Kontrollpunkte gemessen wurden.",
  "pdf.captureReject":
    "Vom Einwilligungs-Test erfasst, nachdem die Ablehnung gedrückt und die Seite neu geladen wurde: der Zustand, den ein ablehnender Besucher beim nächsten Besuch vorfindet.",
  "pdf.captureRejectControl": 'Gedrückte Ablehnung: "{label}".',
  "pdf.captureRejectApplied":
    "Die Oberfläche war vor der Ablehnung auf dem Bildschirm und ist danach verschwunden: die Ablehnung wurde umgesetzt, nicht nur protokolliert.",
  "pdf.captureRejectStillThere":
    "Nach der Ablehnung war weiterhin eine Einwilligungs-Steuerung auf dem Bildschirm: die Ablehnung wurde protokolliert und nicht umgesetzt.",
  "pdf.captureRejectUnseen":
    "In keiner der beiden Aufnahmen war eine Einwilligungs-Steuerung im erfassten Ansichtsfenster gezeichnet, die Abbildung zeigt also die Seite und nicht das Verschwinden des Banners; die Messgrundlage ist die Anfrageaufzeichnung.",
  "pdf.captureIdentical":
    "Identisch mit dem Beleg oben: die Seite wurde beim folgenden Besuch genauso gerendert.",
  "pdf.captureA11y":
    "Vom Barrierefreiheits-Scan erfasst: das gerenderte Dokument, auf dem die automatisierten WCAG-Prüfungen liefen.",
  "pdf.captureTransport":
    "Vom Browser-Transport des Crawls erfasst, auf der Seite wie vom Server ausgeliefert.",
  "pdf.captureMissing":
    "{n} von {m} in diesem Audit erfassten Belegen werden hier nicht abgedruckt: sie konnten vom speichernden Host nicht zurückgelesen werden oder waren kein lesbares Bild.",
  "pdf.captureNoneBrowser":
    "Es wurde keine Seite erfasst: in diesem Lauf stand kein Browser auf dem Host zur Verfügung, daher wurde jede Seite als ausgeliefertes HTML gelesen und nichts gerendert.",
  "pdf.captureNoneHeld":
    "Dieses Audit enthält keinen Beleg. Er wird nur für über einen Browser gelesene Seiten geschrieben und nur, solange der Speicher des Betreibers erhalten bleibt; die Leerstelle hier betrifft also den Speicher, nicht die Seiten.",
  "dossier.cookies": "Cookie-Inventar",
  "dossier.cookiesLead":
    "{n} Cookies wurden bei der Ausgabe beobachtet, {third} davon von Dritten. Name, Laufzeit und Flags entsprechen der Angabe von Server und Markup.",
  "dossier.noCookies":
    "Auf den gelesenen Seiten wurde kein Cookie gesetzt. Das ist eine Aussage über diesen Crawl, keine Bescheinigung für die ganze Website.",
  "dossier.colName": "Name",
  "dossier.colParty": "Partei",
  "dossier.colPurpose": "Zweckhinweis",
  "dossier.colLifetime": "Laufzeit",
  "dossier.colFlags": "Flags",
  "dossier.firstParty": "Erstanbieter",
  "dossier.thirdParty": "Drittanbieter",
  "dossier.session": "Sitzung",
  "dossier.days": "{n} T",
  "dossier.darkPatterns": "Dark Patterns",
  "dossier.darkPatternsLead":
    "Neun anerkannte Druckmuster, bewertet mit {score} von 100, wobei 100 am manipulativsten ist. Gezählt wird nur, was der Crawler im Markup sehen konnte; Text, der ein Übersetzungsurteil verlangt, nicht.",
  "dossier.impressum": "Impressum, § 5 DDG",
  "dossier.impressumLead":
    "Anbieterkennzeichnung für in Deutschland angebotene Dienste, geprüft an der Seite, auf die die Website selbst verlinkt.",
  "dossier.impressumUrl": "Impressumsseite",
  "dossier.impressum.company": "Firmenname",
  "dossier.impressum.address": "Postanschrift",
  "dossier.impressum.phone": "Telefon",
  "dossier.impressum.email": "E-Mail",
  "dossier.impressum.register": "Handelsregister",
  "dossier.impressum.vat": "USt-IdNr.",
  "dossier.impressum.representation": "Vertretungsberechtigter",
  "dossier.timingLead":
    "Aus den Phasen-Zeitstempeln des Laufs gemessen, nicht geschätzt.",
  "dossier.verify": "Dieses Dossier prüfen",
  "dossier.verifyLead":
    "Das Siegel lässt sich prüfen, ohne diesem Dokument zu vertrauen: Adresse öffnen oder Code scannen. Der Endpunkt rechnet die Kette neu und vergleicht den Wurzel-Hash.",
  "dossier.verifyLink": "Prüfadresse",
  "dossier.qrCaption": "Zum Prüfen scannen",
  "dossier.method": "Methode und Reproduzierbarkeit",
  "dossier.methodLead":
    "Was ein Leser braucht, um diese Zahlen zu reproduzieren oder zu bestreiten.",
  "dossier.methodVersion": "Dossier-Version",
  "dossier.methodEngine": "Bewertungsmotor",
  "dossier.methodPages": "Gelesene / angeforderte Seiten",
  "dossier.methodDepth": "Erreichte Crawl-Tiefe",
  "dossier.methodTransport": "Verwendete Zugriffswege",
  "dossier.methodLedger": "Ledger-Einträge",
  "dossier.methodRules": "Regelsatz (Version · Kontrollen)",
  "dossier.methodRoot": "Beweis-Wurzel",
  "dossier.notMeasured": "Nicht gemessen",
  "dossier.notMeasuredLead":
    "Klar gesagt: ein Bericht, der mehr Abdeckung behauptet als er hat, ist schlechter als ein kurzer.",
  "dossier.manualOnly":
    "{n} Kontrollpunkte waren maschinell nicht entscheidbar und bleiben für die menschliche Prüfung offen.",
  "dossier.formsNotSubmitted":
    "Kein Formular wurde abgesendet und keine Eingabe getippt: was nach dem Absenden geschieht, liegt außerhalb dieses Audits.",
  "dossier.authenticated":
    "Authentifizierte Bereiche wurden nicht betreten; beschrieben ist nur die öffentliche Oberfläche.",
  "dossier.staticRead":
    "{n} Seite(n) wurden ohne JavaScript gelesen; dort per Skript injizierte Telemetrie ist hier nicht sichtbar.",
  "dossier.truncated": "{n} von {m} angezeigt.",
  "dossier.pattern.confirmshaming": "Confirmshaming",
  "dossier.pattern.forcedAction": "Erzwungene Handlung",
  "dossier.pattern.visualInterference": "Visuelle Beeinflussung",
  "dossier.pattern.disguisedAds": "Getarnte Werbung",
  "dossier.pattern.preselection": "Vorauswahl",
  "dossier.pattern.roachMotel": "Erschwerte Kündigung",
  "dossier.pattern.urgentLanguage": "Falsche Dringlichkeit",
  "dossier.pattern.misleadingHierarchy": "Irreführende Hierarchie",
  "dossier.pattern.hiddenInformation": "Verborgene Information",

  "phase.resolve": "DNS-Auflösung und Rechtsgebiet",
  "phase.robots": "Crawler-Richtlinie",
  "phase.headers": "HTTP-Antwortheader",
  "phase.crawl": "DOM-Durchsuchung",
  "phase.scripts": "Skript- und Tracker-Analyse",
  "phase.consent": "Einwilligungs- und Formularprüfung",
  "phase.accessibility": "WCAG-2.1-AA-Marker",
  "phase.inspection": "Tiefenprüfung",
  "phase.regulatory": "Rechtsakt-Zuordnung",
  "phase.intelligence": "Intelligenzschicht",
  "phase.seal": "Kryptografische Siegelung",
  "phase.pending": "In Warteschlange",
  "phase.running": "Läuft",
  "phase.done": "Abgeschlossen",
  "phase.skipped": "Übersprungen",
  "phase.failed": "Fehlgeschlagen",

  "score.overall": "Gesamt",
  "score.binding": "verbindliche Rechtsakte",
  "score.manual": "Kontrollen mit manuellem Prüfbedarf",
  "score.blocking": "blockierende Befunde",
  "score.outOf": "von 100",
  "overview.title": "Auf einen Blick",
  "overview.description":
    "Die Messwerte hinter dem Ergebnis, bevor es erklärt wird.",
  "overview.byVerdict": "Befunde nach Ergebnis",
  "overview.bySeverity": "Offene Befunde nach Schwere",
  "overview.coverage": "Gelesene Seiten",
  "outcome.ok": "Gelesen",
  "overview.viaBrowser": "Im Browser gelesen",
  "overview.notRead": "Nicht gelesen",

  "verdict.pass": "Konform",
  "verdict.warn": "Handlungsbedarf",
  "verdict.fail": "Nicht konform",
  "verdict.unknown": "Nicht bestimmbar",
  "verdict.na": "Außerhalb des Anwendungsbereichs",

  "severity.critical": "Kritisch",
  "severity.high": "Hoch",
  "severity.medium": "Mittel",
  "severity.low": "Niedrig",
  "severity.info": "Informell",

  "section.territoriality": "Souveräne Territorialität",
  "section.crawl": "Durchsuchung",
  "section.timing": "Wohin die Zeit ging",
  "crawl.note":
    "Vom Crawler erreichte Seiten, nach Tiefe angeordnet. Die Elternbeziehung wird aus der URL-Struktur abgeleitet — der Crawler zeichnet Tiefe auf, keine Linkkanten.",
  "crawl.requested": "Angeforderte Seiten",
  "crawl.fetched": "Gelesene Seiten",
  "crawl.robots": "robots.txt",
  "crawl.robotsRespected": "Vorhanden und beachtet",
  "crawl.robotsIgnored":
    "Vorhanden, aber die Durchsuchung setzte sich darüber hinweg",
  "crawl.robotsAbsent": "Nicht ausgeliefert",
  "crawl.waf": "Kantenschutz",
  "crawl.blocked": "Durchsuchung blockiert",
  "timing.note": "Wie lange der Audit dauerte und was er die meiste Zeit tat.",
  "timing.phases": "Audit-Phasen",
  "timing.waterfall": "Anfrage-Wasserfall",
  "compare.title": "Gegenüber dem vorherigen Audit",
  "compare.baseline": "Basislinie",
  "compare.score": "Punktzahl",
  "compare.history": "Punktestandverlauf",
  "compare.resolved": "Behoben",
  "compare.introduced": "Neu offen",
  "compare.changed": "Geändert",
  "compare.persisting": "Weiterhin offen",
  "compare.noChange":
    "Zwischen den beiden Audits hat sich keine Kontrolle geändert.",
  "compare.ruleDrift":
    "Diese beiden Berichte wurden nach unterschiedlichen Regeltabellen entschieden; ein Teil der Veränderung unten gehört deshalb zur Engine und nicht zur Website. Regelsatz",
  "compare.controlsChanged": "Kontrolle(n) geändert",
  "drift.title": "Was sich auf der Website geändert hat",
  "drift.description":
    "Gelesen aus den Beobachtungen, nicht aus den Kontrollwerten: ein neu geladener Tracker, eine entfernte Kopfzeile, ein Banner mit umbenanntem Ablehnungs-Button.",
  "drift.none":
    "Zwischen diesen beiden Audits hat sich keine Beobachtung geändert.",
  "drift.more": "{n} weitere Änderung(en) nicht aufgeführt",
  "drift.area.score": "Punktzahl",
  "drift.area.tracker": "Tracker",
  "drift.area.cookie": "Cookie",
  "drift.area.header": "Kopfzeile",
  "drift.area.consent": "Einwilligung",
  "drift.area.accessibility": "Barrierefreiheit",
  "drift.added": "neu",
  "drift.removed": "entfernt",
  "drift.changed": "geändert",
  "a11yDocs.title": "Barrierefreiheits-Dokumente",
  "a11yDocs.filedBy": "Ausgestellt im Namen von {name}.",
  "a11yDocs.filedByDefault":
    "Ausgestellt im Namen des Prüfsystems — dieser Datensatz nennt keinen Anbieter.",
  "action.deleteRecord": "Diesen Datensatz löschen",
  "delete.confirm":
    "Diesen Audit löschen? Datensatz, Aufnahmen und Siegel werden vom Prüfsystem entfernt und lassen sich nicht wiederherstellen.",
  "delete.action": "Endgültig löschen",
  "delete.cancel": "Behalten",
  "delete.working": "Wird gelöscht…",
  "deleted.title": "Gelöschte Datensätze",
  "deleted.description":
    "Was dieses Prüfsystem entfernt hat, neueste zuerst. Datensatz, Aufnahmen und Siegel sind fort; diese Liste ist der einzige Nachweis darüber.",
  "deleted.empty": "Auf diesem Prüfsystem wurde nichts gelöscht.",
  "deleted.unavailable":
    "Das Löschprotokoll konnte nicht gelesen werden. Das ist nicht dasselbe wie ein leeres Protokoll.",
  "deleted.target": "Ziel",
  "deleted.score": "Bewertung",
  "deleted.taken": "Geprüft",
  "deleted.when": "Gelöscht",
  "store.title": "Speicher",
  "store.description":
    "Den Speicher zu leeren entfernt jeden Audit, seine Aufnahmen und sein Siegel. Das Löschprotokoll behält eine Zeile pro Datensatz; die Audits selbst lassen sich nicht wiederherstellen.",
  "store.backup": "Sicherung herunterladen ({n} Datensätze)",
  "store.backupWorking": "Datei wird vorbereitet…",
  "store.backupSaved": "{file} gespeichert.",
  "store.clear": "Speicher leeren ({n} Datensätze)",
  "store.confirm":
    "Alle {n} Datensätze löschen? Jeder Audit, seine Aufnahmen und sein Siegel werden vom Prüfsystem entfernt und lassen sich nicht wiederherstellen.",
  "store.action": "Alle {n} Datensätze löschen",
  "store.cancel": "Behalten",
  "store.working": "Wird geleert…",
  "store.cleared":
    "{n} Datensätze entfernt. Das Protokoll unten listet jeden einzelnen.",
  "store.empty": "Der Speicher ist leer; es gibt nichts zu leeren.",
  "store.restore": "Sicherung wiederherstellen",
  "store.restoreWorking": "Wird wiederhergestellt…",
  "store.restoreHint":
    "Jeder Datensatz wird vor dem Speichern gegen sein eigenes Siegel geprüft; was die Prüfung nicht besteht, wird übersprungen.",
  "store.restored": "Wiederhergestellt {imported} · übersprungen {skipped}",
  "store.restoreUncheckable":
    "{n} Datensätze wurden mit einem Schlüssel gesiegelt, den dieses Prüfsystem nicht besitzt. Ihre Ketten sind gültig, ihre Signaturen sind hier nicht prüfbar.",
  "store.restoreCaptures": "{n} Bilder wiederhergestellt",
  "store.restoreCaptures.one": "{n} Bild wiederhergestellt",
  "store.restoreCapturesRefused": "{n} Bilder wurden nicht wiederhergestellt:",
  "store.restoreCapturesRefused.one": "{n} Bild wurde nicht wiederhergestellt:",
  "a11yDocs.description":
    "Aus den Messungen dieses Audits erzeugt statt von Hand geschrieben: ein Konformitätsbericht im VPAT-Format und eine veröffentlichbare Erklärung zur Barrierefreiheit.",
  "a11yDocs.vpat": "Konformitätsbericht (VPAT)",
  "a11yDocs.vpatHint":
    "Jedes WCAG-2.2-Kriterium der Stufen A und AA mit dem gemessenen Ergebnis, den Belegen dahinter und ausdrücklich „Nicht bewertet“, wo nichts gemessen wurde. Im Browser als PDF druckbar.",
  "a11yDocs.statement": "Erklärung zur Barrierefreiheit",
  "a11yDocs.statementHint":
    "Die veröffentlichbare Erklärung: Konformitätsstatus, nicht barrierefreie Inhalte, Art der Prüfung, Rückmeldung und Durchsetzung. Benennt jedes Feld, das noch auszufüllen ist.",
  "a11yDocs.working": "Wird erstellt…",
  "a11yDocs.error": "Das Dokument konnte nicht erzeugt werden.",
  "theme.label": "Erscheinungsbild",
  "theme.system": "System",
  "theme.light": "Hell",
  "theme.dark": "Dunkel",
  "rail.contents": "Auf dieser Seite",
  "action.exportSaved": "Die Datei wurde erzeugt.",
  "action.savedTo": "Gespeichert unter",
  "action.downloadFallback":
    "Wenn der Download nicht startete, hier herunterladen.",
  "score.byInstrument": "Punktzahl nach Instrument",
  "matrix.caption":
    "Nichtkonforme Feststellungen nach Instrument und Schweregrad",
  "matrix.instrument": "Instrument",
  "matrix.page": "Seite",
  "matrix.score": "Ergebnis",
  "matrix.failures": "Nicht erfüllte Prüfungen",
  "matrix.total": "Gesamt",
  "matrix.legend":
    "Dunklere Felder enthalten mehr Feststellungen. Ein Punkt bedeutet keine.",
  "section.captures": "Gerenderte Aufnahmen",
  "captures.note":
    "Was der Browser tatsächlich gerendert hat, während der Durchsuchung aufgenommen. Nur über einen echten Browser gelesene Seiten erzeugen eine.",
  "captures.alt": "Gerenderte Seitenaufnahme",
  "captures.provenance": "Aufgenommen {when} · {size} CSS px · sha256 {hash}",
  "captures.undated": "Zeitpunkt nicht aufgezeichnet",
  "captures.unmeasured": "Viewport nicht gemessen",
  "captures.redacted":
    "Personenbezogene Daten vor der Aufnahme unkenntlich gemacht ({count} Stelle(n))",
  "captures.unseen":
    "Nicht unkenntlich gemacht: Der Text von {count} Frames war nicht lesbar",
  "captures.unseen.one":
    "Nicht unkenntlich gemacht: Der Text von {count} Frame war nicht lesbar",
  "section.infrastructure": "Hosting-Infrastruktur",
  "section.frameworks": "Geprüfte Rechtsakte",
  "section.findings": "Befunde",
  "section.trackers": "Drittanbieter-Telemetrie",
  "section.notice": "Inhalt der Datenschutzerklärung, Art. 13 und 14",
  "notice.explainer":
    "Jeder Punkt unten ist eine Angabe, die Art. 13 DSGVO (oder Art. 14, sofern die Daten nicht von der betroffenen Person stammen) in der Datenschutzerklärung verlangt. Das Audit hat die Erklärung selbst gelesen und jeden Punkt abgeglichen; bei einem Treffer wird die gefundene Formulierung gezeigt, damit sie geprüft werden kann.",
  "notice.article": "Artikel",
  "notice.requirement": "Verlangte Angabe",
  "notice.found": "Gefunden",
  "notice.caption":
    "Vollständigkeit der Datenschutzerklärung gegenüber der Checkliste nach Art. 13 und 14 DSGVO",
  "notice.notFetched":
    "Es war keine Datenschutzerklärung erreichbar, daher konnte die Checkliste nach Art. 13 nicht geprüft werden. Das ist keine Aussage darüber, dass die Erklärung unvollständig ist, sondern dass keine gelesen wurde.",

  "section.serviceSurface": "Maschinenseitige Oberfläche",
  "surface.explainer":
    "Die Pfade, die eine Spezifikation für einen Dienst vorschreibt, gelesen mit unauthentifizierten GET-Anfragen an den geprüften Ursprung. Das ist genau das, was der Browser eines Besuchers nie abfragt, weshalb der Crawl darüber es nicht sehen kann: eine Website kann eine makellose Erklärung und gleichzeitig eine offene Weiterleitung auf ihrem Autorisierungsendpunkt haben. Ein Autorisierungsserver, der eine gültige Client-ID verlangt, antwortet trotzdem mit seiner eigenen Fehlerbehandlung, und das ist ein Beleg.",
  "surface.reachable": "Veröffentlichte Well-known-Pfade",
  "surface.securityTxt": "security.txt (RFC 9116)",
  "surface.securityTxtExpired": "Veröffentlicht, aber abgelaufen",
  "surface.oidc": "OIDC-Discovery-Dokument",
  "surface.pkce": "PKCE S256 angeboten",
  "surface.pkceMissing": "Nicht angeboten",
  "surface.redirectUri": "redirect_uri-Prüfung",
  "surface.redirectRejected":
    "Eine nicht registrierte redirect_uri wurde abgewiesen",
  "surface.redirectAccepted":
    "Eine nicht registrierte redirect_uri wurde akzeptiert",
  "surface.errorLeak":
    "Fehlerantworten, die Implementierungsdetails preisgeben",
  "surface.discovery": "Discovery-Dokument",
  "surface.riskyGrants": "Grant-Typen, die für sich genommen ein Befund sind",
  "surface.leakDetail": "Pfade, deren Antwort Implementierungsdetails enthielt",
  "surface.unavailable":
    "Die maschinenseitige Oberfläche wurde nicht gemessen:",
  "surface.notMeasured":
    "Dieser Datensatz stammt aus der Zeit vor der Prüfung der maschinenseitigen Oberfläche; es wird keine Messung behauptet. Das ist ein Fehlen von Belegen, nicht ein Beleg für das Fehlen.",
  "section.inspection": "Tiefenprüfung",
  "inspection.explainer":
    "Was die Erklärung verspricht, wonach die Formulare fragen und was der Transport schützen würde – die Ebene, in der eine veröffentlichte Aussage der Messung gegenübergestellt wird, die sie stützt oder widerlegt.",
  "inspection.notMeasured":
    "Dieser Datensatz entstand vor der Tiefenprüfung; es wird keine Messung behauptet. Das ist fehlender Nachweis, nicht Nachweis der Abwesenheit.",
  "inspection.claims": "Aussagen der Erklärung gegen gemessenes Verhalten",
  "inspection.noClaims":
    "In den gelesenen Erklärungsseiten wurde keine prüfbare Aussage gefunden. Entweder wurde keine Erklärung erreicht, oder sie enthält keine Aussage, die diese Prüfung testen kann.",
  "inspection.claim": "Aussage in der Erklärung",
  "inspection.measured": "Gemessen",
  "inspection.status": "Status",
  "inspection.contradicted": "Widerlegt",
  "inspection.consistent": "Stimmig",
  "inspection.unclear": "Nicht feststellbar",
  "inspection.cookieTable": "Erklärte Cookie-Tabelle gegen beobachtete Cookies",
  "inspection.cookieTableMissing":
    "Auf den Erklärungsseiten war keine Cookie-Tabelle lesbar; erklärte Namen konnten daher nicht mit den gesetzten Cookies verglichen werden. Fließtext wird nicht in ein Inventar übersetzt.",
  "inspection.cookieTableUnmeasured":
    "Dieser Datensatz entstand vor dem Cookie-Tabellenabgleich; es wird keine Messung behauptet. Das ist fehlender Nachweis, nicht Nachweis der Abwesenheit.",
  "inspection.cookieClean":
    "Jeder von den Antworten gesetzte Cookie steht in der veröffentlichten Tabelle, mit einer dort beschriebenen Laufzeit und einem Zweck.",
  "inspection.cookie": "Cookie",
  "inspection.cookieDeclared": "erklärt",
  "inspection.cookieObserved": "beobachtet",
  "inspection.cookieFinding": "Befund",
  "inspection.cookieUndeclared": "nicht erklärt",
  "inspection.cookieDuration": "Laufzeit",
  "inspection.cookiePurpose": "Zweck",
  "inspection.cookieUnverified": "unbestätigt",
  "inspection.categoryParity":
    "Kategorien der Erklärung gegen die Schlüssel des Banners",
  "inspection.category": "Kategorie",
  "inspection.categorySides": "Erklärung / Banner",
  "inspection.categoryDeclared": "erklärte Kategorie",
  "inspection.categoryOffered": "Schlüssel im Banner",
  "inspection.categoryNotOffered": "kein Schlüssel angeboten",
  "inspection.categoryUnusedKey": "Schlüssel nicht beschrieben",
  "inspection.categoryObserved": "beobachtet, kein Schlüssel",
  "inspection.categoryClean":
    "Jede in der Tabelle erklärte Kategorie hat einen Schlüssel im Banner, und der Banner fragt nach keinem Zweck, den die Tabelle auslässt.",
  "inspection.categoryUnmeasured":
    "Dieser Datensatz entstand vor dem Kategorienabgleich; es wird keine Messung behauptet. Das ist fehlender Nachweis, nicht Nachweis der Abwesenheit.",
  "inspection.categorySourceRendered":
    "Die Schlüssel wurden am gerenderten Banner gelesen.",
  "inspection.categorySourceMarkup":
    "Die Schlüssel wurden aus dem ausgelieferten Markup gelesen.",
  "inspection.transport": "Transport- und Richtlinienlage",
  "inspection.cspGrade": "CSP-Note",
  "inspection.cspNone": "Keine Richtlinie ausgeliefert",
  "inspection.defects": "Schwachstelle(n)",
  "inspection.integrity": "Subresource-Integrität",
  "inspection.scripts": "Skripte mit SRI",
  "inspection.stylesheets": "Stylesheets mit SRI",
  "inspection.integrityValue":
    "{stylesWithSri} von {styles} fremden Stylesheets tragen einen Integritäts-Hash.",
  "inspection.unprotectedHosts": "Hosts, die Skripte ohne SRI ausliefern:",
  "inspection.certificate": "Ausgeliefertes Zertifikat",
  "inspection.certValidTo": "Gültig bis",
  "inspection.certProtocol": "TLS-Version",
  "inspection.certMissing": "Nicht gelesen",
  "inspection.action": "Ziel",
  "inspection.daysShort": "Tage verbleibend",
  "inspection.mixedContent":
    "Klartext-HTTP-Unterressourcen auf einer HTTPS-Seite:",
  "inspection.none": "Keine",
  "inspection.forms": "Formulare und wohin die Antworten gingen",
  "inspection.noForms":
    "In den gelesenen Seiten wurde kein Formular gefunden; die öffentliche Oberfläche verlangt also keine eingetippten Daten.",
  "inspection.form": "Formular",
  "inspection.fields": "Felder",
  "inspection.sensitive": "Sensible Klassen",
  "inspection.notes": "Hinweise",
  "inspection.thirdPartyAction": "Sendet an eine fremde Origin",
  "inspection.consentControl": "Einwilligungskontrolle vorhanden",
  "section.consent": "Einwilligungslage",
  "section.accessibility": "Barrierefreiheits-Marker",
  "section.evidence": "Beweisregister",
  "section.recordIntegrity": "Aufzeichnungsintegrität",
  "recordIntegrity.note":
    "Jedes Bild, das eine Wiederherstellung in dieses Dossier aufnehmen will, wird mit dem im gesiegelten Datensatz angegebenen Prüfwert verglichen. Was abgelehnt wird, steht hier — beim Dossier und solange es besteht.",
  "recordIntegrity.one": "1 Versuch, ein Bild aufzunehmen, wurde abgelehnt.",
  "recordIntegrity.many":
    "{n} Versuche, ein Bild aufzunehmen, wurden abgelehnt.",
  "recordIntegrity.outsideSeal":
    "Diese Einträge stehen neben dem gesiegelten Datensatz, nicht in ihm: das Siegel deckt die Prüfung ab, und ein Anhängen würde den Prüfwert verändern, der sie nachprüfbar macht.",
  "section.deletionHistory": "Löschverlauf",
  "deletionHistory.note":
    "Frühere Dossiers dieser Website, die dieses Prüfsystem entfernt hat. Ihre Befunde und Aufnahmen sind mit ihnen gegangen; die Daten unten sind der einzige Nachweis über sie.",
  "deletionHistory.one": "1 früheres Dossier dieser Website wurde entfernt.",
  "deletionHistory.many":
    "{n} frühere Dossiers dieser Website wurden entfernt.",
  "deletionHistory.outsideSeal":
    "Der Verlauf wird neben dem versiegelten Datensatz geführt, nicht in ihm: ein nachträglich eingetragener Eintrag würde den Hash verändern, den das Siegel abdeckt. Wofür das Siegel bürgt und was aus früheren Dossiers geworden ist, sind zwei verschiedene Aussagen — dies ist die zweite.",
  "section.remediation": "Maßnahmenpaket",
  "section.intelligence": "Analyse",
  "section.limitations": "Was diese Prüfung nicht sehen kann",
  "section.history": "Letzte Prüfungen in dieser Sitzung",

  "territoriality.hosting": "Gehostet in",
  "territoriality.confidence": "Konfidenz",
  "territoriality.declaredLabel": "Angegebene Jurisdiktion",
  "territoriality.declared":
    "Der Betreiber hat {region} als Jurisdiktion für den Bericht angegeben. Der verbindliche Satz folgt dieser Angabe; der Hosting-Standort ({hosting}) wird als Infrastrukturfaktum festgehalten, nicht als Niederlassung.",
  "territoriality.binding": "Als verbindlich behandelt",
  "territoriality.excluded": "Ausgeschlossen, mit Gründen",
  "territoriality.principle": "Angewandtes Prinzip",
  "territoriality.note":
    "Ein Rechtsakt wird als verbindlich behandelt, wenn der Dienst im Zuständigkeitsbereich der erlassenden Stelle steht. Rechtsakte außerhalb dieses Kreises werden als Querverweise mit Hinweis auf ihren eigenen extraterritorialen Auslöser berichtet - denn einen Rahmen, den niemand geprüft hat, auszuschließen ist selbst ein Fehler der Prüfung.",

  "infra.ip": "Adresse",
  "infra.asn": "Autonomes System",
  "infra.operator": "Betreiber",
  "infra.country": "Land",
  "infra.region": "Region",
  "infra.resolver": "Auflöser",
  "infra.nameservers": "Nameserver",
  "infra.mail": "Mail-Authentifizierung",
  "infra.tls": "Transport",
  "infra.reverse": "Reverse-DNS",

  "headers.title": "Sicherheitsheader",
  "headers.hsts": "HSTS",
  "headers.csp": "Content-Security-Policy",
  "headers.xfo": "X-Frame-Options",
  "headers.referrer": "Referrer-Policy",
  "headers.xcto": "X-Content-Type-Options",
  "headers.permissions": "Permissions-Policy",
  "headers.cookies": "Gesetzte Cookies",
  "headers.securityTxt": "security.txt (RFC 9116)",
  "headers.absent": "fehlt",
  "headers.present": "vorhanden",
  "headers.valid": "gültig",
  "common.yes": "Ja",
  "common.no": "Nein",
  "common.none": "Keine",
  "common.more": "+{n} weitere",
  "accessibility.explainer":
    "Berechnet aus den Merkmalen, die ein statisches Lesen tatsächlich sehen kann: Sprache, Titel, Alternativtexte, Beschriftungen, Zoom, Fokus und das Vorhandensein einer Erklärung. Gelesen auf jeder abgerufenen Seite und auf eine Menge reduziert, damit ein Mangel auf einer einzelnen Seite gegen den Dienst zählt. Keine Konformitätsaussage.",

  "accessibility.pageBreakdown": "Abruf je Seite",

  "accessibility.pageBreakdownNote":
    "Jede Zeile ist die Merkmalsmenge einer Seite. Die Gewichte werden renormiert, damit keiner Seite eine seitenübergreifende Erklärung abgezogen wird, die sie selbst nicht tragen kann. Diese Zahlen stehen deshalb unter der Seitenzahl des Dienstes, nicht gegen sie.",

  "accessibility.zoomOk": "Zoom zulässig",
  "accessibility.zoomBlocked": "Durch viewport-meta gesperrt",
  "accessibility.focusOk": "Fokusindikator vorhanden",
  "accessibility.focusSuppressed": "Fokusindikator unterdrückt",

  "consent.banner": "Einwilligungsoberfläche",
  "consent.library": "Plattform",
  "consent.accept": "Annehmen-Steuerung",
  "consent.reject": "Ablehnen-Steuerung",
  "consent.rejectProbe": "Abgelehnt, neu gemessen",
  "consent.rejectHonoured":
    "Abgelehnt — keine nicht wesentliche Drittanbieter-Anfrage wurde gestartet",
  "consent.rejectIgnored":
    "Abgelehnt — {count} nicht wesentliche Drittanbieter-Anfrage(n) wurden trotzdem gestartet",
  "consent.rejectNotExercised":
    "Der Abweisungs-Durchgang fand keine klickbare Schaltfläche",
  "consent.rejectNotRun": "Der Abweisungs-Durchgang wurde nicht ausgeführt",
  "a11y.axe.title": "Im Browser gemessen (axe-core)",
  "a11y.axe.rule": "Regel",
  "a11y.axe.criterion": "WCAG",
  "a11y.axe.impact": "Auswirkung",
  "a11y.axe.nodes": "Elemente",
  "a11y.axe.target": "Erstes fehlgeschlagenes Ziel",
  "a11y.axe.none":
    "Keine Verstöße — die gerenderte Seite bestand jede automatisierte WCAG-2.2-AA-Prüfung von axe-core.",
  "a11y.axe.notRun":
    "Der automatisierte Scan wurde für dieses Audit nicht ausgeführt",
  "share.loading": "Link wird geöffnet…",
  "share.missing.title": "Dieser Link ist ungültig",
  "share.missing.body":
    "Er wurde möglicherweise widerrufen oder auf einem anderen Host erstellt. Ein Freigabelink funktioniert nur auf dem Auditor, der ihn erstellt hat.",
  "share.expired.title": "Dieser Link ist abgelaufen",
  "share.expired.body":
    "Freigabelinks haben eine feste Lebensdauer, damit ein Dossier nicht ewig in einer weitergeleiteten Mail lesbar bleibt. Bitten Sie die Absenderin oder den Absender um einen neuen.",
  "share.action": "Schreibgeschützten Link teilen",
  "share.created":
    "Jeder mit diesem Link kann die Akte lesen — kein Konto, kein Schlüssel. Jederzeit widerrufbar.",
  "share.copy": "Kopieren",
  "share.copied": "Kopiert",
  "share.revoke": "Widerrufen",
  "share.unavailable":
    "Teilen erfordert den selbst gehosteten Auditor — dieser statische Host speichert keine Aufzeichnungen.",
  "verify.title": "Ist dieses Dossier das versiegelte?",
  "verify.body":
    "Geben Sie die im Dossier gedruckte Prüfungskennung ein — die Ledger-Kette wird aus ihren Einträgen neu berechnet: dieselbe Prüfung wie im Beweisabschnitt, gegen den Datensatz auf diesem Host.",
  "verify.label": "Prüfungskennung",
  "verify.placeholder": "audit_…",
  "verify.button": "Prüfen",
  "verify.checking": "Prüft…",
  "verify.valid": "Gültig — die Kette stimmt mit dem Siegel überein",
  "verify.invalid": "Ungültig — die Kette stimmt nicht überein",
  "verify.target": "Ziel",
  "verify.finished": "Abgeschlossen",
  "verify.score": "Score",
  "verify.chain": "Ledger",
  "verify.entries": "Einträge",
  "verify.rootLabel": "Anhangswurzel aus dem Dossier (optional)",
  "verify.rootPlaceholder": "a1b2c3d4e5f6a7b8…",
  "verify.rootHint":
    "Die neben dem manuellen Anhang gedruckte Wurzel. Die ersten Zeichen genügen; die Seite vergleicht sie mit der, die dieser Datensatz hält.",
  "verify.rootMatches":
    "Passt — die Wurzel auf dem Papier ist der Anhang dieses Datensatzes",
  "verify.rootDiffers":
    "Passt nicht — der Anhang auf dem Papier ist nicht der dieses Datensatzes",
  "verify.annex": "Manueller Anhang",
  "verify.annexNone": "keiner erfasst",
  "verify.annexSeal": "Anhangssiegel",
  "verify.annexIntact": "Intakt — die Einträge passen zur Anhangswurzel",
  "verify.annexBroken":
    "Gebrochen — die Einträge passen nicht zur Anhangswurzel",
  "verify.annexRoot": "Wurzel des Anhangs",
  "verify.annexBrokenNote":
    "Der Datensatz oben verifiziert, die daneben erfassten manuellen Ergebnisse passen aber nicht zu ihrem eigenen Siegel. Jemand hat eine Bestätigung nach dem Erfassen geändert oder entfernt; ein im PDF gedruckter Anhang ist damit nicht der Anhang, den dieser Datensatz hält.",
  "verify.missing":
    "Kein Audit mit dieser Kennung auf diesem Host. Eine Verifizierungsseite antwortet nur für Aufzeichnungen, die sie erreichen kann — auf einem statischen Host bedeutet das, dass der selbst gehostete Auditor nicht dahinter ist.",
  "consent.parity": "Ablehnungs-Parität",
  "consent.granular": "Granulare Zwecke",
  "consent.withdrawal": "Widerrufsweg",
  "consent.policy": "Cookie-Information",
  "consent.preconsent": "Speicherung vor Einwilligung",
  "consent.suspicious": "Beobachtete Muster",

  "consent.timingHeading": "Zeitpunkt vor Einwilligung, gemessen",
  "consent.timingNote":
    "Die Seite wurde in einem isolierten Browserkontext zweimal geladen: einmal unberührt und einmal, nachdem das Banner geschlossen wurde. Die Anfragen in der ersten Liste gingen ohne jede Einwilligungsinteraktion ab.",
  "consent.timingBefore":
    "Nicht erforderliche Anfragen vor jeglicher Interaktion",
  "consent.timingAfter": "Erst nach Einwilligung abgerufene Anfragen",
  "consent.timingNone": "Keine",
  "consent.timingUnmeasured":
    "Die Messung des Zeitpunkts vor Einwilligung ist nicht gelaufen; der Zeitpunkt dieser Cookies ist damit ungeprüft, nicht als konform befunden.",
  "consent.none": "Keine Einwilligungsoberfläche erkannt.",

  "leak.heading": "Abfluss vor Einwilligung",
  "leak.note":
    "Drei Messungen derselben Frage: Hat die Seite etwas getan, bevor sie die Erlaubnis hatte? Jede wurde in einem isolierten Browser ohne Vorgeschichte erhoben.",
  "leak.before": "Vor jeder Interaktion",
  "leak.afterReject": "Nach einer Ablehnung",
  "leak.gpc": "Mit gesetztem Sec-GPC: 1",
  "leak.none": "Nichts Unnötiges",
  "leak.requests": "{n} Anfrage(n)",
  "leak.cookies": "{n} Cookie(s)",
  "leak.gpcHonored": "Auf das Signal folgte nichts Unnötiges",
  "leak.gpcIgnored":
    "Das Signal wurde ignoriert, obwohl die Erklärung verspricht, es zu befolgen: {n} Anfrage(n) und {m} Cookie(s).",
  "leak.gpcUnpromised":
    "Das Signal wird hier nicht befolgt, und die Erklärung verspricht es auch nicht: {n} Anfrage(n) und {m} Cookie(s).",
  "leak.unmeasured": "In diesem Datensatz nicht gemessen.",

  "trackers.vendors": "Anbieter",
  "trackers.transfers": "Transferflächen",
  "trackers.establishment": "Niederlassung",
  "trackers.purpose": "Zweck",
  "trackers.category": "Kategorie",
  "trackers.requests": "Anfragen",
  "trackers.empty":
    "Die durchsuchten Seiten referenzierten keine Drittanbieter-Ressource.",

  "trackers.seenLive": "live beobachtet",
  "trackers.runtimeExplainer":
    "Als live beobachtet markiert, wenn das Anforderungsprotokoll des Browsers sie enthielt; ohne Markierung, wenn sie nur im Markup deklariert war. Ein Skript, das ein Pixel nachlädt, läuft nachdem das statische Lesen fertig ist. Ein nicht markierter Anbieter ist einer, den das Audit nicht beobachten konnte.",

  "findings.all": "Alle",
  "findings.manual": "Manuell",
  "findings.article": "Artikel",
  "findings.evidence": "Beweis",
  "findings.remediation": "Maßnahme",
  "findings.spamOmitted":
    "{n} nicht parsebare Zeilen — bleiben im Datensatz, hier weggelassen.",
  "findings.manualOnly": "Manuelle Prüfung erforderlich",
  "findings.byVerdict": "Nach Ergebnis filtern",
  "findings.bySeverity": "Nach Schwere filtern",
  "findings.empty": "Kein Befund in dieser Kategorie.",
  "section.attestation": "Manuelle Bestätigung",
  "attestation.note":
    "Dreiundzwanzig Kontrollen lassen sich von außen nicht entscheiden; die Engine meldet sie als unbewertet und nimmt sie aus dem Nenner. Was eine Person tatsächlich geprüft hat, wieder aufzunehmen, ändert den versiegelten Datensatz nie.",
  "attestation.pdfLead":
    "Der Anhang liegt neben dem versiegelten Datensatz auf einer eigenen Kette: die Einträge unten wurden nach dem Crawl von einer Person erfasst und daher als zweite Punktzahl gedruckt, nicht zur vom System signierten Zahl addiert.",
  "attestation.pdfAttestedNote":
    "Die versiegelte Punktzahl plus {n} von einer Person bestätigte Kontrolle(n). Die beiden Zahlen werden nie zusammengeführt.",
  "attestation.pdfCheck":
    "Dieser Anhang wird unter derselben Adresse wie der Datensatz geprüft:",
  "attestation.pdfSeal": "Wurzel des Anhangs",
  "attestation.pdfUnsigned": "Kein Anhangssiegel",
  "attestation.pdfEvidence": "{n} Nachweisdatei(en) beim Anhang.",
  "pdf.continued": "(Fortsetzung)",
  "pdf.tableContinued": "Fortsetzung von der vorigen Seite",
  "attestation.pdfUnreadable":
    "Die Engine konnte beim Druck dieses Dossiers nicht nach dem manuellen Anhang gefragt werden; der Anhang ist daher nicht Teil dieser Kopie. Die gemessene Punktzahl oben bleibt davon unberührt; die Prüfadresse unten meldet den Anhang so, wie die Engine ihn hält.",
  "attestation.measured": "Von der Engine gemessen",
  "attestation.measuredNote":
    "Der Wert des versiegelten Datensatzes. Was unten eingetragen wird, verschiebt diese Zahl nicht.",
  "attestation.withAttestations": "Mit manuellen Nachweisen",
  "attestation.attested": "Bestätigt",
  "attestation.pending": "{n} Kontrolle(n) warten noch auf eine Person",
  "attestation.intact": "Siegel des Anhangs intakt",
  "attestation.broken": "Siegel des Anhangs passt nicht zu den Einträgen",
  "attestation.counts": "{n} von {total} erfasst",
  "attestation.result": "Ergebnis",
  "attestation.method": "Methode (wie geprüft wurde)",
  "attestation.sample": "Stichprobe (was geprüft wurde)",
  "attestation.who": "Geprüft von",
  "attestation.noteField": "Notiz",
  "attestation.required":
    "Methode, Stichprobe und Name sind Pflicht: ein Ergebnis ohne sie ist nicht wiederholbar.",
  "attestation.add": "Bestätigen",
  "attestation.edit": "Bearbeiten",
  "attestation.save": "Bestätigung speichern",
  "attestation.remove": "Entfernen",
  "attestation.failed": "Die Bestätigung wurde nicht gespeichert.",
  "attestation.empty":
    "In diesem Audit braucht keine Kontrolle ein manuelles Ergebnis.",
  "attestation.unavailable":
    "Bestätigungen liegen auf der Engine; dieser Build hat keinen Ort dafür. Für ein manuelles Ergebnis den Audit gegen eine laufende Engine ausführen.",
  "triage.label": "Entscheidung",
  "triage.open": "Offen",
  "triage.accepted": "Akzeptiert",
  "triage.fixed": "Behoben",
  "triage.dismissed": "Kein Mangel",
  "triage.reason": "Begründung (wird mit der Entscheidung gespeichert)",
  "triage.owner": "Verantwortlich",
  "triage.due": "Fällig bis",
  "triage.save": "Entscheidung speichern",
  "triage.cancel": "Abbrechen",
  "triage.failed":
    "Die Entscheidung wurde nicht gespeichert. Engine prüfen und erneut versuchen.",

  "landing.faq.heading": "Was vor dem Bezahlen gefragt wird",
  "landing.faq.body":
    "Sechs Antworten, darunter die, die eine Verkaufsseite sonst auslässt.",
  "landing.faq.0.q": "Was, wenn der Audit nichts findet?",
  "landing.faq.0.a":
    "Das Dossier kommt trotzdem: was gemessen wurde, die Header Ihres Servers, die gesetzten Cookies, die anwendbaren Instrumente und die Beobachtung hinter jedem Befund. Ein sauberes Ergebnis ist datierter Nachweis, den man vorlegen kann — genau das verlangt ein Prüfer oder ein Kunde.",
  "landing.faq.1.q": "Ist das ein Rechtsgutachten?",
  "landing.faq.1.a":
    "Nein, es ist ein Nachweis. Jeder Befund nennt das Instrument, die Beobachtung, auf der er beruht, und die Abhilfe; eine fachkundige Person bestätigt oder verwirft ihn. Das Dossier sagt auch, was es nicht sehen kann — ein Werkzeug, das seine Abdeckung überzeichnet, ist schlimmer als eines, das die Lücke einräumt.",
  "landing.faq.2.q": "Verändert der Audit etwas auf meiner Seite?",
  "landing.faq.2.a":
    "Nein. Er sendet eine begrenzte Zahl von GET-Anfragen, respektiert robots.txt über die Startseite hinaus, übermittelt kein Formular und tippt nichts ein. Seiten, die eine einfache Anfrage abweisen, werden in einem lokalen Browser neu gelesen, so wie es der Browser eines Besuchers täte; von den abgerufenen Seiten entstehen Screenshots.",
  "landing.faq.3.q": "Wo liegen meine Daten, und wie lange?",
  "landing.faq.3.a":
    "Das Dossier liegt auf der eigenen Engine des Betreibers, nicht in einem Analyse-Dienst Dritter, und wird an die angegebene Adresse gemailt. Zahlungsdaten bleiben beim Zahlungsdienstleister. Auf Löschungsverlangen werden Datensatz und Screenshots entfernt, die Löschung wird protokolliert.",
  "landing.faq.4.q": "Bekomme ich eine Rechnung mit Firma und USt-IdNr.?",
  "landing.faq.4.a":
    "Ja. Beide Felder stehen optional im Bestellformular und reisen mit der Zahlung, damit die Rechnung sie trägt. Der Preis von 29,99 € enthält die Umsatzsteuer.",
  "landing.faq.5.q": "Was, wenn das Dossier nie ankommt?",
  "landing.faq.5.a":
    "Schreiben Sie an erdalbirinci@gmail.com. War das Ziel nicht erreichbar oder kam die Datei nicht an, wird der Audit erneut ausgeführt oder die Zahlung erstattet — ein verspätetes Dossier ist kein geliefertes Dossier.",

  "precheck.kicker": "Gratis-Prüfung",
  "precheck.heading": "Sehen Sie vor dem Bezahlen, was Ihre Seiten schon sagen",
  "precheck.body":
    "Dieselbe Engine, die das Dossier schreibt, liest eine Seite und meldet drei Dinge, die sie aus dieser einen Antwort belegen kann. Das ist ein Ausschnitt des Audits, und wird auch so genannt: kein Crawl, keine Consent-Messung, kein Ledger. Der volle Lauf fügt alle drei hinzu.",
  "precheck.label": "Website",
  "precheck.button": "Gratis-Prüfung starten",
  "precheck.running": "Wird gelesen…",
  "precheck.error": "Das sieht nicht nach einer Website-Adresse aus.",
  "precheck.unavailable":
    "Die Prüfung erreichte die Engine gerade nicht. Das Bestellformular funktioniert weiter; ein hier bestellter Audit läuft auf der Engine des Betreibers.",
  "precheck.limit":
    "Eine Anfrage pro Lauf, einige pro Minute je Besucher. Kein Konto, keine E-Mail, nichts gespeichert.",
  "precheck.self": "Auf dieser Seite ausführen",
  "precheck.result.heading": "Gemessen auf {host}",
  "precheck.result.cta": "Ein vollständiges Dossier ansehen",
  "precheck.pass": "vorhanden",
  "precheck.fail": "fehlt",
  "precheck.check.csp": "Content-Security-Policy",
  "precheck.check.hsts": "Strict-Transport-Security",
  "precheck.check.cookies": "Cookies vor der Einwilligung",
  "precheck.check.consent": "Einwilligungsbanner",
  "precheck.check.privacy": "Link zur Datenschutzerklärung",
  "precheck.check.framing": "Clickjacking-Schutz",
  "precheck.report.label": "E-Mail für den einseitigen Bericht",
  "precheck.report.button": "Einseitiges PDF zusenden",
  "precheck.report.busy": "Seite wird gezeichnet…",
  "precheck.report.error":
    "Diese Adresse wurde abgelehnt, es wurde nichts gesendet.",
  "precheck.report.note":
    "Eine Seite: die Befunde oben, was sie nicht belegen, und mit der Adresse wird sonst nichts gemacht.",

  "pricing.kicker": "Preise",
  "pricing.heading": "Ein einzelnes Audit oder eine Website in Beobachtung",
  "pricing.body":
    "Die Engine ist in allen drei Fällen dieselbe. Die Pläne unterscheiden sich darin, wie oft sie läuft, wie viele Websites sie abdeckt und wessen Namen das Dokument trägt.",
  "pricing.once": "einmalig, inklusive Umsatzsteuer",
  "pricing.monthly": "pro Monat, inklusive Umsatzsteuer",
  "pricing.choose": "Wählen",
  "pricing.chosen": "Gewählt",
  "pricing.selected": "Im Bestellformular: {plan}",
  "pricing.note":
    "Ein Beobachtungsplan prüft dieselbe Website erneut und sendet den Änderungsbericht. Kündigung jederzeit im Abrechnungsportal.",
  "plan.single.name": "Einzelnes Audit",
  "plan.single.body":
    "Ein Crawl über bis zu 25 Seiten, das versiegelte Dossier und das PDF innerhalb von zwei Stunden.",
  "plan.monitoring.name": "Beobachtung",
  "plan.monitoring.body":
    "Dasselbe Audit jeden Monat, mit der Differenz zum Datensatz des Vormonats.",
  "plan.agency.name": "Agentur",
  "plan.agency.body":
    "Zehn Websites, monatlich beobachtet, auf Ihrem Briefkopf statt auf unserem.",

  "cases.kicker": "Aus den Akten",
  "cases.heading": "Dossiers, die diese Engine tatsächlich erzeugt hat",
  "cases.body":
    "Bewertungen, Urteile und wie viele Regelwerke die jeweilige Website banden. Ziele und Audit-Kennungen werden nie veröffentlicht.",
  "cases.improved": "{from} → {to} nach den Korrekturen",
  "cases.snapshot": "Gemessen im {month}",
  "cases.binding": "{count} Regelwerke banden die Website",
  "cases.empty": "Es wurden noch keine Dossiers veröffentlicht.",

  "commerce.heading": "Vertrieb",
  "commerce.body":
    "Abonnements kommen von Stripe, Adressen aus der kostenlosen Prüfung. Beides liegt bei der Engine, damit diese Konsole ohne zweites Dashboard antworten kann.",
  "commerce.subscriptions": "Beobachtungspläne",
  "commerce.leads": "Adressen aus der kostenlosen Prüfung",
  "commerce.empty.subscriptions": "Es ist noch kein Abonnement eingegangen.",
  "commerce.empty.leads":
    "Niemand hat bisher einen kostenlosen Bericht angefordert.",
  "commerce.cancel": "Hier als storniert markieren",
  "commerce.cancelNote":
    "Das korrigiert nur diese Liste. Es stoppt keine Abrechnung — die geschieht bei Stripe.",
  "commerce.status.active": "aktiv",
  "commerce.status.canceled": "storniert",
  "commerce.status.past_due": "Zahlung fehlgeschlagen",
  "commerce.status.paused": "pausiert",
  "commerce.sites": "{count} Websites",
  "commerce.checked": "{passed} von {total} Prüfungen bestanden",
  "share.expires": "Dieser Link funktioniert bis {date}.",

  "stats.heading": "Was die letzten Dossiers erreicht haben",
  "stats.body":
    "Von dieser Engine erzeugt, versiegelt und gespeichert. Keine Referenzen, keine Logos — die Datensätze sind der Beleg.",
  "stats.median": "Median {score} über {count} Dossiers.",

  "legal.aria": "Rechtliches und Prüfung",
  "legal.accessibility": "Barrierefreiheit",
  "legal.imprint": "Impressum",
  "legal.terms": "AGB",
  "legal.privacy": "Datenschutz",
  "legal.withdrawal": "Widerruf",
  "legal.verify": "Dossier prüfen",

  "landing.pay.language": "Sprache des Berichts",
  "landing.pay.language.hint":
    "Dossier, Befunde und Anschreiben kommen in dieser Sprache.",
  "landing.pay.company": "Firma (optional)",
  "landing.pay.vat": "USt-IdNr. (optional)",

  "landing.finding.afterLabel": "Nach der Korrektur",
  "landing.finding.afterTitle":
    "Dieselbe Zeile, sobald die Erklärung vollständig ist",
  "landing.finding.afterBody":
    "Die fehlenden Art.-13-Angaben stehen namentlich in der Datenschutzerklärung, die Beobachtung, die die Lücke fand, bleibt im Ledger, und der nächste Audit misst die Änderung dagegen, statt die Sache für erledigt zu erklären.",

  "evidence.entries": "Einträge",
  "evidence.chainEntries": "Ketteneinträge",
  "evidence.root": "Kettenwurzel",
  "evidence.seal": "Siegel",
  "evidence.key": "Schlüsselkennung",
  "evidence.sealedAt": "Versiegelt am",
  "evidence.ledgerVersion": "Siegelversion",
  "evidence.recordDigest": "Prüfsumme des Datensatzes",
  "evidence.cover": "Datensatz abgedeckt",
  "evidence.covered": "Ja. Das Siegel signiert die Felder dieses Datensatzes.",
  "evidence.altered": "Nein. Der Datensatz wurde nach dem Siegeln geändert.",
  "evidence.notCovered":
    "Nein. Ein Siegel der Version 1 signiert nur die Kette.",
  "evidence.notInSeal": "Nicht in diesem Siegel",
  "evidence.verifiedRecord": "Kette und Datensatz verifiziert",
  "evidence.alteredBadge": "Datensatz geändert",
  "evidence.notCoveredBadge": "Kette verifiziert, Datensatz ungebunden",
  "evidence.alteredNote":
    "Die Kette lässt sich aus den Einträgen neu berechnen und die Wurzel stimmt, doch die eigenen Felder des Datensatzes ergeben nicht mehr die Prüfsumme, die das Siegel signiert. Nach dem Siegeln wurde etwas bearbeitet; bis das Original wiederhergestellt ist, darf auf den Nachweis nicht gebaut werden.",
  "evidence.notCoveredNote":
    "Die Kette ist verifiziert, doch dieses Siegel stammt aus der Zeit vor der Datensatzbindung: Es signiert die Hash-Kette und nicht die Felder des Datensatzes, ein bearbeitetes Feld bliebe hier also unbemerkt. Siegeln Sie das Dossier neu (`npm run ledger:migrate`); bis dahin gilt: Kette intakt, Datensatz unbelegt.",
  "evidence.verified":
    "Kette verifiziert. Jeder Hash berechnet sich aus seinem Vorgänger.",
  "evidence.broken": "Kette gebrochen",
  "evidence.verifyRunning": "Wird verifiziert",
  "evidence.assessment": "Bewertung",
  "evidence.confidence": "Konfidenz",

  "remediation.privacyPolicy": "Datenschutzerklärung",
  "remediation.cookieBanner": "ePrivacy-Einwilligungstor",
  "remediation.securityTxt": "security.txt",
  "remediation.accessibilityStatement": "Barrierefreiheitserklärung",
  "remediation.aiDisclosure": "KI-Verordnung Offenlegung",
  "aiact.badgeTitle": "EU-KI-Verordnung",
  "aiact.badgeArticle": "Artikel 50 · Transparenzpflichten für KI-Systeme",
  "aiact.disclosurePresent": "Offenlegung vorhanden",
  "aiact.disclosureAbsent": "Offenlegung fehlt",
  "aiact.surfaces": "KI-Oberfläche(n) erkannt",
  "remediation.personalised": "Aus der Prüfung personalisiert",
  "remediation.generic":
    "Generische Vorlage - Prüfung starten zum Personalisieren",
  "remediation.notices": "Vor der Veröffentlichung",
  "remediation.languageNote":
    "Die erzeugten Dokumente sind Englischsprachig. Sie sind Rechtsvorlagen mit bewusst fixiertem Wortlaut; ihre Übersetzung ist eine Rechtshandlung und gehört zur Kanzlei, nicht zum Generator.",

  "engine.summary": "Zusammenfassung",
  "engine.note":
    "Verfasst von der lokalen Regel-Engine aus den Beobachtungen der Engine selbst. Es wird kein externes Modell verwendet, daher ist die Analyse allein aus der Beweiskette reproduzierbar.",
  "engine.jurisdiction": "Begründung des Rechtsgebiets",
  "engine.priority": "Priorisierte Maßnahmen",
  "engine.residual": "Restrisiko",

  "error.invalid": "Geben Sie einen Host oder eine https://-Adresse ein.",
  "error.network": "Der Prüfungsdienst antwortet nicht. Prüfen Sie Port 5181.",
  "error.static":
    "Dieser Stand hat keinen Prüfungsdienst im Hintergrund, daher kann hier keine Prüfung gestartet werden.",
  "static.notice":
    "Diese Bereitstellung ist eine Vorschau ohne angeschlossenen Prüfungsdienst; ein neues Ziel kann nicht gecrawlt werden.",
  "static.open": "Beispielprüfung öffnen",
  "empty.title": "Noch keine Prüfung",
  "empty.body":
    "Geben Sie oben ein öffentliches Ziel ein. Die Prüfung sendet eine begrenzte Anzahl von Anfragen, beachtet robots.txt jenseits der Startseite und sendet nichts an das Ziel: kein Formular wird abgeschickt, nichts wird eingegeben. Seiten, die ein direkter Abruf abweist, werden in einem lokalen Browser erneut gelesen, so wie es der Browser eines Besuchers täte.",
  disclaimer:
    "Eine automatisierte Prüfung ist ein Beweis, keine Rechtsberatung. Jeder Befund nennt die Beobachtung, auf der er beruht, damit ihn ein qualifizierter Prüfer bestätigen oder verwerfen kann.",
  "app.language": "Sprache",
  "landing.live.demo": "Live-Demo",
  "landing.order.heading": "Audit beauftragen",

  "landing.hero.title":
    "Finden Sie heraus, was eine Aufsichtsbehörde auf Ihrer Website finden würde.",
  "landing.hero.lede":
    "Geben Sie uns eine URL. Einen Tag später kommt ein PDF: wo Ihre Website tatsächlich ausgeliefert wird, welche Datenschutz- und Barrierefreiheitsgesetze dieses Hosting für Sie macht, jeden Dritten, den die Seite kontaktiert, und eine hash-verkettete Niederschrift, die belegt, dass die Befunde nachträglich nicht bearbeitet wurden.",
  "landing.hero.cta": "Audit starten",
  "landing.nav.how": "So funktioniert es",
  "landing.nav.instruments": "Rechtsrahmen",
  "landing.nav.evidence": "Nachweis",

  "landing.proof.0.value": "24 Stunden",
  "landing.proof.0.label": "Von der Zahlung bis zur PDF in Ihrem Posteingang.",
  "landing.proof.1.label": "Ein Preis, alle Steuern enthalten.",
  "landing.proof.2.label":
    "Richtlinien, jede davon an Ihr eigenes Hosting gebunden.",

  "landing.pay.region": "Wo ist Ihr Unternehmen niedergelassen?",
  "landing.pay.region.hint":
    "Das Dossier wird nach den Regelungen dieser Jurisdiktion erstellt.",
  "landing.pay.sector": "In welcher Branche ist Ihr Unternehmen tätig?",
  "landing.pay.sector.hint":
    "Der Bericht wendet die Vorschriften an, die diese Branche binden.",
  "landing.pay.sector.placeholder": "Branche wählen",
  "landing.pay.sector.error": "Wählen Sie die Branche Ihres Unternehmens.",
  "landing.pay.gate.sector": "Wählen Sie vor der Zahlung Ihre Branche.",
  "landing.pay.site": "Website-Adresse",
  "landing.pay.email": "E-Mail für den Bericht",
  "landing.pay.error.site":
    "Geben Sie eine Webadresse ein, zum Beispiel example.com oder https://example.com.",
  "landing.pay.error.email":
    "Geben Sie die Adresse ein, an die der Bericht gehen soll.",
  "landing.pay.note":
    "Alle Steuern enthalten. Lieferung innerhalb von 24 Stunden.",
  "landing.chip.0": "Deterministische Bewertung",
  "landing.chip.1": "Hash-verkettetes Journal",
  "landing.chip.2": "{count} Regelwerke",
  "landing.chip.3": "PDF · JSON · CSV",
  "landing.pay.domain":
    "Die Berichtsadresse muss auf der Domain der Website liegen: {domain}.",
  "landing.pay.verify": "Bestätigungscode",
  "landing.pay.verify.hint":
    "Senden Sie einen Code an die Berichtsadresse und tragen Sie ihn hier ein.",
  "landing.pay.verify.send": "Code senden",
  "landing.pay.verify.again": "Erneut senden",
  "landing.pay.verify.sending": "Wird gesendet…",
  "landing.pay.verify.placeholder": "6-stelliger Code",
  "landing.pay.verify.sent":
    "Ein Code ist unterwegs an {email}. Er gilt 15 Minuten.",
  "landing.pay.verify.wrong":
    "Dieser Code ist nicht der gesendete, oder er ist abgelaufen.",
  "landing.pay.verify.unavailable":
    "Der Code konnte gerade nicht gesendet werden.",
  "landing.pay.consent": "Ich stimme der Analyse dieser Website zu.",
  "landing.pay.consent.error":
    "Setzen Sie vor der Bestellung das Zustimmungskästchen.",
  "landing.pay.marketing":
    "Informieren Sie mich über spätere Audits, Neuigkeiten und Rabatte.",
  "landing.pay.marketing.hint":
    "Optional. Wird nur zum Schreiben an Sie verwendet, und jede Nachricht nennt den Weg zum Abbestellen.",
  "landing.pay.gate.domain":
    "Die Berichtsadresse muss zur Domain der Website passen.",
  "landing.pay.gate.code":
    "Bestätigen Sie vor der Zahlung den gesendeten Code.",
  "landing.pay.gate.consent":
    "Setzen Sie vor der Zahlung das Zustimmungskästchen.",
  "landing.pay.terms": "Ich akzeptiere die AGB und die Datenschutzhinweise.",
  "landing.pay.terms.error":
    "Bitte akzeptieren Sie vor der Bestellung die AGB.",
  "landing.pay.withdrawal":
    "Ich stimme zu, dass das Audit sofort beginnt, und bestätige, dass mein Widerrufsrecht mit vollständiger Erbringung endet (§ 356 Abs. 5 BGB).",
  "landing.pay.withdrawal.error":
    "Bitte setzen Sie vor der Bestellung das Widerrufskästchen: das Audit beginnt sofort.",
  "landing.pay.binding":
    "Mit dem Klick geben Sie eine verbindliche Bestellung ab und müssen {price} zahlen.",
  "landing.pay.gate.terms":
    "AGB und sofortiger Beginn müssen bestätigt sein, um zu zahlen.",
  "landing.pay.button": "Zahlungspflichtig bestellen — {price}",
  "landing.pay.busy": "Sichere Zahlung wird geöffnet…",
  "landing.pay.status":
    "Das Audit liest ausschließlich Ihre öffentlich erreichbaren Seiten. Es wird kein Formular abgeschickt, nichts ausgefüllt und keine Anmeldung erstellt.",
  "landing.pay.unreachable": "Der Zahlungsdienst war nicht erreichbar.",
  "landing.pay.answered": "Der Zahlungsdienst antwortete mit {status}.",
  "landing.pay.still.order": "Sie können auch weiterhin bestellen:",
  "landing.pay.still.email": "E-Mail",

  "landing.confirm.title": "Zahlung erhalten.",
  "landing.confirm.body":
    "Ihre Bestellung ist eingegangen. Das Audit läuft gegen Ihre öffentlichen Seiten, und das PDF erreicht die von Ihnen angegebene Adresse innerhalb von 24 Stunden. Weitere Schritte sind nicht nötig.",
  "landing.confirm.missing":
    "Ist nichts angekommen, prüfen Sie zuerst den Spam-Ordner und schreiben Sie dann an",
  "landing.confirm.quote":
    " — mit Angabe der Adresse, mit der Sie bestellt haben.",
  "landing.confirm.again": "Ein weiteres Audit bestellen",

  "landing.pixel.kicker": "Pixel-Trailer",
  "landing.pixel.heading": "Das ganze Audit, in Pixeln",
  "landing.pixel.body":
    "Zehn Szenen bei 320 Pixeln Breite: Adresse, Crawl, Browser, Ablehnung, Header, bindende Instrumente, Score, Dossier, Siegel und die Überwachung, die es aktuell hält. Jede Zahl darin stammt aus dem Beispielrecord selbst.",
  "landing.pixel.label":
    "Pixelanimation eines Audits, von der Adresse bis zum versiegelten Dossier",
  "landing.pixel.play": "Abspielen",
  "landing.pixel.pause": "Pause",
  "landing.pixel.restart": "Erneut abspielen",
  "landing.pixel.chapter": "Szene",
  "landing.pixel.scene.0.title": "Adresse",
  "landing.pixel.scene.0.note":
    "Der Hostname wird aufgelöst, bevor eine Seite geladen wird: die Adresse, das Netz und das Land, dessen Recht daraus folgt.",
  "landing.pixel.scene.1.title": "Crawl",
  "landing.pixel.scene.1.note":
    "Bis zu fünfundzwanzig Seiten, drei Ebenen tief, robots.txt beachtet, ein Template je Cluster, damit ein Katalog nicht das ganze Budget frisst.",
  "landing.pixel.scene.2.title": "Rendern",
  "landing.pixel.scene.2.note":
    "Ein echter Browser baut die Seite auf, führt ihre Skripte aus und stellt ihre Anfragen; ein Frame bleibt als Beweis.",
  "landing.pixel.scene.3.title": "Ablehnen",
  "landing.pixel.scene.3.note":
    "Zuerst wird der Banner abgelehnt. Was trotzdem lädt, ist der Befund: ein Tracker, der eine Ablehnung überlebt, hat nie auf Erlaubnis gewartet.",
  "landing.pixel.scene.4.title": "Header",
  "landing.pixel.scene.4.note":
    "HSTS, CSP, nosniff, Referrer-Policy und Permissions-Policy werden so gelesen, wie sie gesendet wurden. Jeder fehlende ist eine Kontrolle mit Folge.",
  "landing.pixel.scene.5.title": "Bindung",
  "landing.pixel.scene.5.note":
    "Das Hosting entscheidet das Recht: sieben Instrumente binden, einundsiebzig sind mit Begründung ausgeschlossen.",
  "landing.pixel.scene.6.title": "Score",
  "landing.pixel.scene.6.note":
    "Befunde werden zu einem Score und einem Urteil, samt der beiden Familienwerte, an denen er gemessen wurde.",
  "landing.pixel.scene.7.title": "Dossier",
  "landing.pixel.scene.7.note":
    "Der Record wird zu einem Dokument mit eigenem Inhalt: Umfang, Hosting, Tracking, Belege und Abhilfe.",
  "landing.pixel.scene.8.title": "Siegel",
  "landing.pixel.scene.8.note":
    "Neun Ledger-Einträge werden verkettet und mit HMAC-SHA-256 signiert; ein nachträglich geändertes Dossier verifiziert nicht mehr.",
  "landing.pixel.scene.9.title": "Überwachung",
  "landing.pixel.scene.9.note":
    "Ein monatlicher Lauf findet die Änderung, ein Webhook meldet sie, und ein Token gibt ein Dossier an einen Leser: nur lesend, widerrufbar, befristet.",

  "landing.film.kicker": "Das ganze System",
  "landing.film.heading": "Ein Audit, von Anfang bis Ende",
  "landing.film.body":
    "Neun Bilder, ein Durchlauf: die Adresse wird zu einem Host aufgelöst, ihre Seiten werden in einem echten Browser geöffnet, das Consent-Banner wird abgelehnt, um zu sehen, was übrig bleibt, die Header werden so gelesen, wie sie kamen, das Hosting entscheidet über die Bindung — und das Ergebnis wird bewertet, geschrieben und versiegelt.",
  "landing.film.play": "Abspielen",
  "landing.film.pause": "Pause",
  "landing.film.restart": "Neu abspielen",
  "landing.film.chapter": "Kapitel",
  "landing.studio.kicker": "Das ganze System, in einem Film",
  "landing.studio.heading": "Alles, woraus das Dossier gebaut ist",
  "landing.studio.body":
    "Zwölf Kapitel: der Host und das Recht, das er mitbringt, der Crawl, der Browser, das abgelehnte Banner, die Header, {count} Regelwerke und {controls} Kontrollen, die Belege, die zwei Punktzahlen, das Dossier, das Siegel und die Wache, die es aktuell hält.",
  "landing.studio.play": "Abspielen",
  "landing.studio.pause": "Pause",
  "landing.studio.restart": "Von vorn",
  "landing.studio.chapter": "Kapitel",
  "landing.studio.scene.0.title": "Identität",
  "landing.studio.scene.0.note":
    "Aus einem Hostnamen werden Adresse, Netz und Land; das Land entscheidet, welche Regelwerke binden, bevor irgendetwas gemessen wird.",
  "landing.studio.scene.1.title": "Crawl",
  "landing.studio.scene.1.note":
    "Die Seite und worauf sie zeigt: Links, Formulare, Skripte, eine robots-Regel, eine Sitemap, Subdomains — jeweils mit Status, Gewicht und Zeit.",
  "landing.studio.scene.2.title": "Rendern",
  "landing.studio.scene.2.note":
    "Die Seite wird in einem echten Browser geöffnet, nicht als Text gelesen: DOM gebaut, Skripte ausgeführt, Speicher und Cookies gelesen, ein Frame als Beleg behalten.",
  "landing.studio.scene.3.title": "Ablehnen",
  "landing.studio.scene.3.note":
    "Die Einwilligung wird abgelehnt, bevor sie erteilt wird. Was trotzdem lädt, ist der Befund, und jeder Tracker, der die Ablehnung überlebt, wird benannt.",
  "landing.studio.scene.4.title": "Header",
  "landing.studio.scene.4.note":
    "HSTS, CSP, nosniff und Referrer-Policy werden so gelesen, wie sie gesendet wurden. Ein fehlender Header ist eine Kontrolle, keine Geschmacksfrage.",
  "landing.studio.scene.5.title": "Bindung",
  "landing.studio.scene.5.note":
    "{count} Regelwerke in einer Tabelle. Sieben binden diesen Host, einundsiebzig sind ausgeschlossen — jede Ausschließung mit dem Auslöser, der sie entschied.",
  "landing.studio.scene.6.title": "Kontrollen",
  "landing.studio.scene.6.note":
    "{controls} Kontrollen, jede an einen Artikel und eine Schwere gebunden, nach Abschnitt und Familie bewertet, damit ein schwacher Bereich nicht im Mittel verschwindet.",
  "landing.studio.scene.7.title": "Belege",
  "landing.studio.scene.7.note":
    "Jede Aussage behält ihren Beleg: die Header-Zeile, den DOM-Schnappschuss, den Screenshot, das abgelehnte Banner — gehasht, damit sie später prüfbar bleibt.",
  "landing.studio.scene.8.title": "Zwei Punktzahlen",
  "landing.studio.scene.8.note":
    "Die Engine bewertet den Crawl, ein Prüfer bewertet, was nur ein Mensch lesen kann. Beide stehen nebeneinander und werden nie gemittelt.",
  "landing.studio.scene.9.title": "Dossier",
  "landing.studio.scene.9.note":
    "Ein PDF mit eigenem Inhalt: Geltungsbereich, Territorialität, Infrastruktur, Übermittlungen, Befunde, Behebung und Grenzen.",
  "landing.studio.scene.10.title": "Siegel",
  "landing.studio.scene.10.note":
    "Jeder Ledger-Eintrag wird mit HMAC-SHA-256 versiegelt und an den vorigen gekettet; ein danach geändertes Dossier lässt sich nicht verifizieren.",
  "landing.studio.scene.11.title": "Wache",
  "landing.studio.scene.11.note":
    "Das Audit läuft nach Plan erneut und wird mit dem letzten verglichen; Änderungen kommen als schreibgeschützter Freigabelink.",
  "landing.film.scene.0.title": "Auflösung",
  "landing.film.scene.0.note":
    "Bevor irgendetwas gemessen wird, wird der Hostname aufgelöst: Adresse, Netz und das daraus folgende Land entscheiden, welches Recht gilt.",
  "landing.film.scene.1.title": "Ablauf",
  "landing.film.scene.1.note":
    "Zuerst die Startseite, dann was sie zeigt — Links, Formulare, Skripte, eine robots-Regel, eine Sitemap, Subdomains — jeweils mit Status, Gewicht und Zeit.",
  "landing.film.scene.2.title": "Rendering",
  "landing.film.scene.2.note":
    "Seiten werden nicht als Text geparst, sondern in einem echten Browser geöffnet: DOM wird gebaut, Skripte laufen, Requests gehen raus, ein Frame bleibt als Beleg.",
  "landing.film.scene.3.title": "Consent",
  "landing.film.scene.3.note":
    "Das Banner wird geöffnet und zuerst „Ablehnen“ gedrückt. Was trotzdem lädt, ist der Befund: ein Tracker, der eine Ablehnung überlebt, hat nie auf Erlaubnis gewartet.",
  "landing.film.scene.4.title": "Header",
  "landing.film.scene.4.note":
    "Die Antwort-Header werden so gelesen, wie sie gesendet wurden. Fehlende HSTS, CSP, nosniff und Referrer-Policy sind keine Geschmacksfrage — jede ist eine Kontrolle mit Folge.",
  "landing.film.scene.5.title": "Bindung",
  "landing.film.scene.5.note":
    "Nur die Regelwerke, die das Hosting bindend macht, werden bewertet — hier sieben — und die einundsiebzig übrigen mit Begründung ausgeschlossen.",
  "landing.film.scene.6.title": "Wertung",
  "landing.film.scene.6.note":
    "Jeder Befund trägt Kontrolle, Artikel und Schweregrad; die Abschnitte werden bewertet, die Familien auch, und Urteil wie Risiko folgen daraus.",
  "landing.film.scene.7.title": "Schrift",
  "landing.film.scene.7.note":
    "Das Dossier wird als Dokument mit eigenem Inhalt geschrieben: Umfang, Territorialität, Infrastruktur, Transfers und der Beleg hinter jeder Aussage.",
  "landing.film.scene.8.title": "Siegel",
  "landing.film.scene.8.note":
    "Jeder Registereintrag wird mit HMAC-SHA-256 versiegelt und an den vorigen gekettet; ein nachträglich verändertes Dossier lässt sich nicht verifizieren.",

  "landing.steps.heading": "So funktioniert es",
  "landing.examines.heading": "Was es prüft",
  "landing.limits.heading": "Was dieses Audit nicht sehen kann",

  "landing.examines.body":
    "{count} Richtlinien, angewendet nur dort, wo das eigene Hosting des Ziels sie verbindlich macht. Ein in Deutschland gehosteter Dienst wird an den EU-Instrumenten gemessen und schließt CCPA aus — mit festgehaltener Begründung, weil eine Richtlinie, die niemand geprüft hat, nicht als unanwendbar gemeldet werden kann.",
  "landing.shots.heading": "Im Dossier",
  "landing.shots.body":
    "Drei Bildschirme einer echten Prüfung von example.com, aufgenommen mit dem Motor im heutigen Stand — dasselbe Dossier, aus dem das PDF entsteht.",
  "landing.shots.0.caption":
    "Der Startbildschirm: das Ergebnis, der Score und die Rechtsakte, die Ihr Hosting verbindlich macht.",
  "landing.shots.0.alt":
    "Der erste Bildschirm des Dossiers: ein Gesamtscore, das Ergebnis Nicht konform und Score-Balken je Rechtsakt.",
  "landing.shots.1.caption":
    "Staatliche Territorialität: was bindet, was als Querverweis berichtet wird, und die Begründung hinter jeder Entscheidung.",
  "landing.shots.1.alt":
    "Der Territorialitätsabschnitt: gehostet in den Vereinigten Staaten, sieben als bindend behandelte Rechtsakte, jeweils mit Begründung.",
  "landing.shots.2.caption":
    "Jeder Befund trägt Kontrollkennung, Artikel, Schwere und Ergebnis — filterbar und bis zur Beobachtung nachverfolgbar.",
  "landing.shots.2.alt":
    "Der Befundabschnitt: eine Schwerematrix je Rechtsakt, Ergebnisfilter und Zeilen wie GDPR-A13 Nicht konform.",
  "landing.shots.3.caption":
    "Dieselbe Akte als PDF: elf Seiten im Drucklayout — genau das Dokument, das der Kunde per E-Mail erhält.",
  "landing.shots.3.alt":
    "Die erste Seite des PDF-Dossiers: Briefkopf, das Ergebnis 47 von 100, Score-Balken je Rechtsakt und der Territorialitätsabschnitt.",
  "landing.lightbox.expand": "In voller Größe öffnen",
  "landing.lightbox.close": "Schließen",
  "tool.title": "Welche Rechtsakte binden Ihre Website?",
  "tool.body":
    "Beantworten Sie zwei Fragen — der Rest erledigt mit den Territorialitätsdaten des Motors dieselbe Arbeit wie eine echte Prüfung, abgestimmt auf Ihre Signale.",
  "tool.hosting": "Wo wird sie gehostet?",
  "tool.served": "Wo bieten Sie sie an?",
  "tool.binding": "Bindende Rechtsakte",
  "tool.excluded": "Als Querverweis berichtet",
  "tool.disclaimer":
    "Eine Einschätzung aus Standort- und Zielgruppensignalen. Schwellen wie der Umsatztest der CCPA und die Angebotsregel der LGPD werden in einer echten Prüfung mit Belegen verifiziert.",
  "tool.cta": "Echte Prüfung starten",
  "region.EU": "Europäische Union",
  "region.US": "Vereinigte Staaten",
  "region.UK": "Vereinigtes Königreich",
  "region.DE": "Deutschland",
  "region.TR": "Türkei",
  "region.BR": "Brasilien",
  "region.CA": "Kanada",
  "region.CH": "Schweiz",
  "region.AU": "Australien",
  "region.ZA": "Südafrika",
  "region.CN": "China",
  "region.APAC": "Asien-Pazifik",
  "region.MEA": "Naher Osten & Afrika",
  "region.LATAM": "Lateinamerika",
  "landing.limits.body":
    "Hier und in jeder Akte genannt, denn ein Werkzeug, das seinen Prüfumfang übertreibt, ist schlechter als eines, das seine Grenzen benennt.",
  "landing.limits.evidence":
    "Ein automatisiertes Audit ist Beweis, keine Rechtsberatung.",
  "landing.limits.claim":
    "Jede automatisierte Aussage im Bericht trägt die Beobachtung, auf der sie beruht, damit eine qualifizierte Person sie bestätigen oder verwerfen kann.",
  "landing.limits.read":
    "Lesen Sie eine fertige — das vollständige Audit von example.com",

  "landing.juris.foot":
    "Durchgezogene Linien binden. Gestrichelte, durchgestrichene Linien werden ausgeschlossen — der Grund ist notiert, nie stillschweigend unterstellt.",
  "landing.juris.exclusion":
    "Ausschluss: außerhalb der CCPA-Schwellen gehostet",

  "landing.anat.heading": "Was die Engine tatsächlich mit Ihrer Seite macht",
  "landing.anat.body":
    "Nach der Bestellung wird die Seite etwa vier Minuten wie ein echter Besucher begangen: Antwort-Header gelesen, Seitenquellen gescannt, Anfragen an Dritte kartiert, Texte gelesen. Das Bild unten zeigt, was dieser Gang hinterlässt.",
  "landing.anat.missing": "fehlt",
  "landing.anat.cookies": "3 Cookies · 2 von Dritten",
  "landing.anat.accept": "Alle akzeptieren",
  "landing.anat.reject": "Ablehnen",
  "landing.anat.tag.0": "HSTS FEHLT",
  "landing.anat.tag.1": "CSP VORHANDEN",
  "landing.anat.tag.2": "7 TRACKER",
  "landing.anat.tag.3": "HINWEIS 5/8",
  "landing.anat.tag.4": "ABLEHNUNG FEHLT",
  "landing.anat.lead.0": "Header",
  "landing.anat.lead.1": "Antwortkörper",
  "landing.anat.lead.2": "Anfragegraph",
  "landing.anat.lead.3": "Text",
  "landing.anat.lead.4": "Bausteine",
  "landing.anat.detail.0": "12 Header gelesen; HSTS fehlt",
  "landing.anat.detail.1": "CSP entspricht den Richtlinien",
  "landing.anat.detail.2": "7 Tracker, 3 außerhalb der EU übertragen",
  "landing.anat.detail.3":
    "Datenschutzerklärung deckt 5 der 8 Pflichtpunkte ab",
  "landing.anat.detail.4":
    "Cookie-Zustimmung: ein ungleiches „Alle akzeptieren“",
  "landing.finding.heading": "Wie ein einzelner Befund aussieht",
  "landing.finding.body":
    "Jede Zeile des Berichts trägt denselben Ausweis: auf welchem Artikel sie steht, was gesehen wurde, was zu tun ist und wo es gesehen wurde. Ein Befund, genau so wie der Bericht ihn druckt:",
  "landing.finding.article": "Artikel 30 · Verzeichnis",
  "landing.finding.severity": "HOCH",
  "landing.finding.verdict": "NICHT KONFORM",
  "landing.finding.title":
    "Verzeichnis von Verarbeitungsvorgängen nicht veröffentlicht",
  "landing.finding.detail":
    "Das Verzeichnis mit Zwecken, Kategorien und Empfängern der Verarbeitung war auf keiner der 57 gescannten Seiten und unter den bekannten Dokumentpfaden zu finden. Es gehört zu den ersten Dingen, die eine Aufsichtsbehörde anfordert.",
  "landing.finding.remedLabel": "Maßnahme",
  "landing.finding.remed":
    "Verzeichnis zusammenstellen und veröffentlichen; Zuständigkeiten und Aufbewahrungsfristen zeilenweise festhalten.",
  "landing.finding.ev.0":
    "GET /privacy — 200 · kein Hinweis auf das Verarbeitungsverzeichnis",
  "landing.finding.ev.1": "GET /.well-known/records.json — 404",
  "landing.finding.ev.2": "sitemap.xml · 57 Seiten · keine Verzeichnisseite",
  "landing.finding.noteLead.0": "Kennung + Artikel",
  "landing.finding.noteLead.1": "Beobachtung",
  "landing.finding.noteLead.2": "Maßnahme",
  "landing.finding.noteLead.3": "Beleg",
  "landing.finding.note.0":
    "auf welchem Artikel der Befund steht, per Nummer zitierbar",
  "landing.finding.note.1":
    "der Satz, den die Engine sah; ein Kritiker geht zum Quelltext",
  "landing.finding.note.2": "was zu tun ist, in einer Zeile, prüfungsbereit",
  "landing.finding.note.3":
    "welche Adresse, welcher Status — jede Behauptung nachverfolgbar",
  "landing.chain.heading": "Die Beweiskette — wie das Siegel geprüft wird",
  "landing.chain.body":
    "Jede Beobachtung wird per Hash an den vorherigen Schritt gebunden; Befunde werden oben auf die Kette geschrieben; beim Schließen wird ein einziger Wurzel-Hash versiegelt. Zeilen lassen sich nicht einfügen, ohne die Kette zu brechen — deshalb lässt sich ein Bericht nach der Übergabe nicht ändern.",
  "landing.chain.k.0": "Beobachtung",
  "landing.chain.k.1": "Befund",
  "landing.chain.k.2": "Bericht",
  "landing.chain.k.3": "Siegel",
  "landing.chain.findings": "82 Befunde",
  "landing.chain.timestamped": "zeitgestempelt",
  "landing.chain.ledgerStep": "SCHRITT",
  "landing.chain.ledgerBond": "BINDUNG",
  "landing.chain.foot":
    "Sie können die Wurzel selbst prüfen: der Befehl im „Beweis“-Abschnitt des Berichts rechnet dieselbe Wurzel neu.",

  "landing.deliver.kicker": "LIEFERUNG",
  "landing.deliver.heading": "Ein Bericht. Fünf Maßnahmenpläne.",
  "landing.deliver.body":
    "Jeder Befund kommt mit dem Dokument, das bei der Behebung hilft — erzeugt aus Ihrer eigenen Prüfung, nicht aus einer generischen Checkliste.",
  "landing.deliver.badge": "PDF · AKTE",
  "landing.deliver.score": "example.com — Gesamtwert {score}",
  "landing.deliver.ledger": "Beleg, hash-verkettet · Hauptbuch verifiziert",
  "landing.deliver.find.0": "Tracker feuerten vor der Einwilligung (ePrivacy)",
  "landing.deliver.find.1":
    "kein rechlicher Grund im Hinweis genannt (DSGVO Art. 13)",
  "landing.deliver.find.2": "2 von 12 Bildern ohne Alt-Text (EAA)",
  "landing.deliver.find.3": "security.txt veröffentlicht und erreichbar",
  "landing.deliver.doc.0": "Art.-30-Verzeichnis-Vorlage",
  "landing.deliver.doc.1": "DPIA-Gerüst",
  "landing.deliver.doc.2": "Kap.-V-Transferbewertung",
  "landing.deliver.doc.3": "NIS-2-Maßnahmen-Checkliste",
  "landing.deliver.doc.4": "Priorisierter Maßnahmenplan",
  "landing.deliver.tl.0": "zahlen",
  "landing.deliver.tl.1": "Crawl",
  "landing.deliver.tl.2": "≤ 24 Std",
  "landing.deliver.tl.3": "Posteingang",

  "landing.footer.product": "Produkt",
  "landing.footer.legalHeading": "Rechtliches",
  "landing.footer.contact": "Kontakt",
  "landing.footer.rights": "© {year} Codeforwhat*. Alle Rechte vorbehalten.",
  "landing.footer.status": "Nachweise lokal versiegelt",
  "landing.footer.place": "Entwickelt und betrieben in Berlin, Deutschland.",
  "landing.footer.cookies": "Cookies",
  "landing.footer.compliance": "Compliance-Register",
  "landing.footer.optout": "Verkauf oder Weitergabe ablehnen",
  "landing.footer.price":
    "{price} alle Steuern enthalten. Lieferung innerhalb von 24 Stunden an Ihre Adresse. Fragen vor der Bestellung:",
  "landing.footer.note":
    "Codeforwhat. Das Audit liest nur öffentliche Seiten und schickt nie ein Formular ab, meldet sich nirgends an und tippt nichts in ein Feld.",

  "landing.preview.badge": "Nicht konform",
  "landing.preview.aria": "Gesamtergebnis {score} von 100",
  "landing.preview.score":
    "Gesamtergebnis über die Instrumente, die Ihr Hosting verbindlich macht.",
  "landing.preview.caption": "Eine echte fertige Akte.",
  "landing.preview.open": "Vollständigen Bericht öffnen",
  "landing.preview.tabs.aria": "Das Dossier in drei Momenten",
  "landing.preview.tab.0": "Bewertung",
  "landing.preview.tab.1": "Ein Befund",
  "landing.preview.tab.2": "Das Siegel",
  "landing.preview.finding.severity": "Kritisch",
  "landing.preview.finding.title":
    "Speicherung ohne jede Spur einer Einwilligung",
  "landing.preview.finding.body":
    "Gemessen in einem Browser ohne jede Interaktion: zwei Speicherschlüssel wurden geschrieben und sieben Drittanbieter-Anfragen verließen die Seite, bevor das Banner beantwortet war.",
  "landing.preview.finding.label": "Die Beobachtung dahinter",
  "landing.preview.finding.evidence":
    "Speicher: RabbitCookie · Anfragen: googletagmanager.com, google-analytics.com",
  "landing.preview.finding.cite":
    "Eine prüfende Person kann den Befund an der Zeile darüber bestätigen oder verwerfen — genau dafür steht sie dort.",
  "landing.preview.seal.0": "Beobachtung",
  "landing.preview.seal.1": "Befund",
  "landing.preview.seal.2": "Bewertung",
  "landing.preview.seal.note":
    "Jeder Eintrag trägt den Hash des vorigen. Wird ein Befund geändert, bricht jede Verbindung danach.",
  "landing.contrast.kicker": "Der Unterschied",
  "landing.contrast.heading": "Ein Cookie-Banner ist kein Audit.",
  "landing.contrast.body":
    'Beides heißt "Cookie-Compliance". Das eine hält fest, dass eine Schaltfläche gedrückt wurde; das andere misst, was die Seite tat, bevor jemand sie drückte.',
  "landing.contrast.a.title": "Was ein Einwilligungsbanner festhält",
  "landing.contrast.a.0": "Dass eine Schaltfläche gedrückt wurde",
  "landing.contrast.a.1": "Welche Kategorien aktiviert wurden",
  "landing.contrast.a.2": "Einen Einwilligungseintrag mit Zeitstempel",
  "landing.contrast.a.3": "Ein Tag, das zurückgehalten wurde",
  "landing.contrast.a.foot":
    "Genug, um eine Einwilligung zu belegen — und stumm über alles, was davor geschah.",
  "landing.contrast.b.title": "Was dieses Audit misst",
  "landing.contrast.b.0": "Anfragen, die vor jeder Einwilligung hinausgingen",
  "landing.contrast.b.1":
    "Den Hinweistext gegen die tatsächlich gesetzten Cookies",
  "landing.contrast.b.2": "Header wie gesendet — und die Seite wie gerendert",
  "landing.contrast.b.3":
    "Hosting, Übermittlungen und Barrierefreiheits-Marker",
  "landing.contrast.b.foot":
    "Jeweils mit der Beobachtung dahinter, versiegelt in einem Dossier.",
  "landing.contrast.note":
    "Die beiden sind keine Rivalen: Das Banner sammelt die Einwilligung, das Audit prüft das Ergebnis.",

  "landing.step.0.title": "Sie zahlen.",
  "landing.step.0.body":
    "Adresse und E-Mail hängen an der Zahlung selbst, damit eine Bestellung nicht von der Person getrennt werden kann, der sie gehört.",
  "landing.step.1.title": "Der Crawl läuft.",
  "landing.step.1.body":
    "Ein begrenzter Crawl liest das öffentliche HTML, die Antworthauptzeilen und DNS. Wo ein einfacher Abruf abgelehnt wird, liest ein Browser die Seite erneut — es wird jedoch nichts geklickt, getippt oder gescrollt.",
  "landing.step.2.title": "Zuerst wird der Rechtsraum festgestellt.",
  "landing.step.2.body":
    "Hosting-IP, ASN und Betreiber werden aufgelöst, und jedes Instrument wird an dieses Land gebunden, bevor ein einziger Befund bewertet wird.",
  "landing.step.3.title": "Das PDF kommt an.",
  "landing.step.3.body":
    "Innerhalb von 24 Stunden an die von Ihnen angegebene Adresse. Aus Ihren eigenen Befunden werden fünf Maßnahmepapiere erzeugt.",

  "landing.limit.0":
    "Alles hinter einer Anmeldung. Alles, was erst nach einer Interaktion erscheint — das wird aus dem Quelltext abgeleitet, nicht beobachtet.",
  "landing.limit.1":
    "Farbkontrast und Zielgröße erfordern einen gerenderten Prüf. Aus reinem Markup lässt sich keine Farbe berechnen.",
  "landing.limit.2":
    "Dokumentenpflichten — das Verzeichnis nach Artikel 30, die DSFA, die Übermittlungsfolgenabschätzung, die NIS-2-Risikomaßnahmen — sind von außen unsichtbar. Sie werden als manuelle Arbeit gemeldet, nie als Mängel.",
  "landing.limit.3":
    "Der Rechtsraum beruht auf der Hosting-Infrastruktur. Das ist eine starke Annahme, kein Ersatz für Ihre eigene Niederlassungsanalyse.",

  "landing.fw.0.name": "GDPR und UK GDPR",
  "landing.fw.0.note":
    "Einwilligung, Rechtsgrundlage, Auftragsverarbeitung, Aufbewahrung und Rechte der betroffenen Person.",
  "landing.fw.1.name": "ePrivacy und PECR",
  "landing.fw.1.note":
    "Ob Tracking-Technologie gesetzt wird, bevor eingewilligt wurde — die Planet49-Frage.",
  "landing.fw.2.name": "EU-Barrierefreiheitsgesetz (BFSG)",
  "landing.fw.2.note":
    "EN 301 549 und WCAG 2.1 AA: Semantik, Namen, Fokusreihenfolge, Live-Regionen.",
  "landing.fw.3.name": "Digital Services Act (DSA)",
  "landing.fw.3.note":
    "Dark Patterns, Transparenz von Empfehlungssystemen, Hinweis- und Aktionsmechanismen.",
  "landing.fw.4.name": "EU AI Act",
  "landing.fw.4.note":
    "KI-Systeme, Chatbots und Profiling — Offenlegungspflichten und verbotene Praktiken.",
  "landing.fw.5.name": "NIS 2",
  "landing.fw.5.note":
    "Sicherheitsmaßnahmen und Vorfallmeldung für Unternehmen im Anwendungsbereich.",
  "landing.fw.6.name": "Deutsches DDG § 5",
  "landing.fw.6.note":
    "Impressumspflichten für in Deutschland angebotene Dienste.",
  "landing.fw.7.name": "CCPA / CPRA",
  "landing.fw.7.note":
    "Californische Hinweis-, Opt-out- und Sensitivdaten-Regeln. Schwellen, die eine Seite nicht enthüllen kann, werden als Einschränkung benannt, nie stillschweigend vorausgesetzt.",
  "landing.fw.8.name": "LGPD",
  "landing.fw.8.note":
    "Brasilianische Rechtsgrundlagen und Rechte der betroffenen Personen.",
  "landing.fw.9.name": "APAC-Grundlinie",
  "landing.fw.9.note":
    "Singapur PDPA, Thailand PDPA, indonesisches PDP-Gesetz und Japan APPI, gebunden an dieselben Hosting-Nachweise.",
  "landing.fw.10.name": "Nationale und Verbrauchervorschriften",
  "landing.fw.10.note":
    "Cyber Resilience Act und Unfair Commercial Practices Directive (EU), PIPEDA (Kanada), schweizerisches FADP, australisches Privacy Act mit APPs, POPIA (Südafrika), PIPL (China), US-Bundesstaaten-Datenschutzgesetze, COPPA und Video Privacy Protection Act - jeweils an ihrem eigenen Territorialitätsanlass gebunden.",

  "nav.trends": "Verläufe",
  "trends.title": "Punkteverläufe",
  "trends.empty":
    "Noch keine Prüfungen. Sobald du die erste startest, erscheint hier der Verlauf jedes Ziels.",
  "trends.open": "Bericht öffnen",
  "trends.runs": "Prüfungen",
  "trends.removedOne": "1 entfernt",
  "trends.removedMany": "{n} entfernt",
  "trends.removedHint":
    "Aus dem Speicher entfernt. Die Bewertung ist der Stand, den der Datensatz beim Löschen hatte; sie erklärt eine Lücke in dieser Zeile, statt zu ihr zu zählen.",
  "trends.chartRemoved": "gelöschter Eintrag",
  "trends.schedule": "Zeitplanen",
  "trends.interval": "Intervall",
  "trends.next": "Nächster Lauf",
  "trends.last": "Letzter Lauf",
  "trends.remove": "Zeitplan entfernen",
  "trends.pause": "Pausieren",
  "trends.resume": "Fortsetzen",
  "trends.paused": "Pausiert",
  "trends.failed": "Letzter Lauf fehlgeschlagen",
  "trends.interval.6h": "Alle 6 Stunden",
  "trends.interval.24h": "Täglich",
  "trends.interval.168h": "Wöchentlich",

  // ---------------------------------------------------------- Rechnungen
  "nav.invoices": "Rechnungen",
  "nav.commerce": "Vertrieb",
  "invoice.title": "Rechnungen",
  "invoice.intro":
    "Tragen Sie die Firmendaten einmal ein und stellen Sie dann die Rechnung für ein bezahltes Audit aus. Das PDF entsteht in diesem Browser; nichts wird hochgeladen.",
  "invoice.seller": "Ihr Unternehmen",
  "invoice.sellerHint":
    "Wird als Aussteller auf jeder Rechnung gedruckt und in diesem Browser gespeichert.",
  "invoice.buyer": "Rechnung an",
  "invoice.buyerHint": "Der Kunde, der das Audit bezahlt hat.",
  "invoice.details": "Rechnungsdaten",
  "invoice.items": "Positionen",
  "invoice.sellerName": "Firmenname",
  "invoice.sellerAddress": "Anschrift",
  "invoice.sellerEmail": "E-Mail",
  "invoice.sellerPhone": "Telefon",
  "invoice.sellerTaxId": "Steuer- / USt-IdNr.",
  "invoice.sellerBank": "Bank",
  "invoice.sellerIban": "IBAN",
  "invoice.sellerWebsite": "Website",
  "invoice.buyerName": "Kunde oder Firma",
  "invoice.buyerAddress": "Anschrift",
  "invoice.buyerEmail": "E-Mail",
  "invoice.buyerTaxId": "Steuer- / USt-IdNr.",
  "invoice.number": "Rechnungsnummer",
  "invoice.issued": "Rechnungsdatum",
  "invoice.due": "Fällig am",
  "invoice.currency": "Währung",
  "invoice.vatRate": "USt-Satz (%)",
  "invoice.notes": "Hinweise",
  "invoice.notesHint":
    "Zahlungsbedingungen, Bestellreferenz oder alles, was der Kunde auf der Rechnung lesen soll.",
  "invoice.itemDescription": "Bezeichnung",
  "invoice.itemQuantity": "Menge",
  "invoice.unitPrice": "Einzelpreis",
  "invoice.amount": "Betrag",
  "invoice.addLine": "Position hinzufügen",
  "invoice.removeLine": "Position entfernen",
  "invoice.subtotal": "Zwischensumme",
  "invoice.vat": "USt",
  "invoice.total": "Zu zahlen",
  "invoice.download": "Rechnung herunterladen (PDF)",
  "invoice.preparing": "Rechnung wird erstellt...",
  "invoice.missing":
    "Die Rechnung braucht Ihren Firmennamen, den Kundennamen und mindestens eine Position mit Preis.",
  "invoice.persisted":
    "Die Angaben bleiben nach dem Neuladen in diesem Browser.",
  "invoice.newDraft": "Neue Rechnung",
  "invoice.saved": "Gespeichert als {file}",
  "invoice.failed": "Die Rechnung konnte nicht exportiert werden:",
  "invoice.documentTitle": "Rechnung",
  "invoice.billTo": "Rechnung an",
  "invoice.payment": "Zahlungsdaten",
  "invoice.footer": "Ausgestellt in der Sovereign-Auditor-Konsole",
  "invoice.taxId": "Steuernummer",
  "invoice.sellerFallback": "Ihr Unternehmen",
  "section.scope": "Umfang und Ausnahmen",
  "scope.note":
    "Rechtsakte, die der Prüfer kennt und bewusst außerhalb des bewerteten Sets lässt. Der Ausschluss wird ausgewiesen, damit ein Leser einen nicht anwendbaren Rechtsakt von einem nie geprüften unterscheiden kann.",
  "scope.assessed": "{count} Rechtsakte bewertet",
  "scope.status.in-force": "in Kraft",
  "scope.status.pending": "ausstehend",
  "scope.status.voluntary": "freiwillig",
};

const fr: Dict = {
  "app.name": "Sovereign Auditor",
  "app.tagline":
    "Conformité réglementaire et télémétrie web pour les équipes qui doivent le prouver.",
  "app.description":
    "Explore une cible publique, détermine où elle est réellement hébergée et l'évalue au regard des textes qui la lient : RGPD, ePrivacy, EAA, DSA, règlement sur l'IA, NIS 2, DDG § 5, CCPA, UK GDPR, LGPD, le socle APAC, le règlement sur la résilience cyber, PIPEDA, POPIA, PIPL, COPPA et plus encore.",

  "field.target": "Cible",
  "field.target.hint":
    "Un hôte comme example.fr, ou une adresse https:// complète.",
  "field.region": "Juridiction d'évaluation",
  "field.region.hint":
    "Indiquez le lieu d'établissement de votre entreprise. Le rapport n'applique alors que les textes qui vous lient, au lieu de tous les référentiels connus du moteur.",
  "sector.review.title": "Examen sectoriel",
  "sector.review.intro":
    "Ce que le crawl a pu voir des obligations que {sector} ajoute aux obligations générales. « Non trouvé » signifie absent des pages lues, non que le site ne le publie jamais.",
  "sector.review.found": "trouvé",
  "sector.review.missing": "non trouvé",
  "sector.review.review": "requiert une personne",
  "field.sector": "Dans quel secteur l'entreprise exerce-t-elle ?",
  "field.sector.auto": "Non précisé — obligations générales seulement",
  "field.sector.hint":
    "Le secteur décide des annexes que porte le rapport. Facultatif ici : sans réponse l'audit tourne quand même, et le rapport indique que le secteur n'a pas été précisé.",
  "field.region.auto": "Automatique — selon l'hébergement du site",
  "field.operator": "Auditeur",
  "field.operator.hint": "Inscrit sur le sceau de preuve. Facultatif.",
  "field.provider": "Fournisseur",
  "field.provider.hint":
    "L'organisation au nom de laquelle les documents d'accessibilité sont établis. Vide : au nom du moteur.",
  "field.providerContact": "Contact du fournisseur",
  "field.providerContact.hint":
    "Où signaler un obstacle sur le site du fournisseur. Vide : l'adresse de l'auditeur.",
  "field.placeholder": "https://example.fr",
  "action.audit": "Lancer l'audit",
  "action.running": "Analyse en cours",
  "action.newAudit": "Nouvel audit",
  "action.cancel": "Arrêter",
  "action.exportPdf": "Exporter le dossier (PDF)",
  "order.language.title": "Commandé en {language}",
  "order.language.body":
    "Ce dossier a été acheté en {language} : l'export PDF et l'envoi ci-dessous sont produits dans cette langue. La console reste dans la vôtre.",
  "order.language.bodyOwn":
    "Ce dossier a été acheté en {language} ; cette copie est produite dans la langue de la console.",
  "order.language.override": "Utiliser la langue de la console",
  "order.language.restore": "Repasser à la langue commandée",
  "action.exporting": "Préparation du PDF...",
  "action.exportFailed": "Impossible d'exporter le PDF :",
  "action.exportJson": "Exporter en JSON",
  "action.exportCsv": "Exporter en CSV",
  "action.verify": "Vérifier la chaîne de preuves",
  "action.regenerate": "Régénérer",
  "action.copy": "Copier",
  "action.copied": "Copié",
  "action.generating": "Génération",

  "delivery.email": "E-mail du client",
  "delivery.hint": "Le dossier est joint au message au format PDF.",
  "delivery.send": "Envoyer le dossier",
  "delivery.sending": "Envoi...",
  "delivery.sent": "Envoyé à",
  "delivery.failed": "Le dossier n'a pas été envoyé :",

  "hud.title": "Affichage tête haute de diagnostic",
  "hud.requestLog": "Chronologie des requêtes",
  "hud.engine": "Moteur",
  "hud.noRequests": "Aucune requête émise pour l'instant.",
  "hud.pages": "pages",
  "hud.blocks": "requêtes",
  "hud.elapsed": "écoulé",

  "masthead.auditId": "Identifiant d'audit",
  "masthead.finished": "Terminé",
  "masthead.duration": "Durée",
  "masthead.issuedBy": "Établi par",

  "pdf.letterhead": "Sovereign Auditor - dossier de conformité réglementaire",
  "pdf.benchmark": "Médiane des {count} derniers dossiers : {median}/100",
  "pdf.preparedBy": "Établi par {provider}",
  "pdf.footer.brand": "{brand} - {id} - page {page} sur {pages}",
  "pdf.findings": "constats",
  "pdf.blocking": "Constats bloquants",
  "pdf.noBlocking":
    "Aucun contrôle en échec n'a été détecté dans les instruments contraignants sur les éléments recueillis.",
  "pdf.applicability": "Applicabilité",
  "pdf.regulator": "Régulateur",
  "pdf.maxExposure": "Exposition maximale",
  "pdf.manualReview": "Examen manuel",
  "pdf.controls": "contrôle(s)",
  "pdf.notFound": "introuvable",
  "pdf.detected": "détecté",
  "pdf.noPreconsent": "aucune détectée",
  "pdf.signature": "Signature",
  "pdf.unknown": "inconnu",
  "pdf.custom": "personnalisé",
  "pdf.requests": "requêtes",
  "pdf.conducted": "Réalisé le",
  "pdf.declaredRegion": "Juridiction déclarée",
  "pdf.hosting": "Hébergement",
  "pdf.engine": "Moteur d'évaluation",
  "pdf.engineValue": "Moteur de règles heuristique local",
  "pdf.bindingInstruments": "Instruments contraignants",
  "pdf.transportBrowser": "navigateur",
  "pdf.transportHttp": "fetch",
  "pdf.disallows": "règle(s) d'exclusion",
  "pdf.trackersIntro":
    "{n} ressources tierces distinctes ont été référencées par les pages explorées. {m} fournisseurs sont établis hors de l'Union et nécessitent un outil de transfert du chapitre V.",
  "pdf.footer":
    "Codeforwhat Sovereign Auditor - {id} - page {page} sur {pages}",

  "dossier.contents": "Sommaire",
  "dossier.contentsNote":
    "Les numéros de page renvoient à ce fichier ; chaque section est aussi un signet dans le plan du PDF.",
  "dossier.readingKey": "Clé de lecture",
  "dossier.keyPass": "contrôle satisfait",
  "dossier.keyWarn": "partiellement satisfait",
  "dossier.keyFail": "non satisfait",
  "dossier.keyManual": "nécessite un examen humain",
  "dossier.summary": "Synthèse",
  "dossier.summaryLead":
    "{host} obtient {score} sur 100 ({verdict}). {open} contrôles sur {total} restent ouverts, dont {blocking} bloquants, sur {binding} textes contraignants.",
  "dossier.priorities": "Ce qu'il faut corriger d'abord",
  "dossier.topFindings": "Constats les plus graves d'abord",
  "dossier.scope": "Périmètre et couverture",
  "dossier.page": "page",
  "dossier.openControls": "contrôles ouverts",
  "dossier.coverage": "{pct} % des pages trouvées ont été lues",
  "dossier.pagesRequested": "Pages demandées",
  "dossier.pagesRead": "Pages lues",
  "dossier.pagesDiscovered": "Pages candidates trouvées",
  "dossier.pagesSkipped":
    "{n} page(s) n'ont pas été lues : l'exploration s'arrête au budget de pages de l'opérateur, pas à la fin du site.",
  "dossier.pagesTable": "Pages lues, dans l'ordre d'exploration",
  "dossier.colPage": "Page",
  "dossier.colStatus": "Statut",
  "dossier.colTransport": "Accès",
  "dossier.colSize": "Taille",
  "dossier.colTime": "Durée",
  "dossier.colDepth": "Profondeur",
  "pdf.captureCites": "Contrôles dont ce document est la preuve",
  "pdf.captureScope":
    "Aucun contrôle ouvert ne nomme cette page dans sa preuve ; la capture atteste que la page a été rendue telle qu'affichée.",
  "pdf.captureConsent":
    "Capturée par la sonde de consentement lors de la première visite, intacte, avant toute interaction - l'état sur lequel les contrôles préalables au consentement ont été mesurés.",
  "pdf.captureReject":
    "Capturée par la sonde de consentement après l'appui sur le contrôle de refus et le rechargement de la page : l'état dans lequel un visiteur qui a refusé se retrouve à sa visite suivante.",
  "pdf.captureRejectControl": 'Contrôle de refus actionné : "{label}".',
  "pdf.captureRejectApplied":
    "L'interface était à l'écran avant le refus et n'y est plus après : le refus a été appliqué, pas seulement enregistré.",
  "pdf.captureRejectStillThere":
    "Un contrôle de consentement était encore à l'écran après le refus : le refus a été enregistré et non appliqué.",
  "pdf.captureRejectUnseen":
    "Aucun contrôle de consentement n'était dessiné dans la fenêtre capturée, dans l'un ou l'autre état : l'image montre donc la page et non la disparition du bandeau ; la mesure est le relevé des requêtes.",
  "pdf.captureIdentical":
    "Identique à la capture ci-dessus : la page a été rendue de la même façon lors de la visite suivante.",
  "pdf.captureA11y":
    "Capturée par l'analyse d'accessibilité : le document rendu sur lequel les vérifications WCAG automatisées ont été exécutées.",
  "pdf.captureTransport":
    "Capturée par le transport navigateur de l'exploration, sur la page telle que servie par le site.",
  "pdf.captureMissing":
    "{n} capture(s) sur {m} prises par cet audit ne sont pas imprimées ici : elles n'ont pas pu être relues depuis l'hôte qui les conserve, ou n'étaient pas une image lisible.",
  "pdf.captureNoneBrowser":
    "Aucune page n'a été capturée : ce passage ne disposait d'aucun navigateur sur l'hôte, chaque page a donc été lue comme le HTML servi et rien n'a été rendu.",
  "pdf.captureNoneHeld":
    "Cet audit ne contient aucune capture. Elle n'est écrite que pour les pages lues via un navigateur, et seulement tant que le stockage de l'opérateur est conservé : la section vide tient donc au stockage, non aux pages.",
  "dossier.cookies": "Inventaire des cookies",
  "dossier.cookiesLead":
    "{n} cookies ont été observés à l'émission, dont {third} par des tiers. Nom, durée de vie et attributs sont ceux déclarés par le serveur et le balisage.",
  "dossier.noCookies":
    "Aucun cookie n'a été observé à l'émission sur les pages lues. C'est une constatation sur cette exploration, pas une attestation pour tout le site.",
  "dossier.colName": "Nom",
  "dossier.colParty": "Partie",
  "dossier.colPurpose": "Usage probable",
  "dossier.colLifetime": "Durée de vie",
  "dossier.colFlags": "Attributs",
  "dossier.firstParty": "première partie",
  "dossier.thirdParty": "tiers",
  "dossier.session": "session",
  "dossier.days": "{n} j",
  "dossier.darkPatterns": "Dark patterns",
  "dossier.darkPatternsLead":
    "Neuf schémas de pression reconnus, notés {score} sur 100, 100 étant le plus manipulateur. Seuls les schémas visibles dans le balisage sont comptés ; un texte qui demande un jugement de traduction ne l'est pas.",
  "dossier.impressum": "Mentions légales, § 5 DDG",
  "dossier.impressumLead":
    "Identification du fournisseur exigée pour les services offerts en Allemagne, vérifiée sur la page vers laquelle le site renvoie lui-même.",
  "dossier.impressumUrl": "Page des mentions légales",
  "dossier.impressum.company": "Raison sociale",
  "dossier.impressum.address": "Adresse postale",
  "dossier.impressum.phone": "Téléphone",
  "dossier.impressum.email": "E-mail",
  "dossier.impressum.register": "Registre du commerce",
  "dossier.impressum.vat": "Numéro de TVA",
  "dossier.impressum.representation": "Représentant légal",
  "dossier.timingLead":
    "Mesuré à partir des horodatages des phases de l'exécution, non estimé.",
  "dossier.verify": "Vérifier ce dossier",
  "dossier.verifyLead":
    "Le sceau se vérifie sans faire confiance à ce document : ouvrez l'adresse ou scannez le code. Le point de terminaison recalcule la chaîne et compare l'empreinte racine.",
  "dossier.verifyLink": "Adresse de vérification",
  "dossier.qrCaption": "Scanner pour vérifier",
  "dossier.method": "Méthode et reproductibilité",
  "dossier.methodLead":
    "Ce qu'un lecteur doit avoir pour reproduire ou contester ces chiffres.",
  "dossier.methodVersion": "Version du dossier",
  "dossier.methodEngine": "Moteur d'évaluation",
  "dossier.methodPages": "Pages lues / demandées",
  "dossier.methodDepth": "Profondeur atteinte",
  "dossier.methodTransport": "Voies d'accès utilisées",
  "dossier.methodLedger": "Entrées du registre",
  "dossier.methodRules": "Jeu de règles (version · contrôles)",
  "dossier.methodRoot": "Racine de preuve",
  "dossier.notMeasured": "Non mesuré",
  "dossier.notMeasuredLead":
    "Dit clairement : un rapport qui revendique plus de couverture qu'il n'en a est pire qu'un rapport court.",
  "dossier.manualOnly":
    "{n} contrôles n'ont pas pu être tranchés par la machine et restent ouverts à un examen humain.",
  "dossier.formsNotSubmitted":
    "Aucun formulaire n'a été soumis et aucune saisie n'a été tapée : ce qui suit une soumission est hors de cet audit.",
  "dossier.authenticated":
    "Les espaces authentifiés n'ont pas été visités ; seule la surface publique est décrite.",
  "dossier.staticRead":
    "{n} page(s) ont été lues sans exécuter JavaScript ; la télémétrie injectée par script y reste invisible ici.",
  "dossier.truncated": "{n} sur {m} affiché(s).",
  "dossier.pattern.confirmshaming": "Confirmshaming",
  "dossier.pattern.forcedAction": "Action forcée",
  "dossier.pattern.visualInterference": "Interférence visuelle",
  "dossier.pattern.disguisedAds": "Publicité déguisée",
  "dossier.pattern.preselection": "Présélection",
  "dossier.pattern.roachMotel": "Résiliation entravée",
  "dossier.pattern.urgentLanguage": "Urgence trompeuse",
  "dossier.pattern.misleadingHierarchy": "Hiérarchie trompeuse",
  "dossier.pattern.hiddenInformation": "Information dissimulée",

  "phase.resolve": "Résolution DNS et territorialité",
  "phase.robots": "Politique du robot d'indexation",
  "phase.headers": "En-têtes de réponse HTTP",
  "phase.crawl": "Exploration du DOM",
  "phase.scripts": "Traçage des scripts et traqueurs",
  "phase.consent": "Validation du consentement et des formulaires",
  "phase.accessibility": "Marqueurs WCAG 2.1 AA",
  "phase.inspection": "Inspection approfondie",
  "phase.regulatory": "Correspondance réglementaire",
  "phase.intelligence": "Couche d'intelligence",
  "phase.seal": "Scellement cryptographique",
  "phase.pending": "En attente",
  "phase.running": "En cours",
  "phase.done": "Terminé",
  "phase.skipped": "Ignoré",
  "phase.failed": "Échec",

  "score.overall": "Global",
  "score.binding": "textes contraignants",
  "score.manual": "contrôles nécessitant une vérification manuelle",
  "score.blocking": "constats bloquants",
  "score.outOf": "sur 100",
  "overview.title": "En un coup d'œil",
  "overview.description":
    "Les mesures qui fondent le score, avant l'explication.",
  "overview.byVerdict": "Constats par résultat",
  "overview.bySeverity": "Constats non résolus par gravité",
  "overview.coverage": "Pages lues",
  "outcome.ok": "Lues",
  "overview.viaBrowser": "Lues dans un navigateur",
  "overview.notRead": "Non lues",

  "verdict.pass": "Conforme",
  "verdict.warn": "Attention requise",
  "verdict.fail": "Non conforme",
  "verdict.unknown": "Non déterminable",
  "verdict.na": "Hors périmètre",

  "severity.critical": "Critique",
  "severity.high": "Élevé",
  "severity.medium": "Moyen",
  "severity.low": "Faible",
  "severity.info": "Information",

  "section.territoriality": "Territorialité souveraine",
  "section.crawl": "Exploration",
  "section.timing": "Où est passé le temps",
  "crawl.note":
    "Pages atteintes par l'explorateur, disposées par profondeur. La parenté est déduite de la structure des URL — l'explorateur enregistre la profondeur, pas les liens.",
  "crawl.requested": "Pages demandées",
  "crawl.fetched": "Pages lues",
  "crawl.robots": "robots.txt",
  "crawl.robotsRespected": "Présent et respecté",
  "crawl.robotsIgnored":
    "Présent, mais l'exploration a poursuivi au-delà de ses règles",
  "crawl.robotsAbsent": "Non servi",
  "crawl.waf": "Protection en bordure",
  "crawl.blocked": "Exploration bloquée",
  "timing.note":
    "Durée de l'audit et ce qu'il faisait pendant l'essentiel de ce temps.",
  "timing.phases": "Phases de l'audit",
  "timing.waterfall": "Cascade des requêtes",
  "compare.title": "Comparé à l'audit précédent",
  "compare.baseline": "Référence",
  "compare.score": "Score",
  "compare.history": "Historique des scores",
  "compare.resolved": "Résolu",
  "compare.introduced": "Nouvellement en défaut",
  "compare.changed": "Modifié",
  "compare.persisting": "Toujours en défaut",
  "compare.noChange": "Aucun contrôle n'a changé entre les deux audits.",
  "compare.ruleDrift":
    "Ces deux rapports ont été décidés par des tables de règles différentes : une partie de l'évolution ci-dessous vient du moteur, pas du site. Jeu de règles",
  "compare.controlsChanged": "contrôle(s) modifié(s)",
  "drift.title": "Ce que le site a changé",
  "drift.description":
    "Lu dans les observations, pas dans les scores de contrôle : un traceur apparu, un en-tête supprimé, une bannière dont le bouton de refus a été renommé.",
  "drift.none": "Aucune observation n'a changé entre ces deux audits.",
  "drift.more": "{n} autre(s) changement(s) non listé(s)",
  "drift.area.score": "Score",
  "drift.area.tracker": "Traceur",
  "drift.area.cookie": "Cookie",
  "drift.area.header": "En-tête",
  "drift.area.consent": "Consentement",
  "drift.area.accessibility": "Accessibilité",
  "drift.added": "ajouté",
  "drift.removed": "supprimé",
  "drift.changed": "modifié",
  "a11yDocs.title": "Documents d'accessibilité",
  "a11yDocs.filedBy": "Établis au nom de {name}.",
  "a11yDocs.filedByDefault":
    "Établis au nom du moteur — cet enregistrement ne nomme aucun fournisseur.",
  "action.deleteRecord": "Supprimer cet enregistrement",
  "delete.confirm":
    "Supprimer cet audit ? L'enregistrement, ses captures et son sceau sont retirés du moteur et ne peuvent pas être restaurés.",
  "delete.action": "Supprimer définitivement",
  "delete.cancel": "Conserver",
  "delete.working": "Suppression…",
  "deleted.title": "Enregistrements supprimés",
  "deleted.description":
    "Ce que ce moteur a retiré, du plus récent au plus ancien. L'enregistrement, ses captures et son sceau ont disparu ; cette liste en est le seul témoignage.",
  "deleted.empty": "Rien n'a été supprimé sur ce moteur.",
  "deleted.unavailable":
    "Le journal des suppressions n'a pas pu être lu. Ce n'est pas la même chose qu'un journal vide.",
  "deleted.target": "Cible",
  "deleted.score": "Score",
  "deleted.taken": "Audité",
  "deleted.when": "Supprimé",
  "store.title": "Stockage",
  "store.description":
    "Vider le stockage retire chaque audit, ses captures et son sceau. Le journal des suppressions conserve une ligne par enregistrement ; les audits eux-mêmes ne peuvent pas être restaurés.",
  "store.backup": "Télécharger une sauvegarde ({n} enregistrements)",
  "store.backupWorking": "Préparation du fichier…",
  "store.backupSaved": "{file} enregistré.",
  "store.clear": "Vider le stockage ({n} enregistrements)",
  "store.confirm":
    "Supprimer les {n} enregistrements ? Chaque audit, ses captures et son sceau sont retirés du moteur et ne peuvent pas être restaurés.",
  "store.action": "Supprimer les {n} enregistrements",
  "store.cancel": "Les conserver",
  "store.working": "Vidage…",
  "store.cleared":
    "{n} enregistrements supprimés. Le journal ci-dessous les liste tous.",
  "store.empty": "Le stockage est vide ; il n'y a rien à vider.",
  "store.restore": "Restaurer une sauvegarde",
  "store.restoreWorking": "Restauration…",
  "store.restoreHint":
    "Chaque enregistrement est vérifié contre son propre sceau avant d'être stocké ; ce qui ne passe pas est ignoré.",
  "store.restored": "Restaurés {imported} · ignorés {skipped}",
  "store.restoreUncheckable":
    "{n} enregistrements ont été scellés avec une clé que ce moteur ne détient pas. Leurs chaînes sont valides, mais leurs signatures ne sont pas vérifiables ici.",
  "store.restoreCaptures": "{n} images restaurées",
  "store.restoreCaptures.one": "{n} image restaurée",
  "store.restoreCapturesRefused": "{n} images n'ont pas été restaurées :",
  "store.restoreCapturesRefused.one": "{n} image n'a pas été restaurée :",
  "a11yDocs.description":
    "Produits à partir des mesures de cet audit, non rédigés à la main : un rapport de conformité au format VPAT et une déclaration d'accessibilité publiable.",
  "a11yDocs.vpat": "Rapport de conformité (VPAT)",
  "a11yDocs.vpatHint":
    "Chaque critère WCAG 2.2 niveaux A et AA avec le verdict mesuré, les preuves correspondantes et la mention explicite « Non évalué » là où rien n'a été mesuré. Imprimable en PDF depuis le navigateur.",
  "a11yDocs.statement": "Déclaration d'accessibilité",
  "a11yDocs.statementHint":
    "La déclaration publiable : état de conformité, contenus non accessibles, méthode d'évaluation, retour d'information et voie de recours. Nomme chaque champ qu'il reste à compléter.",
  "a11yDocs.working": "Préparation…",
  "a11yDocs.error": "Le document n'a pas pu être généré.",
  "theme.label": "Apparence",
  "theme.system": "Système",
  "theme.light": "Clair",
  "theme.dark": "Sombre",
  "rail.contents": "Sur cette page",
  "action.exportSaved": "Le fichier a été généré.",
  "action.savedTo": "Enregistré sous",
  "action.downloadFallback":
    "Si le téléchargement n'a pas démarré, prenez-le ici.",
  "score.byInstrument": "Score par instrument",
  "matrix.caption": "Constats non conformes par instrument et par gravité",
  "matrix.instrument": "Instrument",
  "matrix.page": "Page",
  "matrix.score": "Score",
  "matrix.failures": "Contrôles échoués",
  "matrix.total": "Total",
  "matrix.legend":
    "Les cellules plus foncées contiennent plus de constats. Un point signifie aucun.",
  "section.captures": "Captures rendues",
  "captures.note":
    "Ce que le navigateur a réellement affiché, capturé pendant l'exploration. Seules les pages lues via un vrai navigateur en produisent une.",
  "captures.alt": "Capture de page rendue",
  "captures.provenance": "Prise {when} · {size} px CSS · sha256 {hash}",
  "captures.undated": "heure non enregistrée",
  "captures.unmeasured": "fenêtre non mesurée",
  "captures.redacted":
    "Données personnelles floutées avant la prise ({count} marque(s))",
  "captures.unseen":
    "Non flouté : le texte de {count} cadres n'a pas pu être lu",
  "captures.unseen.one":
    "Non flouté : le texte de {count} cadre n'a pas pu être lu",
  "section.infrastructure": "Infrastructure d'hébergement",
  "section.frameworks": "Textes évalués",
  "section.findings": "Constats",
  "section.trackers": "Télémétrie tierce",
  "section.notice": "Contenu de la politique, art. 13 et 14",
  "notice.explainer":
    "Chaque point ci-dessous est une information que l'art. 13 RGPD (ou l'art. 14, lorsque les données proviennent d'un tiers) impose à la politique de confidentialité. L'audit a lu la politique elle-même et comparé chaque point; en cas de correspondance, la formulation trouvée est affichée afin d'être vérifiable.",
  "notice.article": "Article",
  "notice.requirement": "Information requise",
  "notice.found": "Présente",
  "notice.caption":
    "Complétude de la politique de confidentialité au regard de la liste des informations exigées par les art. 13 et 14 RGPD",
  "notice.notFetched":
    "Aucune politique de confidentialité n'était accessible, la vérification de l'art. 13 n'a donc pas pu être faite. Cela ne dit pas que la politique est incomplète, mais qu'aucune n'a pu être lue.",

  "section.serviceSurface": "Surface exposée aux machines",
  "surface.explainer":
    "Les chemins qu'une spécification prescrit pour un service, lus par des GET non authentifiés vers l'origine auditée. C'est précisément ce que le navigateur d'un visiteur ne demande jamais, et que le crawl ci-dessus ne peut donc pas voir : un site peut avoir une politique irréprochable et en même temps une redirection ouverte sur son point d'autorisation. Un serveur d'autorisation qui exige un identifiant client valide répond malgré tout par sa propre gestion d'erreur, et c'est un élément de preuve.",
  "surface.reachable": "Chemins well-known publiés",
  "surface.securityTxt": "security.txt (RFC 9116)",
  "surface.securityTxtExpired": "Publié, mais expiré",
  "surface.oidc": "Document de découverte OIDC",
  "surface.pkce": "PKCE S256 annoncé",
  "surface.pkceMissing": "Non annoncé",
  "surface.redirectUri": "Validation de redirect_uri",
  "surface.redirectRejected": "Un redirect_uri non enregistré a été refusé",
  "surface.redirectAccepted": "Un redirect_uri non enregistré a été accepté",
  "surface.errorLeak":
    "Réponses d'erreur révélant des détails d'implémentation",
  "surface.discovery": "Document de découverte",
  "surface.riskyGrants":
    "Types d'autorisation qui constituent un constat en eux-mêmes",
  "surface.leakDetail":
    "Chemins dont la réponse comportait des détails d'implémentation",
  "surface.unavailable":
    "La surface exposée aux machines n'a pas été mesurée :",
  "surface.notMeasured":
    "Cet enregistrement précède la vérification de la surface exposée aux machines ; aucune mesure n'est donc avancée. C'est une absence de preuve, non une preuve d'absence.",
  "section.inspection": "Inspection approfondie",
  "inspection.explainer":
    "Ce que la notice promet, ce que les formulaires demandent et ce que le transport protégerait — la couche où une affirmation publiée est confrontée à la mesure qui la confirme ou la contredit.",
  "inspection.notMeasured":
    "Cet enregistrement précède la couche d'inspection approfondie ; aucune mesure n'est revendiquée. C'est une absence de preuve, non la preuve d'une absence.",
  "inspection.claims": "Affirmations de la notice face au comportement mesuré",
  "inspection.noClaims":
    "Aucune affirmation vérifiable n'a été trouvée dans les pages de notice lues. Soit aucune notice n'a été atteinte, soit elle n'énonce rien que cet audit puisse tester.",
  "inspection.claim": "Affirmation de la notice",
  "inspection.measured": "Mesuré",
  "inspection.status": "Statut",
  "inspection.contradicted": "Contredit",
  "inspection.consistent": "Cohérent",
  "inspection.unclear": "Non déterminable",
  "inspection.cookieTable":
    "Tableau de cookies déclaré face aux cookies observés",
  "inspection.cookieTableMissing":
    "Aucun tableau de cookies lisible n'a été trouvé sur les pages de notice ; les noms déclarés n'ont donc pas pu être comparés aux cookies réellement déposés. Les descriptions en prose ne sont pas converties en inventaire.",
  "inspection.cookieTableUnmeasured":
    "Cet enregistrement précède la comparaison du tableau de cookies ; aucune mesure n'est revendiquée. C'est une absence de preuve, non la preuve d'une absence.",
  "inspection.cookieClean":
    "Chaque cookie déposé figure dans le tableau publié, avec une durée de vie et une finalité que le tableau décrit déjà.",
  "inspection.cookie": "Cookie",
  "inspection.cookieDeclared": "déclaré",
  "inspection.cookieObserved": "observé",
  "inspection.cookieFinding": "Constat",
  "inspection.cookieUndeclared": "non déclaré",
  "inspection.cookieDuration": "durée de vie",
  "inspection.cookiePurpose": "finalité",
  "inspection.cookieUnverified": "non vérifié",
  "inspection.categoryParity":
    "Catégories de la notice face aux clés de la bannière",
  "inspection.category": "Catégorie",
  "inspection.categorySides": "Notice / bannière",
  "inspection.categoryDeclared": "catégorie déclarée",
  "inspection.categoryOffered": "clé dans la bannière",
  "inspection.categoryNotOffered": "aucune clé proposée",
  "inspection.categoryUnusedKey": "clé non décrite",
  "inspection.categoryObserved": "observé sans clé",
  "inspection.categoryClean":
    "Chaque catégorie déclarée dans le tableau dispose d'une clé dans la bannière, et la bannière ne porte sur aucune finalité que le tableau omet.",
  "inspection.categoryUnmeasured":
    "Cet enregistrement précède la comparaison des catégories ; aucune mesure n'est revendiquée. C'est une absence de preuve, non la preuve d'une absence.",
  "inspection.categorySourceRendered":
    "Les clés ont été lues sur la bannière rendue.",
  "inspection.categorySourceMarkup":
    "Les clés ont été lues dans le balisage servi.",
  "inspection.transport": "Posture de transport et de politique",
  "inspection.cspGrade": "Note CSP",
  "inspection.cspNone": "Aucune politique servie",
  "inspection.defects": "faiblesse(s)",
  "inspection.integrity": "Intégrité des sous-ressources",
  "inspection.scripts": "scripts avec SRI",
  "inspection.stylesheets": "feuilles de style avec SRI",
  "inspection.integrityValue":
    "{stylesWithSri} feuilles de style d'origine croisée sur {styles} portent un hachage d'intégrité.",
  "inspection.unprotectedHosts": "Hôtes servant des scripts sans SRI :",
  "inspection.certificate": "Certificat servi",
  "inspection.certValidTo": "Valable jusqu'au",
  "inspection.certProtocol": "Version TLS",
  "inspection.certMissing": "Non lu",
  "inspection.action": "Cible",
  "inspection.daysShort": "jours restants",
  "inspection.mixedContent":
    "Sous-ressources en HTTP clair sur une page HTTPS :",
  "inspection.none": "Aucune",
  "inspection.forms": "Formulaires et destination des réponses",
  "inspection.noForms":
    "Aucun formulaire n'a été trouvé dans les pages lues ; la surface publique ne demande donc aucune donnée saisie.",
  "inspection.form": "Formulaire",
  "inspection.fields": "Champs",
  "inspection.sensitive": "Classes sensibles",
  "inspection.notes": "Notes",
  "inspection.thirdPartyAction": "Envoie vers une origine tierce",
  "inspection.consentControl": "Contrôle de consentement présent",
  "section.consent": "Posture du consentement",
  "section.accessibility": "Marqueurs d'accessibilité",
  "section.evidence": "Registre des preuves",
  "section.recordIntegrity": "Intégrité de l'enregistrement",
  "recordIntegrity.note":
    "Chaque image qu'une restauration tente de joindre à ce dossier est comparée à l'empreinte déclarée par l'enregistrement scellé. Ce qui est refusé est consigné ici, avec le dossier et aussi longtemps qu'il existe.",
  "recordIntegrity.one": "1 tentative de joindre une image a été refusée.",
  "recordIntegrity.many":
    "{n} tentatives de joindre une image ont été refusées.",
  "recordIntegrity.outsideSeal":
    "Ces lignes se trouvent à côté de l'enregistrement scellé, pas dedans : le sceau couvre l'audit, et y ajouter quoi que ce soit modifierait l'empreinte qui le rend vérifiable.",
  "section.deletionHistory": "Historique des suppressions",
  "deletionHistory.note":
    "Dossiers antérieurs de ce site que ce moteur a supprimés. Leurs constats et leurs captures ont disparu avec eux ; les dates ci-dessous sont le seul témoignage qui en reste.",
  "deletionHistory.one": "1 dossier antérieur de ce site a été supprimé.",
  "deletionHistory.many":
    "{n} dossiers antérieurs de ce site ont été supprimés.",
  "deletionHistory.outsideSeal":
    "Cet historique est conservé à côté du dossier scellé, non à l'intérieur : une entrée ajoutée au fichier modifierait l'empreinte couverte par le sceau. Ce dont le sceau répond et ce qu'il est advenu des dossiers antérieurs sont deux affirmations distinctes — voici la seconde.",
  "section.remediation": "Suite de remédiation",
  "section.intelligence": "Analyse",
  "section.limitations": "Ce que cet audit ne voit pas",
  "section.history": "Audits récents de cette session",

  "territoriality.hosting": "Hébergé en",
  "territoriality.confidence": "Confiance",
  "territoriality.declaredLabel": "Juridiction déclarée",
  "territoriality.declared":
    "L'opérateur a déclaré {region} comme juridiction de référence. L'ensemble contraignant suit cette déclaration ; l'hébergement ({hosting}) est consigné comme un fait d'infrastructure, non comme l'établissement.",
  "territoriality.binding": "Traités comme contraignants",
  "territoriality.excluded": "Exclus, avec motifs",
  "territoriality.principle": "Principe appliqué",
  "territoriality.note":
    "Un texte est traité comme contraignant lorsque le service relève de la juridiction de l'autorité qui l'a édicté. Les textes hors de ce cercle sont rapportés en renvois, chacun avec la note sur son propre déclencheur extraterritorial - car exclure un cadre que personne n'a testé est en soi un défaut de l'audit.",

  "infra.ip": "Adresse",
  "infra.asn": "Système autonome",
  "infra.operator": "Opérateur",
  "infra.country": "Pays",
  "infra.region": "Région",
  "infra.resolver": "Résolveur",
  "infra.nameservers": "Serveurs de noms",
  "infra.mail": "Authentification du courrier",
  "infra.tls": "Transport",
  "infra.reverse": "DNS inverse",

  "headers.title": "En-têtes de sécurité",
  "headers.hsts": "HSTS",
  "headers.csp": "Content-Security-Policy",
  "headers.xfo": "X-Frame-Options",
  "headers.referrer": "Referrer-Policy",
  "headers.xcto": "X-Content-Type-Options",
  "headers.permissions": "Permissions-Policy",
  "headers.cookies": "Cookies émis",
  "headers.securityTxt": "security.txt (RFC 9116)",
  "headers.absent": "absent",
  "headers.present": "présent",
  "headers.valid": "valide",
  "common.yes": "Oui",
  "common.no": "Non",
  "common.none": "Aucun",
  "common.more": "+{n} de plus",
  "accessibility.explainer":
    "Calculé à partir des indicateurs réellement visibles par une lecture statique : langue, titre, textes alternatifs, étiquettes, zoom, focus et existence d'une déclaration. Lu sur chaque page récupérée puis réduit à un seul ensemble, si bien qu'un défaut sur une page compte contre le service. Ce n'est pas une déclaration de conformité.",

  "accessibility.pageBreakdown": "Lecture par page",

  "accessibility.pageBreakdownNote":
    "Chaque ligne est l'ensemble d'indicateurs d'une page. Les poids sont renormalisés pour qu'aucune page ne perde de points à cause d'une déclaration propre au site qu'elle ne peut pas porter elle-même : ces nombres se lisent donc sous le score du site, et non contre lui.",

  "accessibility.zoomOk": "Zoom autorisé",
  "accessibility.zoomBlocked": "Zoom bloqué par viewport meta",
  "accessibility.focusOk": "Indicateur de focus intact",
  "accessibility.focusSuppressed": "Indicateur de focus supprimé",

  "consent.banner": "Interface de consentement",
  "consent.library": "Plateforme",
  "consent.accept": "Contrôle d'acceptation",
  "consent.reject": "Contrôle de refus",
  "consent.rejectProbe": "Refusé, mesuré à nouveau",
  "consent.rejectHonoured":
    "Refusé — aucune requête tiers non essentielle n'a été émise",
  "consent.rejectIgnored":
    "Refusé — {count} requête(s) tiers non essentielle(s) ont quand même été émise(s)",
  "consent.rejectNotExercised":
    "Le passage de refus n'a trouvé aucun contrôle cliquable",
  "consent.rejectNotRun": "Le passage de refus n'a pas été exécuté",
  "a11y.axe.title": "Mesuré dans un navigateur (axe-core)",
  "a11y.axe.rule": "Règle",
  "a11y.axe.criterion": "WCAG",
  "a11y.axe.impact": "Impact",
  "a11y.axe.nodes": "Éléments",
  "a11y.axe.target": "Première cible défaillante",
  "a11y.axe.none":
    "Aucune violation — la page rendue a passé chaque contrôle automatisé WCAG 2.2 AA d'axe-core.",
  "a11y.axe.notRun": "Le scan automatisé n'a pas été exécuté sur cet audit",
  "share.loading": "Ouverture du lien…",
  "share.missing.title": "Ce lien n'est pas valide",
  "share.missing.body":
    "Il a peut-être été révoqué, ou créé sur un autre hôte. Un lien de partage ne fonctionne que sur l'auditeur qui l'a créé.",
  "share.expired.title": "Ce lien a expiré",
  "share.expired.body":
    "Les liens de partage ont une durée de vie fixe, pour qu'un dossier ne reste pas lisible indéfiniment dans un courriel transféré. Demandez-en un nouveau à la personne qui vous l'a envoyé.",
  "share.action": "Partager un lien en lecture seule",
  "share.created":
    "Toute personne disposant de ce lien peut lire le dossier — sans compte, sans clé. Révocable à tout moment.",
  "share.copy": "Copier",
  "share.copied": "Copié",
  "share.revoke": "Révoquer",
  "share.unavailable":
    "Le partage nécessite l'auto-hébergement — cet hôte statique ne conserve aucun enregistrement.",
  "verify.title": "Ce dossier est-il le scellé ?",
  "verify.body":
    "Saisissez l'identifiant d'audit imprimé dans le dossier : la chaîne du registre est recalculée à partir de ses entrées — la même vérification que celle décrite dans la section des preuves, exécutée sur l'enregistrement de cet hôte.",
  "verify.label": "Identifiant d'audit",
  "verify.placeholder": "audit_…",
  "verify.button": "Vérifier",
  "verify.checking": "Vérification…",
  "verify.valid": "Valide — la chaîne correspond au sceau",
  "verify.invalid": "Invalide — la chaîne ne correspond pas",
  "verify.target": "Cible",
  "verify.finished": "Terminé",
  "verify.score": "Score",
  "verify.chain": "Registre",
  "verify.entries": "entrées",
  "verify.rootLabel": "Racine de l'annexe du dossier (facultatif)",
  "verify.rootPlaceholder": "a1b2c3d4e5f6a7b8…",
  "verify.rootHint":
    "La racine imprimée à côté de l'annexe manuelle. Les premiers caractères suffisent ; la page les compare à celle que ce dossier conserve.",
  "verify.rootMatches":
    "Correspond — la racine sur le papier est l'annexe de ce dossier",
  "verify.rootDiffers":
    "Ne correspond pas — l'annexe sur le papier n'est pas celle de ce dossier",
  "verify.annex": "Annexe manuelle",
  "verify.annexNone": "aucune saisie",
  "verify.annexSeal": "Sceau de l'annexe",
  "verify.annexIntact":
    "Intact — les entrées correspondent à la racine de l'annexe",
  "verify.annexBroken":
    "Brisé — les entrées ne correspondent pas à la racine de l'annexe",
  "verify.annexRoot": "Racine de l'annexe",
  "verify.annexBrokenNote":
    "Le dossier ci-dessus est vérifié, mais les résultats manuels consignés à côté ne correspondent pas à leur propre sceau. Quelqu'un a modifié ou supprimé une attestation après sa saisie ; l'annexe imprimée dans un PDF n'est donc pas celle que ce dossier conserve.",
  "verify.missing":
    "Aucun audit avec cet identifiant sur cet hôte. Une page de vérification ne répond que pour les enregistrements qu'elle peut atteindre — sur un hôte statique, cela signifie que l'auto-hébergement n'est pas devant.",
  "consent.parity": "Parité du refus",
  "consent.granular": "Fins granulaires",
  "consent.withdrawal": "Voie de retrait",
  "consent.policy": "Information sur les cookies",
  "consent.preconsent": "Stockage avant consentement",
  "consent.suspicious": "Motifs observés",

  "consent.timingHeading": "Moment avant consentement, mesuré",
  "consent.timingNote":
    "La page a été chargée deux fois dans un contexte de navigateur isolé : une fois sans interaction, et une fois après fermeture du bandeau. Les requêtes de la première liste sont parties sans aucune interaction de consentement.",
  "consent.timingBefore": "Requêtes non essentielles avant toute interaction",
  "consent.timingAfter": "Requêtes libérées seulement après consentement",
  "consent.timingNone": "Aucune",
  "consent.timingUnmeasured":
    "La mesure du moment avant consentement n'a pas eu lieu : le moment de ces cookies n'est donc pas vérifié, et n'est pas jugé conforme.",
  "consent.none": "Aucune interface de consentement détectée.",

  "leak.heading": "Fuites avant consentement",
  "leak.note":
    "Trois mesures de la même question : le site a-t-il agi avant d'avoir la permission ? Chacune a été prise dans un navigateur isolé, sans historique.",
  "leak.before": "Avant toute interaction",
  "leak.afterReject": "Après un refus",
  "leak.gpc": "Avec Sec-GPC: 1",
  "leak.none": "Rien de non essentiel",
  "leak.requests": "{n} requête(s)",
  "leak.cookies": "{n} cookie(s)",
  "leak.gpcHonored": "Rien de non essentiel n'a suivi le signal",
  "leak.gpcIgnored":
    "Le signal a été ignoré alors que la notice promet de le respecter : {n} requête(s) et {m} cookie(s).",
  "leak.gpcUnpromised":
    "Le signal n'est pas respecté ici, et la notice ne promet pas de le faire : {n} requête(s) et {m} cookie(s).",
  "leak.unmeasured": "Non mesuré dans cet enregistrement.",

  "trackers.vendors": "fournisseurs",
  "trackers.transfers": "Surfaces de transfert",
  "trackers.establishment": "Établissement",
  "trackers.purpose": "Finalité",
  "trackers.category": "Catégorie",
  "trackers.requests": "Requêtes",
  "trackers.empty":
    "Les pages explorées ne référencent aucune ressource tierce.",

  "trackers.seenLive": "vu en direct",
  "trackers.runtimeExplainer":
    "Marqué vu en direct lorsque le journal des requêtes du navigateur le contenait, et sans marque lorsque seul le balisage le déclarait. Un script qui injecte un pixel s'exécute après que la lecture statique est terminée: un fournisseur sans marque est un fournisseur que l'audit n'a pas pu observer.",

  "findings.all": "Tous",
  "findings.manual": "Manuel",
  "findings.article": "Article",
  "findings.evidence": "Preuve",
  "findings.remediation": "Remédiation",
  "findings.spamOmitted":
    "{n} lignes non analysables — conservées dans l'enregistrement, omises ici.",
  "findings.manualOnly": "Vérification manuelle requise",
  "findings.byVerdict": "Filtrer par résultat",
  "findings.bySeverity": "Filtrer par gravité",
  "findings.empty": "Aucun constat dans cette catégorie.",
  "section.attestation": "Attestation manuelle",
  "attestation.note":
    "Vingt-trois contrôles ne peuvent pas être tranchés de l'extérieur : le moteur les signale comme non évalués et les retire de son dénominateur. Consigner ce qu'une personne a réellement testé les rétablit sans jamais modifier le dossier scellé.",
  "attestation.pdfLead":
    "L'annexe est conservée à côté du dossier scellé, sur sa propre chaîne : les entrées ci-dessous ont été saisies par une personne après l'analyse, elles sont donc imprimées comme un second score et non ajoutées à celui que le moteur a signé.",
  "attestation.pdfAttestedNote":
    "Le score scellé plus les {n} contrôle(s) attesté(s) par une personne. Les deux chiffres ne sont jamais fusionnés.",
  "attestation.pdfCheck":
    "Cette annexe se vérifie à la même adresse que le dossier :",
  "attestation.pdfSeal": "Racine de l'annexe",
  "attestation.pdfUnsigned": "Aucun sceau d'annexe",
  "attestation.pdfEvidence":
    "{n} fichier(s) de preuve conservés avec l'annexe.",
  "pdf.continued": "(suite)",
  "pdf.tableContinued": "Suite de la page précédente",
  "attestation.pdfUnreadable":
    "Le moteur n'a pas pu être interrogé sur l'annexe manuelle lors de l'impression de ce dossier ; l'annexe ne fait donc pas partie de cette copie. Le score mesuré ci-dessus n'en est pas affecté ; l'adresse de vérification ci-dessous indique l'annexe telle que le moteur la détient.",
  "attestation.measured": "Mesuré par le moteur",
  "attestation.measuredNote":
    "Le score du dossier scellé. Rien de ce qui est saisi ci-dessous ne déplace ce nombre.",
  "attestation.withAttestations": "Avec preuves manuelles",
  "attestation.attested": "Attesté",
  "attestation.pending": "{n} contrôle(s) attendent encore une personne",
  "attestation.intact": "Sceau de l'annexe intact",
  "attestation.broken": "Le sceau de l'annexe ne correspond pas à ses entrées",
  "attestation.counts": "{n} sur {total} consignés",
  "attestation.result": "Résultat",
  "attestation.method": "Méthode (comment cela a été testé)",
  "attestation.sample": "Échantillon (ce qui a été testé)",
  "attestation.who": "Testé par",
  "attestation.noteField": "Note",
  "attestation.required":
    "Méthode, échantillon et nom sont obligatoires : un résultat sans eux n'est pas reproductible.",
  "attestation.add": "Attester",
  "attestation.edit": "Modifier",
  "attestation.save": "Enregistrer l'attestation",
  "attestation.remove": "Retirer",
  "attestation.failed": "L'attestation n'a pas été enregistrée.",
  "attestation.empty":
    "Aucun contrôle de cet audit n'exige de résultat manuel.",
  "attestation.unavailable":
    "Les attestations sont conservées sur le moteur ; cette version n'a nulle part où les enregistrer. Lancez l'audit contre un moteur actif pour consigner un résultat manuel.",
  "triage.label": "Décision",
  "triage.open": "Ouvert",
  "triage.accepted": "Accepté",
  "triage.fixed": "Corrigé",
  "triage.dismissed": "Pas un défaut",
  "triage.reason": "Motif (conservé avec la décision)",
  "triage.owner": "Responsable",
  "triage.due": "Échéance",
  "triage.save": "Enregistrer la décision",
  "triage.cancel": "Annuler",
  "triage.failed":
    "La décision n'a pas été enregistrée. Vérifiez le moteur et réessayez.",

  "landing.faq.heading": "Les questions posées avant de payer",
  "landing.faq.body":
    "Six réponses, dont celles qu'une page de vente évite d'ordinaire.",
  "landing.faq.0.q": "Et si l'audit ne trouve rien ?",
  "landing.faq.0.a":
    "Le dossier arrive quand même : ce qui a été mesuré, les en-têtes envoyés par votre serveur, les cookies déposés, les instruments applicables et l'observation derrière chaque constat. Un résultat propre est une preuve datée que l'on peut présenter — exactement ce qu'un auditeur ou un client réclame.",
  "landing.faq.1.q": "Est-ce un avis juridique ?",
  "landing.faq.1.a":
    "Non, c'est une preuve. Chaque constat nomme l'instrument, l'observation sur laquelle il repose et la correction ; un relecteur qualifié le confirme ou le rejette. Le dossier indique aussi ce qu'il ne peut pas voir : un outil qui exagère sa couverture est pire que celui qui admet sa limite.",
  "landing.faq.2.q": "L'audit modifie-t-il quelque chose sur mon site ?",
  "landing.faq.2.a":
    "Non. Il envoie un nombre borné de requêtes GET, respecte robots.txt au-delà de la page d'accueil, ne soumet aucun formulaire et ne saisit rien. Les pages qui refusent une requête simple sont relues dans un navigateur local, comme le ferait celui d'un visiteur, et des captures sont prises des pages récupérées.",
  "landing.faq.3.q": "Où sont mes données, et pendant combien de temps ?",
  "landing.faq.3.a":
    "Le dossier reste sur le moteur de l'exploitant, pas dans un service d'analyse tiers, et il est envoyé à l'adresse indiquée. Les données de paiement restent chez le prestataire de paiement. Sur demande de suppression, l'enregistrement et ses captures sont retirés, et la suppression est consignée.",
  "landing.faq.4.q":
    "Puis-je obtenir une facture avec ma société et mon numéro de TVA ?",
  "landing.faq.4.a":
    "Oui. Les deux champs sont facultatifs dans le formulaire et voyagent avec le paiement, pour que la facture les porte. Le prix de 29,99 € inclut la TVA.",
  "landing.faq.5.q": "Et si le dossier n'arrive jamais ?",
  "landing.faq.5.a":
    "Écrivez à erdalbirinci@gmail.com. Si la cible était injoignable ou si le fichier n'est pas arrivé, l'audit est relancé ou le paiement remboursé — un dossier en retard n'est pas un dossier livré.",

  "precheck.kicker": "Vérification gratuite",
  "precheck.heading": "Voyez ce que vos pages disent déjà, avant de payer",
  "precheck.body":
    "Le même moteur qui rédige le dossier lit une page et signale trois choses qu'il peut prouver à partir de cette seule réponse. C'est un fragment de l'audit, et c'est dit ainsi : pas de crawl, pas de mesure du consentement, pas de registre. L'exécution complète ajoute les trois.",
  "precheck.label": "Site web",
  "precheck.button": "Lancer la vérification gratuite",
  "precheck.running": "Lecture…",
  "precheck.error": "Cela ne ressemble pas à une adresse de site.",
  "precheck.unavailable":
    "La vérification n'a pas joint le moteur à l'instant. Le formulaire de commande fonctionne toujours ; un audit commandé ici tourne sur le moteur de l'exploitant.",
  "precheck.limit":
    "Une requête par essai, quelques-unes par minute et par visiteur. Pas de compte, pas d'e-mail, rien de conservé.",
  "precheck.self": "L'exécuter sur cette page",
  "precheck.result.heading": "Mesuré sur {host}",
  "precheck.result.cta": "Voir un dossier complet",
  "precheck.pass": "présent",
  "precheck.fail": "absent",
  "precheck.check.csp": "Content-Security-Policy",
  "precheck.check.hsts": "Strict-Transport-Security",
  "precheck.check.cookies": "Cookies déposés avant consentement",
  "precheck.check.consent": "Bandeau de consentement",
  "precheck.check.privacy": "Lien vers la politique de confidentialité",
  "precheck.check.framing": "Protection contre le clickjacking",
  "precheck.report.label": "E-mail pour le rapport d'une page",
  "precheck.report.button": "Envoyer le PDF d'une page",
  "precheck.report.busy": "La page se dessine…",
  "precheck.report.error": "Cette adresse a été refusée, rien n'a été envoyé.",
  "precheck.report.note":
    "Une page : les constats ci-dessus, ce qu'ils ne prouvent pas, et rien d'autre n'est fait de l'adresse.",

  "pricing.kicker": "Tarifs",
  "pricing.heading": "Un audit, ou un site qui reste surveillé",
  "pricing.body":
    "Le moteur est le même dans les trois cas. Les formules diffèrent par la fréquence, le nombre de sites couverts et le nom qui figure sur le document.",
  "pricing.once": "paiement unique, TVA comprise",
  "pricing.monthly": "par mois, TVA comprise",
  "pricing.choose": "Choisir",
  "pricing.chosen": "Choisi",
  "pricing.selected": "Dans le formulaire : {plan}",
  "pricing.note":
    "Une formule de surveillance réaudite le même site et envoie le rapport des changements. Résiliation à tout moment dans le portail de facturation.",
  "plan.single.name": "Audit unique",
  "plan.single.body":
    "Un parcours de 25 pages au plus, le dossier scellé et le PDF sous deux heures.",
  "plan.monitoring.name": "Surveillance",
  "plan.monitoring.body":
    "Le même audit chaque mois, avec l'écart par rapport au relevé précédent.",
  "plan.agency.name": "Agence",
  "plan.agency.body":
    "Dix sites surveillés chaque mois, sur votre en-tête et non le nôtre.",

  "cases.kicker": "Tiré des registres",
  "cases.heading": "Des dossiers réellement produits par ce moteur",
  "cases.body":
    "Scores, verdicts et nombre de textes qui liaient chaque site. Les cibles et les identifiants d'audit ne sont jamais publiés.",
  "cases.improved": "{from} → {to} après corrections",
  "cases.snapshot": "Mesuré en {month}",
  "cases.binding": "{count} textes liaient le site",
  "cases.empty": "Aucun dossier n'a encore été publié.",

  "commerce.heading": "Ventes",
  "commerce.body":
    "Les abonnements viennent de Stripe, les adresses du contrôle gratuit. Les deux restent près du moteur pour que cette console réponde sans second tableau de bord.",
  "commerce.subscriptions": "Formules de surveillance",
  "commerce.leads": "Adresses du contrôle gratuit",
  "commerce.empty.subscriptions": "Aucun abonnement n'est encore arrivé.",
  "commerce.empty.leads": "Personne n'a encore demandé de rapport gratuit.",
  "commerce.cancel": "Marquer résilié ici",
  "commerce.cancelNote":
    "Cela corrige la liste. Cela n'arrête pas la facturation — elle se gère dans Stripe.",
  "commerce.status.active": "actif",
  "commerce.status.canceled": "résilié",
  "commerce.status.past_due": "paiement échoué",
  "commerce.status.paused": "en pause",
  "commerce.sites": "{count} sites",
  "commerce.checked": "{passed} contrôles sur {total} réussis",
  "share.expires": "Ce lien cesse de fonctionner le {date}.",

  "stats.heading": "Ce que les derniers dossiers ont obtenu",
  "stats.body":
    "Produits par ce moteur, scellés et conservés. Aucun témoignage, aucun logo — les enregistrements sont la preuve.",
  "stats.median": "Médiane {score} sur {count} dossiers.",

  "legal.aria": "Mentions légales et vérification",
  "legal.accessibility": "Accessibilité",
  "legal.imprint": "Mentions légales",
  "legal.terms": "Conditions",
  "legal.privacy": "Confidentialité",
  "legal.withdrawal": "Rétractation",
  "legal.verify": "Vérifier un dossier",

  "landing.pay.language": "Langue du rapport",
  "landing.pay.language.hint":
    "Le dossier, ses constats et la lettre d'accompagnement arrivent dans cette langue.",
  "landing.pay.company": "Société (facultatif)",
  "landing.pay.vat": "Numéro de TVA (facultatif)",

  "landing.finding.afterLabel": "Après correction",
  "landing.finding.afterTitle": "La même ligne, une fois la mention complète",
  "landing.finding.afterBody":
    "Les éléments de l'art. 13 manquants sont nommés dans la politique de confidentialité, l'observation qui a révélé la lacune reste dans le registre, et l'audit suivant mesure le changement au lieu de déclarer l'affaire classée.",

  "evidence.entries": "entrées",
  "evidence.chainEntries": "Entrées de la chaîne",
  "evidence.root": "Racine de la chaîne",
  "evidence.seal": "Sceau",
  "evidence.key": "Identifiant de clé",
  "evidence.sealedAt": "Scellé le",
  "evidence.ledgerVersion": "Version du sceau",
  "evidence.recordDigest": "Empreinte du dossier",
  "evidence.cover": "Dossier couvert",
  "evidence.covered": "Oui. Le sceau signe les champs de ce dossier.",
  "evidence.altered": "Non. Le dossier a changé après le scellement.",
  "evidence.notCovered": "Non. Un sceau de version 1 ne signe que la chaîne.",
  "evidence.notInSeal": "Absent de ce sceau",
  "evidence.verifiedRecord": "Chaîne et dossier vérifiés",
  "evidence.alteredBadge": "Dossier modifié",
  "evidence.notCoveredBadge": "Chaîne vérifiée, dossier non couvert",
  "evidence.alteredNote":
    "La chaîne se recalcule à partir des entrées et la racine correspond, mais les champs propres au dossier ne donnent plus l'empreinte que signe le sceau. Quelque chose a été modifié après le scellement ; la preuve ne doit pas être invoquée avant restitution de l'original.",
  "evidence.notCoveredNote":
    "La chaîne est vérifiée, mais ce sceau précède la liaison au dossier : il signe la chaîne de hachage et non les champs du dossier, si bien qu'un champ modifié passerait inaperçu ici. Rescellez le dossier (`npm run ledger:migrate`) ; d'ici là, lisez : chaîne intacte, dossier non prouvé.",
  "evidence.verified":
    "Chaîne vérifiée. Chaque empreinte se recalcule depuis sa prédécesseure.",
  "evidence.broken": "Chaîne rompue",
  "evidence.verifyRunning": "Vérification",
  "evidence.assessment": "Évaluation",
  "evidence.confidence": "Confiance",

  "remediation.privacyPolicy": "Politique de confidentialité",
  "remediation.cookieBanner": "Portail de consentement ePrivacy",
  "remediation.securityTxt": "security.txt",
  "remediation.accessibilityStatement": "Déclaration d'accessibilité",
  "remediation.aiDisclosure": "Plaque de divulgation IA",
  "aiact.badgeTitle": "Règlement européen sur l'IA",
  "aiact.badgeArticle":
    "Article 50 · obligations de transparence des systèmes d'IA",
  "aiact.disclosurePresent": "Divulgation présente",
  "aiact.disclosureAbsent": "Divulgation absente",
  "aiact.surfaces": "surface(s) d'IA détectée(s)",
  "remediation.personalised": "Personnalisé à partir de l'audit",
  "remediation.generic":
    "Modèle générique - lancer un audit pour personnaliser",
  "remediation.notices": "Avant publication",
  "remediation.languageNote":
    "Les documents générés sont rédigés en anglais. Ce sont des modèles juridiques dont la rédaction est volontairement figée ; les traduire est un acte juridique qui relève de l'avocat, pas du générateur.",

  "engine.summary": "Synthèse",
  "engine.note":
    "Rédigé par le moteur de règles local à partir de ses propres observations. Aucun modèle distant n'est sollicité, l'analyse est donc reproductible à partir de la chaîne de preuves seule.",
  "engine.jurisdiction": "Raisonnement sur la juridiction",
  "engine.priority": "Actions prioritaires",
  "engine.residual": "Risque résiduel",

  "error.invalid": "Saisissez un hôte ou une adresse https://.",
  "error.network": "Le service d'audit ne répond pas. Vérifiez le port 5181.",
  "error.static":
    "Cette copie n'a aucun service d'audit derrière elle : impossible de lancer un audit ici.",
  "static.notice":
    "Ce déploiement est un aperçu sans service d'audit associé ; une nouvelle cible ne peut pas être explorée.",
  "static.open": "Ouvrir l'audit d'exemple",
  "empty.title": "Aucun audit pour l'instant",
  "empty.body":
    "Saisissez une cible publique ci-dessus. L'audit émet un nombre limité de requêtes, respecte robots.txt au-delà de la page d'accueil et n'envoie rien à la cible : aucun formulaire n'est soumis, rien n'est saisi. Les pages refusées par une simple requête sont relues dans un navigateur local, comme le ferait le navigateur d'un visiteur.",
  disclaimer:
    "Un audit automatisé est une preuve, non un avis juridique. Chaque constat porte l'observation sur laquelle il repose, afin qu'un réviseur qualifié puisse le confirmer ou le rejeter.",
  "app.language": "Langue",
  "landing.live.demo": "Démo en direct",
  "landing.order.heading": "Commander un audit",

  "landing.hero.title":
    "Découvrez ce qu'un régulateur trouverait sur votre site.",
  "landing.hero.lede":
    "Donnez-nous une URL. Le lendemain, un PDF arrive : où votre site est réellement servi, quelles lois sur la vie privée et l'accessibilité cet hébergement rend applicables, chaque tiers qu'il contacte, et un registre chaîné par empreinte prouvant que les constats n'ont pas été modifiés après coup.",
  "landing.hero.cta": "Commencer l'audit",
  "landing.nav.how": "Comment ça marche",
  "landing.nav.instruments": "Textes applicables",
  "landing.nav.evidence": "Preuve",

  "landing.proof.0.value": "24 heures",
  "landing.proof.0.label": "Du paiement au PDF dans votre boîte de réception.",
  "landing.proof.1.label": "Un prix unique, toutes taxes comprises.",
  "landing.proof.2.label":
    "Des cadres, chacun conditionné par votre propre hébergement.",

  "landing.pay.region": "Où votre entreprise est-elle établie ?",
  "landing.pay.region.hint":
    "Le dossier est rédigé selon les textes de cette juridiction.",
  "landing.pay.sector": "Dans quel secteur exerce votre entreprise ?",
  "landing.pay.sector.hint":
    "Le rapport applique les textes qui lient ce secteur.",
  "landing.pay.sector.placeholder": "Choisir un secteur",
  "landing.pay.sector.error": "Choisissez le secteur de votre entreprise.",
  "landing.pay.gate.sector": "Choisissez votre secteur avant de payer.",
  "landing.pay.site": "Adresse du site",
  "landing.pay.email": "E-mail pour le rapport",
  "landing.pay.error.site":
    "Saisissez une adresse web, par exemple example.com ou https://example.com.",
  "landing.pay.error.email":
    "Saisissez l'adresse à laquelle le rapport doit être envoyé.",
  "landing.pay.note": "Toutes taxes comprises. Livraison sous 24 heures.",
  "landing.chip.0": "Notation déterministe",
  "landing.chip.1": "Registre chaîné par hachage",
  "landing.chip.2": "{count} référentiels",
  "landing.chip.3": "PDF · JSON · CSV",
  "landing.pay.domain":
    "L'adresse du rapport doit être sur le domaine du site : {domain}.",
  "landing.pay.verify": "Code de vérification",
  "landing.pay.verify.hint":
    "Envoyez un code à l'adresse du rapport, puis saisissez-le ici.",
  "landing.pay.verify.send": "Envoyer le code",
  "landing.pay.verify.again": "Envoyer à nouveau",
  "landing.pay.verify.sending": "Envoi…",
  "landing.pay.verify.placeholder": "Code à 6 chiffres",
  "landing.pay.verify.sent":
    "Un code part vers {email}. Il est valable 15 minutes.",
  "landing.pay.verify.wrong":
    "Ce code n'est pas celui que nous avons envoyé, ou il a expiré.",
  "landing.pay.verify.unavailable":
    "Le code n'a pas pu être envoyé pour le moment.",
  "landing.pay.consent": "J'approuve l'analyse de ce site.",
  "landing.pay.consent.error":
    "Cochez la case d'approbation avant de commander.",
  "landing.pay.marketing":
    "Tenez-moi informé des prochains audits, des actualités et des remises.",
  "landing.pay.marketing.hint":
    "Facultatif. Utilisé uniquement pour vous écrire, et chaque message indique comment s'arrêter.",
  "landing.pay.gate.domain":
    "L'adresse du rapport doit correspondre au domaine du site.",
  "landing.pay.gate.code": "Confirmez le code envoyé avant de payer.",
  "landing.pay.gate.consent": "Cochez la case d'approbation avant de payer.",
  "landing.pay.terms":
    "J'accepte les conditions générales et la notice de confidentialité.",
  "landing.pay.terms.error": "Acceptez les conditions avant de commander.",
  "landing.pay.withdrawal":
    "J'accepte que l'audit commence immédiatement et je confirme que mon droit de rétractation s'éteint une fois la prestation pleinement exécutée (art. 356(5) BGB).",
  "landing.pay.withdrawal.error":
    "Cochez la case de rétractation avant de commander : l'audit démarre aussitôt.",
  "landing.pay.binding":
    "En cliquant, vous passez une commande ferme et devez payer {price}.",
  "landing.pay.gate.terms":
    "Acceptez les conditions et le démarrage immédiat pour payer.",
  "landing.pay.button": "Commander avec obligation de payer — {price}",
  "landing.pay.busy": "Ouverture du paiement sécurisé…",
  "landing.pay.status":
    "L'audit ne lit que vos pages publiques. Aucun formulaire n'est soumis, rien n'est saisi, aucune connexion n'est ouverte et aucun compte n'est créé.",
  "landing.pay.unreachable": "Le service de paiement est injoignable.",
  "landing.pay.answered": "Le service de paiement a répondu {status}.",
  "landing.pay.still.order": "Vous pouvez aussi commander par :",
  "landing.pay.still.email": "e-mail",

  "landing.confirm.title": "Paiement reçu.",
  "landing.confirm.body":
    "Votre commande est enregistrée. L'audit s'exécute sur vos pages publiques et le PDF parvient à l'adresse que vous avez donnée dans les 24 heures. Rien d'autre n'est demandé.",
  "landing.confirm.missing":
    "S'il n'est pas arrivé, vérifiez d'abord les indésirables, puis écrivez à",
  "landing.confirm.quote": " en indiquant l'adresse utilisée pour commander.",
  "landing.confirm.again": "Commander un autre audit",

  "landing.pixel.kicker": "Bande-annonce pixel",
  "landing.pixel.heading": "Tout l'audit, en pixels",
  "landing.pixel.body":
    "Dix scènes en 320 pixels de large : l'adresse, l'exploration, le navigateur, le refus, les en-têtes, les instruments contraignants, le score, le dossier, le sceau et la veille qui le tient à jour. Chaque chiffre vient de l'enregistrement d'exemple.",
  "landing.pixel.label":
    "Animation pixel d'un audit, de l'adresse au dossier scellé",
  "landing.pixel.play": "Lire",
  "landing.pixel.pause": "Pause",
  "landing.pixel.restart": "Rejouer",
  "landing.pixel.chapter": "Scène",
  "landing.pixel.scene.0.title": "Adresse",
  "landing.pixel.scene.0.note":
    "Le nom d'hôte est résolu avant qu'une page soit lue : l'adresse, le réseau qui la porte et le pays dont le droit en découle.",
  "landing.pixel.scene.1.title": "Exploration",
  "landing.pixel.scene.1.note":
    "Jusqu'à vingt-cinq pages, trois niveaux de profondeur, robots.txt respecté, un modèle par grappe pour qu'un catalogue ne mange pas tout le budget.",
  "landing.pixel.scene.2.title": "Rendu",
  "landing.pixel.scene.2.note":
    "Un vrai navigateur construit la page, exécute ses scripts et fait ses requêtes ; une image est conservée, car la preuve visuelle tranche ce que le texte ne peut pas.",
  "landing.pixel.scene.3.title": "Refus",
  "landing.pixel.scene.3.note":
    "Le bandeau est d'abord refusé. Ce qui se charge malgré tout devient le constat : un traceur qui survit à un refus n'a jamais attendu d'autorisation.",
  "landing.pixel.scene.4.title": "En-têtes",
  "landing.pixel.scene.4.note":
    "HSTS, CSP, nosniff, Referrer-Policy et Permissions-Policy sont lus tels qu'envoyés ; chacun manquant est un contrôle avec conséquence.",
  "landing.pixel.scene.5.title": "Contrainte",
  "landing.pixel.scene.5.note":
    "L'hébergement décide du droit : sept instruments s'appliquent, soixante et onze sont écartés avec leur motif.",
  "landing.pixel.scene.6.title": "Score",
  "landing.pixel.scene.6.note":
    "Les constats deviennent un score et un verdict, avec les deux notes de famille qui l'ont mesuré.",
  "landing.pixel.scene.7.title": "Dossier",
  "landing.pixel.scene.7.note":
    "L'enregistrement devient un document avec son sommaire : portée, hébergement, traçage, preuves et remédiation.",
  "landing.pixel.scene.8.title": "Sceau",
  "landing.pixel.scene.8.note":
    "Neuf entrées de registre sont chaînées et signées en HMAC-SHA-256 ; un dossier modifié après coup ne se vérifie plus.",
  "landing.pixel.scene.9.title": "Veille",
  "landing.pixel.scene.9.note":
    "Une passe mensuelle repère le changement, un webhook le signale, et un jeton confie un dossier à un lecteur : lecture seule, révocable, daté.",

  "landing.film.kicker": "Le système entier",
  "landing.film.heading": "Un audit, de bout en bout",
  "landing.film.body":
    "Neuf images, un seul passage : l’adresse se résout en un hôte, ses pages s’ouvrent dans un vrai navigateur, la bannière est refusée pour voir ce qui survit, les en-têtes sont lus tels qu’envoyés, l’hébergement décide de ce qui s’applique — puis le résultat est noté, rédigé et scellé.",
  "landing.film.play": "Lire",
  "landing.film.pause": "Pause",
  "landing.film.restart": "Rejouer",
  "landing.film.chapter": "Chapitre",
  "landing.studio.kicker": "Tout le système, en un film",
  "landing.studio.heading": "Tout ce dont le dossier est fait",
  "landing.studio.body":
    "Douze chapitres : l’hôte et le droit qu’il apporte, l’exploration, le navigateur, la bannière refusée, les en-têtes, {count} référentiels et {controls} contrôles, les preuves, les deux notes, le dossier, le sceau et la veille qui le tient à jour.",
  "landing.studio.play": "Lire",
  "landing.studio.pause": "Pause",
  "landing.studio.restart": "Relire",
  "landing.studio.chapter": "Chapitre",
  "landing.studio.scene.0.title": "Identité",
  "landing.studio.scene.0.note":
    "Un nom d’hôte devient une adresse, un réseau et un pays ; le pays décide quels référentiels s’appliquent avant toute mesure.",
  "landing.studio.scene.1.title": "Exploration",
  "landing.studio.scene.1.note":
    "La page et ce qu’elle désigne : liens, formulaires, scripts, politique robots, plan de site, sous-domaines — chacun avec son statut, son poids et sa durée.",
  "landing.studio.scene.2.title": "Rendu",
  "landing.studio.scene.2.note":
    "La page est ouverte dans un vrai navigateur, pas lue comme du texte : DOM construit, scripts exécutés, stockage et cookies lus, une image gardée comme preuve.",
  "landing.studio.scene.3.title": "Refus",
  "landing.studio.scene.3.note":
    "Le consentement est refusé avant d’être accepté. Ce qui charge quand même est le constat, et chaque traceur qui survit au refus est nommé.",
  "landing.studio.scene.4.title": "En-têtes",
  "landing.studio.scene.4.note":
    "HSTS, CSP, nosniff et Referrer-Policy sont lus tels qu’envoyés. Un en-tête manquant est un contrôle, pas une préférence.",
  "landing.studio.scene.5.title": "Application",
  "landing.studio.scene.5.note":
    "{count} référentiels dans une seule table. Sept s’appliquent à cet hébergement, soixante-et-onze sont écartés — chaque exclusion avec le déclencheur qui l’a décidée.",
  "landing.studio.scene.6.title": "Contrôles",
  "landing.studio.scene.6.note":
    "{controls} contrôles, chacun lié à un article et à une gravité, notés par section et par famille pour qu’une zone faible ne disparaisse pas dans une moyenne.",
  "landing.studio.scene.7.title": "Preuves",
  "landing.studio.scene.7.note":
    "Chaque affirmation garde sa preuve : la ligne d’en-tête, l’instantané du DOM, la capture, la bannière refusée — hachées pour rester vérifiables.",
  "landing.studio.scene.8.title": "Deux notes",
  "landing.studio.scene.8.note":
    "Le moteur note l’exploration, un relecteur note ce qu’un humain seul peut lire. Les deux sont publiées côte à côte et jamais moyennées.",
  "landing.studio.scene.9.title": "Dossier",
  "landing.studio.scene.9.note":
    "Un PDF avec sa propre table : périmètre, territorialité, infrastructure, transferts, constats, remédiation et limites.",
  "landing.studio.scene.10.title": "Sceau",
  "landing.studio.scene.10.note":
    "Chaque entrée du registre est scellée en HMAC-SHA-256 et chaînée à la précédente ; un dossier modifié ensuite ne peut plus être vérifié.",
  "landing.studio.scene.11.title": "Veille",
  "landing.studio.scene.11.note":
    "L’audit est relancé selon un calendrier et comparé au précédent ; les changements arrivent par un lien de partage en lecture seule.",
  "landing.film.scene.0.title": "Résolution",
  "landing.film.scene.0.note":
    "Rien n’est mesuré avant que le nom d’hôte soit résolu : l’adresse, le réseau auquel elle appartient et le pays qui en découle décident du droit applicable.",
  "landing.film.scene.1.title": "Parcours",
  "landing.film.scene.1.note":
    "La page d’entrée d’abord, puis ce qu’elle désigne — liens, formulaires, scripts, une règle robots, un sitemap, des sous-domaines — avec statut, poids et durée.",
  "landing.film.scene.2.title": "Rendu",
  "landing.film.scene.2.note":
    "Les pages ne sont pas du texte analysé mais des pages ouvertes dans un vrai navigateur : le DOM se construit, les scripts tournent, les requêtes partent, une image est conservée comme preuve.",
  "landing.film.scene.3.title": "Consentement",
  "landing.film.scene.3.note":
    "La bannière est ouverte et « refuser » est essayé en premier. Ce qui charge malgré tout est le constat : un traceur qui survit à un refus n’a jamais attendu d’autorisation.",
  "landing.film.scene.4.title": "En-têtes",
  "landing.film.scene.4.note":
    "Les en-têtes de réponse sont lus tels qu’envoyés. HSTS, CSP, nosniff et Referrer-Policy absents ne relèvent pas du goût : chacun est un contrôle avec une conséquence.",
  "landing.film.scene.5.title": "Rattachement",
  "landing.film.scene.5.note":
    "Seuls les textes que l’hébergement rend applicables sont notés — sept ici — et les soixante-et-onze autres sont écartés, motif écrit.",
  "landing.film.scene.6.title": "Notation",
  "landing.film.scene.6.note":
    "Chaque constat porte un contrôle, un article et une gravité ; les sections sont notées, les familles aussi, et le verdict comme l’exposition en découlent.",
  "landing.film.scene.7.title": "Rédaction",
  "landing.film.scene.7.note":
    "Le dossier est rédigé comme un document avec sa table des matières : périmètre, territorialité, infrastructure, transferts et la preuve derrière chaque affirmation.",
  "landing.film.scene.8.title": "Sceau",
  "landing.film.scene.8.note":
    "Chaque entrée du registre est scellée en HMAC-SHA-256 et chaînée à la précédente : un dossier modifié après coup ne se vérifie plus.",

  "landing.steps.heading": "Comment cela fonctionne",
  "landing.examines.heading": "Ce qu'il examine",
  "landing.limits.heading": "Ce que cet audit ne peut pas voir",

  "landing.examines.body":
    "{count} cadres, appliqués uniquement là où l'hébergement de la cible elle-même les rend contraignants. Un service hébergé en Allemagne est mesuré selon les instruments de l'UE et exclut la CCPA — avec la raison de l'exclusion écrite noir sur blanc, car un cadre que personne n'a testé ne peut être déclaré inapplicable.",
  "landing.shots.heading": "Dans le dossier",
  "landing.shots.body":
    "Trois écrans d'un audit réel d'example.com, capturés avec le moteur tel qu'il est aujourd'hui — le même dossier dont le PDF est produit.",
  "landing.shots.0.caption":
    "L'écran d'ouverture : le verdict, le score et les textes que votre hébergement rend contraignants.",
  "landing.shots.0.alt":
    "Le premier écran du dossier : un score global, le verdict Non conforme et des barres de score par texte.",
  "landing.shots.1.caption":
    "Territorialité souveraine : ce qui lie, ce qui est rapporté en renvoi, et le raisonnement derrière chaque décision.",
  "landing.shots.1.alt":
    "La section territorialité : hébergé aux États-Unis, sept textes traités comme contraignants, chacun avec son raisonnement.",
  "landing.shots.2.caption":
    "Chaque constat porte son identifiant de contrôle, l'article, la gravité et le verdict — filtrable et traçable jusqu'à son observation.",
  "landing.shots.2.alt":
    "La section des constats : une matrice de gravité par texte, des filtres de verdict et des lignes comme GDPR-A13 Non conforme.",
  "landing.shots.3.caption":
    "Le même dossier en PDF : onze pages en mise en page imprimée — le document exact que le client reçoit par e-mail.",
  "landing.shots.3.alt":
    "La première page du dossier PDF : en-tête, le verdict 47 sur 100, des barres de score par texte et la section territorialité.",
  "landing.lightbox.expand": "Ouvrir en taille réelle",
  "landing.lightbox.close": "Fermer",
  "tool.title": "Quels textes lient votre site ?",
  "tool.body":
    "Répondez à deux questions — le moteur fait le reste avec ses propres données de territorialité, les mêmes instruments qu'un vrai audit mesurerait, adaptés à vos signaux.",
  "tool.hosting": "Où est-il hébergé ?",
  "tool.served": "Où l'offrez-vous ?",
  "tool.binding": "Textes contraignants",
  "tool.excluded": "Rapportés en renvoi",
  "tool.disclaimer":
    "Une pré-évaluation à partir des signaux d'établissement et d'audience. Des seuils comme le test de revenus de la CCPA ou la règle d'offre de la LGPD sont vérifiés par des preuves dans un vrai audit.",
  "tool.cta": "Lancer le vrai audit",
  "region.EU": "Union européenne",
  "region.US": "États-Unis",
  "region.UK": "Royaume-Uni",
  "region.DE": "Allemagne",
  "region.TR": "Turquie",
  "region.BR": "Brésil",
  "region.CA": "Canada",
  "region.CH": "Suisse",
  "region.AU": "Australie",
  "region.ZA": "Afrique du Sud",
  "region.CN": "Chine",
  "region.APAC": "Asie-Pacifique",
  "region.MEA": "Moyen-Orient & Afrique",
  "region.LATAM": "Amérique latine",
  "landing.limits.body":
    "Énoncé ici et dans chaque dossier, parce qu'un outil qui surestime sa couverture est pire qu'un outil qui énonce ses limites.",
  "landing.limits.evidence":
    "Un audit automatisé est une preuve, pas un avis juridique.",
  "landing.limits.claim":
    "Chaque affirmation automatisée du rapport porte l'observation sur laquelle elle repose, afin qu'un vérificateur qualifié puisse la confirmer ou la rejeter.",
  "landing.limits.read":
    "Lisez un dossier terminé : l'audit complet sur example.com",

  "landing.juris.foot":
    "Les traits pleins engagent. Les traits pointillés ou barrés excluent — le motif est écrit, jamais supposé.",
  "landing.juris.exclusion": "exclusion : hébergé hors des seuils CCPA",

  "landing.anat.heading": "Ce que le moteur fait réellement à votre site",
  "landing.anat.body":
    "Après la commande, le site est parcouru pendant environ quatre minutes comme le ferait un vrai visiteur : en-têtes de réponse lus, sources des pages analysées, requêtes tierces cartographiées, textes lus. L'image ci-dessous montre ce que cette visite laisse derrière elle.",
  "landing.anat.missing": "absent",
  "landing.anat.cookies": "3 cookies · 2 tiers",
  "landing.anat.accept": "Tout accepter",
  "landing.anat.reject": "Refuser",
  "landing.anat.tag.0": "HSTS ABSENT",
  "landing.anat.tag.1": "CSP PRÉSENT",
  "landing.anat.tag.2": "7 TRACERS",
  "landing.anat.tag.3": "AVIS 5/8",
  "landing.anat.tag.4": "REFUS ABSENT",
  "landing.anat.lead.0": "En-têtes",
  "landing.anat.lead.1": "Corps de réponse",
  "landing.anat.lead.2": "Graphe de requêtes",
  "landing.anat.lead.3": "Texte",
  "landing.anat.lead.4": "Composants",
  "landing.anat.detail.0": "12 en-têtes lus ; HSTS absent",
  "landing.anat.detail.1": "CSP conforme aux lignes directrices",
  "landing.anat.detail.2": "7 traceurs, 3 transferts hors UE",
  "landing.anat.detail.3":
    "La politique de confidentialité couvre 5 des 8 mentions obligatoires",
  "landing.anat.detail.4":
    "Consentement cookies : un seul bouton « tout accepter »",
  "landing.finding.heading": "À quoi ressemble un constat",
  "landing.finding.body":
    "Chaque ligne du rapport porte la même fiche : l'article sur lequel elle s'appuie, ce qui a été vu, quoi faire et où cela a été vu. Un constat, tel que le rapport l'imprime :",
  "landing.finding.article": "Article 30 · Registres",
  "landing.finding.severity": "ÉLEVÉ",
  "landing.finding.verdict": "NON CONFORME",
  "landing.finding.title": "Registre des traitements non publié",
  "landing.finding.detail":
    "Le registre indiquant les finalités, catégories et destinataires des traitements n'a été trouvé sur aucune des 57 pages explorées ni aux chemins de documents connus. C'est l'une des premières pièces qu'exige un régulateur.",
  "landing.finding.remedLabel": "Mesure",
  "landing.finding.remed":
    "Compiler les registres et les publier ; écrire affectations et durées de conservation ligne à ligne.",
  "landing.finding.ev.0": "GET /privacy — 200 · aucune mention du registre",
  "landing.finding.ev.1": "GET /.well-known/records.json — 404",
  "landing.finding.ev.2": "sitemap.xml · 57 pages · aucune page de registre",
  "landing.finding.noteLead.0": "Identifiant + article",
  "landing.finding.noteLead.1": "Observation",
  "landing.finding.noteLead.2": "Mesure",
  "landing.finding.noteLead.3": "Preuve",
  "landing.finding.note.0":
    "l'article sur lequel s'appuie le constat, citable par son numéro",
  "landing.finding.note.1":
    "la phrase vue par le moteur ; un sceptique va à la source",
  "landing.finding.note.2": "quoi faire, en une ligne, prêt pour un audit",
  "landing.finding.note.3":
    "quelle adresse, quel statut — chaque affirmation est traçable",
  "landing.chain.heading": "La chaîne de preuves — comment le sceau se vérifie",
  "landing.chain.body":
    "Chaque observation est liée à l'étape précédente par une empreinte ; les constats s'écrivent au-dessus de cette chaîne ; la clôture du rapport scelle une empreinte racine unique. Aucune ligne ne peut s'insérer sans rompre la chaîne — un rapport ne peut donc pas être modifié après sa remise.",
  "landing.chain.k.0": "Observation",
  "landing.chain.k.1": "Constat",
  "landing.chain.k.2": "Rapport",
  "landing.chain.k.3": "Sceau",
  "landing.chain.findings": "82 constats",
  "landing.chain.timestamped": "horodaté",
  "landing.chain.ledgerStep": "ÉTAPE",
  "landing.chain.ledgerBond": "LIAISON",
  "landing.chain.foot":
    "Vous pouvez comparer la racine vous-même : la commande de la section « Preuves » du rapport recalcule la même racine.",

  "landing.deliver.kicker": "LIVRAISON",
  "landing.deliver.heading": "Un rapport. Cinq plans de remédiation.",
  "landing.deliver.body":
    "Chaque constat livre le document qui aide à le corriger — issu de votre propre audit, pas d'une liste générique.",
  "landing.deliver.badge": "PDF · DOSSIER",
  "landing.deliver.score": "example.com — score global {score}",
  "landing.deliver.ledger": "Preuve, chaînée par hachage · registre vérifié",
  "landing.deliver.find.0": "traceurs déclenchés avant consentement (ePrivacy)",
  "landing.deliver.find.1":
    "aucune base légale indiquée dans l'avis (RGPD art. 13)",
  "landing.deliver.find.2": "2 images sur 12 sans texte alternatif (EAA)",
  "landing.deliver.find.3": "security.txt publié et accessible",
  "landing.deliver.doc.0": "Modèle de registre article 30",
  "landing.deliver.doc.1": "Squelette d'IPD",
  "landing.deliver.doc.2": "Évaluation des transferts (chapitre V)",
  "landing.deliver.doc.3": "Liste des mesures NIS 2",
  "landing.deliver.doc.4": "Plan de remédiation priorisé",
  "landing.deliver.tl.0": "payer",
  "landing.deliver.tl.1": "exploration",
  "landing.deliver.tl.2": "≤ 24 h",
  "landing.deliver.tl.3": "boîte de réception",

  "landing.footer.product": "Produit",
  "landing.footer.legalHeading": "Mentions légales",
  "landing.footer.contact": "Contact",
  "landing.footer.rights": "© {year} Codeforwhat*. Tous droits réservés.",
  "landing.footer.status": "Preuves scellées localement",
  "landing.footer.place": "Développé et exploité à Berlin, en Allemagne.",
  "landing.footer.cookies": "Cookies",
  "landing.footer.compliance": "Registre de conformité",
  "landing.footer.optout": "Refuser la vente ou le partage",
  "landing.footer.price":
    "{price} toutes taxes comprises. Livraison sous 24 heures à l'adresse que vous donnez. Une question avant de commander :",
  "landing.footer.note":
    "Codeforwhat. L'audit ne lit que les pages publiques et ne soumet jamais de formulaire, ne se connecte nulle part et ne saisit rien dans un champ.",

  "landing.preview.badge": "Non conforme",
  "landing.preview.aria": "Score global {score} sur 100",
  "landing.preview.score":
    "Score global sur les instruments rendus contraignants par votre hébergement.",
  "landing.preview.caption": "Un dossier réellement terminé.",
  "landing.preview.open": "Ouvrir le rapport complet",
  "landing.preview.tabs.aria": "Le dossier en trois moments",
  "landing.preview.tab.0": "Score",
  "landing.preview.tab.1": "Un constat",
  "landing.preview.tab.2": "Le sceau",
  "landing.preview.finding.severity": "Critique",
  "landing.preview.finding.title":
    "Un stockage écrit sans aucune trace de consentement",
  "landing.preview.finding.body":
    "Mesuré dans un navigateur resté sans aucune interaction : deux clés de stockage ont été écrites et sept requêtes tierces ont quitté la page avant que la bannière soit renseignée.",
  "landing.preview.finding.label": "L'observation qui le porte",
  "landing.preview.finding.evidence":
    "stockage : RabbitCookie · requêtes : googletagmanager.com, google-analytics.com",
  "landing.preview.finding.cite":
    "Un relecteur peut confirmer ou rejeter ce constat depuis la ligne ci-dessus : c'est précisément pourquoi elle est imprimée.",
  "landing.preview.seal.0": "Observation",
  "landing.preview.seal.1": "Constat",
  "landing.preview.seal.2": "Score",
  "landing.preview.seal.note":
    "Chaque entrée porte le hachage de la précédente. Modifier un constat rompt tous les liens qui suivent.",
  "landing.contrast.kicker": "La différence",
  "landing.contrast.heading": "Une bannière cookies n'est pas un audit.",
  "landing.contrast.body":
    "On appelle les deux « conformité cookies ». L'une note qu'un bouton a été pressé ; l'autre mesure ce que le site a fait avant que quiconque le presse.",
  "landing.contrast.a.title": "Ce qu'enregistre une bannière",
  "landing.contrast.a.0": "Qu'un bouton a été pressé",
  "landing.contrast.a.1": "Quelles catégories ont été activées",
  "landing.contrast.a.2": "Une entrée de consentement horodatée",
  "landing.contrast.a.3": "Un tag qui a été retenu",
  "landing.contrast.a.foot":
    "Assez pour prouver un consentement, et muet sur tout ce qui a précédé.",
  "landing.contrast.b.title": "Ce que mesure cet audit",
  "landing.contrast.b.0": "Les requêtes parties avant tout consentement",
  "landing.contrast.b.1":
    "Le texte de la mention face aux cookies réellement déposés",
  "landing.contrast.b.2":
    "Les en-têtes tels qu'envoyés, la page telle que rendue",
  "landing.contrast.b.3":
    "Hébergement, transferts et marqueurs d'accessibilité",
  "landing.contrast.b.foot":
    "Chacun avec l'observation qui le porte, scellé dans un seul dossier.",
  "landing.contrast.note":
    "Les deux ne s'opposent pas : la bannière recueille le consentement, l'audit en vérifie le résultat.",

  "landing.step.0.title": "Vous payez.",
  "landing.step.0.body":
    "L'adresse et votre e-mail sont rattachés au paiement lui-même, si bien qu'une commande ne peut pas se détacher de la personne à qui elle appartient.",
  "landing.step.1.title": "L'exploration s'exécute.",
  "landing.step.1.body":
    "Une exploration bornée lit le HTML public, les en-têtes de réponse et le DNS. Lorsqu'un simple fetch est refusé, la page est relue dans un navigateur — mais rien n'est cliqué, saisi ni fait défiler.",
  "landing.step.2.title": "La juridiction est tranchée d'abord.",
  "landing.step.2.body":
    "L'IP d'hébergement, l'ASN et l'opérateur sont résolus, et chaque instrument est conditionné à ce pays avant qu'un seul constat ne soit noté.",
  "landing.step.3.title": "Le PDF arrive.",
  "landing.step.3.body":
    "Dans les 24 heures, à l'adresse que vous avez donnée. Cinq documents de remédiation sont générés à partir de vos propres constats.",

  "landing.limit.0":
    "Tout ce qui se trouve derrière une authentification. Tout ce qui n'apparaît qu'après une interaction — c'est déduit du code source, pas observé.",
  "landing.limit.1":
    "Le contraste des couleurs et la taille des cibles exigent un contrôle rendu. Du balisage seul ne permet pas de calculer une couleur.",
  "landing.limit.2":
    "Les obligations documentaires — le registre de l'article 30, l'ETD, l'évaluation d'impact des transferts, les mesures de risque NIS 2 — sont invisibles de l'extérieur. Elles sont signalées comme un travail manuel, jamais comme des manquements.",
  "landing.limit.3":
    "La territorialité repose sur l'infrastructure d'hébergement. C'est une présomption solide, pas un substitut à votre propre analyse d'établissement.",

  "landing.fw.0.name": "RGPD et UK GDPR",
  "landing.fw.0.note":
    "Consentement, base légale, divulgation des sous-traitants, conservation et droits des personnes concernées.",
  "landing.fw.1.name": "ePrivacy et PECR",
  "landing.fw.1.note":
    "Si les technologies de traçage sont déposées avant consentement — la question Planet49.",
  "landing.fw.2.name": "Loi européenne sur l'accessibilité (EAA)",
  "landing.fw.2.note":
    "EN 301 549 et WCAG 2.1 AA : sémantique, noms, ordre de focus, zones dynamiques.",
  "landing.fw.3.name": "Règlement sur les services numériques (DSA)",
  "landing.fw.3.note":
    "Dark patterns, transparence des systèmes de recommandation, mécanismes de signalement.",
  "landing.fw.4.name": "Règlement européen sur l'IA",
  "landing.fw.4.note":
    "Systèmes d'IA, chatbots et profilage — obligations de divulgation et pratiques interdites.",
  "landing.fw.5.name": "NIS 2",
  "landing.fw.5.note":
    "Mesures de sécurité et déclaration d'incidents pour les entités concernées.",
  "landing.fw.6.name": "§ 5 DDG allemand",
  "landing.fw.6.note":
    "Obligations d'impressum pour les services disponibles en Allemagne.",
  "landing.fw.7.name": "CCPA / CPRA",
  "landing.fw.7.note":
    "Avis, droit d'opt-out et données sensibles de Californie. Les seuils qu'une page ne peut pas révéler sont énoncés comme une limite, jamais supposés.",
  "landing.fw.8.name": "LGPD",
  "landing.fw.8.note":
    "Bases légales brésiliennes et droits des personnes concernées.",
  "landing.fw.9.name": "Socle APAC",
  "landing.fw.9.note":
    "Singapour PDPA, Thaïlande PDPA, loi indonésienne PDP et Japon APPI, conditionnés par les mêmes preuves d'hébergement.",
  "landing.fw.10.name": "Textes nationaux et de consommation",
  "landing.fw.10.note":
    "Règlement sur la résilience cyber et directive sur les pratiques commerciales déloyales (UE), PIPEDA (Canada), LPD suisse, Privacy Act australien et APP, POPIA (Afrique du Sud), PIPL (Chine), lois étatiques américaines, COPPA et Video Privacy Protection Act - chacun conditionné par son propre déclencheur territorial.",

  "nav.trends": "Tendances",
  "trends.title": "Évolutions des scores",
  "trends.empty":
    "Aucun audit pour l'instant. Dès le premier, l'évolution de chaque cible apparaîtra ici.",
  "trends.open": "Ouvrir le rapport",
  "trends.runs": "audits réalisés",
  "trends.removedOne": "1 supprimé",
  "trends.removedMany": "{n} supprimés",
  "trends.removedHint":
    "Supprimé du magasin. La note est celle que portait l'enregistrement au moment de sa suppression : elle explique une lacune dans cette ligne plutôt que d'y compter.",
  "trends.chartRemoved": "enregistrement supprimé",
  "trends.schedule": "Planifier",
  "trends.interval": "Intervalle",
  "trends.next": "Prochaine exécution",
  "trends.last": "Dernière exécution",
  "trends.remove": "Supprimer la planification",
  "trends.pause": "Mettre en pause",
  "trends.resume": "Reprendre",
  "trends.paused": "En pause",
  "trends.failed": "Échec de la dernière exécution",
  "trends.interval.6h": "Toutes les 6 heures",
  "trends.interval.24h": "Quotidien",
  "trends.interval.168h": "Hebdomadaire",

  // -------------------------------------------------------------- factures
  "nav.invoices": "Factures",
  "nav.commerce": "Ventes",
  "invoice.title": "Factures",
  "invoice.intro":
    "Renseignez les informations de votre société une fois, puis établissez la facture d'un audit réglé. Le PDF est produit dans ce navigateur ; rien n'est envoyé.",
  "invoice.seller": "Votre société",
  "invoice.sellerHint":
    "Imprimé comme émetteur sur chaque facture et conservé dans ce navigateur.",
  "invoice.buyer": "Facturé à",
  "invoice.buyerHint": "Le client qui a réglé l'audit.",
  "invoice.details": "Détails de la facture",
  "invoice.items": "Lignes",
  "invoice.sellerName": "Raison sociale",
  "invoice.sellerAddress": "Adresse",
  "invoice.sellerEmail": "E-mail",
  "invoice.sellerPhone": "Téléphone",
  "invoice.sellerTaxId": "N° de TVA / fiscal",
  "invoice.sellerBank": "Banque",
  "invoice.sellerIban": "IBAN",
  "invoice.sellerWebsite": "Site web",
  "invoice.buyerName": "Client ou société",
  "invoice.buyerAddress": "Adresse",
  "invoice.buyerEmail": "E-mail",
  "invoice.buyerTaxId": "N° de TVA / fiscal",
  "invoice.number": "Numéro de facture",
  "invoice.issued": "Date d'émission",
  "invoice.due": "Échéance",
  "invoice.currency": "Devise",
  "invoice.vatRate": "Taux de TVA (%)",
  "invoice.notes": "Notes",
  "invoice.notesHint":
    "Conditions de paiement, référence de commande ou toute mention que le client doit lire.",
  "invoice.itemDescription": "Description",
  "invoice.itemQuantity": "Qté",
  "invoice.unitPrice": "Prix unitaire",
  "invoice.amount": "Montant",
  "invoice.addLine": "Ajouter une ligne",
  "invoice.removeLine": "Supprimer la ligne",
  "invoice.subtotal": "Sous-total",
  "invoice.vat": "TVA",
  "invoice.total": "Total à payer",
  "invoice.download": "Télécharger la facture (PDF)",
  "invoice.preparing": "Préparation de la facture...",
  "invoice.missing":
    "La facture exige le nom de votre société, le nom du client et au moins une ligne avec un prix.",
  "invoice.persisted":
    "Les informations restent dans ce navigateur après un rechargement.",
  "invoice.newDraft": "Nouvelle facture",
  "invoice.saved": "Enregistré sous {file}",
  "invoice.failed": "La facture n'a pas pu être exportée :",
  "invoice.documentTitle": "Facture",
  "invoice.billTo": "Facturé à",
  "invoice.payment": "Coordonnées de paiement",
  "invoice.footer": "Émise depuis la console Sovereign Auditor",
  "invoice.taxId": "N° fiscal",
  "invoice.sellerFallback": "Votre société",
  "section.scope": "Périmètre et exclusions",
  "scope.note":
    "Instruments connus de l'auditeur et volontairement hors du périmètre évalué. Leur exclusion est indiquée afin qu'un lecteur distingue un instrument inapplicable d'un instrument jamais examiné.",
  "scope.assessed": "{count} instruments évalués",
  "scope.status.in-force": "en vigueur",
  "scope.status.pending": "en attente",
  "scope.status.voluntary": "volontaire",
};

/**
 * Exported so the parity test can compare the dictionaries directly.
 *
 * Without this the test would have to re-derive the key set by calling
 * `translate` over some list it guessed at, which can only fail for keys it
 * happened to think of — the exact shape of gap this project keeps shipping.
 */
export const DICTS: Record<Locale, Dict> = { en, tr, de, fr };

export function translate(locale: Locale, key: string): string {
  return DICTS[locale]?.[key] ?? en[key] ?? key;
}

export function verdictLabel(locale: Locale, verdict: Verdict): string {
  return translate(locale, `verdict.${verdict}`);
}

export function severityLabel(locale: Locale, severity: Severity): string {
  return translate(locale, `severity.${severity}`);
}

export const FRAMEWORK_SHORT: Record<FrameworkId, string> = {
  gdpr: "GDPR",
  eprivacy: "ePrivacy",
  eaa: "EAA",
  dsa: "DSA",
  aiact: "AI Act",
  nis2: "NIS 2",
  ddg: "DDG § 5",
  ccpa: "CCPA/CPRA",
  ada: "ADA III",
  ftc: "FTC Act § 5",
  ukgdpr: "UK GDPR",
  pecr: "PECR",
  lgpd: "LGPD",
  apac: "APAC PDPA",
  cra: "CRA",
  ucpd: "UCPD",
  pipeda: "PIPEDA",
  fadp: "Swiss FADP",
  auapp: "APPs",
  popia: "POPIA",
  pipl: "PIPL",
  usstate: "US State",
  coppa: "COPPA",
  vppa: "VPPA",
  cipa: "CIPA",
  kvkk: "KVKK",
  dpdp: "DPDP",
  appi: "APPI",
  pipa: "PIPA",
  ispl: "PPL (IL)",
  gccpdpl: "GCC PDPL",
  ndpa: "NDPA",
  mx: "LFPDPPP",
  ar: "Ley 25.326",
  co: "Ley 1581",
  usai: "US State AI",
  mhmda: "MHMDA",
  hipaa: "HIPAA",
  pci: "PCI DSS",
  ussec: "US Sectoral",
  usmarketing: "CAN-SPAM / TCPA",
  tr5651: "Law 5651",
  apac2: "APAC national",
  law25: "Quebec Law 25",
  casl: "CASL",
  aoda: "AODA",
  osa: "UK OSA",
  cn2: "CN CSL/DSL",
  in2: "CERT-In / SPDI",
  africa2: "Africa/Gulf national",
  latam2: "LATAM national",
  a11ynat: "National a11y",
  eufin: "DORA / PSD2 / MiCA",
  tcf: "TCF / GPP",
  std: "Assurance",
  dma: "DMA",
  dataact: "Data Act",
  pld: "PLD 2024",
  gpsr: "GPSR",
  crd: "CRD / withdrawal",
  aihr: "AI Act high-risk",
  usfederal: "US federal (pending)",
  stateaires: "US State AI (residual)",
  marcocivil: "Marco Civil",
  ausspam: "AU Spam Act",
  jptele: "JP Telecom Act",
  krnet: "KR Network Act",
  difc: "DIFC/ADGM",
  cnad: "CN Advertising",
  initact: "IN Intermediary",
  aida: "Canada AIDA",
  asia3: "Asia (other)",
  africa3: "Africa (other)",
  latam3: "LATAM (other)",
  ussec2: "US Sectoral II",
  iso2: "ISO 27018/27799",
  tcfpol: "TCF policies",
  aistd: "AI assurance",
  biometric: "BIPA/CUBI",
  psbar: "PSBAR/WAD",
  tretk: "ETK 6563",
  dga: "DGA",
};

export type T = (key: string) => string;
