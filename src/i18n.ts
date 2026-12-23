import type { FrameworkId, Severity, Verdict } from "./types";

export type Locale = "en";

export const LOCALES: { id: Locale; label: string; native: string }[] = [
  { id: "en", label: "English", native: "English" },
];
type Dict = Record<string, string>;

const en: Dict = {
  "app.name": "AuditForWhat",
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
  "action.dossierLanguage": "Dossier language",
  "action.dossierLanguageAuto": "Follow the order ({language})",
  "action.exportPdf": "Export dossier (PDF)",
  "action.exportSummary": "One-page summary (PDF)",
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
  "hud.browsers": "browsers",
  "hud.blocks": "requests",
  "hud.elapsed": "elapsed",
  "hud.serverContinues": "Still running on the server",
  "hud.serverContinuesNote":
    "The live stream detached, but the engine is still auditing. The report opens when it finishes.",

  "masthead.auditId": "Audit ID",
  "masthead.finished": "Completed",
  "masthead.duration": "Duration",
  "masthead.issuedBy": "Issued by",

  "pdf.letterhead": "AuditForWhat - regulatory compliance dossier",
  "pdf.benchmark": "Median of the last {count} dossiers: {median}/100",
  "pdf.preparedBy": "Prepared by {provider}",
  "pdf.footer.brand": "{brand} - {id} - page {page} of {pages}",
  "pdf.findings": "findings",
  "pdf.reasoningShort":
    "One line per instrument, its own trigger. The engine's full reason for each of the {n} is printed in the annex.",
  "pdf.reasoningAnnex": "Annex: the engine's full reasoning",
  "pdf.reasoningAnnexNote":
    "Each instrument outside the binding circle, in the engine's own words: untrimmed and unedited.",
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
  "pdf.footer": "AuditForWhat - {id} - page {page} of {pages}",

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
    "The seal can be checked without trusting this document: open the address or scan the code, and the verification page opens with this audit id already filled in. It recomputes the chain and compares the root hash.",
  "dossier.verifyLink": "Verification page",
  "dossier.verifyId": "Audit id",
  "dossier.qrCaption": "Scan to open the verification page",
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
  "dossier.secrets": "Credentials in the public source",
  "dossier.secretsLead":
    "The {pages} page(s) the crawl received were searched for live credential material, {bytes} bytes in total.",
  "dossier.secretsNone":
    "No live credential pattern matched the served HTML. That is a statement about these bytes, not about the site's secrets.",
  "dossier.secretsScope":
    "Pattern match on the served source: vendor prefixes, key headers and payment keys. A key fetched by script after load, held behind a login or present in an artefact the crawl never requested is outside this check. Revoke anything listed here before editing the copy that served it.",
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
  "phase.services": "Service surface",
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
  "territoriality.excludedNote":
    "One line per instrument, its own trigger. Open a row for the engine's full reason.",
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
  "verify.offline":
    "No engine reachable? Verify the dossier file in this browser — the chain, the record digest and the seal, with nothing uploaded.",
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
  "findings.byTriage": "Filter by decision",
  "findings.empty": "No finding in this category.",
  "findings.effort.review": "Effort: review",
  "findings.effort.days": "Effort: days",
  "findings.effort.hours": "Effort: hours",
  "findings.effort.quick": "Effort: quick fix",
  "findings.lawSource": "Check {article} at the source",
  "findings.screenshot": "Evidence screenshot",
  "findings.select": "Select finding",
  "findings.selected": "{n} finding(s) selected",
  "findings.bulkReason": "Add a reason for a decision other than Open.",
  "findings.bulkFailed": "The bulk decision was not recorded.",
  "findings.apply": "Apply to selected",
  "findings.clearSelection": "Clear selection",
  "sticky.label": "Report summary",
  "sticky.open": "open",
  "sticky.blocking": "blocking",
  "sticky.findings": "Findings",
  "sticky.compare": "Comparison",
  "sticky.actions": "Actions",
  "fixverify.title": "Verify fixes",
  "fixverify.description":
    "Re-read the same pages and compare the controls with this audit. The engine saves the re-check as a new sealed record.",
  "fixverify.action": "Re-check this site",
  "fixverify.running": "Re-checking…",
  "fixverify.failed": "The re-check could not be completed.",
  "fixverify.score": "Score {before} → {after}",
  "fixverify.resolved": "Resolved",
  "fixverify.persisting": "Still open",
  "fixverify.introduced": "New",
  "fixverify.none": "None",
  "fixverify.more": "more",
  "fixverify.unmeasured": "{n} control(s) could not be compared.",
  "fixverify.saved": "Saved as a new audit",
  "fixverify.openNew": "Open the new audit",
  "integrations.title": "Share and export",
  "integrations.description":
    "Send the short summary to Slack or email, or download the open findings for a tracker.",
  "integrations.summary": "Summary",
  "integrations.slack": "Send to Slack",
  "integrations.sending": "Working…",
  "integrations.email": "Email address",
  "integrations.sendEmail": "Send email",
  "integrations.trackers": "Issue trackers",
  "integrations.trackersHint":
    "Downloads a CSV of the open findings for the tracker's own importer. No vendor token is stored on the engine.",
  "integrations.jira": "Jira CSV",
  "integrations.linear": "Linear CSV",
  "integrations.asana": "Asana CSV",
  "integrations.failed": "The summary could not be sent.",
  "integrations.sentSlack": "Summary sent to Slack.",
  "integrations.sentEmail": "Summary sent to {email}.",
  "integrations.downloaded": "Downloaded {file}.",
  "mobile.export": "Export",
  "mobile.share": "Share",
  "mobile.new": "New audit",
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
    "The dossier lives on the operator's own engine in the European Union, not in a third-party analytics service, and is mailed to the address you give. It is kept for 24 months from delivery; you can ask for earlier deletion and the record and its screenshots are removed, with the deletion written to a log. Payment data stays with the payment provider.",
  "landing.faq.4.q": "Can I get an invoice with my company and VAT number?",
  "landing.faq.4.a":
    "Yes. Both fields are on the order form, optional, and they travel with the payment so the invoice carries them. The price of 29,99 € already includes all applicable taxes.",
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
  "pricing.heading": "One credit, one audit",
  "pricing.body":
    "Every audit costs one credit. Buy a single credit, or five or ten at a lower price each, and spend them on the sites you want measured. Nothing renews.",
  "pricing.vat": "All taxes included · Prices in euro (EUR)",
  "pricing.choose": "Choose",
  "pricing.chosen": "Chosen",
  "pricing.note":
    "One credit buys one audit of one site: the crawl, the sealed dossier and the PDF within 24 hours. Credits are bought once — there is no subscription and nothing renews.",
  "plan.credit1.name": "1 credit",
  "plan.credit1.body":
    "One audit: a crawl of up to 15 pages, the sealed dossier and the PDF within 24 hours.",
  "plan.credit5.name": "5 credits",
  "plan.credit5.body":
    "Five audits at 25,00 € each: 125,00 € for the pack, spent whenever you need them.",
  "plan.credit10.name": "10 credits",
  "plan.credit10.body":
    "Ten audits at 24,00 € each: 240,00 € for the pack, the lowest price per audit.",
  "cases.kicker": "From the records",
  "cases.heading": "Dossiers this engine actually produced",
  "cases.body":
    "Scores, verdicts and how many instruments bound each site. Targets and audit ids are never published.",
  "cases.improved": "{from} → {to} after the fixes",
  "cases.snapshot": "Measured in {month}",
  "cases.binding": "{count} instruments bound the site",
  "cases.empty": "No dossiers have been published yet.",

  "world.kicker": "Measured, not illustrated",
  "world.heading": "The web's ten busiest sites, audited like yours",
  "world.body":
    "Every score below came out of this engine against the public pages of a domain the public traffic rankings place among the ten most visited in the world. The same crawl, the same rules and the same seal a paying order gets - and the same limits: what a crawler can read, not what happens behind a login.",
  "world.verdict.pass": "Pass",
  "world.verdict.warn": "Warn",
  "world.verdict.fail": "Fail",
  "world.notMeasured": "Not measured",
  "world.pages": "{pages} pages read",
  "world.blocking": "{blocking} blocking",
  "world.challenge":
    "The site answered the crawler with a challenge, so there is no honest number to print.",
  "world.delta.up": "{n} points higher than in {month}",
  "world.delta.down": "{n} points lower than in {month}",
  "world.delta.flat": "Unchanged since {month}",
  "world.compare":
    "The figure beside a score is its movement since the {month} run: the same engine, the same rules, the same crawl bounds. A site that could not be read in either month shows no figure.",
  "world.first":
    "This is the first monthly run of this table. Next month's run puts the change beside every score; nothing here is back-filled with a number no crawl produced.",
  "world.note":
    "Traffic ranking: {source}. Audits run on {date} against the public landing page of each domain, inside the engine's own crawl bounds. A busy site is not a compliant one: the ranking says how many people arrive, the score says what they meet when they do.",
  "world.category.search": "Search",
  "world.category.video": "Video",
  "world.category.social": "Social",
  "world.category.ai": "AI assistant",
  "world.category.community": "Community",
  "world.category.messaging": "Messaging",
  "world.category.reference": "Reference",

  "commerce.heading": "Sales",
  "commerce.body":
    "Subscriptions arrive from Stripe; addresses arrive from the free check. Both live with the engine so this console can answer without a second dashboard.",
  "commerce.subscriptions": "Monitoring plans",
  "commerce.leads": "Free-check addresses",
  "commerce.credits": "Credits",
  "commerce.credits.body":
    "One credit is one audit. A paid pack adds its credits here and the audit it bought spends one, so the balance is how many reports are still owed.",
  "commerce.credits.balance": "{count} left",
  "commerce.credits.spent": "{count} spent",
  "commerce.credits.ledger":
    "{entries} of {max} ledger lines held · {trimmed} spends trimmed by the cap",
  "commerce.empty.credits": "No credit has been bought yet.",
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
  "jurisdiction.lead":
    "Hosted in {country}, this service sits inside {binding} instruments' binding circle. The other {excluded} are reported as cross-references, each with the territorial trigger that would pull it in.",
  "jurisdiction.hosted": "Hosted in",
  "jurisdiction.bindingCount": "Binding instruments",
  "jurisdiction.excludedCount": "Cross-references",
  "jurisdiction.ofAssessed": "of {n} assessed",
  "jurisdiction.excludedNote": "outside the circle, with reasons",
  "jurisdiction.open": "Open controls",
  "jurisdiction.openNote": "of {n} findings across the {m} binding instruments",
  "jurisdiction.share": "Binding share",
  "jurisdiction.shareCaption":
    "{binding} of the {n} instruments assessed bind this service.",
  "jurisdiction.presumed":
    "{country} hosting places {excluded} of the {n} assessed instruments outside the binding set, unless an instrument's own territorial trigger is met.",
  "jurisdiction.presumedLabel": "What hosting presumed",
  "jurisdiction.triggers": "Where each instrument's trigger lies",
  "jurisdiction.triggersCount": "({n} instruments)",
  "jurisdiction.mix": "How the binding set is doing",
  "jurisdiction.mixNote":
    "Findings across the {n} instruments that bind this service. {open} of them need attention or do not conform.",
  "jurisdiction.declared":
    "Reported against the declared jurisdiction: {region}.",
  "jurisdiction.bindingList": "Instruments inside the circle",
  "jurisdiction.exact": "The engine's exact wording",
  "jurisdiction.paragraphs": "({n} paragraphs)",
  "engine.priority": "Priority actions",
  "engine.residual": "Residual risk",

  "error.invalid": "Enter a host or an https:// address.",
  "error.network":
    "The audit service did not answer. Check that it is running on port 5181.",
  "error.incomplete":
    "The audit did not finish: the engine closed the connection before the report was ready, so nothing here was assessed. Run it again.",
  "error.static":
    "This copy has no audit service behind it, so an audit cannot be started here.",
  "static.notice":
    "This deployment is a preview with no audit service attached, so a new target cannot be crawled.",
  "static.open": "Open the sample audit",
  "demo.notice":
    "This is a live preview: the address you enter is really crawled by the engine behind this page, on a small budget (up to 3 pages) and a limited number of runs per visitor. The finished report stays available for 30 minutes by its link, so you can reopen or share it.",
  "demo.quota": "{remaining} of {limit} demo runs left in this window.",
  "demo.quotaNone":
    "No demo runs left in this window. Try again later, or open a stored report by its link.",
  "demo.copyLink": "Copy report link",
  "demo.copied": "Link copied",
  "demo.linkTitle": "Report link (30 minutes)",
  "demo.linkBody":
    "This link reopens the same report on this page for 30 minutes. Anyone with the link can read it until it expires.",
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
  "landing.pay.email.hint":
    "The dossier is delivered to this address. Any inbox works — it does not have to be on the audited site's own domain.",
  "landing.pay.error.site":
    "Enter a web address, for example example.com or https://example.com.",
  "landing.pay.error.email": "Enter the address the report should go to.",
  "landing.pay.pack": "How many audits?",
  "landing.pay.pack.hint":
    "One credit is one audit. A bigger pack costs less per audit, and nothing renews — credits wait until you use them.",
  "landing.pay.note":
    "One credit per audit, all taxes included. The PDF is delivered within 24 hours.",
  "landing.chip.0": "Deterministic scoring",
  "landing.chip.1": "Hash-chained ledger",
  "landing.chip.2": "{count} instruments",
  "landing.chip.3": "PDF · JSON · CSV",
  "landing.pay.consent":
    "I confirm I am authorised to have this website analysed.",
  "landing.pay.consent.error":
    "Confirm that you may have this site analysed before ordering.",
  "landing.pay.marketing": "Tell me about later audits, news and discounts.",
  "landing.pay.marketing.hint":
    "Optional. Used only to write to you, and every message says how to stop.",
  "landing.pay.gate.consent": "Confirm the box before paying.",
  "landing.pay.terms": "I accept the terms of service and the privacy notice.",
  "landing.pay.terms.error": "Accept the terms before ordering.",
  "landing.pay.withdrawal":
    "I agree that the audit starts immediately and that my right of withdrawal ends once it has been fully performed (Finnish Consumer Protection Act, Chapter 6).",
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

  "landing.credits.kicker": "Credits",
  "landing.credits.heading": "Already bought credits?",
  "landing.credits.body":
    "If you bought a pack earlier and still have audits left, sign in with the address the order was placed with. We mail a six-digit code — there is no password to remember.",
  "landing.credits.email": "Email the credits were bought with",
  "landing.credits.send": "Email me a sign-in code",
  "landing.credits.sending": "Sending…",
  "landing.credits.code": "Six-digit code",
  "landing.credits.code.sent":
    "If {email} has credits, a six-digit code is on its way. It expires in ten minutes, so check the spam folder before asking again.",
  "landing.credits.signIn": "Sign in",
  "landing.credits.again": "Use another address",
  "landing.credits.signedIn": "Signed in as {email}",
  "landing.credits.balance": "{count} audits left",
  "landing.credits.signOut": "Sign out",
  "landing.credits.line": "Pack purchase",
  "landing.credits.site": "Website to audit",
  "landing.credits.sector": "Your sector",
  "landing.credits.order": "Order this audit — 1 credit",
  "landing.credits.ordering": "Placing the order…",
  "landing.credits.note":
    "One credit is spent when the order is placed. The PDF reaches the address above within 24 hours.",
  "landing.credits.placed":
    "Order placed. The audit runs against {site} and the PDF reaches {email} within 24 hours. Credits left: {count}.",
  "landing.credits.again.order": "Audit another site",
  "landing.credits.empty":
    "This address has no credits left. Buy a pack above and it appears here once the payment clears.",
  "landing.credits.noCredits": "This address has no credits left.",
  "landing.credits.expired":
    "That session expired. Sign in again with a new code.",
  "landing.credits.badCode":
    "That code is not valid any more. Ask for a new one.",
  "landing.credits.error.email":
    "Enter the address the credits were bought with.",
  "landing.credits.unreachable": "The credit service could not be reached.",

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

  "landing.launch.kicker": "Launch film",
  "landing.launch.heading": "Know your risks. Prove your compliance.",
  "landing.launch.body":
    "Two minutes, one real audit: the compliance challenge, the live console, the evidence chain and the sealed dossier. Play it with sound on.",
  "landing.launch.play": "Play the film",
  "landing.launch.label":
    "AuditForWhat launch film: Know your risks. Prove your compliance.",
  "landing.launch.metaLeft": "AuditForWhat · Launch film",
  "landing.launch.metaRight": "02:00 · American English voiceover · Sound on",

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
    "The same dossier as PDF: print layout — the exact document the customer receives by email.",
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
  "landing.footer.rights": "© {year} AuditForWhat*. All rights reserved.",
  "landing.footer.status": "Evidence sealed locally",
  "landing.footer.place": "Built and operated in Espoo, Finland.",
  "landing.footer.cookies": "Cookies",
  "landing.footer.compliance": "Compliance register",
  "landing.footer.optout": "Do Not Sell or Share",
  "landing.footer.price":
    "{price} all taxes included. Delivery within 24 hours to the address you give. Questions before you order:",
  "landing.footer.note":
    "AuditForWhat. The audit reads public pages only and never submits a form, signs in, or types into a field.",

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
  "trends.interval.720h": "Monthly",
  "trends.alerts":
    "A scheduled run emails the owner when the score drops or a new critical finding appears.",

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
  "invoice.footer": "Issued from the AuditForWhat console",
  "invoice.taxId": "Tax ID",
  "invoice.sellerFallback": "Your company",
  "section.scope": "Scope and exclusions",
  "scope.note":
    "Instruments known to the auditor and deliberately outside the scored set. Their exclusion is stated so a reader can tell an instrument that does not apply from one that was never examined.",
  "scope.assessed": "{count} instruments scored",
  "scope.status.in-force": "in force",
  "scope.status.pending": "pending",
  "scope.status.voluntary": "voluntary",

  "hud.remaining": "about {time} left",
  "hud.remainingSoon": "almost done",
  "hud.keepOpen": "Keep this tab open to watch the audit finish.",
  "hud.recovering":
    "The live connection closed while the engine is still working. Stay here: the report will open as soon as the audit finishes.",
  "engine.checking": "Checking the audit engine…",
  "engine.online": "Audit engine is online",
  "engine.offline":
    "The audit engine is not answering. On the free plan it can be asleep and take up to a minute to wake.",
  "engine.retry": "Check again",
  "evidence.summary": "Integrity",
  "evidence.chainInto": "Evidence chain verified",
  "evidence.sealRoot": "Seal root",
  "evidence.openVerify": "Public verification page",
  "evidence.checkingNow": "Verifying…",
  "evidence.unavailable": "Verification unavailable",
  "evidence.checkFailed":
    "The engine could not verify this record now. The seal below is what the record carries.",
  "glossary.aria": "What does {term} mean?",
  "report.heading": "Compliance audit dossier for {target}",
  "pair.title": "Compare two audits",
  "pair.hint":
    "Choose two audits to see what changed across the binding instruments.",
  "pair.first": "Earlier audit",
  "pair.second": "Later audit",
  "pair.load": "Compare",
  "pair.loading": "Loading…",
  "pair.same": "Choose two different audits.",
  "pair.failed": "The audits could not be loaded.",
  "pair.score": "Score {before} → {after} ({delta})",
  "pair.resolved": "Resolved",
  "pair.introduced": "Introduced",
  "pair.changed": "Changed",
  "pair.persisting": "Still open",
  "pair.added": "Added controls",
  "pair.removed": "Removed controls",
  "pair.none": "No change in this group.",
  "pair.ruleDrift":
    "The rule table changed between these audits ({before} → {after}); compare with care.",
  "a11y.skip": "Skip to main content",
  "nav.operations": "Operations",
  "operations.title": "Engine operations",
  "operations.description":
    "Live run queue, storage metrics and alert delivery for this engine. Updates every five seconds while this tab is visible.",
  "operations.refresh": "Refresh",
  "operations.loading": "Loading engine status…",
  "operations.live": "Live · refreshes every 5 seconds",
  "operations.started": "Audits started",
  "operations.done": "Audits finished",
  "operations.running": "Running now",
  "operations.queued": "Queued",
  "operations.store": "Stored audits",
  "operations.uptime": "Engine uptime",
  "operations.runsCaption": "Recent audit runs",
  "operations.col.audit": "Audit",
  "operations.col.target": "Target",
  "operations.col.kind": "Kind",
  "operations.col.status": "Status",
  "operations.col.started": "Started",
  "operations.col.duration": "Duration",
  "operations.noRuns": "No runs recorded yet",
  "operations.noRunsBody": "Start an audit and its progress will appear here.",
  "alerts.title": "Alerts and delivery",
  "alerts.description":
    "Where drift and deadline notifications go, which events fire, and hours when the webhook stays quiet.",
  "alerts.configured": "Webhook configured · {hint}",
  "alerts.notConfigured": "No webhook configured yet",
  "alerts.envFallback":
    "Using the webhook from the engine environment. Save a URL here to override it.",
  "alerts.test": "Send test",
  "alerts.testSent": "Test notification sent.",
  "alerts.webhook": "Webhook URL",
  "alerts.webhookEnvPlaceholder": "Leave empty to keep the environment webhook",
  "alerts.webhookHint":
    "A Slack incoming webhook or any HTTPS endpoint that accepts a JSON POST. The saved URL is never returned in full.",
  "alerts.events": "Notify me about",
  "alerts.event.regressions": "Regressions between audits",
  "alerts.event.newCritical": "New critical findings",
  "alerts.event.scoreDrop": "Score drops",
  "alerts.event.dueSoon": "Remediation deadlines due soon",
  "alerts.quietHours": "Quiet hours",
  "alerts.quietEnable": "Mute webhook notifications during quiet hours",
  "alerts.quietStart": "From",
  "alerts.quietEnd": "To",
  "alerts.quietHint":
    "Uses the engine's server time. Notifications created inside this window are skipped, not delayed.",
  "alerts.save": "Save alert settings",
  "alerts.working": "Working…",
  "alerts.saved": "Alert settings saved.",
  "portfolio.title": "Portfolio overview",
  "portfolio.note":
    "Latest sealed audit per site, open critical items and upcoming remediation deadlines.",
  "portfolio.sites": "Sites",
  "portfolio.average": "Average score",
  "portfolio.openCritical": "Open critical",
  "portfolio.deadlines": "Overdue · due in 7 days",
  "portfolio.overdueCount": "{n} overdue",
  "portfolio.dueSoonCount": "{n} due soon",
  "portfolio.rowCritical": "{n} critical",
  "portfolio.rowDue": "Next due {date}",
  "portfolio.noDue": "No deadline",
  "priority.title": "Priority matrix",
  "priority.description":
    "Open findings placed by impact and effort. Upper-left cells are where a small change closes the most risk.",
  "priority.caption": "Open findings by impact and remediation effort",
  "priority.impact": "Impact",
  "priority.impact.high": "High impact",
  "priority.impact.medium": "Medium impact",
  "priority.impact.low": "Low impact",
  "demoCta.kicker": "Next step",
  "demoCta.title": "Keep this report for your team",
  "demoCta.body":
    "Email yourself the report link, compare it with the full sample dossier, or order an audit for your own site.",
  "demoCta.order": "Order for my site",
  "demoCta.sample": "Open the full sample report",
  "demoCta.emailLabel": "Email the report link",
  "demoCta.send": "Send to me",
  "demoCta.sending": "Sending…",
  "demoCta.sent": "Report link sent to {email}.",
  "demoCta.failed": "The report could not be sent.",
  "share.options": "Link options before creating",
  "share.ttl": "Link lifetime",
  "share.days": "{n} days",
  "share.passwordOptional": "Password (optional)",
  "share.passwordPlaceholder": "At least 4 characters",
  "share.watermark": "Watermark text (optional)",
  "share.watermarkPlaceholder": "e.g. Confidential · Acme GmbH",
  "share.allowDownload": "Allow PDF and data downloads",
  "share.optionsHint":
    "A password is checked on the engine and sent only with capture requests. A watermark is printed over the shared page.",
  "share.optPassword": "Password protected",
  "share.optNoDownload": "Downloads off",
  "share.optWatermark": "Watermark: {text}",
  "share.passwordTitle": "This report is password protected",
  "share.passwordBody": "Enter the password that came with the link.",
  "share.password": "Password",
  "share.passwordWrong": "That password did not match. Check it and try again.",
  "share.passwordOpen": "Open report",
  "branding.title": "PDF branding",
  "branding.reportTitle": "Report title",
  "branding.reportTitlePlaceholder": "Compliance audit dossier",
  "branding.accent": "Accent colour",
  "branding.logo": "Logo",
  "branding.chooseLogo": "Choose image",
  "branding.removeLogo": "Remove logo",
  "branding.logoHint":
    "PNG or JPEG, up to 250 KB. Stored only in this browser and drawn on the PDF cover.",
  "branding.logoType": "Choose a PNG or JPEG image.",
  "branding.logoSize": "The logo must be smaller than 250 KB.",
  "branding.logoRead": "The image could not be read.",
  "fixverify.noCapture": "No capture",
  "fixverify.captureAlt": "Captured page",
  "fixverify.before": "Before",
  "fixverify.after": "After",
  "fixverify.evidence": "Before and after evidence",
  "fixverify.evidenceNote":
    "Captures are loaded from the two sealed audit records for the re-read pages.",
  "findings.view": "View",
  "findings.viewList": "List",
  "findings.viewBoard": "Board",
  "findings.overdueOnly": "Overdue only",
  "findings.savedViews": "Saved views",
  "findings.deleteView": "Delete view",
  "findings.noSavedViews": "No saved views for this audit.",
  "findings.viewName": "View name",
  "findings.saveView": "Save",
  "findings.boardCaption": "Findings workflow board",
  "findings.col.finding": "Finding",
  "findings.updated": "Updated",
  "findings.history": "Across audits",
  "findings.overdue": "Overdue",
  "severity.label": "Severity",
};

/**
 * Exported so the parity test can compare the dictionaries directly.
 *
 * Without this the test would have to re-derive the key set by calling
 * `translate` over some list it guessed at, which can only fail for keys it
 * happened to think of — the exact shape of gap this project keeps shipping.
 */
export const DICTS: Record<Locale, Dict> = { en };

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
